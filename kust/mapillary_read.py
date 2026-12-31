"""What houses look like in openly licensed street photos (Mapillary, CC BY-SA 4.0), read by an open picture model, for the game KUST 891. Only numbers leave the job.

far.json lists, for each photo, the houses with a free line of sight. Each photo is fitted to the building outlines (mapillary_own.py); the best two views of a house are then
described by CLIP (openai/clip-vit-base-patch32, MIT): 512 numbers for the cut-out and 512 for the house alone, and the main colours of the wall. No picture is stored.
"""
import os, sys
here = os.path.dirname(os.path.abspath(__file__)); own = open(os.path.join(here, 'mapillary_own.py')).read(); i = own.index('def cut(a):'); src0 = own[:i]
exec(src0)
LIM = 55 * 60
_clip = None; _cl = threading.Lock()
def describe(L):
    global _clip; import torch
    with _cl:
        if _clip is None:
            from transformers import CLIPVisionModelWithProjection
            torch.set_num_threads(1); _clip = CLIPVisionModelWithProjection.from_pretrained('openai/clip-vit-base-patch32').eval()
        x = np.stack([(cv2.resize(c, (224, 224), interpolation=cv2.INTER_AREA)[:, :, ::-1].astype(np.float32) / 255 - np.float32([.48145466, .4578275, .40821073])) / np.float32([.26862954, .26130258, .27577711]) for c in L])
        with torch.inference_mode(): e = _clip(pixel_values=torch.from_numpy(x.copy()).permute(0, 3, 1, 2)).image_embeds.numpy()
    return (e / (np.linalg.norm(e, axis=1, keepdims=True) + 1e-9)).astype(np.float16)
def look(a):
    r, vs = a; im = None
    if time.time() - T0 > 82 * 60: return []
    t = get(r['url2'], False)
    if t is not None: im = cv2.imdecode(np.frombuffer(t.content, np.uint8), cv2.IMREAD_COLOR)
    if im is None: return []
    if r['turned']: im = cv2.rotate(im, cv2.ROTATE_180)
    H, W = im.shape[:2]; f = W / r['W']; out = []
    for v in vs:
        q = np.array(v['q']) * f; x0, y0 = q.min(0); x1, y1 = q.max(0); h = max(x1 - x0, y1 - y0, 40) * .57; cx, cy = (x0 + x1) / 2, (y0 + y1) / 2; X0, Y0, X1, Y1 = int(cx - h), int(cy - h), int(cx + h), int(cy + h)
        if x1 < 8 or x0 > W - 8 or Y1 < 8 or Y0 > H - 8: continue
        p = [max(0, -Y0), max(0, Y1 - H), max(0, -X0), max(0, X1 - W)]; c = im[max(0, Y0):min(H, Y1), max(0, X0):min(W, X1)]
        if c.size < 3000: continue
        c = cv2.copyMakeBorder(c, *p, cv2.BORDER_CONSTANT, value=(118, 118, 118)); m = np.zeros(c.shape[:2], np.uint8); o = np.array([X0, Y0]); cv2.fillConvexPoly(m, cv2.convexHull((q - o).astype(np.float32)).astype(np.int32), 1); e = c.copy(); e[m == 0] = 118
        w = np.zeros(c.shape[:2], np.uint8)
        for F in v['f']: cv2.fillConvexPoly(w, np.round(np.array(F) * f - o).astype(np.int32), 1)
        n = max(1, int(h * .03)); w = cv2.erode(np.pad(w, 1), np.ones((2 * n + 1, 2 * n + 1), np.uint8))[1:-1, 1:-1]; lab = cv2.cvtColor(c, cv2.COLOR_BGR2LAB); hs = cv2.cvtColor(c, cv2.COLOR_BGR2HSV); g = (hs[..., 0] > 32) & (hs[..., 0] < 85) & (hs[..., 1] > 70); px = lab[(w > 0) & ~g]; col = np.zeros((4, 4), np.uint8)
        if len(px) > 80:
            px = px[np.random.default_rng(1).choice(len(px), min(len(px), 4000), replace=False)].astype(np.float32); _, l, cc = cv2.kmeans(px, 4, None, (3, 14, .5), 1, cv2.KMEANS_PP_CENTERS); u = np.bincount(l.ravel(), minlength=4) / len(px)
            for j, b in enumerate(np.argsort(-u)): col[j] = [round(float(u[b]) * 255), *np.clip(np.round(cc[b]), 0, 255)]
        E = describe([c, e]); out.append((r['id'], v['k'], E, col, [v['mk'], v['gr'], v['px'], r['fit'], v['lum'], v['ins']]))
    return out
def looks(l):
    cv2.setNumThreads(1)
    with ThreadPoolExecutor(5) as ex: return [o for r in ex.map(lambda a: safe2(a), l) for o in r]
def safe2(a):
    try: return look(a)
    except Exception as e: print('look', type(e).__name__, str(e)[:90], flush=True); return []
if __name__ == '__main__':
    why = collections.Counter(); V = collections.defaultdict(list); R = {}
    with ProcessPoolExecutor(4) as ex:
        for n_, res in enumerate(ex.map(chunk, [D['p'][i:i + 20] for i in range(0, len(D['p']), 20)])):
            for q, o in res:
                why[q] += 1
                for r, _ in o:
                    R[r['id']] = {k: r[k] for k in ('id', 'by', 't', 'pano', 'fit', 'W', 'H', 'turned', 'url2', 'at')}
                    for v in r['v']: V[v['k']].append((min(v['px'], 420) ** .6 * v['ins'] * (.15 + v['mk']) * (1.1 - v['gr']) * (.6 + min(.6, r['fit'])) * (1 if v['lum'] > 70 else .3 if v['lum'] > 45 else .08), r['id'], v))
            if n_ % 20 == 19: print('photos', (n_ + 1) * 20, 'houses', len(V), round(time.time() - T0), 's', flush=True)
        pick = collections.defaultdict(list)
        for k, l in V.items():
            l.sort(key=lambda t: -t[0])
            for n, (s, i, v) in enumerate(l):
                if n > 1 or n and s < l[0][0] * .35: break
                v['s'] = round(s, 2); pick[i].append(v)
        print('photos', len(D['p']), dict(why.most_common(12)), 'houses', len(V), 'photos to look at', len(pick), round(time.time() - T0), 's', flush=True); P = [(R[i], vs) for i, vs in pick.items()]; O = []
        for res in ex.map(looks, [P[i:i + 10] for i in range(0, len(P), 10)]): O += res
    by = {i: R[i]['by'] or '' for i in {o[0] for o in O}}; who = sorted(set(by.values())); wi = {w: n for n, w in enumerate(who)}
    np.savez_compressed(f'mapillary-read-{S}.npz', k=np.array([o[1] for o in O], np.int32), id=np.array([int(o[0]) for o in O], np.int64), e=np.array([o[2] for o in O], np.float16).reshape(-1, 2, 512), c=np.array([o[3] for o in O], np.uint8).reshape(-1, 4, 4), q=np.array([o[4] for o in O], np.float32).reshape(-1, 6), w=np.array([wi[by[o[0]]] for o in O], np.int32), who=np.array(who, dtype='U64'))
    print('views read', len(O), 'houses', len({o[1] for o in O}), os.path.getsize(f'mapillary-read-{S}.npz') // 2 ** 20, 'MB', round(time.time() - T0), 's')
