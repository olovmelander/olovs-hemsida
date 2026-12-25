"""Like mapillary_far.py, but for photos that Mapillary has not marked up: an open picture model (openmmlab/upernet-convnext-tiny, MIT) finds the buildings itself.

The best clear view of each building in openly licensed street photos (Mapillary, CC BY-SA 4.0), for the game KUST 891.

far.json lists, for each photo, the buildings whose line of sight is free of trees, houses and hills. Each photo is fitted to
the outlines like in mapillary_wide.py; the two best views of a building are then cut out of the full-size photo.
"""
import os, sys, subprocess
if __name__ == '__main__': subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', 'torch', '--index-url', 'https://download.pytorch.org/whl/cpu'], check=True); subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', 'transformers'], check=True)
import json, math, time, zipfile, collections, numpy as np, cv2
_net = None
def seg(im, w, h):
    """sky, building, road and car as masks"""
    global _net; import torch
    with _lk:
        if _net is None:
            from transformers import UperNetForSemanticSegmentation
            torch.set_num_threads(1); _net = UperNetForSemanticSegmentation.from_pretrained('openmmlab/upernet-convnext-tiny').eval()
        H, W = im.shape[:2]; x = cv2.resize(im, (640, max(32, round(H * 640 / W / 32) * 32)), interpolation=cv2.INTER_AREA)[:, :, ::-1].astype(np.float32); x = (x - np.float32([123.675, 116.28, 103.53])) / np.float32([58.395, 57.12, 57.375])
        with torch.inference_mode(): l = _net(pixel_values=torch.from_numpy(x.copy()).permute(2, 0, 1)[None]).logits[0].argmax(0).numpy()
    l = cv2.resize(l.astype(np.uint8), (w, h), interpolation=cv2.INTER_NEAREST); return [np.isin(l, c).astype(np.uint8) for c in ([2], [1, 25, 48, 79], [6, 11, 9, 13, 29, 52, 21, 26, 16, 46, 54, 68, 94], [20, 80, 83, 102])]
