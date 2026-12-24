"""Building heights and roof shapes for the game KUST 891, measured in Lantmäteriet's laser data.

Reads only the parts of each Laserdata Skog file that lie next to a building, over authenticated range requests,
and writes a few numbers a building: ground level, eaves, roof pitch and how well each roof shape fits. No laser
point is stored or uploaded, and the login is never printed.

Source: Laserdata Nedladdning, skog, © Lantmäteriet, processed, CC BY 4.0. Outlines: © OpenStreetMap contributors.
"""
import os, sys, time, json, struct, threading, numpy as np, requests, laspy, lazrs
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__))
HOST = 'https://dl1.lantmateriet.se/hojd/data/pointcloud/sls/'
AUTH = None
_tl = threading.local(); net = dict(req=0, bytes=0); _lk = threading.Lock()

def rng(url, a, n):
    """n bytes from a; retries short network trouble, stops at once when access is refused"""
    if AUTH and not (url.startswith(HOST) and url.endswith('.copc.laz')): raise SystemExit('refusing an address that is not Laserdata Skog')
    s = getattr(_tl, 's', None)
    if s is None: s = _tl.s = requests.Session(); s.auth = AUTH
    for t in range(5):
        try: r = s.get(url, headers={'Range': f'bytes={a}-{a+n-1}'}, timeout=90, allow_redirects=False); c = r.status_code
        except requests.RequestException: c = 0
        if c == 206 and len(r.content) == n:
            with _lk: net['req'] += 1; net['bytes'] += n
            return r.content
        if c in (401, 403): raise SystemExit(f'Lantmäteriet refused the read (HTTP {c})')
        time.sleep(2 * 2 ** t)
    raise RuntimeError(f'read failed (HTTP {c})')

class Copc:
    def __init__(s, url):
        s.url = url; h = rng(url, 0, 589); s.h = h
        assert h[:4] == b'LASF' and h[377:381] == b'copc', 'not a COPC file'
        s.fmt = h[104] & 63; s.rl = struct.unpack_from('<H', h, 105)[0]; s.scale = np.array(struct.unpack_from('<3d', h, 131)); s.off = np.array(struct.unpack_from('<3d', h, 155))
        mx, mn, My, my, Mz, mz = struct.unpack_from('<6d', h, 179); s.b = (mn, my, mx, My)
        cx, cy, cz, hs, sp, ro, rs = struct.unpack_from('<5d2Q', h, 429); s.c = (cx - hs, cy - hs, cx + hs, cy + hs)
        hs_, od, nv = struct.unpack_from('<HII', h, 94); v = rng(url, hs_, od - hs_); p = 0; s.vlr = None
        for _ in range(nv):
            uid = v[p+2:p+18].rstrip(b'\0'); rid, ln = struct.unpack_from('<HH', v, p + 18)
            if uid == b'laszip encoded' and rid == 22204: s.vlr = bytes(v[p+54:p+54+ln])
            p += 54 + ln
        s.nodes = []; todo = [(ro, rs)]; seen = set()
        while todo:
            o, n = todo.pop()
            if (o, n) in seen: continue
            seen.add((o, n)); e = np.frombuffer(rng(url, o, n), dtype=[('d', '<i4'), ('x', '<i4'), ('y', '<i4'), ('z', '<i4'), ('o', '<u8'), ('n', '<i4'), ('c', '<i4')])
            for q in e:
                if q['c'] == -1: todo.append((int(q['o']), int(q['n'])))
                elif q['c'] > 0: s.nodes.append(tuple(int(q[k]) for k in ('d', 'x', 'y', 'z', 'o', 'n', 'c')))
        s.rt = laspy.PointFormat(s.fmt).dtype()
        assert s.rt.itemsize <= s.rl
    def near(s, hit):
        """nodes that can hold a point near a building. Lantmäteriet's files split the data's own extent, others the cube: take both"""
        out = []
        for q in s.nodes:
            d, x, y = q[:3]
            for b in {s.b, s.c}:
                wx = (b[2] - b[0]) / 2 ** d; wy = (b[3] - b[1]) / 2 ** d
                if hit(b[0] + x * wx - 1, b[1] + y * wy - 1, b[0] + (x + 1) * wx + 1, b[1] + (y + 1) * wy + 1): out.append(q); break
        return sorted(out, key=lambda q: q[4])
    def runs(s, nodes, gap=200000, big=12 << 20):
        r = []
        for q in nodes:
            if r and q[4] - r[-1][1] <= gap and q[4] + q[5] - r[-1][0] <= big: r[-1][1] = q[4] + q[5]; r[-1][2].append(q)
            else: r.append([q[4], q[4] + q[5], [q]])
        return r
    def read(s, run):
        a, b, qs = run; raw = rng(s.url, a, b - a); buf = b''.join(raw[q[4]-a:q[4]-a+q[5]] for q in qs); n = sum(q[6] for q in qs); out = np.zeros(n * s.rl, np.uint8)
        lazrs.decompress_points_with_chunk_table(buf, s.vlr, out, [(q[6], q[5]) for q in qs])
        o = out.reshape(n, s.rl); f = lambda i, t, w: np.ascontiguousarray(o[:, i:i+w]).view(t)[:, 0]
        X = f(0, '<i4', 4) * s.scale[0] + s.off[0]; Y = f(4, '<i4', 4) * s.scale[1] + s.off[1]; Z = f(8, '<i4', 4) * s.scale[2] + s.off[2]
        rn = o[:, 14] & 15; nr = o[:, 14] >> 4; return X, Y, Z.astype(np.float32), o[:, 16].copy(), rn == nr, nr > 1

