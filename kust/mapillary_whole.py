"""Fetch the openly licensed Mapillary photos listed in whole.json (CC BY-SA 4.0), with photographer and camera pose."""
import os, json, time, zipfile, requests
from concurrent.futures import ThreadPoolExecutor
TOK = (os.environ.get('MAPILLARY_TOKEN') or '').strip()
if not TOK: raise SystemExit('the secret MAPILLARY_TOKEN is missing')
here = os.path.dirname(os.path.abspath(__file__)); ids = json.load(open(os.path.join(here, 'whole.json')))
F = 'id,captured_at,creator,camera_type,camera_parameters,width,height,is_pano,computed_rotation,computed_geometry,geometry,computed_compass_angle,compass_angle,computed_altitude,altitude,sequence,thumb_2048_url'
def get(u, auth):
    for t in range(5):
        try:
            r = requests.get(u, headers={'Authorization': 'OAuth ' + TOK} if auth else {}, timeout=60)
            if r.status_code == 200: return r
        except requests.RequestException: pass
        time.sleep(1.5 * 2 ** t)
def one(i):
    r = get(f'https://graph.mapillary.com/{i}?fields={F}', True)
    if r is None: return i, None, None
    m = r.json(); u = m.pop('thumb_2048_url', None); p = get(u, False) if u else None
    return i, m, p.content if p is not None else None
n = 0; I = {}
with ThreadPoolExecutor(8) as ex, zipfile.ZipFile('mapillary-whole.zip', 'w', zipfile.ZIP_STORED) as z:
    for i, m, b in ex.map(one, ids):
        if b is None: continue
        z.writestr(f'{int(i)}.jpg', b); I[i] = m; n += 1
    z.writestr('index.json', json.dumps(I))
print('fetched photos', n, 'of', len(ids), os.path.getsize('mapillary-whole.zip') // 2 ** 20, 'MB')
