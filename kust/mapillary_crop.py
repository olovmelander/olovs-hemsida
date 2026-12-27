"""One or two cut-outs per building from openly licensed Mapillary photos (CC BY-SA 4.0), with the outline drawn in, to read colour and style by eye."""
import os, sys, json, math, zipfile, threading, collections, time, numpy as np, cv2, requests
from concurrent.futures import ThreadPoolExecutor
TOK = (os.environ.get('MAPILLARY_TOKEN') or '').strip()
if not TOK: raise SystemExit('the secret MAPILLARY_TOKEN is missing')
cv2.setNumThreads(1); here = os.path.dirname(os.path.abspath(__file__)); D = json.load(open(os.path.join(here, 'crop.json'))); B = {int(k): v for k, v in D['b'].items()}; loc = threading.local()
def get(u, auth):
    if not hasattr(loc, 's'): loc.s = requests.Session()
    for t in range(4):
        try:
            r = loc.s.get(u, headers={'Authorization': 'OAuth ' + TOK} if auth else {}, timeout=60)
            if r.status_code == 200: return r
            if r.status_code == 404: return None
        except requests.RequestException: pass
        time.sleep(1.5 * 2 ** t)
def view(P, m, f, W, H, R):
    """world points (east, north, up from the camera) to a flat picture"""
    q = P @ R.T; z = np.maximum(q[:, 2], .3); return np.c_[W / 2 + f * q[:, 0] / z, H / 2 + f * q[:, 1] / z], q[:, 2]
def one(p):
    iid, x, z, gz, ks = p; r = get(f'https://graph.mapillary.com/{iid}?fields=id,captured_at,creator,camera_type,camera_parameters,is_pano,computed_rotation,thumb_2048_url,thumb_original_url', True)
    if r is None: return 'meta', []
    m = r.json()
    if not m.get('computed_rotation'): return 'rotation', []
    if D.get('turned') and (m.get('is_pano') or (cv2.Rodrigues(np.array(m['computed_rotation'], float))[0] @ np.array([0, 0, 1.]))[1] <= .3): return 'camera upright', []
    t = get(m['thumb_original_url'] if m.get('is_pano') else m['thumb_2048_url'], False); im = cv2.imdecode(np.frombuffer(t.content, np.uint8), cv2.IMREAD_COLOR) if t is not None else None
    if im is None: return 'picture', []
    IH, IW = im.shape[:2]; R = cv2.Rodrigues(np.array(m['computed_rotation'], float))[0]; up = R @ np.array([0, 0, 1.])
    if not m.get('is_pano') and up[1] > .3: im = cv2.rotate(im, cv2.ROTATE_180)   # the pose belongs to a camera held upside down, the picture has already been turned
    out = []; z0 = gz + 2.1
    for k in ks:
        g, e, ring = B[k]; q = np.array(ring, float); n = len(q); lo = np.c_[q[:, 0] - x, -(q[:, 1] - z), np.full(n, g - z0)]; hi = lo + (0, 0, e); c = np.r_[lo, hi]; d = np.hypot(c[:, 0], c[:, 1]); b = math.atan2(lo[:, 0].mean(), lo[:, 1].mean()); an = np.angle(np.exp(1j * (np.arctan2(c[:, 0], c[:, 1]) - b))); mid = b + (an.min() + an.max()) / 2; half = max(.10, (an.max() - an.min()) / 2); el = np.arctan2(c[:, 2], d); em = (el.min() + el.max()) / 2; hv = max(.05, (el.max() - el.min()) / 2)
        fov = min(1.9, max(2 * half * 1.5, 2 * hv * 2.1 * 4 / 3, .22)); W, H = D.get('wh') or (480, 360); f = W / 2 / math.tan(fov / 2); fw = np.array([math.sin(mid) * math.cos(em), math.cos(mid) * math.cos(em), math.sin(em)]); rt = np.array([math.cos(mid), -math.sin(mid), 0.]); dn = -np.cross(rt, fw); V = np.stack([rt, dn, fw])
        u, v = np.meshgrid(np.arange(W) - W / 2, np.arange(H) - H / 2); Q = (fw[None, None] * f + rt[None, None] * u[..., None] + dn[None, None] * v[..., None]) @ R.T
        if m.get('is_pano'): mx = (np.arctan2(Q[..., 0], Q[..., 2]) / (2 * math.pi) + .5) % 1 * IW; my = (.5 - np.arctan2(-Q[..., 1], np.hypot(Q[..., 0], Q[..., 2])) / math.pi) * IH
        else:
            F, k1, k2 = (list(m.get('camera_parameters') or [.8, 0, 0]) + [0, 0, 0])[:3]; zz = np.maximum(Q[..., 2], 1e-3)
            if m.get('camera_type') == 'fisheye': rr = np.hypot(Q[..., 0], Q[..., 1]) + 1e-9; th = np.arctan2(rr, zz); a, bb = Q[..., 0] / rr * th, Q[..., 1] / rr * th; r2 = th * th
            else: a, bb = Q[..., 0] / zz, Q[..., 1] / zz; r2 = np.minimum(a * a + bb * bb, 1.2)
            s = 1 + k1 * r2 + k2 * r2 * r2; F *= max(IW, IH); mx = np.where(Q[..., 2] > .01, IW / 2 + F * a * s, -9); my = IH / 2 + F * bb * s
        cr = cv2.remap(im, mx.astype(np.float32), my.astype(np.float32), cv2.INTER_AREA if fov > 1 else cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP if m.get('is_pano') else cv2.BORDER_CONSTANT)
        if (cr.max(2) == 0).mean() > .6: continue
        s = 1 if sum(q[i][0] * q[(i + 1) % n][1] - q[(i + 1) % n][0] * q[i][1] for i in range(n)) > 0 else -1; a2, dz = view(c, m, f, W, H, V)
        for i in range(n):
            j = (i + 1) % n; nx, nz = (q[j][1] - q[i][1]) * s, -(q[j][0] - q[i][0]) * s
            if nx * (x - q[i][0]) + nz * (z - q[i][1]) > 0 and min(dz[[i, j, i + n, j + n]]) > .5: cv2.polylines(cr, [np.round(np.clip(a2[[i, j, j + n, i + n]], -2000, 2000)).astype(np.int32)], True, (0, 255, 255), 1, cv2.LINE_AA)
        out.append((k, dict(id=iid, by=(m.get('creator') or {}).get('username'), t=m.get('captured_at'), d=round(float(d.min()), 1)), cv2.imencode('.jpg', cr, [1, 84])[1].tobytes()))
    return 'ok', out
N_, S_ = int(os.environ.get('SHARDS', 1)), int(os.environ.get('SHARD', 0)); D['p'] = D['p'][S_::N_]   # every part of the job takes its own photos
why = collections.Counter(); I = collections.defaultdict(list); t0 = time.time()
def safe(p):
    try: return one(p)
    except Exception as e: return type(e).__name__ + ' ' + str(e)[:80], []
with ThreadPoolExecutor(12) as ex, zipfile.ZipFile('mapillary-crop.zip', 'w', zipfile.ZIP_STORED) as Z:
    for s, o in ex.map(safe, D['p']):
        why[s] += 1
        for k, r, b in o: Z.writestr(f"{k}_{r['id']}.jpg", b); I[k].append(r)
    Z.writestr('index.json', json.dumps(I))
print('photos', dict(why), 'fetched buildings', len(I), os.path.getsize('mapillary-crop.zip') // 2 ** 20, 'MB', round(time.time() - t0), 's')
