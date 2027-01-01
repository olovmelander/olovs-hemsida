"""What the ground is made of in villages and towns, for the game KUST 891: how green, how warm, how bright and how rough, in a few coarse steps and cells of 1 m (from that the game paints lawn, gravel and asphalt itself).

Reads small overviews of Lantmäteriet's orthophotos (red, green, blue, near infrared) and writes one small class number for each cell. No picture is stored or uploaded,
and the login goes only to dl1.lantmateriet.se and is never printed.
Source: Ortofoto Nedladdning, © Lantmäteriet, processed, CC BY 4.0.
"""
import os, json, time, numpy as np, rasterio, cv2
from rasterio.vrt import WarpedVRT; from rasterio.enums import Resampling; from rasterio.transform import from_origin
from concurrent.futures import ProcessPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__)); T0 = time.time(); J = json.load(open(f'{HERE}/groundkind.json')); P = J['proj']; sh, n = int(os.environ.get('SHARD', 0)), int(os.environ.get('SHARDS', 1)); u, p = os.environ['LANTMATERIET_USERNAME'], os.environ['LANTMATERIET_PASSWORD']
ENV = dict(GDAL_HTTP_AUTH='BASIC', GDAL_HTTP_USERPWD=f'{u}:{p}', GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MAX_RETRY='5', GDAL_HTTP_RETRY_DELAY='3', GDAL_CACHEMAX=400, VSI_CACHE='TRUE', GDAL_HTTP_MERGE_CONSECUTIVE_RANGES='YES')
M = 16; N = 1024 + 2 * M
def tile(t):
    x, z, hrefs = t; err = ''
    for go in range(3):
        try:
            A = np.zeros((4, N, N), np.float32); ok = np.zeros((N, N), bool)
            with rasterio.Env(**ENV):
                for h in hrefs:
                    with rasterio.open('/vsicurl/' + h) as d, WarpedVRT(d, crs=P, transform=from_origin(x * 1024 - M, -(z * 1024 - M), 1, 1), width=N, height=N, resampling=Resampling.average, nodata=0) as v:
                        a = v.read(list(range(1, min(4, d.count) + 1))).astype(np.float32); a = a / 256 if d.dtypes[0] == 'uint16' else a
                        if a.shape[0] == 3: a = np.concatenate([a, a[1:2] * 0])
                        m = (a[:3].sum(0) > 0) & ~ok; A[:, m] = a[:, m]; ok |= m
            r, g, b, i = A; ir = i.max() > 0; t_ = r + g + b + 1; nd = (i - r) / (i + r + 1) if ir else (2 * g - r - b) / t_ * 2; br = (r + g + b) / 3; warm = (r - b) / t_; tex = np.sqrt(np.maximum(cv2.blur(br * br, (3, 3)) - cv2.blur(br, (3, 3)) ** 2, 0))
            # a few coarse steps a cell, one byte: how green (0-5), how warm (0-3), how bright (0-3), how rough (0-1); 7 = no photo
            q = np.digitize(nd, [.04, .11, .19, .29, .41]).astype(np.uint8) | np.digitize(warm, [.02, .055, .095]).astype(np.uint8) << 3 | np.digitize(br, [62, 105, 155]).astype(np.uint8) << 5 | (tex > 11).astype(np.uint8) << 7; q = np.where(ok, q, 7).astype(np.uint8)
            st = [float(v) for v in (np.median(r[ok]), np.median(g[ok]), np.median(b[ok]), np.median(i[ok]))] if ok.any() else [0] * 4; return x, z, q[M:-M, M:-M], st
        except Exception as e: err = type(e).__name__; time.sleep(4 * (go + 1))
    print('failed', x, z, err, flush=True); return x, z, None, None
if __name__ == '__main__':
    L = J['tiles'][sh::n]; print(len(L), 'tiles', flush=True); K, Q, S = [], [], []
    with ProcessPoolExecutor(4) as ex:
        for c, (x, z, f, st) in enumerate(ex.map(tile, L)):
            if f is not None: K.append((x, z)); Q.append(f); S.append(st)
            if c % 50 == 49: print(c + 1, len(K), round(time.time() - T0), flush=True)
    np.savez_compressed(f'heights-ground-{sh}.npz', k=np.array(K, np.int32), q=np.array(Q, np.uint8), s=np.array(S, np.float32)); print('done', len(K), round(os.path.getsize(f'heights-ground-{sh}.npz') / 1e6, 1), 'MB', round(time.time() - T0), 's', 'green steps', np.bincount(np.concatenate([q.ravel()[::17] & 7 for q in Q]), minlength=8).tolist() if Q else '')
