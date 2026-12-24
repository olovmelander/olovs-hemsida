"""Whole street photos (Mapillary, CC BY-SA 4.0) with outlines, the few that together show the most houses in each place. Fit the building outlines to openly licensed street photos (Mapillary, CC BY-SA 4.0) and cut out each building, for the game KUST 891.

The photo's own position and direction can be a few metres or degrees off. The outlines of all buildings nearby are drawn
as one shape and moved until they fall on what Mapillary marks as "building" and off sky and road. Trees count as neither.
"""
import os, sys, json, math, time, zipfile, collections, numpy as np, cv2
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
here = os.path.dirname(os.path.abspath(__file__)); exec(open(os.path.join(here, 'mapillary_colour.py')).read().split('flips = ')[0].replace("'colour.json'", "'wide.json'").replace("os.environ['TURNED'] = '1'; ", ''))
B = {int(k): v[:3] for k, v in D['b'].items()}; TOP = {int(k): v[3] for k, v in D['b'].items()}; LIM = 76 * 60; BIG = bool(D.get('big')); OW, OH = (620, 520) if BIG else (300, 220)
def shapes(k, cx, cz, z0, m, W, H, R):
    """walls that face the camera and the roof above them, in the picture"""
    F = faces(k, cx, cz, z0, m, W, H, R, 0); g, e, r = B[k]; t = TOP[k]; r = np.array(r, float); roof = None
    if t > e + .4 and F:
        c = r.mean(0); u = r - c; w, v = np.linalg.eigh(u.T @ u); ax = v[:, 1]; h = np.abs(u @ ax).max() * .92; P3 = np.vstack([np.c_[r, np.full(len(r), g + e - z0)], [[*(c + ax * h), g + t - z0], [*(c - ax * h), g + t - z0]]]); q, ok = proj(m, cx, cz, P3, W, H, R)
        if ok and np.ptp(q[:, 0]) < W * .6: roof = cv2.convexHull(q.astype(np.float32))[:, 0]
    return F, roof
def fill(t, F, roof, v):
    for q in ([roof] if roof is not None else []) + F: cv2.fillConvexPoly(t, np.clip(np.round(q), -4000, 9000).astype(np.int32), v)
