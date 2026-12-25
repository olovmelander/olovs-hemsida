"""Ground heights for the game KUST 891, read from Lantmäteriet's ground model (Markhöjdmodell).

Reads only the 8 m overview of each 10 km square over authenticated range requests and writes the heights.
The login goes only to dl1.lantmateriet.se and is never printed.

Source: Markhöjdmodell Nedladdning, © Lantmäteriet, processed, CC BY 4.0.
"""
import os, sys, json, time, numpy as np, requests, rasterio
from rasterio.enums import Resampling
HERE = os.path.dirname(os.path.abspath(__file__)); T0 = time.time()
sh, n = int(os.environ.get('SHARD', 0)), int(os.environ.get('SHARDS', 1)); area = json.load(open(f'{HERE}/terrain.json'))
todo = {}
for bb in area['boxes']:
    url = 'https://api.lantmateriet.se/stac-hojd/v1/search'; q = dict(collections='dtm-cog', bbox=','.join(map(str, bb)), limit=100)
    while url:
        r = requests.get(url, params=q, timeout=60); r.raise_for_status(); d = r.json(); q = None
        for f in d['features']:
            h = f['assets']['data']['href']
            if f.get('collection') == 'dtm-cog' and h.startswith('https://dl1.lantmateriet.se/hojd/'): todo[h] = f['id']
        url = next((l['href'] for l in d.get('links', []) if l.get('rel') == 'next' and l.get('method', 'GET') == 'GET'), None)
        if url and not url.startswith('https://api.lantmateriet.se/'): url = None
todo = sorted(todo.items()); print(len(todo), 'squares', flush=True); out = {}; u, p = os.environ['LANTMATERIET_USERNAME'], os.environ['LANTMATERIET_PASSWORD']
with rasterio.Env(GDAL_HTTP_AUTH='BASIC', GDAL_HTTP_USERPWD=f'{u}:{p}', GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MAX_RETRY='5', GDAL_HTTP_RETRY_DELAY='3', CPL_CURL_VERBOSE='NO'):
    for k, (h, i) in enumerate(todo):
        if k % n != sh: continue
        for t in range(3):
            try:
                with rasterio.open('/vsicurl/' + h) as d:
                    w, g = d.width // 8, d.height // 8; a = d.read(1, out_shape=(g, w), resampling=Resampling.average, masked=True).filled(np.nan).astype(np.float64); b = d.bounds; a[(a < -40) | (a > 2000)] = np.nan
                    v = np.where(np.isfinite(a), np.round((a + 50) * 20), 0).astype(np.uint16)
                    out[i] = np.diff(v, axis=1, prepend=np.uint16(0)).astype(np.uint16); out[i + '|b'] = np.array([b.left, b.bottom, b.right, b.top]); print(i, d.width, d.height, d.overviews(1), round(float(np.nanmin(a)), 1) if np.isfinite(a).any() else None, round(float(np.nanmax(a)), 1) if np.isfinite(a).any() else None, round(time.time() - T0), flush=True); break
            except Exception as e: print('retry', i, type(e).__name__, flush=True); time.sleep(5 * (t + 1))
np.savez_compressed(f'heights-terrain-{sh}.npz', **out); print('done', len(out) // 2, round(os.path.getsize(f'heights-terrain-{sh}.npz') / 1e6), 'MB')
