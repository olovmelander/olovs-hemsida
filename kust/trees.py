"""Tree tops near buildings and ground heights at the ski jumps for the game KUST 891, from Lantmäteriet's laser data.

Only finished numbers leave the job: for each tree its place, height and crown width, and two small height grids.
No laser point is stored or uploaded, and the login is never printed.
Source: Laserdata Nedladdning, skog, © Lantmäteriet, processed, CC BY 4.0. Outlines: © OpenStreetMap contributors.
"""
import os, json, time, numpy as np, cv2
from concurrent.futures import ThreadPoolExecutor
import heights as H
W = json.load(open(H.HERE + '/trees.json'))
def raster(x, y, z, x0, y0, nx, ny, res, mode):
    i = ((x - x0) / res).astype(int); j = ((y - y0) / res).astype(int); m = (i >= 0) & (j >= 0) & (i < nx) & (j < ny); R = np.full(ny * nx, -1e9 if mode == 'max' else np.nan, np.float32); k = j[m] * nx + i[m]
    if mode == 'max': np.maximum.at(R, k, z[m]); return R.reshape(ny, nx)
    n = np.bincount(k, minlength=nx * ny); s = np.bincount(k, weights=z[m].astype(float), minlength=nx * ny); return np.where(n > 0, s / np.maximum(n, 1), np.nan).reshape(ny, nx).astype(np.float32), n.reshape(ny, nx)
def fill(G):
    """holes in the ground take the mean of what lies around, wider and wider"""
    m = np.isfinite(G); v = np.where(m, G, 0).astype(np.float32); out = G.copy()
    for s in (1.5, 4, 10, 30):
        a = cv2.GaussianBlur(v, (0, 0), s); w = cv2.GaussianBlur(m.astype(np.float32), (0, 0), s); q = ~np.isfinite(out) & (w > .02); out[q] = a[q] / w[q]
    return np.where(np.isfinite(out), out, np.nanmedian(G) if m.any() else 0)