def one(p):
    iid, x, z, gz, ks, nb = p[:6]
    if time.time() - T0 > LIM: return 'late', []
    r = get(f'https://graph.mapillary.com/{iid}?fields=id,captured_at,creator,camera_type,camera_parameters,is_pano,computed_rotation,thumb_2048_url,thumb_original_url', True)
    if r is None: return 'meta', []
    m = r.json()
    if not m.get('computed_rotation'): return 'rotation', []
    d = get(f'https://graph.mapillary.com/{iid}/detections?fields=value,geometry', True); ds = d.json().get('data', []) if d is not None else []
    if not ds: return 'no marks', []
    pano = bool(m.get('is_pano')); t = get(m['thumb_original_url'] if pano and BIG else m['thumb_2048_url'], False); im = cv2.imdecode(np.frombuffer(t.content, np.uint8), cv2.IMREAD_COLOR) if t is not None else None
    if im is None: return 'picture', []
    H, W = im.shape[:2]; R = cv2.Rodrigues(np.array(m['computed_rotation'], float))[0]; turned = not pano and (R @ np.array([0, 0, 1.]))[1] > .3; w = 512 if not pano else 1024; h = round(H * w / W); s = w / W
    sky, bld, road, car = [paint(ds, w, h, n, False) for n in (('nature--sky',), ('construction--structure--building',), ('construction--flat--road', 'nature--water', 'nature--terrain'), ('object--vehicle--car', 'object--vehicle--truck', 'object--vehicle--bus', 'object--vehicle--caravan', 'object--vehicle--trailer', 'object--vehicle--ego-vehicle', 'void--ego-vehicle', 'void--car-mount'))]
    if turned:
        G_ = cv2.GaussianBlur(cv2.resize(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), (w, h), interpolation=cv2.INTER_AREA).astype(np.float32), (0, 0), 1); G_ = np.minimum(np.abs(cv2.Sobel(G_, cv2.CV_32F, 1, 0)) + np.abs(cv2.Sobel(G_, cv2.CV_32F, 0, 1)), 60); sc_ = []
        for f in (None, 0, 1, -1): # the sky is smooth and at the top
            q = sky if f is None else cv2.flip(sky, f); sc_.append((G_[q == 0].mean() - G_[q > 0].mean() - (1000 if np.nonzero(q)[0].mean() > h / 2 else 0) if q.any() and not q.all() else -999, -1 if f is None else -2, f))
        best = max(sc_, key=lambda t: t[:2]); best = (best[0], best[2])
        if best[0] < 1.5: im = cv2.rotate(im, cv2.ROTATE_180); SH = {}; num = {}; idx = np.zeros((h, w), np.int32); return plain(im, m, p, gz, w, h, R, s, 'marks %s sky %d %s' % (sorted({q['value'] for q in ds if 'sky' in q['value'] or 'building' in q['value']}), int(sky.sum()), [round(float(v[0]), 1) for v in sc_]))
        if best[1] is not None: sky, bld, road, car = [cv2.flip(t, best[1]) for t in (sky, bld, road, car)]
        im, sky, bld, road, car = [cv2.rotate(t, cv2.ROTATE_180) for t in (im, sky, bld, road, car)]
    elif sky.any() and np.nonzero(sky)[0].mean() > h * .55: sky, bld, road, car = [t[::-1].copy() for t in (sky, bld, road, car)]
    if bld.sum() < 150: return 'no building', []
    cost = (bld * 1.7 - ((sky > 0) | ((road > 0) & (bld == 0))).astype(np.float32) * .75).astype(np.float32); K = sorted(set(nb) | set(ks), key=lambda k: -min(math.hypot(a - x, b - z) for a, b in B[k][2])); best = (-1e9,); fwd = R @ np.array([0, 0, 1.]) if False else None
    yaw = math.atan2(R[2][0], R[2][1]) if not pano else 0.; rx, rz = math.cos(yaw), math.sin(yaw); ps = 8; pad = 48; C = cv2.copyMakeBorder(cost, pad, pad, pad, pad, cv2.BORDER_CONSTANT, value=0) if not pano else np.pad(np.pad(cost, ((0, 0), (pad, pad)), mode='wrap'), ((pad, pad), (0, 0)))
    for dz in (0, -1.3, 1.3, -2.8, 2.8, -4.5):
        for lat in ((0, -3.5, 3.5) if not pano else (0,)):
            t = np.zeros((h, w), np.uint8); cx, cz = x + rx * lat, z + rz * lat
            for k in K: F, ro = shapes(k, cx, cz, gz + 2.1 + dz, m, w, h, R); fill(t, F, ro, 1)
            if t.sum() < 80: continue
            sc = cv2.matchTemplate(C, t.astype(np.float32), cv2.TM_CCORR); yy, xx = np.mgrid[:sc.shape[0], :sc.shape[1]]; dx, dy = xx - pad, yy - pad; n = t.sum(); g = sc - n * .12 * ((dx / (.035 * w)) ** 2 + (dy / (.03 * w)) ** 2) - n * (.05 * abs(dz) + .04 * abs(lat) / 3.5); j = np.unravel_index(np.argmax(g), g.shape)
            if g[j] > best[0]: best = (float(g[j]), dz, lat, int(j[1]) - pad, int(j[0]) - pad, int(n))
    if best[0] <= 0: return 'no fit', []
    _, dz, lat, dx, dy, _ = best; cx, cz = x + rx * lat, z + rz * lat; z0 = gz + 2.1 + dz; idx = np.zeros((h, w), np.int32); num = {}; SH = {}
    for j, k in enumerate(K): SH[k] = shapes(k, cx, cz, z0, m, w, h, R); num[k] = j + 1; F, ro = SH[k]; o = np.array([dx, dy]); SH[k] = ([q + o for q in F], ro + o if ro is not None else None); fill(idx, *SH[k], j + 1)
    allp = (idx > 0); iou = float(((bld > 0) & allp).sum() / max(1, ((bld > 0) | (allp & ((sky > 0) | (road > 0)))).sum())); return whole(im, m, SH, num, idx, s, iou, [dz, lat, dx, dy], x, z)
