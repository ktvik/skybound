"""Raw data of one map: laser scan, N50, OpenStreetMap, and the helpers to look things up in them.

The place and the cache come from the command line, see build.py. Coordinates are metres east and north of the centre."""
import collections, glob, re, sys
import cv2
import numpy as np
import xml.etree.ElementTree as ET
from shapely.geometry import Polygon
from pyproj import Transformer
from scipy import ndimage as nd
from maps import grid, read

name, cache = sys.argv[1], sys.argv[2]
P = read(name); E0, N0 = P['e'], P['n']; raw = f'{cache}/{name}'
geo = Transformer.from_crs(4258, 25833, always_xy=True)
SIDE, CELL, FINE = grid(P); HALF = SIDE / 2
log = lambda *a: print(name, *a, flush=True)

# ---------------------------------------------------------------- terrain
def mosaic(kind):
    T = 1024; m = SIDE // (T * FINE)
    out = np.empty((SIDE // FINE, SIDE // FINE), 'f4')
    for j in range(m):
        for i in range(m): out[j*T:(j+1)*T, i*T:(i+1)*T] = np.load(f'{raw}/{kind}2_{i}_{j}.npy')
    return out
dtm, dom = mosaic('dtm'), mosaic('dom')
void = ~(dtm > -100); dtm[void] = 0
dom = np.where((dom > -100) & (dom < 3000), dom, dtm)

def at(a, e, n, cell=FINE, half=HALF):
    """Bilinear sample at metres east and north of the centre."""
    c = (np.asarray(e, 'f8') + half) / cell - .5; r = (half - np.asarray(n, 'f8')) / cell - .5
    return nd.map_coordinates(a, [np.atleast_1d(r), np.atleast_1d(c)], order=1, mode='nearest')

def raster(polys, cell, value=1, out=None, half=HALF, centre=(0, 0)):
    size = int(round(2 * half / cell))
    if out is None: out = np.zeros((size, size), 'u1')
    for rings in polys:
        q = [np.round(np.stack([(r[:, 0] - centre[0] + half) / cell - .5, (half - r[:, 1] + centre[1]) / cell - .5], 1) * 16).astype(np.int32) for r in rings]
        lo, hi = q[0].min(0) / 16, q[0].max(0) / 16
        if hi[0] < 0 or hi[1] < 0 or lo[0] > size or lo[1] > size: continue
        cv2.fillPoly(out, q, value, cv2.LINE_8, 4)
    return out

# ---------------------------------------------------------------- N50
def features(theme):
    for f in glob.glob(f'{raw}/*N50{theme}_GML.gml'):
        for x in re.split(r'<gml:featureMember>', open(f, encoding='utf8').read())[1:]:
            yield re.search(r'<app:(\w+)', x).group(1), x
def numbers(s, dim=2):
    a = np.array(s.split(), 'f8').reshape(-1, dim)[:, :2]; a[:, 0] -= E0; a[:, 1] -= N0; return a
def rings(x): return [numbers(s) for s in re.findall(r'<gml:posList[^>]*>([^<]+)', x)]
def field(x, k): m = re.search(rf'<app:{k}[^>]*>([^<]+)<', x); return m.group(1) if m else None
near = lambda r, d=HALF: (np.abs(r).max(1) < d).any()

areas, streams = collections.defaultdict(list), []
for kind, x in features('Arealdekke'):
    if kind in ('Innsjø', 'InnsjøRegulert', 'Elv', 'Havflate', 'DyrketMark', 'Tettbebyggelse', 'Myr', 'SnøIsbre', 'SportIdrettPlass', 'Golfbane', 'Gravplass', 'Steinbrudd', 'Steintipp', 'Industriområde', 'Rullebane', 'Lufthavn', 'Skog', 'ÅpentOmråde'):
        r = rings(x)
        if r and near(r[0]) or (r and Polygon(r[0]).buffer(0).intersects(Polygon([(-HALF, -HALF), (HALF, -HALF), (HALF, HALF), (-HALF, HALF)]))): areas[kind].append(r)
    elif kind == 'ElvBekk' and int(field(x, 'vannbredde') or 1) >= 2:
        streams += [(int(field(x, 'vannbredde')), r) for r in rings(x) if near(r)]
log({k: len(v) for k, v in areas.items()}, 'streams', len(streams))

# ---------------------------------------------------------------- OpenStreetMap
nodes, ways, points = {}, {}, {}
for f in sorted(glob.glob(f'{raw}/osm_*.osm')):
    for k in ET.parse(f).getroot():
        t = {x.get('k'): x.get('v') for x in k.findall('tag')}
        if k.tag == 'node':
            e, n = geo.transform(float(k.get('lon')), float(k.get('lat'))); nodes[k.get('id')] = (e - E0, n - N0)
            if t: points[k.get('id')] = (nodes[k.get('id')], t)
        elif k.tag == 'way': ways[k.get('id')] = ([q.get('ref') for q in k.findall('nd')], t)
# What the maps leave out, drawn in map.toml: metres from the centre. A line that ends where it began is an area.
for i, d in enumerate(P.get('drawn', [])):
    refs = []
    for q in d['p']: nodes[f'drawn {q}'] = tuple(q); refs.append(f'drawn {q}')
    ways[f'drawn{i}'] = (refs, d['tags'])
def line(w): return np.array([nodes[q] for q in w[0] if q in nodes])
log('osm', len(nodes), 'nodes', len(ways), 'ways')
