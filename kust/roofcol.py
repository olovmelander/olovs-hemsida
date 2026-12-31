"""Roof colours for the game KUST 891, measured in Lantmäteriet's orthophotos.

For each side of a house this writes a few finished numbers: the colour (red, green, blue, near infrared; lower quartile, median, upper quartile) of the strip of roof inside
that side and of the ground outside it. No picture is stored or uploaded, and the login goes only to dl1.lantmateriet.se and is never printed.

Source: Ortofoto Nedladdning, © Lantmäteriet, processed, CC BY 4.0.
"""
import os, json, time, math, numpy as np, rasterio, cv2
from rasterio.windows import Window
from concurrent.futures import ProcessPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__)); T0 = time.time(); LIM = float(os.environ.get('MINUTES', 300)) * 60
D = np.load(f'{HERE}/ortho.npz'); K, Q = D['k'], D['q'].astype(np.float64); I = json.load(open(f'{HERE}/ortho.json')); sh, n = int(os.environ.get('SHARD', 0)), int(os.environ.get('SHARDS', 1)); C = Q.mean(1); HW = np.hypot(*(Q - C[:, None]).transpose(2, 0, 1)).max(1) + 5.2; u, p = os.environ['LANTMATERIET_USERNAME'], os.environ['LANTMATERIET_PASSWORD']
ENV = dict(GDAL_HTTP_AUTH='BASIC', GDAL_HTTP_USERPWD=f'{u}:{p}', GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MAX_RETRY='5', GDAL_HTTP_RETRY_DELAY='3', GDAL_CACHEMAX=700, VSI_CACHE='TRUE', VSI_CACHE_SIZE=200000000, GDAL_HTTP_MERGE_CONSECUTIVE_RANGES='YES')
def tile(a):
    name, href, ids = a; err = ''
    if time.time() - T0 > LIM: return name, None
    for t in range(3):
        out = []
        try:
            with rasterio.Env(**ENV):
                with rasterio.open('/vsicurl/' + href) as d:
                    g = d.transform; nb = min(4, d.count); r = abs(g.a)
                    for i in sorted(ids, key=lambda i: (int((g.f - C[i, 1]) / r // d.block_shapes[0][0]), C[i, 0])):
                        x0, y0 = int((C[i, 0] - HW[i] - g.c) / r), int((g.f - C[i, 1] - HW[i]) / r); w = int(2 * HW[i] / r) + 2; X0, Y0, X1, Y1 = max(0, x0), max(0, y0), min(d.width, x0 + w), min(d.height, y0 + w)
                        if X1 - X0 < 4 or Y1 - Y0 < 4: continue
                        im = d.read(list(range(1, nb + 1)), window=Window(X0, Y0, X1 - X0, Y1 - Y0)).transpose(1, 2, 0)
                        if im.dtype != np.uint8: im = np.clip(im / 256, 0, 255).astype(np.uint8)
                        im = np.ascontiguousarray(im); q = Q[i]; S = []
                        for j in range(4):
                            a_, b_ = q[j], q[(j + 1) % 4]; e = b_ - a_; l = math.hypot(*e) + 1e-6; m = np.array([e[1], -e[0]]) / l
                            if m @ ((a_ + b_) / 2 - C[i]) < 0: m = -m
                            S.append((a_, b_, m, l))
                        row = []
                        for j, (a_, b_, m, l) in enumerate(S):
                            dp = S[(j + 1) % 4][3]; rr = []   # how deep the house is behind this side
                            for lo, hi in ((-max(.7, min(4.5, dp / 2 - .5)), -.45), (1.2, 4.6)):
                                o = np.arange(lo, hi + .01, .25); t_ = np.linspace(.12, .88, max(6, min(40, int(l / .4))))[:, None]; P = a_ + (b_ - a_) * t_; E = P[:, :1] + m[0] * o; N = P[:, 1:] + m[1] * o
                                v = cv2.remap(im, ((E - g.c) / r - X0 - .5).astype(np.float32), ((g.f - N) / r - Y0 - .5).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).reshape(-1, nb); rr.append(np.percentile(v, [25, 50, 75], axis=0).astype(np.uint8))
                            row.append(np.stack(rr))
                        o = np.stack(row); o = o if o.shape[-1] == 4 else np.concatenate([o, np.zeros(o.shape[:-1] + (4 - o.shape[-1],), np.uint8)], -1); out.append((i, o))
            return name, out
        except Exception as e: err = type(e).__name__; time.sleep(4 * (t + 1))
    print('failed', name, err, flush=True); return name, None
if __name__ == '__main__':
    J = []
    for t, (name, (href, b)) in enumerate(sorted(I.items())):
        if t % n != sh: continue
        ids = np.nonzero((C[:, 0] > b[0]) & (C[:, 0] <= b[2]) & (C[:, 1] > b[1]) & (C[:, 1] <= b[3]))[0]
        if len(ids): J.append((name, href, ids.tolist()))
    print(len(J), 'squares', sum(len(j[2]) for j in J), 'houses', flush=True); k, R, Y = [], [], []
    with ProcessPoolExecutor(4) as ex:
        for c, (name, o) in enumerate(ex.map(tile, J)):
            for i, r in o or []: k.append(K[i]); R.append(r); Y.append(int(name[:4]) if name[:4].isdigit() else 0)
            if c % 25 == 24: print(c + 1, len(k), round(time.time() - T0), flush=True); np.savez_compressed(f'heights-roofcol-{sh}.npz', k=np.array(k), R=np.array(R), y=np.array(Y))
    np.savez_compressed(f'heights-roofcol-{sh}.npz', k=np.array(k), R=np.array(R), y=np.array(Y)); print('done', len(k), round(time.time() - T0), 's')