def plain(im, m, p, gz, w, h, R, s, why):
    iid, x, z, gz, ks, nb = p[:6]; K = sorted(set(nb) | set(ks), key=lambda k: -min(math.hypot(a - x, b - z) for a, b in B[k][2])); idx = np.zeros((h, w), np.int32); num = {}; SH = {}
    for j, k in enumerate(K): SH[k] = shapes(k, x, z, gz + 2.1, m, w, h, R); num[k] = j + 1; fill(idx, *SH[k], j + 1)
    print(iid, why, flush=True); return 'unfitted', whole(im, m, SH, num, idx, s, 0, [0, 0, 0, 0], x, z)[1]
def whole(im, m, SH, num, idx, s, iou, mv, x, z):
    H, W = im.shape[:2]; o = {}; f = min(1, (2600 if m.get('is_pano') else 1500) / W)
    for k, (F, ro) in SH.items():
        if F and int((idx == num[k]).sum()) > 60: o[k] = dict(f=[[[int(u) for u in q] for q in q_ / s * f] for q_ in F], r=[[int(u) for u in q] for q in ro / s * f] if ro is not None else None, n=int((idx == num[k]).sum()))
    return 'ok', [(dict(id=m['id'], by=(m.get('creator') or {}).get('username'), t=m.get('captured_at'), pano=bool(m.get('is_pano')), x=x, z=z, fit=round(iou, 2), mv=mv, o=o), cv2.imencode('.jpg', cv2.resize(im, None, fx=f, fy=f, interpolation=cv2.INTER_AREA), [1, 86])[1].tobytes())]
def safe(p):
    try: return one(p)
    except Exception as e: return type(e).__name__ + ' ' + str(e)[:90], []
def chunk(ps):
    cv2.setNumThreads(1)
    with ThreadPoolExecutor(8) as ex: return list(ex.map(safe, ps))
def score(r):
    return {k: math.sqrt(q['n']) for k, q in r['o'].items() if q['n'] > 90}
if __name__ == '__main__':
    why = collections.Counter(); R = collections.defaultdict(list); wh = {p[0]: p[6] for p in D['p']}; tg = {p[0]: set(p[7]) for p in D['p'] if len(p) > 7}; seen = set(D['seen'])
    with ProcessPoolExecutor(4) as ex:
        for res in ex.map(chunk, [D['p'][i:i + 20] for i in range(0, len(D['p']), 20)]):
            for q, o in res:
                why[q] += 1
                for r, j in o: R[wh[r['id']]].append((r, j))
    T = {}
    with zipfile.ZipFile('mapillary-places.zip', 'w', zipfile.ZIP_STORED) as Z:
        for n, l in R.items():
            best = collections.defaultdict(float); left = list(range(len(l))); sc = [{k: v for k, v in score(r).items() if r['id'] not in tg or int(k) in tg[r['id']]} for r, _ in l]; got = 0
            while left and got < D['cap'][n]:
                g, i = max((sum(max(0, v - best[k]) * (.35 if int(k) in seen else 1) for k, v in sc[i].items()) * (.5 + min(.5, l[i][0]['fit'])), i) for i in left)
                if g < 6: break
                left.remove(i); got += 1; r, j = l[i]; r['place'] = n; T[r['id']] = r; Z.writestr(f'w{r["id"]}.jpg', j)
                for k, v in sc[i].items(): best[k] = max(best[k], v)
            print(n, 'photos', len(l), 'kept', got, 'buildings', len(best), flush=True)
        Z.writestr('wide.json', json.dumps(T))
    print('photos', dict(why.most_common(20)), 'fetched table', os.path.getsize('mapillary-places.zip') // 2 ** 20, 'MB', round(time.time() - T0), 's')