def one(f, box, mask, bld):
    """trees inside a 500 m square: box = x0,y0; mask = 10 m cells wanted; bld = 1 m picture of the houses"""
    x0, y0 = box; n = 540; X0, Y0 = x0 - 20, y0 - 20
    hit = lambda a, b, c, d: a < X0 + n and c > X0 and b < Y0 + n and d > Y0
    P = [f.read(r) for r in f.runs(f.near(hit))]
    if not P: return None
    x, y, z, c, last, multi = [np.concatenate(a) for a in zip(*P)]; k = (x >= X0) & (x < X0 + n) & (y >= Y0) & (y < Y0 + n) & (c != 7) & (c != 18); x, y, z, c, multi = x[k], y[k], z[k], c[k], multi[k]
    if len(x) < 2000: return None
    g = np.isin(c, (2, 9)); G = fill(raster(x[g], y[g], z[g], X0, Y0, n // 2, n // 2, 2, 'mean')[0]); G = cv2.resize(G, (n, n), interpolation=cv2.INTER_LINEAR)
    i, j = np.minimum(((x - X0)).astype(int), n - 1), np.minimum(((y - Y0)).astype(int), n - 1); h = z - G[j, i]; v = ~g & (h > 1.8) & (h < 42) & (c != 17) & (bld[j, i] == 0)
    T = raster(x[v], y[v], h[v], X0, Y0, n, n, 1, 'max'); T[T < 0] = 0; cnt = np.bincount(j[v] * n + i[v], minlength=n * n).reshape(n, n).astype(np.float32); ml = np.bincount(j[v & multi] * n + i[v & multi], minlength=n * n).reshape(n, n).astype(np.float32)
    F = cv2.morphologyEx(T, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8)); S = cv2.GaussianBlur(F, (0, 0), .8); c5 = cv2.blur(cnt, (3, 3)) * 9; m5 = cv2.blur(ml, (3, 3)) * 9; pk = np.zeros_like(S, bool)
    for r, lo, hi in ((1, 0, 6), (2, 6, 16), (3, 16, 60)): D = cv2.dilate(S, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))); pk |= (S >= D) & (S > 1.2) & (F >= lo) & (F < hi)
    ok = pk & (F > 2.2) & (c5 >= 3) & (m5 >= 1); jj, ii = np.nonzero(ok); hh = cv2.dilate(T, np.ones((3, 3), np.uint8))[jj, ii]; A = cv2.blur((S > .5 * 1).astype(np.float32), (7, 7))[jj, ii]
    R = np.zeros(len(ii)); 
    for q, (a, b, t) in enumerate(zip(ii, jj, hh)): # crown: how far out the canopy keeps more than 45 % of the height
        r = 1
        while r < 6:
            s = S[max(0, b - r):b + r + 1, max(0, a - r):a + r + 1]; e = np.r_[s[0], s[-1], s[:, 0], s[:, -1]]
            if (e > .45 * t).mean() < .5: break
            r += 1
        R[q] = r
    ex, ny = X0 + ii + .5, Y0 + jj + .5; q = (ex >= x0) & (ex < x0 + 500) & (ny >= y0) & (ny < y0 + 500); q &= mask[np.clip(((ny - y0) // 10).astype(int), 0, 49), np.clip(((ex - x0) // 10).astype(int), 0, 49)] > 0
    return np.c_[ex[q], ny[q], hh[q], R[q], m5[jj, ii][q] / np.maximum(c5[jj, ii][q], 1)].astype(np.float64)
def main():
    sh, of = int(os.environ.get('SHARD', 0)), int(os.environ.get('SHARDS', 1)); u, p = os.environ.get('LANTMATERIET_USERNAME'), os.environ.get('LANTMATERIET_PASSWORD')
    if not u or not p: raise SystemExit('the Lantmäteriet login is missing')
    H.AUTH = (u, p); GEO, C = H.load(H.HERE + '/outlines.npz'); F = json.load(open(H.HERE + '/files.json')); t0 = time.time(); tiles = {}
    for i, (url, x0, y0, size, year) in enumerate(F): tiles.setdefault((x0, y0), []).append((year, i))
    # wanted 10 m cells: close to buildings, wider in the towns
    mid = (C[:, :2] + C[:, 2:]) / 2; big = ((C[:, 2] - C[:, 0]) * (C[:, 3] - C[:, 1]) > 45); want = {}
    for (a, b), g in zip(mid, big):
        if not g: continue
        r = W['near']
        for x0, y0, x1, y1, rr in W['town']:
            if x0 < a < x1 and y0 < b < y1: r = rr
        for i in range(int((a - r) // 10), int((a + r) // 10) + 1):
            for j in range(int((b - r) // 10), int((b + r) // 10) + 1): want.setdefault((i // 50, j // 50), np.zeros((50, 50), np.uint8))[j % 50, i % 50] = 1
    byf = {}
    for t in want: byf.setdefault((t[0] * 500 // 2500 * 2500, t[1] * 500 // 2500 * 2500), []).append(t)
    if W.get('test'): byf = {k: v for k, v in byf.items() if any(x0 < k[0] + 1250 < x1 and y0 < k[1] + 1250 < y1 for x0, y0, x1, y1 in [W['test']])}
    keys = sorted(byf, key=lambda t: (-len(byf[t]), t))[sh::of]; out = []; ix = {}
    for k, (a, b, c, d) in enumerate(C):
        for i in range(int((a - 25) // 500), int((c + 25) // 500) + 1):
            for j in range(int((b - 25) // 500), int((d + 25) // 500) + 1): ix.setdefault((i, j), []).append(k)
    if sh == 0:
        for q, (x0, y0, x1, y1) in enumerate(W['grid']):
            n = (x1 - x0, y1 - y0); P = []
            for (fx, fy), l in tiles.items():
                if fx < x1 and fx + 2500 > x0 and fy < y1 and fy + 2500 > y0:
                    f = H.Copc(F[max(l)[1]][0]); P += [f.read(r) for r in f.runs(f.near(lambda a, b, c, d: a < x1 and c > x0 and b < y1 and d > y0))]
            x, y, z, c, last, multi = [np.concatenate(a) for a in zip(*P)]; k = (x >= x0) & (x < x1) & (y >= y0) & (y < y1) & (c != 7) & (c != 18); x, y, z, c, last = x[k], y[k], z[k], c[k], last[k]; g = c == 2
            top = raster(x[~g], y[~g], z[~g], x0, y0, *n, 1, 'max'); top[top < -1e8] = np.nan; lo = -raster(x[~g & last], y[~g & last], -z[~g & last], x0, y0, *n, 1, 'max'); lo[lo > 1e8] = np.nan
            np.savez_compressed(f'heights-grid{q}.npz', box=np.array([x0, y0, x1, y1]), g=raster(x[g], y[g], z[g], x0, y0, *n, 1, 'mean')[0], top=top, low=lo, cls=np.bincount(c, minlength=20)); print('grid', q, n, 'classes', np.bincount(c).tolist(), flush=True)
    for a, t in enumerate(keys):
        l = tiles.get(t)
        if not l: continue
        try: f = H.Copc(F[max(l)[1]][0])
        except (RuntimeError, AssertionError) as e: print('skipped a file:', e, flush=True); continue
        def job(c):
            x0, y0 = c[0] * 500, c[1] * 500; b = np.zeros((540, 540), np.uint8)
            for k in ix.get(c, []):
                for r in ([GEO[k]] if isinstance(GEO[k], np.ndarray) else [np.array([(g[0] + i * g[4] * g[2] - j * g[5] * g[3], g[1] + i * g[4] * g[3] + j * g[5] * g[2]) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]) for g in GEO[k]]): cv2.fillPoly(b, [np.round(r - (x0 - 20, y0 - 20)).astype(np.int32)], 1)
            try: return one(f, (x0, y0), want[c], cv2.dilate(b, np.ones((3, 3), np.uint8)))
            except RuntimeError: return None
        with ThreadPoolExecutor(2) as ex: got = [g for g in ex.map(job, byf[t]) if g is not None]
        out += got; print(f'{a+1}/{len(keys)} {t} squares {len(byf[t])} trees {sum(map(len, got))} read {H.net["bytes"]/1e9:.2f} GB in {time.time()-t0:.0f}s', flush=True)
        if a % 30 == 29: np.savez_compressed(f'heights-trees{sh}.npz', t=np.round(np.concatenate(out) * 10).astype(np.int32))
    np.savez_compressed(f'heights-trees{sh}.npz', t=np.round(np.concatenate(out) * 10).astype(np.int32) if out else np.zeros((0, 5), np.int32)); print('trees', sum(map(len, out)), H.net)
if __name__ == '__main__': main()
