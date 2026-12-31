"""Which openly licensed street photos (Mapillary, CC BY-SA 4.0) exist near houses in Nordmaling and Umeå, for the game KUST 891.

Only a list: photo id, place, direction, date and photographer (needed for the credit). No pictures. The token is never printed.
"""
import os, json, time, collections, threading, numpy as np, requests
from concurrent.futures import ThreadPoolExecutor
TOK = (os.environ.get('MAPILLARY_TOKEN') or '').strip()
if not TOK: raise SystemExit('the secret MAPILLARY_TOKEN is missing')
loc = threading.local(); F = 'id,captured_at,compass_angle,computed_compass_angle,geometry,computed_geometry,is_pano,creator,camera_type'; T0 = time.time(); LIM = 80 * 60
def ses():
    if not hasattr(loc, 's'): loc.s = requests.Session(); loc.s.headers['Authorization'] = 'OAuth ' + TOK
    return loc.s
def ask(b):
    for t in range(5):
        try: r = ses().get('https://graph.mapillary.com/images', params=dict(bbox=','.join('%.6f' % v for v in b), fields=F, limit=2000), timeout=60)
        except requests.RequestException: time.sleep(2 * 2 ** t); continue
        if r.status_code == 200: return r.json().get('data', [])
        if r.status_code in (401, 403): raise SystemExit(f'Mapillary refused the token (HTTP {r.status_code})')
        if r.status_code == 400 or r.status_code >= 500 and t == 4: return None
        time.sleep(2 * 2 ** t)
    return None
def area(b, depth=0):
    if time.time() - T0 > LIM: return {}
    d = ask(b)
    if (d is None or len(d) >= 1990) and depth < 6:
        mx, my = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2; o = {}
        for q in ((b[0], b[1], mx, my), (mx, b[1], b[2], my), (b[0], my, mx, b[3]), (mx, my, b[2], b[3])): o.update(area(q, depth + 1))
        return o
    return {x['id']: x for x in d or []}
C = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'list2.json')))['cells']; S, N = int(os.environ.get('SHARD', 0)), int(os.environ.get('SHARDS', 1)); C = C[S::N]; A = {}; print(len(C), 'boxes', flush=True)
with ThreadPoolExecutor(8) as ex:
    for i, o in enumerate(ex.map(area, C)):
        A.update(o)
        if i % 50 == 49: print(i + 1, 'boxes', len(A), 'photos', round(time.time() - T0), 's', flush=True)
V = list(A.values()); who = {}; g = lambda v: (v.get('computed_geometry') or v['geometry'])['coordinates']
np.savez_compressed(f'mapillary-list2-{S}.npz', id=np.array([int(v['id']) for v in V], np.int64), ll=np.array([g(v) for v in V], np.float64).reshape(-1, 2), a=np.array([v.get('computed_compass_angle') if v.get('computed_compass_angle') is not None else v.get('compass_angle') or 0 for v in V], np.float32), t=np.array([v.get('captured_at') or 0 for v in V], np.float64),
    f=np.array([bool(v.get('is_pano')) + 2 * ('computed_geometry' in v) + 4 * ('computed_compass_angle' in v) for v in V], np.uint8), w=np.array([who.setdefault((v.get('creator') or {}).get('username') or '', len(who)) for v in V], np.int32), who=np.array(list(who), dtype='U64'))
print('photos', len(V), 'photographers', len(who), 'years', dict(sorted(collections.Counter(time.strftime('%Y', time.gmtime((v.get('captured_at') or 0) / 1000)) for v in V).items())), round(time.time() - T0), 's')