import threading; _lk = threading.Lock()
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
here = os.path.dirname(os.path.abspath(__file__)); src = open(os.path.join(here, 'mapillary_wide.py')).read().split("if __name__ == '__main__':")[0].split('from concurrent.futures', 1)[1].split('\n', 1)[1].replace("'wide.json'", "'far.json'").replace('here = os.path.dirname(os.path.abspath(__file__)); ', '')
exec(src); LIM = 62 * 60; N, S = int(os.environ.get('SHARDS', 1)), int(os.environ.get('SHARD', 0)); D['p'].sort(key=lambda p: p[1]); D['p'] = D['p'][len(D['p']) * S // N:len(D['p']) * (S + 1) // N]; WANT = {p[0]: set(p[4]) for p in D['p']}; ALL = set().union(*WANT.values()) if WANT else set()
def whole(im, m, SH, num, idx, s, iou, mv, x, z, ex={}):
    """no pictures yet: how large and how clear every wanted building is in this photo"""
    H, W = im.shape[:2]; h, w = idx.shape; out = []; hsv = cv2.cvtColor(cv2.resize(im, (w, h), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2HSV); green = (hsv[..., 0] > 32) & (hsv[..., 0] < 85) & (hsv[..., 1] > 70); b_ = getattr(whole, 'b', None)
    for k, (F, ro) in SH.items():
        if k not in ALL or not F: continue
        a = idx == num[k]; n = int(a.sum())
        if n < 40: continue
        q = np.vstack(F + ([ro] if ro is not None else [])) / s; x0, y0 = q.min(0); x1, y1 = q.max(0)
        if x1 < 4 or x0 > W - 4 or x1 - x0 < 24: continue
        ins = max(0, min(x1, W) - max(x0, 0)) / (x1 - x0); st = im[max(0, int(y0)):int(y1) + 1, max(0, int(x0)):int(x1) + 1]
        if st.size < 300 or ins < .45: continue
        lum = float(st.mean()); gr = float(green[a].mean()); mk = float(b_[a].mean()) if b_ is not None else .5
        out.append(dict(k=k, q=[[round(float(u), 1) for u in p] for p in q], f=[[[round(float(u), 1) for u in p] for p in f_ / s] for f_ in F], px=round(float(min(x1, W) - max(x0, 0))), ins=round(ins, 2), lum=round(lum), gr=round(gr, 2), mk=round(mk, 2)))
    return 'ok', [(dict(id=m['id'], by=(m.get('creator') or {}).get('username'), t=m.get('captured_at'), pano=bool(m.get('is_pano')), fit=round(iou, 2), W=W, H=H, turned=bool(TURN.get('v')), url=m['thumb_original_url'], url2=m['thumb_2048_url'], v=out), b'')]
TURN = {}
import threading; TL = threading.local()
_one = src[src.index('def one(p):'):src.index('def plain(')].replace("    if not ds: return plain(im, m, p, gz, w, h, R, s, '')\n", "    own = not ds\n", 1).replace("    sky, bld, road, car = [paint(", "    sky, bld, road, car = seg(im, w, h) if own else [paint(", 1).replace("    if turned:\n", "    if own:\n        if turned: im, sky, bld, road, car = [cv2.rotate(t, cv2.ROTATE_180) for t in (im, sky, bld, road, car)]\n    elif turned:\n", 1).replace("turned = not pano and", "turned = TL.t = not pano and").replace("if bld.sum() < 150: return 'no building', []", "TL.b = bld\n    if bld.sum() < 30: return 'no building', []").replace('pano = bool(', 'pano = bool(', 1).replace("    cost = (bld * 1.7", "    TL.b = bld\n    cost = (bld * 1.7", 1).replace("    if bld.sum() < 150: return plain(", "    if own and bld.sum() < 150: return 'no building', []\n    if bld.sum() < 150: return plain(", 1).replace("    iid, x, z, gz, ks, nb = p[:6]\n", "    iid, x, z, gz, ks, nb = p[:6]; TL.b = None\n", 1); exec(_one); assert '    TL.b = bld' in _one and "'no building'" in _one and 'TL.b = None' in _one and 'seg(im' in _one and 'if own:' in _one
_w = whole
def whole(im, m, SH, num, idx, s, iou, mv, x, z, ex={}):
    h, w = idx.shape; b = getattr(TL, 'b', None); _w.b = None; q, o = _w(im, m, SH, num, idx, s, iou, mv, x, z); r = o[0][0]; r['at'] = [round(float(x), 1), round(float(z), 1), ex.get('was', 0), ex.get('rot'), ex.get('cp'), ex.get('gz'), mv]; r['turned'] = bool(getattr(TL, 't', False)); r['fitted'] = iou > 0
    if b is not None and b.shape == idx.shape:
        for v in r['v']: a = idx == num[v['k']]; v['mk'] = round(float(b[a].mean()), 2)
    TL.b = None; return q, o
def cut(a):
    r, vs = a; im = None
    if time.time() - T0 > 78 * 60: return []
    for u in (r['url'], r['url2']):
        t = get(u, False)
        if t is not None: im = cv2.imdecode(np.frombuffer(t.content, np.uint8), cv2.IMREAD_COLOR)
        if im is not None: break
    if im is None: return []
    if r['turned']: im = cv2.rotate(im, cv2.ROTATE_180)
    H, W = im.shape[:2]; f = W / r['W']; out = []
    for v in vs:
        q = np.array(v['q']) * f; x0, y0 = q.min(0); x1, y1 = q.max(0); cx, cy = (x0 + x1) / 2, (y0 + y1) / 2; hw = max((x1 - x0) * .80, (y1 - y0) * 1.05, 60 * f); hh = hw * .74; hw, hh = min(hw, W / 2), min(hh, H / 2); cx, cy = min(max(cx, hw), W - hw), min(max(cy, hh), H - hh); X, Y = int(cx - hw), int(cy - hh); c = im[max(0, Y):int(cy + hh), max(0, X):int(cx + hw)]
        if c.size < 900: continue
        g = min(2, 600 / c.shape[1]); t = cv2.resize(c, None, fx=g, fy=g, interpolation=cv2.INTER_AREA if g < 1 else cv2.INTER_CUBIC); F_ = [[[round((p[0] * f - X) * g), round((p[1] * f - Y) * g)] for p in F] for F in v['f']]
        if r['turned']: t = cv2.rotate(t, cv2.ROTATE_180); F_ = [[[t.shape[1] - p[0], t.shape[0] - p[1]] for p in F] for F in F_]
        out.append((r['id'], v['k'], cv2.imencode('.jpg', t, [1, 86])[1].tobytes(), F_))
    return out
def cuts(l):
    cv2.setNumThreads(1)
    with ThreadPoolExecutor(5) as ex: return [o for r in ex.map(cut, l) for o in r]
if __name__ == '__main__':
    why = collections.Counter(); V = collections.defaultdict(list); R = {}
    with ProcessPoolExecutor(4) as ex:
        for res in ex.map(chunk, [D['p'][i:i + 20] for i in range(0, len(D['p']), 20)]):
            for q, o in res:
                why[q] += 1
                for r, _ in o:
                    R[r['id']] = r
                    for v in r['v']: V[v['k']].append((min(v['px'], 420) ** .6 * v['ins'] * (.15 + v['mk']) * (1.1 - v['gr']) * (.6 + min(.6, r['fit'])) * (1 if v['lum'] > 70 else .3 if v['lum'] > 45 else .08), r['id'], v))
        pick = collections.defaultdict(list)
        for k, l in V.items():
            l.sort(key=lambda t: -t[0]); n = 0; by = set()
            for s, i, v in l:
                if n and s < l[0][0] * .35 or n > 1: break
                pick[i].append(v); v['s'] = round(s, 2); n += 1
        print('photos', len(D['p']), dict(why.most_common(20)), 'buildings', len(V), 'photos to cut from', len(pick), round(time.time() - T0), 's', flush=True)
        P = [(R[i], vs) for i, vs in pick.items()]; T = {}
        with zipfile.ZipFile('mapillary-far.zip', 'w', zipfile.ZIP_STORED) as Z:
            for res in ex.map(cuts, [P[i:i + 10] for i in range(0, len(P), 10)]):
                for i, k, j, F in res:
                    r = R[i]; v = next(v for v in r['v'] if v['k'] == k); T[f'{k}_{i}'] = dict(k=k, id=i, by=r['by'], t=r['t'], pano=r['pano'], fit=r['fit'], s=v.get('s'), px=v['px'], mk=v['mk'], gr=v['gr'], lum=v['lum'], f=F, at=r['at']); Z.writestr(f'{k}_{i}.jpg', j)
            Z.writestr('far.json', json.dumps(T))
    print('cut-outs', len(T), os.path.getsize('mapillary-far.zip') // 2 ** 20, 'MB', round(time.time() - T0), 's')
