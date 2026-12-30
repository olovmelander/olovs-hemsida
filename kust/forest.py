"""The forest of the whole municipality for the game KUST 891, measured in Lantmäteriet's laser data.

For every 2.5 km square of Laserdata Skog (the newest flight) this writes small grids of finished numbers:
  4 m cells:    how much of the cell is under tree crowns, and the height of the tallest crown in it;
  12.5 m cells: how many tree tops stand in the cell, and a few figures about how the laser pulses pass through the crowns
                (strength of the echo, share of pulses with several echoes, mean echo height, share that reach the ground),
                which tell needles from leaves and deep crowns from high ones;
  and a list of trees that stand alone in open land: place, height, crown width.
The method follows the owner's tree tools in olovs-hemsida (packages/course-v2/vegetation): a canopy height model with its
pits closed, tree tops as local maxima of the smoothed model inside a window that grows with the height of the tree, and crown
figures from the echoes inside the crown. No laser point is stored or uploaded, and the login is never printed.
Source: Laserdata Nedladdning, skog, © Lantmäteriet, processed, CC BY 4.0. Building outlines: © OpenStreetMap contributors and Lantmäteriet.
"""
import os, json, time, numpy as np, cv2
from concurrent.futures import ThreadPoolExecutor
import heights as H
N = 2500
NEAR = False   # a run for the trees near buildings: figures for every tree top within 60 m of a house

def read_all(f):
    """every point of one file: x, y, z, class, echo number, echoes of the pulse, strength, flight line"""
    import lazrs
    nodes = sorted(f.nodes, key=lambda q: q[4]); runs = f.runs(nodes, gap=1 << 20, big=6 << 20)
    def one(run):
        a, b, qs = run; raw = H.rng(f.url, a, b - a); buf = b''.join(raw[q[4]-a:q[4]-a+q[5]] for q in qs); n = sum(q[6] for q in qs); out = np.zeros(n * f.rl, np.uint8)
        lazrs.decompress_points_with_chunk_table(buf, f.vlr, out, [(q[6], q[5]) for q in qs]); o = out.reshape(n, f.rl); g = lambda i, t, w: np.ascontiguousarray(o[:, i:i+w]).view(t)[:, 0]
        return (g(0, '<i4', 4) * f.scale[0] + f.off[0], g(4, '<i4', 4) * f.scale[1] + f.off[1], (g(8, '<i4', 4) * f.scale[2] + f.off[2]).astype(np.float32), o[:, 16].copy(), (o[:, 14] & 15).copy(), (o[:, 14] >> 4).copy(), g(12, '<u2', 2).copy(), g(20, '<u2', 2).astype(np.int32))
    with ThreadPoolExecutor(2) as ex: P = list(ex.map(one, runs))
    return [np.concatenate(a) for a in zip(*P)]

