"""Measure the wall colour of buildings in openly licensed street photos (Mapillary, CC BY-SA 4.0), for the game KUST 891.

For each photo the building outlines are projected with the photo's own position, tilt and lens; only pixels that
Mapillary itself marks as "building" are used. The result is a table of colours and one small cut-out per building.
"""
import os, json, time, math, base64, zipfile, threading, collections, numpy as np, cv2, requests
from concurrent.futures import ThreadPoolExecutor
TOK = (os.environ.get('MAPILLARY_TOKEN') or '').strip()
if not TOK: raise SystemExit('the secret MAPILLARY_TOKEN is missing')
os.environ['TURNED'] = '1'; cv2.setNumThreads(1); here = os.path.dirname(os.path.abspath(__file__)); D = json.load(open(os.path.join(here, 'colour.json'))); B = {int(k): v for k, v in D['b'].items()}; T0 = time.time(); LIM = 74 * 60
loc = threading.local()
def ses():
    if not hasattr(loc, 's'): loc.s = requests.Session()
    return loc.s
def get(u, auth):
    for t in range(4):
        try:
            r = ses().get(u, headers={'Authorization': 'OAuth ' + TOK} if auth else {}, timeout=40)
            if r.status_code == 200: return r
            if r.status_code == 404: return None
        except requests.RequestException: pass
        time.sleep(1.5 * 2 ** t)
def varint(b, i):
    v = s = 0
    while True:
        c = b[i]; i += 1; v |= (c & 127) << s; s += 7
        if c < 128: return v, i
def fields(b):
    i = 0
    while i < len(b):
        k, i = varint(b, i); w = k & 7
        if w == 0: v, i = varint(b, i)
        elif w == 2: n, i = varint(b, i); v = b[i:i + n]; i += n
        elif w == 5: v = b[i:i + 4]; i += 4
        else: v = b[i:i + 8]; i += 8
        yield k >> 3, v
def shape(g):
    """polygons of one marked area, in shares of the picture"""
    out = []
    for f, layer in fields(base64.b64decode(g)):
        if f != 3: continue
        ext, geo = 4096, []
        for a, v in fields(layer):
            if a == 5: ext = v
            if a == 2: geo += [w for c, w in fields(v) if c == 4]
        for w in geo:
            i = 0; x = y = 0; cur = []
            while i < len(w):
                c, i = varint(w, i); op, n = c & 7, c >> 3
                if op == 7: out.append(np.array(cur, float) / ext); cur = []; continue
                for _ in range(n):
                    a, i = varint(w, i); b, i = varint(w, i); x += (a >> 1) ^ -(a & 1); y += (b >> 1) ^ -(b & 1); cur.append((x, y))
    return [p for p in out if len(p) > 2]
def paint(ds, W, H, names, flip):
    m = np.zeros((H, W), np.uint8)
    for d in ds:
        if d['value'] in names:
            t = np.zeros((H, W), np.uint8); ps = [np.round((np.c_[p[:, 0], 1 - p[:, 1]] if flip else p) * (W, H)).astype(np.int32) for p in shape(d['geometry'])]
            if ps: cv2.fillPoly(t, ps, 1); m |= t
    return m
def proj(m, cx, cz, P3, W, H, R):
    q = np.c_[P3[:, 0] - cx, -(P3[:, 1] - cz), P3[:, 2]] @ R.T
    if m.get('is_pano'):
        lon = np.arctan2(q[:, 0], q[:, 2]); lon = lon[0] + np.angle(np.exp(1j * (lon - lon[0]))); return np.stack([(lon / (2 * math.pi) + .5) * W, (.5 - np.arctan2(-q[:, 1], np.hypot(q[:, 0], q[:, 2])) / math.pi) * H], 1), True
    if q[:, 2].min() < .6: return None, False
    f, k1, k2 = (list(m.get('camera_parameters') or [.8, 0, 0]) + [0, 0, 0])[:3]
    if m.get('camera_type') == 'fisheye': r = np.hypot(q[:, 0], q[:, 1]) + 1e-9; t = np.arctan2(r, q[:, 2]); a, b = q[:, 0] / r * t, q[:, 1] / r * t; r2 = t * t
    else: a, b = q[:, 0] / q[:, 2], q[:, 1] / q[:, 2]; r2 = np.minimum(a * a + b * b, 1.2)
    s = 1 + k1 * r2 + k2 * r2 * r2; F = f * max(W, H); return np.stack([W / 2 + F * a * s, H / 2 + F * b * s], 1), True
