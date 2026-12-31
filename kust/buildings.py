"""Official building outlines and types of whole municipalities, for the game KUST 891.

Fetches Lantmäteriet's "Byggnader" file for the kommun with the login stored as secrets and keeps only the outline,
the building type and the purpose. Identities, names and property details are left out. The login is never printed.

Source: Byggnad Nedladdning, vektor, © Lantmäteriet, processed, CC BY 4.0.
"""
import io, os, sys, json, sqlite3, struct, tempfile, zipfile, collections, numpy as np, requests, shapely
HERE = os.path.dirname(os.path.abspath(__file__)); CODES = [int(c) for c in json.load(open(HERE + '/buildings.json'))]  # municipality codes, for example 2284 Örnsköldsvik
URL = 'https://dl1.lantmateriet.se/byggnadsverk/byggnad_kn%d.zip'
u, p = os.environ.get('LANTMATERIET_USERNAME'), os.environ.get('LANTMATERIET_PASSWORD')
if not u or not p: raise SystemExit('the Lantmäteriet login is missing')
def geom(b): # GeoPackage header, then plain WKB
    env = (b[3] >> 1) & 7; return shapely.from_wkb(bytes(b[8 + (0, 32, 48, 48, 64)[env]:]))
KEEP = ('objekttyp', 'objekttypnr', 'huvudbyggnad', 'andamal', 'insamlingslage')
for CODE in CODES:
    r = requests.get(URL % CODE, auth=(u, p), timeout=180, allow_redirects=False)
    if r.status_code != 200: raise SystemExit(f'Lantmäteriet answered HTTP {r.status_code}: this login does not cover the building file' if r.status_code in (401, 403) else f'HTTP {r.status_code}')
    z = zipfile.ZipFile(io.BytesIO(r.content)); print('received', len(r.content), 'bytes', z.namelist())
    g = next(n for n in z.namelist() if n.lower().endswith('.gpkg')); f = os.path.join(tempfile.mkdtemp(), 'b.gpkg'); open(f, 'wb').write(z.read(g)); db = sqlite3.connect(f)
    out = []; meta = {}
    for t, srs in db.execute("select table_name,srs_id from gpkg_contents where data_type='features'").fetchall():
        gc = db.execute('select column_name from gpkg_geometry_columns where table_name=?', (t,)).fetchone()[0]; cols = [c[1] for c in db.execute(f'pragma table_info("{t}")')]; use = [c for c in cols if c.lower().startswith(KEEP)]
        rows = db.execute('select ' + ','.join(f'"{c}"' for c in [gc] + use) + f' from "{t}"').fetchall(); print('layer', t, 'srs', srs, 'rows', len(rows), 'columns', cols)
        for c in use: print('  ', c, collections.Counter(str(x[use.index(c) + 1]) for x in rows).most_common(45))
        for x in rows:
            if x[0] is None: continue
            q = geom(x[0]); lab = tuple('' if v is None else str(v) for v in x[1:])
            for s in shapely.get_parts(q):
                if s.geom_type == 'Polygon': out.append((t, lab, np.asarray(s.exterior.coords)[:, :2], [np.asarray(h.coords)[:, :2] for h in s.interiors]))
        meta[t] = dict(srs=srs, columns=use)
    labs = sorted({(t, l) for t, l, _, _ in out}); ix = {k: i for i, k in enumerate(labs)}; O = np.array([600000., 6980000.])
    np.savez_compressed(f'heights-official-{CODE}.npz', lab=np.array([ix[t, l] for t, l, _, _ in out], np.int32), n=np.array([len(c) - 1 for _, _, c, _ in out], np.int32), xy=np.concatenate([np.round((c[:-1] - O) * 100).astype(np.int32) for _, _, c, _ in out]),
        hi=np.array([i for i, o in enumerate(out) for _ in o[3]], np.int32), hn=np.array([len(h) - 1 for o in out for h in o[3]], np.int32), hxy=np.concatenate([np.round((h[:-1] - O) * 100).astype(np.int32) for o in out for h in o[3]] or [np.zeros((0, 2), np.int32)]), org=O, meta=np.array(json.dumps(dict(labels=[[t, list(l)] for t, l in labs], tables=meta), ensure_ascii=False)))
    print(CODE, 'kept', len(out), 'outlines', os.path.getsize(f'heights-official-{CODE}.npz'), 'bytes')
