"""Fetch the horizon band of the openly licensed 360-degree Mapillary photos listed in pano.json (CC BY-SA 4.0), with photographer and camera pose."""
import os, json, time, zipfile, requests, numpy as np, cv2
from concurrent.futures import ThreadPoolExecutor
TOK = (os.environ.get('MAPILLARY_TOKEN') or '').strip()
if not TOK: raise SystemExit('the secret MAPILLARY_TOKEN is missing')
S, N = int(os.environ.get('SHARD', 0)), int(os.environ.get('SHARDS', 1))
here = os.path.dirname(os.path.abspath(__file__)); ids = json.load(open(os.path.join(here, 'pano.json')))[S::N]
F = 'id,captured_at,creator,camera_type,width,height,is_pano,computed_rotation,computed_geometry,geometry,computed_compass_angle,compass_angle,thumb_2048_url,thumb_original_url'
W, Y0, Y1 = 4608, .30, .62
def get(u, auth):
    for t in range(5):
        try:
            r = requests.get(u, headers={'Authorization': 'OAuth ' + TOK} if auth else {}, timeout=90)
            if r.status_code == 200: return r
        except requests.RequestException: pass
        time.sleep(1.5 * 2 ** t)
def one(i):
    r = get(f'https://graph.mapillary.com/{int(i)}?fields={F}', True)
    if r is None: return i, None, None
    m = r.json(); a, b = m.pop('thumb_original_url', None), m.pop('thumb_2048_url', None); im = None
    for u in (a, b):
        p = get(u, False) if u else None; im = cv2.imdecode(np.frombuffer(p.content, np.uint8), cv2.IMREAD_COLOR) if p is not None else None
        if im is not None: break
    if im is None: return i, None, None
    m['full'] = im.shape[1]; w = min(W, im.shape[1]); im = cv2.resize(im, (w, w // 2), interpolation=cv2.INTER_AREA); im = im[int(w / 2 * Y0):int(w / 2 * Y1)]; m['band'] = [w, Y0, Y1]
    return i, m, cv2.imencode('.jpg', im, [cv2.IMWRITE_JPEG_QUALITY, 86])[1].tobytes()
n = 0; I = {}
with ThreadPoolExecutor(4) as ex, zipfile.ZipFile(f'mapillary-pano{S}.zip', 'w', zipfile.ZIP_STORED) as z:
    for i, m, b in ex.map(one, ids):
        if b is None: continue
        z.writestr(f'{int(i)}.jpg', b); I[i] = m; n += 1
    z.writestr(f'index{S}.json', json.dumps(I))
print('fetched photos', n, 'of', len(ids), os.path.getsize(f'mapillary-pano{S}.zip') // 2 ** 20, 'MB')