def read_square(urls, x0, y0):
    """the points of one square from all its flights: the newest flight wins, an older one fills only the 50 m cells that the newer ones left empty.
    Returns the points and a 50 x 50 picture of the cells that have any point at all"""
    have = np.zeros((50, 50), bool); out = None
    for fl, u in enumerate(urls):
        P = None
        for go in range(3):   # a reading that fails is tried again
            try: P = read_all(H.Copc(u)); P[7] = P[7] + fl * 65536; break   # the same line number in another flight is another line
            except (RuntimeError, AssertionError, ValueError) as e:
                print('one flight failed' if go < 2 else 'one flight skipped:', type(e).__name__, str(e)[:60], flush=True); P = None; time.sleep(8)
        if P is None: continue
        x, y = P[0], P[1]; k = (x >= x0) & (x < x0 + N) & (y >= y0) & (y < y0 + N); P = [a[k] for a in P]; ci = ((P[0] - x0) // 50).astype(np.int32); cj = ((P[1] - y0) // 50).astype(np.int32); new = ~have[cj, ci]
        if out is not None: P = [a[new] for a in P]; ci, cj = ci[new], cj[new]
        cnt = np.bincount(cj * 50 + ci, minlength=2500).reshape(50, 50); have |= cnt > 3
        out = P if out is None else [np.concatenate(a) for a in zip(out, P)]
        if have.mean() > .995: break
    return out, have

def fill(G):
    m = np.isfinite(G); v = np.where(m, G, 0).astype(np.float32); out = G.copy()
    for s in (1.5, 4, 10, 30, 90):
        a = cv2.GaussianBlur(v, (0, 0), s); w = cv2.GaussianBlur(m.astype(np.float32), (0, 0), s); q = ~np.isfinite(out) & (w > .02); out[q] = a[q] / w[q]
    return np.where(np.isfinite(out), out, np.nanmedian(G) if m.any() else 0)

def block(a, k, f): return f(a.reshape(a.shape[0] // k, k, a.shape[1] // k, k), axis=(1, 3))

def process(x, y, z, c, rn, nr, it, ps, x0, y0, bld):
    """the grids of one square; bld is a 1 m picture of the houses (1 = roof)"""
    k = (x >= x0) & (x < x0 + N) & (y >= y0) & (y < y0 + N) & (c != 7) & (c != 18); x, y, z, c, rn, nr, it, ps = x[k], y[k], z[k], c[k], rn[k], nr[k], it[k], ps[k]
    if len(x) < 20000: return None
    i = np.minimum((x - x0).astype(np.int32), N - 1); j = np.minimum((y - y0).astype(np.int32), N - 1); p1 = j * N + i; g = (c == 2) | (c == 9)
    # the ground, 2 m cells, holes filled from around, then per metre
    p2 = (j // 2) * (N // 2) + i // 2; n2 = np.bincount(p2[g], minlength=(N // 2) ** 2); s2 = np.bincount(p2[g], weights=z[g].astype(np.float64), minlength=(N // 2) ** 2)
    G = fill(np.where(n2 > 0, s2 / np.maximum(n2, 1), np.nan).reshape(N // 2, N // 2).astype(np.float32)); G = cv2.resize(G, (N, N), interpolation=cv2.INTER_LINEAR); h = z - G.ravel()[p1]
    v = ~g & (c != 17) & (h > 1.3) & (h < 48) & (bld.ravel()[p1] == 0)
    # canopy height, 1 m cells: the highest echo, small pits closed
    T = np.zeros(N * N, np.float32); np.maximum.at(T, p1[v], h[v]); T = T.reshape(N, N); F = cv2.morphologyEx(T, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    # crowns: at least 2.5 m high and not a thin line (wires)
    M = cv2.morphologyEx((F >= 2.5).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)); Fm = F * M
    cov4 = block(M, 4, np.sum).astype(np.uint8); top4 = np.clip(np.round(block(Fm, 4, np.max) * 4), 0, 255).astype(np.uint8)
    # tree tops: local maxima of the smoothed canopy inside a window that grows with the height
    S = cv2.GaussianBlur(Fm, (0, 0), .8); pk = np.zeros((N, N), bool)
    for r, lo, hi in ((2, 0, 14), (3, 14, 26), (4, 26, 99)):
        D = cv2.dilate(S, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))); pk |= (S >= D) & (F >= lo) & (F < hi)
    pk &= (M > 0) & (F > 3) & (S > 2); jj, ii = np.nonzero(pk); C = 200; q12 = lambda a, b: (b * C // N) * C + a * C // N
    tops = np.minimum(np.bincount(q12(ii, jj), minlength=C * C), 255).astype(np.uint8).reshape(C, C)
    # how the pulses pass through the crowns, 12.5 m cells
    w = v & (M.ravel()[p1] > 0) & (h > 2); q = q12(i, j); first = rn == 1; cnt = lambda m: np.bincount(q[m], minlength=C * C).astype(np.float32); sm = lambda m, a: np.bincount(q[m], weights=a[m].astype(np.float64), minlength=C * C).astype(np.float32)
    nf = cnt(w & first); ns = cnt(w & first & (nr == 1)); na = cnt(w); si = sm(w & first, it); sh = sm(w, h); sh2 = sm(w, h * h)
    # the echo strength differs from flight line to flight line: each line gets its own yardstick (median and lower quartile of its crown echoes in this square)
    cf = w & first; itf = it.astype(np.float32); u_ = np.flatnonzero(np.bincount(ps[cf], minlength=1)) if cf.any() else np.zeros(0, np.int64); tm_ = np.zeros(int(ps.max()) + 1 if len(ps) else 1, np.float32); t25 = tm_.copy()
    am, a25 = (float(np.median(itf[cf])), float(np.percentile(itf[cf], 25))) if cf.any() else (1., 1.); tm_[:] = am; t25[:] = a25
    for s_ in u_:
        m_ = cf & (ps == s_)
        if m_.sum() > 3000: tm_[s_] = np.median(itf[m_]); t25[s_] = np.percentile(itf[m_], 25)
    refm = np.maximum(tm_[ps], 1); ref25 = np.maximum(t25[ps], 1); inorm = np.where(nf > 4, sm(cf, itf / refm) / np.maximum(nf, 1), 0)
    under = (M.ravel()[p1] > 0); ng = cnt(under & g); nall = cnt(under)
    top12 = block(Fm, 1, np.max) if False else cv2.resize(block(Fm, 4, np.max), (C, C), interpolation=cv2.INTER_AREA)  # mean of the 4 m crown heights (rough) for the ratio below
    with np.errstate(divide='ignore', invalid='ignore'):
        inten = np.where(nf > 4, si / nf, 0); multi = np.where(nf > 4, 1 - ns / nf, 0); mh = np.where(na > 4, sh / na, 0); sd = np.where(na > 4, np.sqrt(np.maximum(sh2 / na - mh * mh, 0)), 0); pen = np.where(nall > 8, ng / nall, 0)
    f12 = dict(tops=tops, nf=np.minimum(nf, 65535).astype(np.uint16), inten=np.minimum(inten, 65535).astype(np.uint16), multi=np.round(multi * 255).astype(np.uint8), mh=np.clip(np.round(mh * 4), 0, 255).astype(np.uint8), sd=np.clip(np.round(sd * 8), 0, 255).astype(np.uint8), pen=np.round(pen * 255).astype(np.uint8), inorm=np.clip(np.round(inorm * 1000), 0, 65535).astype(np.uint16))
    # trees that stand alone: little canopy around them
    cover = cv2.blur(M.astype(np.float32), (25, 25)); cvt = cover[jj, ii]; alone = (cvt < .30) & (F[jj, ii] >= 5); a, b = ii[alone][:30000], jj[alone][:30000]; R = np.ones(len(a), np.uint8)
    for n_, (u, w_, t) in enumerate(zip(a, b, F[b, a])):
        r = 1
        while r < 8:
            s = S[max(0, w_ - r):w_ + r + 1, max(0, u - r):u + r + 1]; e = np.r_[s[0], s[-1], s[:, 0], s[:, -1]]
            if (e > .45 * t).mean() < .5: break
            r += 1
        R[n_] = r
    solo = np.c_[x0 + a + .5, y0 + b + .5, np.round(F[b, a] * 4), R].astype(np.int32)
    # figures per tree, after crownReturnMetrics in the owner's tree tools: how the pulses meet the crown (how many stop high up, how many reach the ground,
    # how strong the echo is) and how full the crown is. For every lone tree, and for a sample of trees in closed stands to compare with.
    st = np.nonzero((cvt > .75) & (F[jj, ii] >= 7))[0]; st = np.random.default_rng(int(x0 * 7 + y0) % (2 ** 31)).permutation(st)[:1500]
    nb = np.zeros(0, np.int64)
    if NEAR:   # every tree top within 60 m of a house that does not stand alone (the lone ones are in the list already)
        nearb = cv2.dilate(bld, np.ones((121, 121), np.uint8)); nb = np.nonzero((nearb[jj, ii] > 0) & ~alone & (F[jj, ii] >= 3))[0]; nb = np.random.default_rng(5).permutation(nb)[:60000]; st = st[:300]
    ta = np.r_[a, ii[st], ii[nb]].astype(np.int64); tb = np.r_[b, jj[st], jj[nb]].astype(np.int64); th = F[tb, ta].astype(np.float32); core = np.clip(np.round(1 + .07 * th), 2, 3).astype(np.int64); tr = np.r_[R.astype(np.int64), core[len(a):]]; nt = len(ta)
    u16 = lambda v_: np.clip(np.round(v_), 0, 65535).astype(np.uint16); okp = (bld.ravel()[p1] == 0) & (c != 17) & (h < 48) & (h > -1)
    def figs(rad):
        L = np.zeros((N, N), np.int32)
        for k_ in np.argsort(th): cv2.circle(L, (int(ta[k_]), int(tb[k_])), int(rad[k_]), int(k_ + 1), -1)
        Lr = L.ravel(); cn = np.bincount(Lr, minlength=nt + 1)[1:]; cs = np.bincount(Lr, weights=F.ravel().astype(np.float64), minlength=nt + 1)[1:]; hi_ = np.bincount(Lr[(F.ravel() >= .8 * np.r_[1e9, th][Lr])], minlength=nt + 1)[1:]
        lid = Lr[p1]; inb = (lid > 0) & okp; lid = lid[inb]; hh = h[inb]; rel = np.clip(hh / np.maximum(th[lid - 1], 1), 0, 1.2); fr = rn[inb] == 1; can = hh >= 2; fc_ = fr & can
        Bc = lambda m, wt=None: np.bincount(lid[m], weights=None if wt is None else wt[m].astype(np.float64), minlength=nt + 1)[1:]
        nfi = Bc(fr); nfc = Bc(fc_); nfu = Bc(fr & (rel >= .5)); nft = Bc(fr & (rel >= .75)); nal = np.bincount(lid, minlength=nt + 1)[1:]; ngr = Bc(g[inb]); nsi = Bc(fc_ & (nr[inb] == 1))
        d_ = np.maximum(nfc, 1); mi = Bc(fc_, itf[inb]) / d_; mrm = Bc(fc_, refm[inb]) / d_; mr25 = Bc(fc_, ref25[inb]) / d_; nca = np.maximum(Bc(can), 1); mrel = Bc(can, rel) / nca; srel = np.sqrt(np.maximum(Bc(can, rel * rel) / nca - mrel * mrel, 0))
        return np.c_[u16(th * 4), u16(rad), u16(cover[tb, ta] * 100), u16(nfi), u16(nfc), u16(nfu), u16(nft), u16(nal), u16(ngr), u16(nsi), u16(mi), u16(mrm), u16(mr25), u16(mrel * 1000), u16(srel * 1000), u16(cs / np.maximum(cn, 1) / np.maximum(th, 1) * 1000), u16(hi_ / np.maximum(cn, 1) * 1000)]
    # tf: over the whole crown (lone trees: out to where the crown ends); tc: over the middle of the crown only (2-3 m), the same measure for lone trees and stand trees
    tc = figs(np.minimum(tr, core)); tf = tc if NEAR else figs(tr)
    tx = np.c_[x0 + ta, y0 + tb].astype(np.int32)
    return dict(cov4=cov4, top4=top4, solo=solo, tx=tx, tf=tf, tc=tc, ns=np.int64(len(a)), nb=np.int64(len(nb)), npts=np.int64(len(x)), ntops=np.int64(len(ii)), **f12)

def roofs(GEO, ix, x0, y0):
    b = np.zeros((N, N), np.uint8)
    for a in range(int(x0 // 500), int((x0 + N) // 500) + 1):
        for c in range(int(y0 // 500), int((y0 + N) // 500) + 1):
            for k in ix.get((a, c), []):
                for r in ([GEO[k]] if isinstance(GEO[k], np.ndarray) else [np.array([(g[0] + i * g[4] * g[2] - j * g[5] * g[3], g[1] + i * g[4] * g[3] + j * g[5] * g[2]) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]) for g in GEO[k]]): cv2.fillPoly(b, [np.round(r - (x0, y0)).astype(np.int32)], 1)
    return cv2.dilate(b, np.ones((3, 3), np.uint8))

def selftest():
    rng = np.random.default_rng(1); n = 4000000; x = rng.random(n) * N; y = rng.random(n) * N; z = np.full(n, 50., np.float32) + (x * .01).astype(np.float32); c = np.full(n, 2, np.uint8); rn = np.ones(n, np.uint8); nr = np.ones(n, np.uint8); it = np.full(n, 900, np.uint16); ps = (x > 1250).astype(np.int32)
    T = [(600 + 9 * (k % 60), 600 + 9 * (k // 60), 8 + (k % 7) * 3) for k in range(1800)] + [(2000, 2000, 18), (2100, 400, 22)]
    for tx, ty, th in T:
        m = rng.random(400); a = rng.random(400) * 6.283; r = (1 - m) * (1.2 + th * .09); px = tx + r * np.cos(a); py = ty + r * np.sin(a); pz = 50 + px * .01 + th * (.35 + .65 * m)
        x = np.r_[x, px]; y = np.r_[y, py]; z = np.r_[z, pz.astype(np.float32)]; c = np.r_[c, np.full(400, 1, np.uint8)]; rn = np.r_[rn, np.ones(400, np.uint8)]; nr = np.r_[nr, np.where(rng.random(400) < .4, 2, 1).astype(np.uint8)]; it = np.r_[it, np.full(400, 1500 + 300 * (tx > 1250), np.uint16)]; ps = np.r_[ps, np.full(400, int(tx > 1250), np.int32)]
    t0 = time.time(); o = process(x, y, z, c, rn, nr, it, ps, 0, 0, np.zeros((N, N), np.uint8)); print('trees with figures', o['tf'].shape, 'lone', int(o['ns']), 'first lone', o['tf'][:2].tolist(), 'middle of the crown', o['tc'][:2].tolist(), 'strength by line', np.unique(o['inorm'][o['inorm'] > 0])[:6].tolist()); print('selftest', round(time.time() - t0, 1), 's tops', int(o['ntops']), 'of', len(T), 'solo', len(o['solo']), o['solo'][:3].tolist(), 'cover', round(float(o['cov4'].mean() / 16), 4), 'max top', o['top4'].max() / 4, 'multi', o['multi'].max(), 'inten', o['inten'].max())

def main():
    if os.environ.get('SELFTEST'): return selftest()
    sh, of = int(os.environ.get('SHARD', 0)), int(os.environ.get('SHARDS', 1)); u, p = os.environ.get('LANTMATERIET_USERNAME'), os.environ.get('LANTMATERIET_PASSWORD')
    if not u or not p: raise SystemExit('the Lantmäteriet login is missing')
    H.AUTH = (u, p); GEO, C = H.load(H.HERE + '/outlines.npz'); F = json.load(open(H.HERE + '/files.json')) + (json.load(open(H.HERE + '/forest_files.json')) if os.path.exists(H.HERE + '/forest_files.json') else []); W = json.load(open(H.HERE + '/forest.json')); t0 = time.time(); LIM = float(os.environ.get('MINUTES', 320)) * 60; tiles = {}
    for i, (url, x0, y0, size, year) in enumerate(F): tiles.setdefault((x0, y0), []).append((year, i))
    ix = {}
    for k, (a, b, c, d) in enumerate(C):
        for i in range(int((a - 2) // 500), int((c + 2) // 500) + 1):
            for j in range(int((b - 2) // 500), int((d + 2) // 500) + 1): ix.setdefault((i, j), []).append(k)
    global NEAR; NEAR = bool(W.get('near')); keys = sorted(tiles)
    if W.get('test'): x0, y0, x1, y1 = W['test']; keys = [k for k in keys if x0 <= k[0] < x1 and y0 <= k[1] < y1]
    done = set(tuple(k) for k in W.get('done', [])); keys = [k for k in keys if k not in done and (len(tiles[k]) > 1 or not W.get('only_multi'))][sh::of]; out = {}; n = 0
    for a, t in enumerate(keys):
        if time.time() - t0 > LIM: print('out of time, stopping at', a, 'of', len(keys), flush=True); break
        urls = [F[i][0] for y, i in sorted(tiles[t], reverse=True)]
        if NEAR and not roofs(GEO, ix, t[0], t[1]).any(): continue
        try:
            P, have = read_square(urls, t[0], t[1])
            if P is None: continue
            o = process(*P, t[0], t[1], roofs(GEO, ix, t[0], t[1])); del P
            if o is not None: o['have'] = have.astype(np.uint8)
        except (RuntimeError, AssertionError, ValueError, MemoryError) as e: print('skipped a file:', type(e).__name__, str(e)[:80], flush=True); continue
        if o is None: continue
        for k, v in o.items():
            if not W.get('trees_only') or k in (('tx', 'tc', 'ns', 'nb') if NEAR else ('solo', 'tx', 'tf', 'tc', 'ns', 'inorm', 'nf', 'have')): out[f'{t[0]}_{t[1]}_{k}'] = v
        n += 1; print(f'{a+1}/{len(keys)} {t} points {int(o["npts"])/1e6:.1f} M tops {int(o["ntops"])} alone {len(o["solo"])} cover {o["cov4"].mean()/16:.2f} read {H.net["bytes"]/1e9:.2f} GB in {time.time()-t0:.0f}s', flush=True)
        if n % 12 == 0: np.savez_compressed(f'heights-forest{sh}.npz', **out)
    np.savez_compressed(f'heights-forest{sh}.npz', **out); print('squares', n, H.net)
if __name__ == '__main__': main()
