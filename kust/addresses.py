"""Official address points of whole municipalities, for the game KUST 891.

Fetches Lantmäteriet's open "Belägenhetsadresser" file for each kommun with the login stored as secrets and keeps only the
street or village, the number and the point: they tell which side of a house its entrance is on, and which building of a yard is the home.
No property, no owner, no identities. Nothing but counts is printed. The login is never printed.

Source: Belägenhetsadresser, © Lantmäteriet, processed, CC BY 4.0.
"""
import io, os, sys, json, sqlite3, tempfile, zipfile, numpy as np, requests, shapely
HERE = os.path.dirname(os.path.abspath(__file__)); CODES = [int(c) for c in json.load(open(HERE + '/addresses.json'))]
URL = 'https://dl1.lantmateriet.se/adress/belagenhetsadresser/belagenhetsadresser_kn%d.zip'
u, p = os.environ.get('LANTMATERIET_USERNAME'), os.environ.get('LANTMATERIET_PASSWORD')
if not u or not p: raise SystemExit('the Lantmäteriet login is missing')
def geom(b): # GeoPackage header, then plain WKB
    env = (b[3] >> 1) & 7; return shapely.from_wkb(bytes(b[8 + (0, 32, 48, 48, 64)[env]:]))
NO = ('identitet', 'uuid', 'fastighet', 'registerenhet', 'beteckning', 'versionid', 'gid', 'fid', 'datum', 'tid')
for CODE in CODES:
    r = requests.get(URL % CODE, auth=(u, p), timeout=180, allow_redirects=False)
    if r.status_code != 200: print(CODE, f'Lantmäteriet answered HTTP {r.status_code}' + (': this login does not cover the address file' if r.status_code in (401, 403) else '')); continue
    z = zipfile.ZipFile(io.BytesIO(r.content)); print(CODE, 'received', len(r.content), 'bytes', len(z.namelist()), 'files')
    g = next(n for n in z.namelist() if n.lower().endswith('.gpkg')); f = os.path.join(tempfile.mkdtemp(), 'b.gpkg'); open(f, 'wb').write(z.read(g)); db = sqlite3.connect(f); keep = {}
    for t, srs in db.execute("select table_name,srs_id from gpkg_contents where data_type='features'").fetchall():
        gc = db.execute('select column_name from gpkg_geometry_columns where table_name=?', (t,)).fetchone()[0]; cols = [c[1] for c in db.execute(f'pragma table_info("{t}")')]; use = [c for c in cols if c != gc and not any(q in c.lower() for q in NO)]
        rows = db.execute('select ' + ','.join(f'"{c}"' for c in [gc] + use) + f' from "{t}"').fetchall(); print('layer', t, 'srs', srs, 'rows', len(rows), 'columns', cols)
        xy = []; lab = []
        for x in rows:
            if x[0] is None: continue
            c = geom(x[0]).centroid; xy.append((c.x, c.y)); lab.append(['' if v is None else str(v) for v in x[1:]])
        keep[t] = dict(srs=srs, columns=use, xy=[[round(a, 1), round(b, 1)] for a, b in xy], lab=lab)
    n = f'heights-address-{CODE}.json'; json.dump(keep, open(n, 'w'), ensure_ascii=False, separators=(',', ':')); print(CODE, 'kept', sum(len(v['xy']) for v in keep.values()), 'points', os.path.getsize(n), 'bytes')
if not any(n.startswith('heights-address-') for n in os.listdir('.')): raise SystemExit('nothing received')