# ---------------------------------------------------------------- roof shapes
SH = np.linspace(-1, 1, 9)
MODELS = ['flat', 'long', 'cross', 'hip', 'shedd', 'shedw', 'gambrel']
def shapes(u, v, a, e):
    """(model, shift, knee, f1, f2): height = eaves + p1*f1 + p2*f2"""
    o = [(0, 0, 0, 0 * u, 0 * u)]; m = min(1.6, e * .35)
    for s in SH * m: o.append((1, s, 0, e - np.abs(v - s), 0 * u))
    for s in SH * min(1.6, a * .35): o.append((2, s, 0, a - np.abs(u - s), 0 * u))
    if a > e * 1.12:
        for s in SH[::2] * m: o.append((3, s, 0, np.minimum(e - np.abs(v - s), a - np.abs(u)), 0 * u))
    o += [(4, 0, 0, v, 0 * u), (5, 0, 0, u, 0 * u)]
    if e > 2.4:
        for k in (.3, .42, .55):
            for s in SH[::2] * m: f = e - np.abs(v - s); o.append((6, s, k * e, np.minimum(f, k * e), np.maximum(0, f - k * e)))
    return o

def fit(u, v, h, a, e):
    """best fit of every roof shape to heights above ground: rows [score, eaves, p1, p2, shift, knee, spread]"""
    R = np.full((7, 7), np.nan, np.float32); S = shapes(u, v, a, e); n = len(h)
    A = np.stack([np.stack([np.ones(n), q[3], q[4]], 1) for q in S]); w = np.broadcast_to((h > max(1.2, .35 * np.percentile(h, 85))).astype(float), (len(S), n)); I = np.eye(3) * 1e-4 * n
    for sg in (1.2, .6, .35, .22, .18, .18):
        Aw = A * w[:, :, None]; x = np.linalg.solve(np.einsum('smi,smj->sij', Aw, A) + I, np.einsum('smi,m->si', Aw, h)[:, :, None])[:, :, 0]
        if sg > .3: lo = np.array([0, 1, 1, 1, 0, 0, 1])[[q[0] for q in S]]; x[:, 1] = np.where(lo & (x[:, 1] < 0), 0, x[:, 1])
        r = h - np.einsum('smi,si->sm', A, x); w = 1 / (1 + (r / sg) ** 2) ** 2
    sc = np.exp(-(r / .2) ** 2).mean(1); sp = np.sqrt((w * r * r).sum(1) / w.sum(1))
    for i, q in enumerate(S):
        m = q[0]; bad = (m in (1, 2, 3, 6) and x[i, 1] < 0) or np.abs(x[i, 1]) > 3 or (m == 6 and not (0 <= x[i, 2] < x[i, 1]))
        if not bad and not (sc[i] <= R[m, 0]): R[m] = (sc[i], x[i, 0], x[i, 1], x[i, 2], q[1], q[2], sp[i])
    return R

def inpoly(p, x, y):
    c = np.zeros(len(x), bool); q = np.roll(p, 1, 0)
    for (x0, y0), (x1, y1) in zip(p, q):
        if y0 != y1: c ^= ((y0 > y) != (y1 > y)) & (x < (x1 - x0) * (y - y0) / (y1 - y0) + x0)
    return c

