"""Downloads the raw open data for one map. Everything is cached, so a run can be repeated.

Sources: Kartverket (terrain and surface models, N50, building register; CC BY 4.0), Statens vegvesen (NVDB; NLOD),
Bane NOR (Banenettverk; NLOD) and OpenStreetMap (ODbL).
    python3 fetch.py voss /path/to/cache
"""
import io, json, os, pickle, sys, time, urllib.parse, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor
import numpy as np, rasterio
from pyproj import Transformer
from maps import WIDE, WIDE_N, grid, read

name, cache = sys.argv[1], sys.argv[2]
P = read(name); SIDE, CELL, FINE = grid(P)
out = f'{cache}/{name}'
os.makedirs(out, exist_ok=True)
to_geo = Transformer.from_crs(25833, 4258, always_xy=True)

def get(url, headers={}, tries=6, timeout=120):
    for k in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'skybound-maps/1.0', **headers}), timeout=timeout).read()
        except Exception as x:
            err = x
            time.sleep(2 + 3 * k)
    raise err

def coverage(kind, e, n, side, px):
    q = dict(service='WCS', version='1.0.0', request='GetCoverage', coverage=f'nhm_{kind}_topo_25833', crs='EPSG:25833',
             bbox=f'{e-side/2},{n-side/2},{e+side/2},{n+side/2}', width=px, height=px, format='GeoTIFF')
    for k in range(5):
        b = get(f'https://wcs.geonorge.no/skwms1/wcs.hoyde-{kind}-nhm-25833?' + urllib.parse.urlencode(q))
        if b[:2] in (b'II', b'MM'):
            return rasterio.open(io.BytesIO(b)).read(1).astype('f4')
        time.sleep(4)
    raise RuntimeError(b[:300])

def saved(file, make):
    path = f'{out}/{file}.npy'
    if not os.path.exists(path):
        t = time.time(); np.save(path, make()); print(name, file, f'{time.time()-t:.0f}s', flush=True)

saved('wide', lambda: coverage('dtm', P['e'], P['n'], WIDE, WIDE_N))
for k in ('dom', 'dtm'): saved('wide' + k, lambda k=k: coverage(k, P['e'], P['n'], WIDE, WIDE_N * 2))

# Terrain and surface at 2 or 3 m, in tiles of 1024 cells.
T = 1024 * FINE
jobs = [(k, i, j) for k in ('dtm', 'dom') for j in range(SIDE // T) for i in range(SIDE // T)]
def tile(job):
    k, i, j = job
    saved(f'{k}2_{i}_{j}', lambda: coverage(k, P['e'] - SIDE / 2 + (i + .5) * T, P['n'] + SIDE / 2 - (j + .5) * T, T, 1024))

def nvdb():
    path = f'{out}/nvdb.pkl'
    if os.path.exists(path): return
    s = SIDE / 2
    def pages(p, **kw):
        objs, start = [], None
        while True:
            q = dict(kartutsnitt=f"{P['e']-s:.0f},{P['n']-s:.0f},{P['e']+s:.0f},{P['n']+s:.0f}", srid=5973, antall=1000, **kw)
            if start: q['start'] = start
            d = json.loads(get('https://nvdbapiles.atlas.vegvesen.no/' + p + '?' + urllib.parse.urlencode(q), {'X-Client': 'skybound-maps', 'Accept': 'application/json'}, 8, 90))
            objs += d['objekter']
            nxt = (d['metadata'].get('neste') or {}).get('start')
            if not d['objekter'] or nxt in (None, start): return objs
            start = nxt
    data = dict(links=pages('vegnett/api/v4/veglenkesekvenser/segmentert'))
    for i, k in ((540, 'aadt'), (583, 'width'), (105, 'limit'), (60, 'bridge'), (67, 'tunnel')):
        data[k] = pages(f'vegobjekter/api/v4/vegobjekter/{i}', inkluder='egenskaper,lokasjon,geometri')
    pickle.dump(data, open(path, 'wb')); print(name, 'nvdb', {k: len(v) for k, v in data.items()}, flush=True)

def osm():
    """The square around the centre, or the squares the place asks for (centre and half side)."""
    boxes = P.get('osm') or [(P['e'], P['n'], P['core'])]
    for q, (e, n, c) in enumerate(boxes):
        k = int(np.ceil(2 * c / 2000)); step = 2 * c / k
        for j in range(k):
            for i in range(k):
                path = f'{out}/osm_{f"{q}_" if len(boxes) > 1 else ""}{i}_{j}.osm'
                if os.path.exists(path): continue
                e0, n0 = e - c + i * step, n - c + j * step
                a, b = to_geo.transform(e0, n0), to_geo.transform(e0 + step, n0 + step)
                open(path, 'wb').write(get(f'https://api.openstreetmap.org/api/0.6/map?bbox={a[0]:.5f},{a[1]:.5f},{b[0]:.5f},{b[1]:.5f}')); time.sleep(1.5)
    print(name, 'osm', flush=True)

def n50():
    for k in P['n50']:
        if any(k in f for f in os.listdir(out)): continue
        z = get(f'https://nedlasting.geonorge.no/geonorge/Basisdata/N50Kartdata/GML/Basisdata_{k}_25833_N50Kartdata_GML.zip', timeout=300)
        zipfile.ZipFile(io.BytesIO(z)).extractall(out)
    print(name, 'n50', flush=True)

def register():
    """The building register: a point, a type and a status for every building."""
    for k in P.get('register', []):
        if any(k in f and 'MatrikkelenBygning' in f for f in os.listdir(out)): continue
        zipfile.ZipFile(io.BytesIO(get(f'https://nedlasting.geonorge.no/geonorge/Basisdata/MatrikkelenBygning/GML/Basisdata_{k}_25833_MatrikkelenBygning_GML.zip', timeout=300))).extractall(out)
    print(name, 'register', flush=True)

for f in (n50, nvdb, osm, register):
    try: f()
    except Exception as x: print(name, f.__name__, 'FAILED', repr(x)[:200], flush=True)
with ThreadPoolExecutor(3) as pool: list(pool.map(tile, jobs))
print(name, 'done', flush=True)
