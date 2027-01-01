"""Test: does the picture service answer for the photos of 2024? Prints only status codes and sizes."""
import os, time, base64, urllib.request, urllib.error
u, p = os.environ['LANTMATERIET_USERNAME'], os.environ['LANTMATERIET_PASSWORD']; L = [] if os.environ.get('SHARD', '0') != '0' else ["https://dl1.lantmateriet.se/bild/data/orto/se0_16m_sweref/2024_V2/o70750_7625_25_mr24.tif", "https://dl1.lantmateriet.se/bild/data/orto/se0_16m_sweref/2024_V2/o70550_7225_25_mr24.tif", "https://dl1.lantmateriet.se/bild/data/orto/se0_16m_sweref/2024_U2/o69800_6400_25_mr24.tif", "https://dl1.lantmateriet.se/bild/data/orto/se0_16m_sweref/2024_V2/o70650_7425_25_mr24.tif", "https://dl1.lantmateriet.se/bild/data/orto/se0_16m_sweref/2024_V2/o70975_7700_25_mr24.tif"]
for h in L:
    q = urllib.request.Request(h, headers={'Range': 'bytes=0-1023', 'Authorization': 'Basic ' + base64.b64encode(f'{u}:{p}'.encode()).decode()})
    try:
        with urllib.request.urlopen(q, timeout=40) as r: print('ANSWER', r.status, len(r.read()), r.headers.get('Content-Type'), h.rsplit('/', 2)[1:], flush=True)
    except urllib.error.HTTPError as e: print('REFUSED', e.code, h.rsplit('/', 2)[1:], flush=True)
    except Exception as e: print(type(e).__name__, flush=True)
    time.sleep(1)
open(f'heights-probe-{os.environ.get("SHARD", 0)}.npz', 'wb').write(b'ok')
