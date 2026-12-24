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
def rot(r):
    return cv2.Rodrigues(np.array(r, float))[0]
def meta(iid):
    r = get(f'https://graph.mapillary.com/{iid}?fields=id,captured_at,creator,camera_type,camera_parameters,width,height,is_pano,computed_rotation,thumb_2048_url,thumb_original_url', True); return iid, r.json() if r is not None else None
def project(m, p, W, H):
    """the building's outline, foot and eaves, in photo pixels; None when it is behind the camera"""
    R = rot(m['computed_rotation']); q = np.array([[x, -z, u] for u in (-2.1, max(2.4, p['h']) - 2.1) for x, z in p['r']]) @ R.T
    if m.get('is_pano'):
        lon = np.arctan2(q[:, 0], q[:, 2]); c = np.angle(np.exp(1j * (lon - lon[0]))) + lon[0]; return np.stack([(c / (2 * math.pi) + .5) * W, (.5 - np.arctan2(-q[:, 1], np.hypot(q[:, 0], q[:, 2])) / math.pi) * H], 1)
    if q[:, 2].min() < .8: q = q.copy(); q[:, 2] = np.maximum(q[:, 2], .8)
    f, k1, k2 = (list(m.get('camera_parameters') or [.8, 0, 0]) + [0, 0, 0])[:3]; x, y = q[:, 0] / q[:, 2], q[:, 1] / q[:, 2]; r2 = np.minimum(x * x + y * y, 1.2); d = 1 + k1 * r2 + k2 * r2 * r2; F = f * max(W, H); return np.stack([W / 2 + F * x * d, H / 2 + F * y * d], 1)
def frame(m, p):
    if not m or not m.get('computed_rotation') or not m.get('width'): return 0
    if m.get('is_pano'): return .9
    W, H = m['width'], m['height']; q = project(m, p, W, H); x0, y0 = q.min(0); x1, y1 = q.max(0); ix = max(0, min(W, x1) - max(0, x0)) / max(1, x1 - x0); iy = max(0, min(H, y1) - max(0, y0)) / max(1, y1 - y0); return ix * iy
def cut(iid, ps, m):
    r = get(m.get('thumb_original_url') if m.get('is_pano') else m.get('thumb_2048_url'), False)
    if r is None: return []
    im = cv2.imdecode(np.frombuffer(r.content, np.uint8), cv2.IMREAD_COLOR)
    if im is None: return []
    H, W = im.shape[:2]; res = []
    for i, p in ps:
        if m.get('is_pano'):
            R = rot(m['computed_rotation']); c0 = np.array([[x, -z, p['h'] * .45 - 2.1] for x, z in p['r']]); mid = math.radians(p['b']); fw = np.array([math.sin(mid), math.cos(mid), 0.]); rt = np.array([math.cos(mid), -math.sin(mid), 0.]); up = np.array([0, 0, 1.]); n = 640; fov = min(1.95, max(.45, math.radians(p['w']) * 1.25 + .1)); fx = n / 2 / math.tan(fov / 2); d = max(3., p['d']); hh = int(min(700, max(260, fx * (p['h'] + 5) / d * 1.05))); cy = hh * .97 - fx * 2.6 / d
            u, v = np.meshgrid(np.arange(n) - n / 2, np.arange(hh) - cy); D = (fw[None, None] * fx + rt[None, None] * u[..., None] - up[None, None] * v[..., None]) @ R.T; lon = np.arctan2(D[..., 0], D[..., 2]); lat = np.arctan2(-D[..., 1], np.hypot(D[..., 0], D[..., 2]))
            c = cv2.remap(im, ((lon / (2 * math.pi) + .5) % 1 * W).astype(np.float32), ((.5 - lat / math.pi) * H).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
            w = np.array([[x, -z, a] for a in (-2.1, p['h'] - 2.1) for x, z in p['r']]); g = np.maximum(w @ fw, .5); q = np.stack([n / 2 + fx * (w @ rt) / g, cy - fx * w[:, 2] / g], 1)
        else:
            q = project(m, p, W, H); x0, y0 = q.min(0); x1, y1 = q.max(0); mx, my = (x1 - x0) * .12 + 25, (y1 - y0) * .10 + 25; x0, x1, y0, y1 = [int(t) for t in (max(0, x0 - mx), min(W, x1 + mx), max(0, y0 - my), min(H, y1 + my))]
            if x1 - x0 < 60 or y1 - y0 < 45: continue
            c = im[y0:y1, x0:x1]; s = min(1, 640 / max(c.shape[:2])); c = cv2.resize(c, None, fx=s, fy=s, interpolation=cv2.INTER_AREA) if s < 1 else c; q = (q - (x0, y0)) * s
        ok, b = cv2.imencode('.jpg', c, [1, 84]); res.append((i, b.tobytes(), dict(k=p['k'], id=iid, by=(m.get('creator') or {}).get('username'), t=m.get('captured_at'), d=p['d'], pano=bool(m.get('is_pano')), q=np.round(np.clip(q, -2000, 3000)).astype(int).tolist())))
    return res
with ThreadPoolExecutor(8) as ex: M = dict(ex.map(meta, list(by)))
B = {}
for i, p in enumerate(P): B.setdefault(p['k'], []).append((p['s'] * frame(M.get(p['id']), p) ** 2, i, p))
keep = {}
for k, l in B.items():
    l.sort(key=lambda t: -t[0]); got = []
    for s, i, p in l:
        if s < .012 or len(got) >= 3: break
        if any(abs((p['b'] - o['b'] + 540) % 360 - 180) < 12 and abs(p['d'] - o['d']) < 9 for o in got): continue
        got.append(p); keep.setdefault(p['id'], []).append((i, p))
print('photos kept', len(keep), 'of', len(M), 'buildings', len({p['k'] for v in keep.values() for _, p in v}), flush=True)
def one(it): return cut(it[0], it[1], M[it[0]])
by = keep
with zipfile.ZipFile('mapillary-crops.zip', 'w', zipfile.ZIP_STORED) as z, ThreadPoolExecutor(6) as ex:
    n = 0
    for q in ex.map(one, by.items()):
        if not q: bad += 1
        for i, b, meta in q: z.writestr(f'c{i}.jpg', b); out[i] = meta; n += 1
    z.writestr('index.json', json.dumps(out))
print('fetched crops', n, 'from photos', len(by) - bad, 'of', len(by), os.path.getsize('mapillary-crops.zip') // 1000000, 'MB')
