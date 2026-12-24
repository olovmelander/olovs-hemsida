"""Cut the chosen buildings out of openly licensed Mapillary photos, for the game KUST 891.

kust/picks.json says which photo shows which building and in which direction. Each cut-out keeps its photo id and
photographer: photos are CC BY-SA 4.0, credit "Mapillary, <photographer>". The token is never printed.
"""
import os, json, math, time, zipfile, threading, numpy as np, cv2, requests
from concurrent.futures import ThreadPoolExecutor
TOK = (os.environ.get('MAPILLARY_TOKEN') or '').strip()
if not TOK: raise SystemExit('the secret MAPILLARY_TOKEN is missing')
P = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'picks.json'))); by = {}
for i, p in enumerate(P): by.setdefault(p['id'], []).append((i, p))
tl = threading.local(); out = {}; bad = 0
def get(u, auth):
    s = getattr(tl, 's', None)
    if s is None: s = tl.s = requests.Session()
    for t in range(4):
        try: r = s.get(u, headers={'Authorization': 'OAuth ' + TOK} if auth else {}, timeout=90)
        except requests.RequestException: time.sleep(2 * 2 ** t); continue
        if r.status_code == 200: return r
        if r.status_code in (401, 403): return None
        time.sleep(2 * 2 ** t)
def one(it):
    iid, ps = it; r = get(f'https://graph.mapillary.com/{iid}?fields=id,captured_at,creator,camera_type,camera_parameters,width,height,is_pano,compass_angle,computed_compass_angle,computed_altitude,altitude,computed_rotation,thumb_2048_url,thumb_original_url', True)
    if r is None: return []
    m = r.json(); pano = bool(m.get('is_pano')); r = get(m.get('thumb_original_url') if pano else m.get('thumb_2048_url'), False)
    if r is None: return []
    im = cv2.imdecode(np.frombuffer(r.content, np.uint8), cv2.IMREAD_COLOR)
    if im is None: return []
    H, W = im.shape[:2]; res = []; f = (m.get('camera_parameters') or [.8])[0] if not pano else 0; f = f if .3 < f < 2.5 else .8
    for i, p in ps:
        rel = math.radians((p['b'] - p['a'] + 540) % 360 - 180); half = math.radians(p['w']) / 2 + math.radians(4); d = max(3., p['d']); up = math.atan2(p['h'] + 1.5, d) + .05; dn = -math.atan2(3.4, d) - .05
        if pano:
            fov = min(1.9, max(.5, 2 * half + .1)); n = 640; fx = n / 2 / math.tan(fov / 2); hh = int(min(760, max(300, n * .9))); u, v = np.meshgrid(np.arange(n) - n / 2, np.arange(hh) - hh * .62); lon = np.arctan2(u, fx) + rel; lat = np.arctan2(-v, np.hypot(u, fx))
            c = cv2.remap(im, ((lon / (2 * math.pi) + .5) % 1 * W).astype(np.float32), ((.5 - lat / math.pi) * H).astype(np.float32), cv2.INTER_AREA if W > 6000 else cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP); box = None
        else:
            F = f * max(W, H); x = lambda t: W / 2 + F * math.tan(max(-1.2, min(1.2, t))); y = lambda t: H / 2 - F * math.tan(t); x0, x1 = x(rel - half), x(rel + half); y0, y1 = y(up), y(dn); mx, my = (x1 - x0) * .18 + 20, (y1 - y0) * .18 + 20; x0, x1, y0, y1 = [int(v) for v in (max(0, x0 - mx), min(W, x1 + mx), max(0, y0 - my), min(H, y1 + my))]
            if x1 - x0 < 60 or y1 - y0 < 50: continue
            c = im[y0:y1, x0:x1]; s = 640 / max(c.shape[:2])
            if s < 1: c = cv2.resize(c, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
        ok, b = cv2.imencode('.jpg', c, [1, 84]); res.append((i, b.tobytes(), dict(k=p['k'], id=iid, by=(m.get('creator') or {}).get('username'), t=m.get('captured_at'), d=p['d'], pano=pano, size=[W, H], f=round(f, 3))))
    return res
with zipfile.ZipFile('mapillary-crops.zip', 'w', zipfile.ZIP_STORED) as z, ThreadPoolExecutor(6) as ex:
    n = 0
    for q in ex.map(one, by.items()):
        if not q: bad += 1
        for i, b, meta in q: z.writestr(f'c{i}.jpg', b); out[i] = meta; n += 1
    z.writestr('index.json', json.dumps(out))
print('fetched crops', n, 'from photos', len(by) - bad, 'of', len(by), os.path.getsize('mapillary-crops.zip') // 1000000, 'MB')
