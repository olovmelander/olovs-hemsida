"""What the ground is made of in villages and towns, for the game KUST 891: lawn, meadow, trees, soil, gravel, asphalt, bright paving, rock, water, in 2 m cells.

Reads small overviews of Lantmäteriet's orthophotos (red, green, blue, near infrared) and writes one class number for each cell. No picture is stored or uploaded,
and the login goes only to dl1.lantmateriet.se and is never printed.
Source: Ortofoto Nedladdning, © Lantmäteriet, processed, CC BY 4.0.
"""
import os, json, time, numpy as np, rasterio, cv2
from rasterio.vrt import WarpedVRT; from rasterio.enums import Resampling; from rasterio.transform import from_origin
from concurrent.futures import ProcessPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__)); T0 = time.time(); J = json.load(open(f'{HERE}/groundkind.json')); P = J['proj']; sh, n = int(os.environ.get('SHARD', 0)), int(os.environ.get('SHARDS', 1)); u, p = os.environ['LANTMATERIET_USERNAME'], os.environ['LANTMATERIET_PASSWORD']
ENV = dict(GDAL_HTTP_AUTH='BASIC', GDAL_HTTP_USERPWD=f'{u}:{p}', GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MAX_RETRY='5', GDAL_HTTP_RETRY_DELAY='3', GDAL_CACHEMAX=400, VSI_CACHE='TRUE', GDAL_HTTP_MERGE_CONSECUTIVE_RANGES='YES')
M = 32; N = 512 + 2 * M
def tile(t):
    x, z, hrefs = t; err = ''
    for go in range(3):
        try:
            A = np.zeros((4, N, N), np.float32); ok = np.zeros((N, N), bool)
            with rasterio.Env(**ENV):
                for h in hrefs:
                    with rasterio.open('/vsicurl/' + h) as d, WarpedVRT(d, crs=P, transform=from_origin(x * 1024 - 2 * M, -(z * 1024 - 2 * M), 2, 2), width=N, height=N, resampling=Resampling.average, nodata=0) as v:
                        a = v.read(list(range(1, min(4, d.count) + 1))).astype(np.float32); a = a / 256 if d.dtypes[0] == 'uint16' else a
                        if a.shape[0] == 3: a = np.concatenate([a, a[1:2] * 0])
                        m = (a[:3].sum(0) > 0) & ~ok; A[:, m] = a[:, m]; ok |= m
            r, g, b, i = A; ir = i.max() > 0; s = r + g + b + 1; nd = (i - r) / (i + r + 1) if ir else (2 * g - r - b) / s; br = (r + g + b) / 3; ex = 2 * g - r - b; warm = r - b
            tex = np.sqrt(np.maximum(cv2.blur(br * br, (3, 3)) - cv2.blur(br, (3, 3)) ** 2, 0)); q = np.zeros((N, N), np.uint8); veg = nd > (.18 if ir else .035); dark = br < np.percentile(br[ok], 50) * .72 if ok.any() else br < 60
            # plants: 1 conifer wood, 2 leaf trees and bushes, 3 lawn, 4 meadow or dry grass
            q[veg & dark] = 1; q[veg & ~dark] = 3; q[veg & ~dark & (tex > 9)] = 2; q[veg & ~dark & (warm > 22) & (ex < 26)] = 4
            # no plants: 5 soil, 6 gravel or sand, 7 asphalt, 8 light paving, 9 very bright, 10 water or deep shadow
            nv = ~veg & ok; q[nv] = 7; q[nv & (br > 128)] = 8; q[nv & (br > 190)] = 9; q[nv & (warm > 16)] = 6; q[nv & (warm > 26) & (br < 105)] = 5; q[nv & (br < 34)] = 10
            f = q.copy()   # single odd cells go with their neighbours
            c = np.stack([cv2.blur((q == k).astype(np.float32), (3, 3)) + (q == k) * .12 for k in range(11)]); f = np.where(ok, c.argmax(0), 0).astype(np.uint8)
            st = [float(v) for v in (np.median(r[ok]), np.median(g[ok]), np.median(b[ok]), np.median(i[ok]))] if ok.any() else [0] * 4; return x, z, f[M:-M, M:-M], st
        except Exception as e: err = type(e).__name__; time.sleep(4 * (go + 1))
    print('failed', x, z, err, flush=True); return x, z, None, None
if __name__ == '__main__':
    L = J['tiles'][sh::n]; print(len(L), 'tiles', flush=True); K, Q, S = [], [], []
    with ProcessPoolExecutor(4) as ex:
        for c, (x, z, f, st) in enumerate(ex.map(tile, L)):
            if f is not None: K.append((x, z)); Q.append(f); S.append(st)
            if c % 50 == 49: print(c + 1, len(K), round(time.time() - T0), flush=True)
    np.savez_compressed(f'heights-ground-{sh}.npz', k=np.array(K, np.int32), q=np.array(Q, np.uint8), s=np.array(S, np.float32)); print('done', len(K), round(os.path.getsize(f'heights-ground-{sh}.npz') / 1e6, 1), 'MB', round(time.time() - T0), 's', 'share of each kind', np.bincount(np.concatenate([q.ravel()[::17] for q in Q]), minlength=11).tolist() if Q else '')
