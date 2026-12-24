"""Which street photos exist on Mapillary around Örnsköldsvik, for the game KUST 891.

Step `list`: photo id, place, direction, date and photographer (needed for the credit). No pictures.
Photos on Mapillary are CC BY-SA 4.0 by their photographers. The token is never printed.
"""
import os, sys, json, time, collections, requests
from concurrent.futures import ThreadPoolExecutor
TOK = (os.environ.get('MAPILLARY_TOKEN') or '').strip()
if not TOK: raise SystemExit('the secret MAPILLARY_TOKEN is missing')
S = requests.Session(); S.headers['Authorization'] = 'OAuth ' + TOK
F = 'id,captured_at,compass_angle,computed_compass_angle,geometry,computed_geometry,is_pano,sequence,creator,camera_type'
def ask(b, lim=2000, fields=F):
    for t in range(5):
        try: r = S.get('https://graph.mapillary.com/images', params=dict(bbox=','.join('%.6f' % v for v in b), fields=fields, limit=lim), timeout=60)
        except requests.RequestException: time.sleep(3 * 2 ** t); continue
        if r.status_code == 200: return r.json().get('data', [])
        try: e = r.json().get('error', {}); msg = f"{e.get('type')} code {e.get('code')}"
        except ValueError: msg = ''
        if r.status_code in (401, 403) or (r.status_code == 400 and 'OAuth' in msg): raise SystemExit(f'Mapillary refused the token (HTTP {r.status_code}, {msg})')
        if r.status_code == 400 or r.status_code >= 500 and t == 4: return None
        time.sleep(3 * 2 ** t)
    return None
def area(b, depth=0):
    d = ask(b)
    if (d is None or len(d) >= 1990) and depth < 4:
        mx, my = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2; o = {}
        for q in ((b[0], b[1], mx, my), (mx, b[1], b[2], my), (b[0], my, mx, b[3]), (mx, my, b[2], b[3])): o.update(area(q, depth + 1))
        return o
    return {x['id']: x for x in d or []}
def cells(b, sx, sy):
    y = b[1]
    while y < b[3]:
        x = b[0]
        while x < b[2]: yield (x, y, min(b[2], x + sx), min(b[3], y + sy)); x += sx
        y += sy
places = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'places.json'))); allp = {}
if 'core' in sys.argv: places.pop('kommun')
with ThreadPoolExecutor(4) as ex:
    for n, b in places.items():
        o = {}
        for d in ex.map(area, list(cells(b, .012 if n != 'kommun' else .06, .006 if n != 'kommun' else .04))): o.update(d)
        allp.update(o); y = collections.Counter(time.strftime('%Y', time.gmtime(v['captured_at'] / 1000)) for v in o.values()); print(n, len(o), 'photos', dict(sorted(y.items())), 'panoramas', sum(bool(v.get('is_pano')) for v in o.values()), 'photographers', len({(v.get('creator') or {}).get('id') for v in o.values()}), flush=True)
json.dump(list(allp.values()), open('mapillary-list.json', 'w'), separators=(',', ':')); print('all', len(allp))
