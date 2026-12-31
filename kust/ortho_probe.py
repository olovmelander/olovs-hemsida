"""Test: does the picture service answer? Prints only status codes and sizes."""
import os, json, time, base64, urllib.request, urllib.error
u, p = os.environ['LANTMATERIET_USERNAME'], os.environ['LANTMATERIET_PASSWORD']; H = os.path.dirname(os.path.abspath(__file__)); I = json.load(open(f'{H}/ortho.json')); L = [] if os.environ.get('SHARD', '0') != '0' else [v[0] for v in list(I.values())[:3]] + (['https://dl1.lantmateriet.se/bild/data/orto/orto-yhm/2026_u2/o2026_u2-700_64_7575.tif'] if os.environ.get('SHARD', '0') == '0' else [])
for h in L:
    for auth in (None, (u, p)):
        q = urllib.request.Request(h, headers={'Range': 'bytes=0-1023', **({'Authorization': 'Basic ' + base64.b64encode(f'{u}:{p}'.encode()).decode()} if auth else {})})
        try:
            with urllib.request.urlopen(q, timeout=40) as r: print('login' if auth else 'without login', r.status, len(r.read()), r.headers.get('Content-Type'), flush=True)
        except urllib.error.HTTPError as e: print('login' if auth else 'without login', 'refused', e.code, e.headers.get('Retry-After'), e.headers.get('Content-Type'), e.read()[:160], flush=True)
        except Exception as e: print(type(e).__name__, flush=True)
        time.sleep(1)
open(f'heights-probe-{os.environ.get("SHARD", 0)}.npz', 'wb').write(b'ok')
