"""Ground heights in 1 m cells for a few small places in the game KUST 891 (cliffs, a ravine, bridge heads), read from Lantmäteriet's ground model (Markhöjdmodell).

Reads only the wanted windows over authenticated range requests and writes the heights. The login goes only to dl1.lantmateriet.se and is never printed.
Source: Markhöjdmodell Nedladdning, © Lantmäteriet, processed, CC BY 4.0.
"""
import os, json, time, numpy as np, requests, rasterio, pyproj
from rasterio.windows import from_bounds
HERE = os.path.dirname(os.path.abspath(__file__)); L = json.load(open(f'{HERE}/detail.json')); u, p = os.environ['LANTMATERIET_USERNAME'], os.environ['LANTMATERIET_PASSWORD']; T = pyproj.Transformer.from_crs(3006, 4326, always_xy=True); out = {}
with rasterio.Env(GDAL_HTTP_AUTH='BASIC', GDAL_HTTP_USERPWD=f'{u}:{p}', GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MAX_RETRY='5', GDAL_HTTP_RETRY_DELAY='3', CPL_CURL_VERBOSE='NO'):
    for name, e0, n0, e1, n1 in L:
        lo, la = T.transform([e0, e1, e0, e1], [n0, n0, n1, n1]); r = requests.get('https://api.lantmateriet.se/stac-hojd/v1/search', params=dict(collections='dtm-cog', bbox=','.join('%.5f' % v for v in (min(lo), min(la), max(lo), max(la))), limit=50), timeout=60); r.raise_for_status(); A = np.zeros((n1 - n0, e1 - e0), np.uint16)
        for f in r.json()['features']:
            h = f['assets']['data']['href']
            if f.get('collection') != 'dtm-cog' or not h.startswith('https://dl1.lantmateriet.se/hojd/'): continue
            for t in range(3):
                try:
                    with rasterio.open('/vsicurl/' + h) as d:
                        b = d.bounds; x0, y0, x1, y1 = max(e0, b.left), max(n0, b.bottom), min(e1, b.right), min(n1, b.top)
                        if x1 <= x0 or y1 <= y0: break
                        a = d.read(1, window=from_bounds(x0, y0, x1, y1, d.transform), out_shape=(int(y1 - y0), int(x1 - x0)), masked=True).filled(np.nan).astype(np.float64); a[(a < -40) | (a > 2000)] = np.nan; v = np.where(np.isfinite(a), np.round((a + 50) * 50), 0).astype(np.uint16); q = A[int(n1 - y1):int(n1 - y0), int(x0 - e0):int(x1 - e0)]; q[:] = np.where(v > 0, v, q); print(name, f['id'], d.res, a.shape, flush=True); break
                except Exception as e: print('retry', name, type(e).__name__, flush=True); time.sleep(5 * (t + 1))
        out[name] = np.diff(A, axis=1, prepend=np.uint16(0)).astype(np.uint16); out[name + '|b'] = np.array([e0, n0, e1, n1]); print(name, A.shape, 'filled', round(float((A > 0).mean()), 3), 'm', round(float(A[A > 0].min()) / 50 - 50, 1) if A.any() else None, round(float(A.max()) / 50 - 50, 1), flush=True)
np.savez_compressed('heights-detail.npz', **out); print(round(os.path.getsize('heights-detail.npz') / 1e6, 1), 'MB')