def faces(k, cx, cz, z0, m, W, H, R, lo=.4):
    """the walls that face the camera, as polygons in the picture"""
    g, e, r = B[k]; n = len(r); out = []; r = np.array(r, float); A = sum(r[i][0] * r[(i + 1) % n][1] - r[(i + 1) % n][0] * r[i][1] for i in range(n)); s = 1 if A > 0 else -1
    for i in range(n):
        a, b = r[i], r[(i + 1) % n]; nx, nz = (b[1] - a[1]) * s, -(b[0] - a[0]) * s
        if nx * (cx - a[0]) + nz * (cz - a[1]) <= 0: continue
        q, ok = proj(m, cx, cz, np.array([[a[0], a[1], g + lo - z0], [b[0], b[1], g + lo - z0], [b[0], b[1], g + e - z0], [a[0], a[1], g + e - z0]]), W, H, R)
        if ok and q[:, 0].max() - q[:, 0].min() < W * .6: out.append(q)
    return out
def clusters(px):
    px = px.astype(np.float32); K = 3 if len(px) >= 60 else 1; _, l, c = cv2.kmeans(px, K, None, (3, 12, .5), 1, cv2.KMEANS_PP_CENTERS) if K > 1 else (0, np.zeros((len(px), 1), int), px.mean(0)[None]); n = np.bincount(l.ravel(), minlength=K); o = np.argsort(-n); return [[round(float(n[j] / len(px)), 2)] + [int(round(v)) for v in c[j]] for j in o]
