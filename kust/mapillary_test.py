"""Test: which marked classes (building, sky, vegetation) Mapillary offers per photo. Prints counts only."""
import os, json, time, base64, collections, requests
TOK = (os.environ.get('MAPILLARY_TOKEN') or '').strip(); S = requests.Session(); S.headers['Authorization'] = 'OAuth ' + TOK
ids = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'whole.json')))
picks = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'picks.json')))
for i in ids[126:127] + ids[144:146] + [picks[j]['id'] for j in (5, 300, 900, 1500, 2500)]:
    t = time.time(); r = S.get(f'https://graph.mapillary.com/{i}/detections?fields=value,geometry', timeout=60)
    if r.status_code != 200: print('photos', i, r.status_code, str(r.json().get('error', {}).get('message'))[:200]); continue
    d = r.json().get('data', []); print('photos', i, len(d), round(time.time() - t, 2), 's', dict(collections.Counter(x['value'] for x in d).most_common(40)))
    for x in d:
        if x['value'] in ('construction--structure--building', 'nature--sky'): print('photos geometry', x['value'], len(x['geometry']), x['geometry'][:80]); break
open('mapillary-test.txt', 'w').write('ok')
