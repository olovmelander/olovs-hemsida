"""Fetch openly licensed Mapillary photos (CC BY-SA 4.0) of the landmarks in look.json; panoramas are turned towards the building."""
import os, json, time, math, zipfile, numpy as np, cv2, requests
from concurrent.futures import ThreadPoolExecutor
TOK = (os.environ.get('MAPILLARY_TOKEN') or '').strip()
if not TOK: raise SystemExit('the secret MAPILLARY_TOKEN is missing')
here = os.path.dirname(os.path.abspath(__file__)); P = json.load(open(os.path.join(here, 'look.json')))
def get(u, auth):
    for t in range(5):
        try:
            r = requests.get(u, headers={'Authorization': 'OAuth ' + TOK} if auth else {}, timeout=90)
            if r.status_code == 200: return r
        except requests.RequestException: pass
        time.sleep(1.5 * 2 ** t)
def one(q):
    i, p = q; r = get(f'https://graph.mapillary.com/{p["id"]}?fields=id,captured_at,creator,camera_type,camera_parameters,width,height,is_pano,computed_rotation,thumb_2048_url,thumb_original_url', True)
    if r is None: return i, None, None
    m = r.json(); pano = m.get('is_pano'); g = get(m['thumb_original_url'] if pano or p.get('o') else m['thumb_2048_url'], False)
    if g is None: return i, None, None
    im = cv2.imdecode(np.frombuffer(g.content, np.uint8), cv2.IMREAD_COLOR)
    if im is None: return i, None, None
    H, W = im.shape[:2]
    if pano:
        R = cv2.Rodrigues(np.array(m.get('computed_rotation') or [math.pi / 2, 0, 0], float))[0]; b = math.radians(p['b']); fov = min(1.75, max(.75, 2 * math.atan2(p['w'] * .62, p['d']), 2 * math.atan2(p['h'] * 1.0, p['d']))); el = math.atan2(p['h'] * .45, p['d']); fw = np.array([math.sin(b) * math.cos(el), math.cos(b) * math.cos(el), math.sin(el)]); rt = np.array([math.cos(b), -math.sin(b), 0.]); up = np.cross(rt, fw); n, h = 1500, 1050; f = n / 2 / math.tan(fov / 2); u, v = np.meshgrid(np.arange(n) - n / 2, np.arange(h) - h * .56); D = (fw[None, None] * f + rt[None, None] * u[..., None] - up[None, None] * v[..., None]) @ R.T
        lon = np.arctan2(D[..., 0], D[..., 2]); lat = np.arctan2(-D[..., 1], np.hypot(D[..., 0], D[..., 2])); im = cv2.remap(im, ((lon / (2 * math.pi) + .5) % 1 * W).astype(np.float32), ((.5 - lat / math.pi) * H).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
    return i, dict(p, by=(m.get('creator') or {}).get('username'), t=m.get('captured_at'), size=[W, H]), cv2.imencode('.jpg', im, [1, 88])[1].tobytes()
I = {}
with ThreadPoolExecutor(6) as ex, zipfile.ZipFile('mapillary-look.zip', 'w', zipfile.ZIP_STORED) as z:
    for i, m, b in ex.map(one, enumerate(P)):
        if b: z.writestr(f'l{i}.jpg', b); I[i] = m
    z.writestr('index.json', json.dumps(I))
print('fetched photos', len(I), 'of', len(P), os.path.getsize('mapillary-look.zip') // 2 ** 20, 'MB')