def align(G, x, y, h, last, multi, far):
    """how far the outline lies beside the thing standing there: (score here, best score, dx, dy)"""
    n = len(x); i = np.arange(n) if n <= 1600 else np.random.default_rng(1).choice(n, 1600, replace=False); x, y = x[i], y[i]; up = ((h > 1.2) & last)[i] * np.where(multi[i], .35, 1.); U = [((x - g[0]) * g[2] + (y - g[1]) * g[3], (y - g[1]) * g[2] - (x - g[0]) * g[3], g) for g in G]
    def score(D):
        i1 = np.zeros((len(D), len(x)), bool); o1 = i1.copy(); o0 = i1.copy()
        for u, v, g in U:
            a, e = g[4:]; du = np.abs(u[None] - (D[:, :1] * g[2] + D[:, 1:] * g[3])); dv = np.abs(v[None] - (D[:, 1:] * g[2] - D[:, :1] * g[3])); i1 |= (du < a) & (dv < e); o0 |= (du < a + .4) & (dv < e + .4); o1 |= (du < a + 2.2) & (dv < e + 2.2)
        o1 &= ~o0; return (i1 @ up) / (i1.sum(1) + 1.5) - (o1 @ up) / (o1.sum(1) + 1.5) - .012 * np.hypot(D[:, 0], D[:, 1])
    r = np.arange(-far, far + 1.); D = np.stack(np.meshgrid(r, r), -1).reshape(-1, 2); s = score(D); s0 = score(np.zeros((1, 2)))[0]; b = D[s.argmax()]; r = np.arange(-.75, .76, .25); D = b + np.stack(np.meshgrid(r, r), -1).reshape(-1, 2); s = score(D); return s0, s.max(), *D[s.argmax()]

class Out:
    def __init__(s): s.b = []; s.r = []; s.g = []; s.gv = []

