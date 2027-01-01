"""Colours next to the walls of buildings, for the game KUST 891, measured in Lantmäteriet's orthophotos (16 cm, 2020, 2022 and 2024): homes from Kramfors to Umeå.

An orthophoto leans away from the point it was taken from, so a strip of wall shows on one or two sides of a house. For every side of a
building this writes three numbers per colour band for each 16 cm step from the outline, taken along the whole side. No picture is stored
or uploaded, and the login goes only to dl1.lantmateriet.se and is never printed.

Source: Ortofoto Nedladdning, © Lantmäteriet, processed, CC BY 4.0.
"""
import os, json, time, math, collections, numpy as np, rasterio, cv2
from rasterio.windows import Window
from concurrent.futures import ProcessPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__)); T0 = time.time(); LIM = float(os.environ.get('MINUTES', 300)) * 60
D = np.load(f'{HERE}/walls24.npz'); K, Q = D['k'], D['q'].astype(np.float64); I = json.load(open(f'{HERE}/walls24.json')); sh, n = int(os.environ.get('SHARD', 0)), int(os.environ.get('SHARDS', 1))
OFF = np.arange(-15, 21) * .16; C = Q.mean(1); HW = np.hypot(*(Q - C[:, None]).transpose(2, 0, 1)).max(1) + 3.2; u, p = os.environ['LANTMATERIET_USERNAME'], os.environ['LANTMATERIET_PASSWORD']
ENV = dict(GDAL_HTTP_AUTH='BASIC', GDAL_HTTP_USERPWD=f'{u}:{p}', GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MAX_RETRY='5', GDAL_HTTP_RETRY_DELAY='3', GDAL_CACHEMAX=700, VSI_CACHE='TRUE', VSI_CACHE_SIZE=200000000, GDAL_HTTP_MERGE_CONSECUTIVE_RANGES='YES')
def tile(a):
    name, href, ids = a; out = []
    if time.time() - T0 > LIM: return name, None
    for t in range(3):
        try:
            with rasterio.Env(**ENV):
                with rasterio.open('/vsicurl/' + href) as d:
                    g = d.transform; nb = min(4, d.count); r = abs(g.a)
                    for i in sorted(ids, key=lambda i: (int((g.f - C[i, 1]) / r // d.block_shapes[0][0]), C[i, 0])):
                        x0, y0 = int((C[i, 0] - HW[i] - g.c) / r), int((g.f - C[i, 1] - HW[i]) / r); w = int(2 * HW[i] / r) + 2
                        if x0 < 0 or y0 < 0 or x0 + w > d.width or y0 + w > d.height: continue
                        im = d.read(list(range(1, nb + 1)), window=Window(x0, y0, w, w)).transpose(1, 2, 0); q = Q[i]; rows = []; S = []
                        if im.dtype != np.uint8: im = np.clip(im / 256, 0, 255).astype(np.uint8)
                        for j in range(4):
                            a_, b_ = q[j], q[(j + 1) % 4]; e = b_ - a_; l = math.hypot(*e) + 1e-6; m = np.array([e[1], -e[0]]) / l
                            if m @ ((a_ + b_) / 2 - C[i]) < 0: m = -m
                            S.append((math.atan2(m[1], m[0]), a_, b_, m, l))
                        S.sort(key=lambda s: s[0])
                        for az, a_, b_, m, l in S:
                            t_ = np.linspace(.10, .90, 28)[:, None]; P = a_ + (b_ - a_) * t_; E = P[:, :1] + m[0] * OFF; N = P[:, 1:] + m[1] * OFF
                            v = cv2.remap(im, ((E - g.c) / r - x0 - .5).astype(np.float32), ((g.f - N) / r - y0 - .5).astype(np.float32), cv2.INTER_LINEAR); v = v.reshape(28, len(OFF), -1); rows.append(np.percentile(v, [25, 50, 75], axis=0).astype(np.uint8))
                        out.append((i, np.stack(rows), np.array([s[0] for s in S], np.float32), np.array([s[4] for s in S], np.float32)))
            return name, out
        except Exception as e: err = type(e).__name__; time.sleep(4 * (t + 1))
    print('failed', name, err, flush=True); return name, None
if __name__ == '__main__':
    J = []
    for t, (name, (href, b)) in enumerate(sorted(I.items())):
        if t % n != sh: continue
        ids = np.nonzero((C[:, 0] > b[0]) & (C[:, 0] <= b[2]) & (C[:, 1] > b[1]) & (C[:, 1] <= b[3]))[0]
        if len(ids): J.append((name, href, ids.tolist()))
    print(len(J), 'squares', sum(len(j[2]) for j in J), 'houses', flush=True); k, P, A, L, Y = [], [], [], [], []
    with ProcessPoolExecutor(4) as ex:
        for c, (name, o) in enumerate(ex.map(tile, J)):
            for i, r, a, l in o or []:
                if r.shape[-1] < 4: r = np.concatenate([r, np.zeros(r.shape[:-1] + (4 - r.shape[-1],), np.uint8)], -1)
                k.append(K[i]); P.append(r); A.append(a); L.append(l); Y.append(name[-2:])
            if c % 25 == 24: print(c + 1, len(k), round(time.time() - T0), flush=True)
    np.savez_compressed(f'heights-walls-{sh}.npz', k=np.array(k), P=np.array(P), A=np.array(A), L=np.array(L), y=np.array(Y)); print('done', len(k), round(time.time() - T0), 's')