flips = collections.Counter(); dbg = []
def one(p):
    iid, x, z, gz, ks, nb = p
    if time.time() - T0 > LIM: return 'late', []
    r = get(f'https://graph.mapillary.com/{iid}?fields=id,captured_at,creator,camera_type,camera_parameters,is_pano,computed_rotation,thumb_1024_url,thumb_2048_url', True)
    if r is None: return 'meta', []
    m = r.json()
    if not m.get('computed_rotation'): return 'rotation', []
    if os.environ.get('TURNED') and (m.get('is_pano') or (cv2.Rodrigues(np.array(m['computed_rotation'], float))[0] @ np.array([0, 0, 1.]))[1] <= .3): return 'camera upright', []
    d = get(f'https://graph.mapillary.com/{iid}/detections?fields=value,geometry', True); ds = d.json().get('data', []) if d is not None else []
    if not ds: return 'nomask', []
    t = get(m['thumb_2048_url'] if m.get('is_pano') else m['thumb_1024_url'], False)
    im = cv2.imdecode(np.frombuffer(t.content, np.uint8), cv2.IMREAD_COLOR) if t is not None else None
    if im is None: return 'picture', []
    H, W = im.shape[:2]; R = cv2.Rodrigues(np.array(m['computed_rotation'], float))[0]; turned = not m.get('is_pano') and (R @ np.array([0, 0, 1.]))[1] > .3
    sky, bld, road = [paint(ds, W, H, n, False) for n in (('nature--sky',), ('construction--structure--building',), ('construction--flat--road',))]; L_ = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
    if turned: # the pose belongs to a camera held upside down while the picture has been turned: find how the marks lie, then turn everything back
        best = max(((L_[s > 0].mean() - L_[s == 0].mean() - (60 if np.nonzero(s)[0].mean() > H / 2 else 0) if s.any() and not s.all() else -999, q) for q in (None, 0, 1, -1) for s in [sky if q is None else cv2.flip(sky, q)]), key=lambda t: t[0])
        if best[0] < 5: return 'marks do not fit', []
        if best[1] is not None: sky, bld, road = [cv2.flip(t, best[1]) for t in (sky, bld, road)]
        flips[str(best[1])] += 1; im, sky, bld, road = [cv2.rotate(t, cv2.ROTATE_180) for t in (im, sky, bld, road)]
    elif os.environ.get('TURNED'): return 'camera upright', []
    elif sky.any() and np.nonzero(sky)[0].mean() > H * .55: sky, bld, road = [t[::-1] for t in (sky, bld, road)]
    if not bld.any(): return 'nobuilding', []
    z0 = gz + 2.1; idx = np.zeros((H, W), np.int32); order = []
    for k in set(nb) | set(ks): r_ = np.array(B[k][2]); order.append((-np.hypot(r_[:, 0] - x, r_[:, 1] - z).min(), k))
    order.sort(); num = {}
    for j, (_, k) in enumerate(order):
        num[k] = j + 1
        for q in faces(k, x, z, z0, m, W, H, R, 0): cv2.fillConvexPoly(idx, np.clip(np.round(q), -4000, 9000).astype(np.int32), j + 1)
    lab = cv2.cvtColor(im, cv2.COLOR_BGR2LAB); ref = lambda q: [int(v) for v in np.median(lab[q > 0], 0)] if (q > 0).sum() > 300 else None; rs, rr = ref(sky), ref(road); out = []
    for k in ks:
        F = faces(k, x, z, z0, m, W, H, R); t = np.zeros((H, W), np.uint8)
        for q in F: cv2.fillConvexPoly(t, np.clip(np.round(q), -4000, 9000).astype(np.int32), 1)
        t &= (idx == num[k]).astype(np.uint8); full = int(t.sum())
        if full < 90: continue
        ys, xs = np.nonzero(t); w, h = np.ptp(xs) + 1, np.ptp(ys) + 1; e = max(1, int(min(w, h) * .07)); t = cv2.erode(np.pad(t, 1), np.ones((2 * e + 1, 2 * e + 1), np.uint8))[1:-1, 1:-1]; v = (t > 0) & (bld > 0); n = int(v.sum())
        if n < 60 or n < .25 * t.sum(): continue
        px = lab[v]; px = px if len(px) < 6000 else px[np.random.default_rng(1).choice(len(px), 6000, replace=False)]
        dist = float(np.hypot(np.array(B[k][2])[:, 0] - x, np.array(B[k][2])[:, 1] - z).min()); row = dict(k=k, id=iid, by=(m.get('creator') or {}).get('username'), t=m.get('captured_at'), d=round(dist, 1), n=n, s=round(n / max(1, int(t.sum())), 2), c=clusters(px), sky=rs, road=rr)
        x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max(); mx, my = int(w * .25) + 6, int(h * .35) + 6; a, b, c, e2 = max(0, x0 - mx), min(W, x1 + mx), max(0, y0 - my), min(H, y1 + my); crop = im[c:e2, a:b]; ct = cv2.findContours(v[c:e2, a:b].astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]; f = min(1, 200 / max(crop.shape[:2])); crop = cv2.resize(crop, None, fx=f, fy=f, interpolation=cv2.INTER_AREA) if f < 1 else crop.copy(); cv2.polylines(crop, [np.round(u * f).astype(np.int32) for u in ct], True, (255, 0, 255), 1); crop = cv2.rotate(crop, cv2.ROTATE_180) if turned else crop; out.append((row, cv2.imencode('.jpg', crop, [1, 78])[1].tobytes()))
    return 'ok', out
why = collections.Counter(); rows = collections.defaultdict(list); done = 0
import sys; N = int(sys.argv[1]) if len(sys.argv) > 1 else 0; P = D['p'][::max(1, len(D['p']) // N)] if N else D['p']
def safe(p):
    try: return one(p)
    except Exception as e: return type(e).__name__ + ' ' + str(e)[:80], []
with ThreadPoolExecutor(20) as ex:
    for s, o in ex.map(safe, P):
        why[s] += 1; done += 1
        for r, j in o: rows[r['k']].append((r['n'] * r['s'], r, j))
        if done % 1000 == 0: print('photos done', done, 'buildings', len(rows), round(time.time() - T0), 's', flush=True)
print('photos', dict(why), 'mask upside down', dict(flips), 'buildings', len(rows), 'rows', sum(map(len, rows.values())))
with zipfile.ZipFile('mapillary-colour.zip', 'w', zipfile.ZIP_STORED) as Z:
    for k, l in rows.items():
        l.sort(key=lambda t: -t[0])
        for j, (_, r, b) in enumerate(l[:2]): Z.writestr(f'{k}_{j}.jpg', b)
    Z.writestr('colour.json', json.dumps({k: [r for _, r, _ in l] for k, l in rows.items()}))
print('fetched table', os.path.getsize('mapillary-colour.zip') // 2 ** 20, 'MB', round(time.time() - T0), 's')