def measure(k, G, P, src, out, moved=None):
    """one building: G = list of rectangles (cx,cy,ux,uy,a,e) or polygon points; P = points within 15 m. False when the file has too few"""
    x, y, z, c, last, multi = P; poly = isinstance(G, np.ndarray)
    if poly: p = np.vstack([G, G[:1]]); ins = inpoly(G, x, y); d = np.full(len(x), 1e9)
    else: ins = np.zeros(len(x), bool); d = np.full(len(x), 1e9); L = []
    if poly:
        for (x0, y0), (x1, y1) in zip(p[:-1], p[1:]):
            l2 = (x1 - x0) ** 2 + (y1 - y0) ** 2 + 1e-9; t = np.clip(((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / l2, 0, 1); d = np.minimum(d, np.hypot(x - x0 - t * (x1 - x0), y - y0 - t * (y1 - y0)))
        cx, cy = G.mean(0); cor = G; area = abs(np.sum(p[:-1, 0] * p[1:, 1] - p[1:, 0] * p[:-1, 1])) / 2; core = ins & (d > .5)
    else:
        core = ins.copy(); cor = []; area = 0
        for (rx, ry, ux, uy, a, e) in G:
            u = (x - rx) * ux + (y - ry) * uy; v = -(x - rx) * uy + (y - ry) * ux; L.append((u, v)); qx, qy = np.abs(u) - a, np.abs(v) - e; ins |= (qx < 0) & (qy < 0); core |= (qx < -.35) & (qy < -.35)
            d = np.minimum(d, np.where((qx < 0) & (qy < 0), 0, np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)))); area = max(area, 4 * a * e)
            cor += [(rx + i * a * ux - j * e * uy, ry + i * a * uy + j * e * ux) for i in (-1, 1) for j in (-1, 1)]
        cx, cy = G[0][:2]
    good = (c != 7) & (c != 18); gd = good & ((c == 2) | (c == 9)) & ~ins
    if core.sum() < max(4, .12 * area) and not moved: return False
    for lim in (4, 8, 15):
        q = gd & (d < lim) & (d > .4)
        if q.sum() >= 10: break
    if q.sum() < 4: return False
    gx, gy, gz = x[q] - cx, y[q] - cy, z[q].astype(float); A = np.stack([np.ones(len(gx)), gx, gy], 1); w = np.ones(len(gx)); I = np.diag([1e-6, 4, 4]) * 5
    for _ in range(4): m = np.median(gz) if _ == 0 else 0; s = np.linalg.solve((A * w[:, None]).T @ A + I, (A * w[:, None]).T @ (gz - np.median(gz))); r = gz - np.median(gz) - A @ s; w = 1 / (1 + (r / .4) ** 2)
    g0 = np.median(gz) + s[0]; cor = np.array(cor); gc = g0 + (cor[:, 0] - cx) * s[1] + (cor[:, 1] - cy) * s[2]
    qi = core & good; h = z[qi].astype(float) - g0; ab = h > 1.3; roof = qi & last & (c != 2) & (z - g0 > .8); hr = z[roof].astype(float) - g0
    pc = np.percentile(hr, (10, 50, 90, 98)) if len(hr) else (np.nan,) * 4
    al = moved or (align(G, x[good], y[good], z[good] - g0 - (x[good] - cx) * s[1] - (y[good] - cy) * s[2], last[good], multi[good], 8 if area < 400 else 5) if not poly else (0, 0, 0, 0))
    out.b.append((k, len(h), ab.mean() if len(h) else 0, multi[qi][ab].mean() if ab.any() else 1, g0, gc.min(), gc.max(), *pc, src, (h > .8).mean() if len(h) else 0, *al, moved is not None))
    if not moved and al[1] > al[0] + .1 and np.hypot(*al[2:]) > .7: measure(k, [(q[0] + al[2], q[1] + al[3], *q[2:]) for q in G], P, src, out, al)
    if len(hr) < 5: return True
    if not poly:
        for j, (rx, ry, ux, uy, a, e) in enumerate(G):
            u, v = L[j]; m = roof & (np.abs(u) < a - .3) & (np.abs(v) < e - .3)
            if j and len(G) > 1: # a wing: leave out what lies under the main part
                m &= ~((np.abs(L[0][0]) < G[0][4]) & (np.abs(L[0][1]) < G[0][5]))
            i = np.flatnonzero(m)
            if len(i) < 8: continue
            if len(i) > 700: i = np.random.default_rng(k).choice(i, 700, replace=False)
            out.r.append((k, j + 10 * (moved is not None), len(i), *fit(u[i], v[i], z[i].astype(float) - g0, a, e).ravel()))
    if area > 260 and not moved: # large buildings: a coarse height map (2 m) so parts of different height can be told apart
        x0, y0 = np.floor(cor.min(0) / 2) * 2; nx, ny = np.ceil((cor.max(0) - (x0, y0)) / 2).astype(int); i = np.flatnonzero(qi & last); ix = ((y[i] - y0) // 2 * nx + (x[i] - x0) // 2).astype(int); o = np.argsort(ix); ix = ix[o]; hz = (z[i][o] - g0); V = np.full(nx * ny, 255, np.uint8)
        ed = np.flatnonzero(np.r_[True, ix[1:] != ix[:-1], True]) if len(ix) else [0]
        for s0, s1 in zip(ed[:-1], ed[1:]): V[ix[s0]] = np.clip(np.round(np.median(hz[s0:s1]) * 4), 0, 254)
        out.g.append((k, x0, y0, nx, ny)); out.gv.append(V)
    return True

def run_file(url, src, todo, GEO, C, out, jobs=2):
    """measure the buildings `todo` in one file; returns those the file could not settle"""
    f = Copc(url); lo = np.floor(np.array(f.b[:2]) / 8).astype(int) - 3; n = np.ceil(np.array(f.b[2:]) / 8).astype(int) - lo + 4; M = np.zeros((n[1], n[0]), bool)
    for k in todo:
        x0, y0, x1, y1 = C[k]; i0, j0 = np.maximum(0, np.floor(np.array((x0 - 9, y0 - 9)) / 8).astype(int) - lo); i1, j1 = np.floor(np.array((x1 + 9, y1 + 9)) / 8).astype(int) - lo; M[j0:max(0, j1 + 1), i0:max(0, i1 + 1)] = True
    def hit(x0, y0, x1, y1): i0, j0 = np.maximum(0, np.floor(np.array((x0, y0)) / 8).astype(int) - lo); i1, j1 = np.floor(np.array((x1, y1)) / 8).astype(int) - lo; return M[j0:max(0, j1 + 1), i0:max(0, i1 + 1)].any()
    nd = f.near(hit); parts = []; tot = 0
    def one(r):
        q = f.read(r); i = np.floor(q[0] / 8).astype(int) - lo[0]; j = np.floor(q[1] / 8).astype(int) - lo[1]; m = (i >= 0) & (j >= 0) & (i < n[0]) & (j < n[1]); m[m] = M[j[m], i[m]]; return [a[m] for a in q], len(m)
    with ThreadPoolExecutor(jobs) as ex:
        for p, m in ex.map(one, f.runs(nd)): parts.append(p); tot += m
    if not parts: return list(todo), 0
    P = [np.concatenate(a) for a in zip(*parts)]; i = np.floor(P[0] / 8).astype(int) - lo[0]; j = np.floor(P[1] / 8).astype(int) - lo[1]; id_ = j * n[0] + i; o = np.argsort(id_, kind='stable'); P = [a[o] for a in P]; st = np.searchsorted(id_[o], np.arange(n[0] * n[1] + 1)); left = []
    for k in todo:
        x0, y0, x1, y1 = C[k]; i0, j0 = np.maximum(0, np.floor(np.array((x0 - 8, y0 - 8)) / 8).astype(int) - lo); i1, j1 = np.minimum(n - 1, np.floor(np.array((x1 + 8, y1 + 8)) / 8).astype(int) - lo)
        sl = [slice(st[jj * n[0] + i0], st[jj * n[0] + i1 + 1]) for jj in range(j0, j1 + 1)] if i1 >= i0 else []; Q = [np.concatenate([a[s] for s in sl]) if sl else a[:0] for a in P]
        if len(Q[0]) < 8 or not measure(k, GEO[k], Q, src, out): left.append(k)
    return left, tot

def load(p):
    D = np.load(p, allow_pickle=False); ox, oy = map(float, D['org']); GEO = []; C = []; s = 0; V = D['val']; q = 0
    for kd, n in zip(D['kind'].tolist(), D['n'].tolist()):
        if kd: r = V[q:q + 5 * n].reshape(n, 5).astype(float); q += 5 * n; GEO.append([(t[0] / 10 + ox, t[1] / 10 + oy, np.cos(t[4] / 1e4), np.sin(t[4] / 1e4), t[2] / 20, t[3] / 20) for t in r]); b = [(c[0] + i * c[4] * c[2] - j * c[5] * c[3], c[1] + i * c[4] * c[3] + j * c[5] * c[2]) for c in GEO[-1] for i in (-1, 1) for j in (-1, 1)]; b = np.array(b)
        else: b = V[q:q + 2 * n].reshape(n, 2) / 10 + (ox, oy); q += 2 * n; GEO.append(b)
        C.append((*b.min(0), *b.max(0)))
    return GEO, np.array(C)

def main():
    global AUTH
    sh, of = int(os.environ.get('SHARD', 0)), int(os.environ.get('SHARDS', 1)); area = os.environ.get('AREA', 'all'); u, p = os.environ.get('LANTMATERIET_USERNAME'), os.environ.get('LANTMATERIET_PASSWORD')
    if not u or not p: raise SystemExit('the Lantmäteriet login is missing')
    AUTH = (u, p); GEO, C = load(HERE + '/outlines.npz'); F = json.load(open(HERE + '/files.json')); mid = (C[:, :2] + C[:, 2:]) / 2; out = Out(); t0 = time.time()
    tiles = {}
    for i, (url, x0, y0, size, year) in enumerate(F): tiles.setdefault((x0, y0), []).append((year, i))
    key = [(int(a // 2500 * 2500), int(b // 2500 * 2500)) for a, b in mid]; by = {}
    for k, t in enumerate(key): by.setdefault(t, []).append(k)
    T = sorted(by, key=lambda t: (-sum(F[i][3] for _, i in tiles.get(t, [])[:1]), t))[sh::of]
    if area == 'test': T = [t for t in sorted(by) if t in {(682500, 7022500), (685000, 7020000), (685000, 7022500), (677500, 7015000)}][sh::of]
    miss = 0
    def save(): np.savez_compressed(f'heights-{sh}.npz', b=np.array(out.b, np.float32).reshape(len(out.b), -1), r=np.array(out.r, np.float32).reshape(len(out.r), -1), g=np.array(out.g, np.float64), gv=np.concatenate(out.gv) if out.gv else np.zeros(0, np.uint8))
    for a, t in enumerate(T):
        todo = by[t]; n0 = len(todo); pts = 0
        for _, i in sorted(tiles.get(t, []), reverse=True):
            if not todo: break
            try: todo, m = run_file(F[i][0], i, todo, GEO, C, out); pts += m
            except (RuntimeError, AssertionError) as e: print('skipped a file:', e, flush=True)
        miss += len(todo); print(f'{a+1}/{len(T)} {t[0]} {t[1]} buildings {n0} left {len(todo)} points {pts/1e6:.1f}M read {net["bytes"]/1e9:.2f} GB in {time.time()-t0:.0f}s', flush=True)
        if a % 40 == 39: save()
    save()
    print('measured', len(out.b), 'not covered', miss, net)
if __name__ == '__main__': main()
