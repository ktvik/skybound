"""All of Norway, coarse: the seed the game grows country from where there is no detailed map.

    python3 norway.py /path/to/cache        # after norway_fetch.py
Writes public/maps/norge.bin, the overview map, and public/maps/norge/b<i>_<j>.bin, one block of 65 536 m each: heights every
128 m, kind of land every 64 m, and shores, streams, roads, railways and buildings from N250 as they are. Read by src/maps/common/country.ts.
Coordinates are metres from the south-west corner of the block (from the middle of the overview), each point as the step from the one before.
"""
import glob, os, re, sys
import cv2
import numpy as np
from scipy import ndimage as nd
from maps import PACKS
from names import KIND
from norway_fetch import BLOCK, CELLS, EAST, NORTH, SOUTH, WEST
from packfile import Writer

RAW = f'{sys.argv[1]}/norge'; OUT = f'{PACKS}/norge'
W0, S0, NI, NJ = WEST * BLOCK, SOUTH * BLOCK, EAST - WEST + 1, NORTH - SOUTH + 1
CELL, KM = BLOCK // CELLS, 1024
# Kinds of land as in cover.py, in the order they are painted; 128 is added under woods.
CLASS = {'Myr': 3, 'ÅpentOmråde': 0, 'Skog': 128, 'Tettbebyggelse': 2, 'BymessigBebyggelse': 7, 'Industriområde': 7, 'DyrketMark': 1, 'Alpinbakke': 0, 'Golfbane': 6, 'Gravplass': 6, 'Steinbrudd': 7, 'Lufthavn': 6, 'Rullebane': 8, 'SnøIsbre': 5, 'Isbre': 5}
WATER = {'Havflate': 0, 'Innsjø': 1, 'InnsjøRegulert': 1, 'Elv': 2}
log = lambda *a: print(*a, flush=True)


def features(theme):
    x = []
    for l in open(glob.glob(f'{RAW}/n250/*N250{theme}_GML.gml')[0], encoding='utf8'):
        if '<gml:featureMember>' in l: x = []
        x.append(l)
        if '</gml:featureMember>' in l:
            x = ''.join(x); m = re.search(r'<app:(\w+)', x); yield m.group(1), x; x = []


def tag(x, k): m = re.search(rf'<app:{k}[^>]*>([^<]+)<', x); return m.group(1).strip() if m else None
def rings(x):
    for s in re.findall(r'<gml:pos(?:List)?[^>]*>([^<]+)', x):
        a = np.array(s.split(), 'f8').reshape(-1, 2); yield np.round(a).astype(np.int64)
def blocks(p, margin=150):
    lo, hi = p.min(0) - margin, p.max(0) + margin
    for j in range(int(lo[1] // BLOCK), int(hi[1] // BLOCK) + 1):
        for i in range(int(lo[0] // BLOCK), int(hi[0] // BLOCK) + 1):
            if WEST <= i <= EAST and SOUTH <= j <= NORTH: yield i, j
def steps(p, i, j): q = p - [i * BLOCK, j * BLOCK]; d = np.diff(q, axis=0, prepend=0); return [d[:, 0].astype('i4'), d[:, 1].astype('i4')]
def thin(p, tolerance):
    """Fewer points along a line, off by no more than the tolerance."""
    if len(p) < 3: return p
    return cv2.approxPolyDP(p.astype('i4').reshape(-1, 1, 2), tolerance, False).reshape(-1, 2).astype(np.int64)


data = {}
def add(b, key, v): data.setdefault(b, {}).setdefault(key, []).append(v)

# ---------------------------------------------------------------- land and water
land = {}; water = []; brooks = []
for i in range(WEST, EAST + 1):
    for j in range(SOUTH, NORTH + 1): land[i, j] = np.full((CELLS * 2, CELLS * 2), 255, 'u1')
order = {k: n for n, k in enumerate(CLASS)}; areas = {k: [] for k in CLASS}; seen = {}
for t, x in features('Arealdekke'):
    if t in CLASS or t in WATER:
        p = [r for r in rings(x) if len(r) > 3]
        if not p: continue
        if t in CLASS: areas[t].append(p)
        else: y = tag(x, 'høyde'); water.append((WATER[t], float(y) if y else None, p))
    elif t == 'ElvBekk':
        for r in rings(x):
            if len(r) > 1: brooks.append((float(tag(x, 'vannbredde') or 2), r))
    seen[t] = seen.get(t, 0) + 1
log(seen)
def paint(polys, v, add_=False):
    for p in polys:
        for b in set(blocks(p[0], 0)):
            i, j = b; q = [np.round(np.stack([(r[:, 0] - i * BLOCK) / 64 - .5, ((j + 1) * BLOCK - r[:, 1]) / 64 - .5], 1) * 16).astype(np.int32) for r in p]
            cv2.fillPoly(land[b], q, v, cv2.LINE_8, 4)
for k in CLASS: paint(areas[k], CLASS[k])
WET = 100        # +0 sea, +1 lake, +2 river; only used here
for k in (0, 1, 2): paint([p for q, _, p in water if q == k], WET + k)
areas = None

heights = np.zeros((NJ * CELLS, NI * CELLS), 'f4'); kind = np.full((NJ * CELLS, NI * CELLS), 255, 'u1')
for (i, j), a in land.items():
    r, c = (NORTH - j) * CELLS, (i - WEST) * CELLS; h = np.load(f'{RAW}/dtm_{i}_{j}.npy') if os.path.exists(f'{RAW}/dtm_{i}_{j}.npy') else np.zeros((CELLS, CELLS), 'f4')
    heights[r:r + CELLS, c:c + CELLS] = np.where((h > -100) & (h < 2600), h, 0); kind[r:r + CELLS, c:c + CELLS] = a[1::2, 1::2]
# Over the border: land where the nearest known ground is land, at its height unless the scan knows better.
k8, h8 = kind[4::8, 4::8], heights[4::8, 4::8]; known = (k8 != 255) & ((k8 == WET) | (h8 > 0))
near = nd.distance_transform_edt(~known, return_distances=False, return_indices=True); sea8 = (k8 == WET)[tuple(near)]; far8 = h8[tuple(near)]
up = lambda a: np.repeat(np.repeat(a, 8, 0), 8, 1)
void = kind == 255; sea = (kind == WET) | (void & up(sea8) & (heights <= .5))
fill = void & ~sea & (heights <= .5); heights[fill] = np.maximum(nd.gaussian_filter(up(far8), 12), 2)[fill]
heights = np.where(sea, 0, np.maximum(heights, .6))
del void, fill, near, far8, h8, k8, known, sea8
depth = nd.distance_transform_edt(sea[::4, ::4]) * CELL * 4; heights[sea] = -np.clip(cv2.resize(depth.astype('f4'), (sea.shape[1], sea.shape[0]), interpolation=cv2.INTER_LINEAR) * .1 + 1.5, 1.5, 120)[sea]
log('land', round((~sea).sum() * CELL ** 2 / 1e9), '1000 km2')

# Level of rivers and of lakes without one of their own, from the scan.
def level(p):
    c = ((p[0][:, 0] - W0) // CELL).clip(0, heights.shape[1] - 1); r = ((S0 + NJ * BLOCK - p[0][:, 1]) // CELL).clip(0, heights.shape[0] - 1); return heights[r, c]
# Edges that two areas share are no shore: a number for each edge, the same both ways round.
def number_of(r):
    a = (r[:-1, 0] + 2 ** 21) << 24 | r[:-1, 1]; b = (r[1:, 0] + 2 ** 21) << 24 | r[1:, 1]
    return np.minimum(a, b) * 1000003 ^ np.maximum(a, b)
u, n = np.unique(np.concatenate([number_of(r) for _, _, p in water for r in p]), return_counts=True); shared = u[n > 1]; del u, n
def both(r): k = number_of(r); q = np.searchsorted(shared, k).clip(0, len(shared) - 1); return np.flatnonzero(shared[q] == k).astype('i4')
while water:
    k, y, p = water.pop()
    if k == 1 and y is None: y = max(0, float(np.percentile(level(p), 25)))
    inner = [both(r) for r in p]
    for b in set(blocks(p[0])): add(b, 'water', {'k': k, **({'y': y} if k == 1 else {}), 'r': [steps(r, *b) for r in p], **({'i': inner} if any(len(q) for q in inner) else {})})
shared = None; log('water sorted')
for w, r in brooks:
    r = thin(r, 6)
    for b in set(blocks(r)): add(b, 'brooks', {'w': w, 'p': steps(r, *b)})

# ---------------------------------------------------------------- roads, railways
main, rails = [], []; number = 0
for t, x in features('Samferdsel'):
    m = {'T': 0, 'L': 1, 'B': 1, 'U': -1}.get(tag(x, 'medium') or 'T', 0)
    if t == 'Veglenke':
        way, cat = tag(x, 'typeVeg'), tag(x, 'vegkategori') or 'P'
        if way in ('bilferje', 'passasjerferje', 'sti', None): continue
        for r in rings(x):
            r = thin(r, 4); number += 1
            if len(r) < 2: continue
            for b in set(blocks(r)): add(b, 'roads', {'id': number, 'k': 1 if way in ('traktorveg', 'gangOgSykkelveg') else 0, 'c': cat, **({'m': m} if m else {}), 'p': steps(r, *b)})
            if cat in 'ER' and way != 'traktorveg': main.append((cat, m, r))
    elif t == 'Bane':
        for r in rings(x):
            r = thin(r, 4); number += 1
            for b in set(blocks(r)): add(b, 'rail', {'id': number, **({'m': m} if m else {}), 'p': steps(r, *b)})
            rails.append((m, r))
    elif t == 'Stasjon':
        q = next(rings(x)); b = tuple((q[0] // BLOCK).tolist()); add(b, 'stations', [tag(x, 'navn') or '', *(q[0] - np.array(b) * BLOCK).tolist()])

# ---------------------------------------------------------------- buildings and lines
houses = {}
for t, x in features('BygningerOgAnlegg'):
    for r in rings(x):
        b = tuple((r[0] // BLOCK).tolist())
        if t == 'Bygning': houses.setdefault(b, []).append((*(r[0] - np.array(b) * BLOCK).tolist(), int(tag(x, 'bygningskategori') or 1)))
        elif t == 'Vindkraftverk': add(b, 'turbines', (r[0] - np.array(b) * BLOCK).tolist())
        elif t == 'LuftledningLH' and len(r) > 1:
            for b in set(blocks(r)): add(b, 'power', steps(r, *b))
        break
for b, h in houses.items():
    h.sort(); q = np.array(h); d = np.diff(q[:, :2], axis=0, prepend=0)
    if b in land: data.setdefault(b, {})['houses'] = [d[:, 0].tolist(), d[:, 1].tolist(), q[:, 2].tolist()]

# ---------------------------------------------------------------- names
# Where names collide the first is drawn, so the towns one looks for come first.
FIRST = 'Oslo Bergen Trondheim Stavanger Kristiansand Tromsø Bodø Ålesund Hamar Alta Kirkenes Hammerfest Narvik Haugesund Lillehammer Fredrikstad Drammen Molde Skien Steinkjer Mo i Rana Sandnes Arendal Kristiansund Harstad Røros Voss Sogndal'.split(' ')
RANK = {'by': 0, 'tettsted': 1, 'fjord': 2, 'fjellområde': 3, 'øyISjø': 3, 'fjell': 4, 'innsjø': 4, 'topp': 4}
names, taken = [], set()
for t, x in features('Stedsnavn'):
    if t != 'StedsnavnTekst': continue
    sort = tag(x, 'navneobjekttype') or ''; text = tag(x, 'fulltekst') or tag(x, 'streng'); q = next(rings(x), None)
    if q is None or not text or sort not in KIND: continue
    e, n = q.mean(0).round().astype(int).tolist(); key = (text, e // 1500, n // 1500)
    if key in taken: continue
    taken.add(key); b = (e // BLOCK, n // BLOCK); add(b, 'names', [text, KIND[sort], e - b[0] * BLOCK, n - b[1] * BLOCK])
    size = float(tag(x, 'referansemålestokk') or 0)
    if sort in RANK and (RANK[sort] < 3 or text.endswith(('vidda', 'heimen')) or sort == 'fjellområde'): names.append([text, 'town' if sort == 'by' else 'hamlet' if sort == 'tettsted' else KIND[sort], e, n])

# ---------------------------------------------------------------- writing
os.makedirs(OUT, exist_ok=True)
for f in glob.glob(f'{OUT}/*.bin'): os.remove(f)
total = parts = 0; written = []; ours = set(data)
for (i, j), a in sorted(land.items()):
    r, c = (NORTH - j) * CELLS, (i - WEST) * CELLS; h = heights[r:r + CELLS, c:c + CELLS]; d = data.get((i, j), {})
    # Country over the border is seen from this side of it.
    if not (h > 0).any() or not any((i + u, j + v) in ours for u in (-1, 0, 1) for v in (-1, 0, 1)): continue
    q = a.copy(); wet = (q >= WET) & (q < 128); q[wet | (q == 255)] = 0
    data.pop((i, j), None); w = Writer(); w.plane('height', h, 1, side=BLOCK); w.plane('land', q, side=BLOCK)
    size = w.write(f'{OUT}/b{i}_{j}.bin', d); total += size; parts += 1; written.append([i, j])
names.sort(key=lambda n: (n[1] != 'town', FIRST.index(n[0]) if n[0] in FIRST else 99))
log(parts, 'blocks', round(total / 1e6, 1), 'MB, largest', max(os.path.getsize(f) for f in glob.glob(f'{OUT}/*.bin')) // 1000, 'kB')

k = KM // CELL; n = heights.shape[0] // k * k; small = heights.reshape(heights.shape[0] // k, k, heights.shape[1] // k, k).mean((1, 3)); wet = np.isin(kind, (WET, WET + 1)) | sea
wets = wet.reshape(heights.shape[0] // k, k, heights.shape[1] // k, k).mean((1, 3)) > .5; k16 = kind[k // 2::k, k // 2::k]
# Far beyond the border nothing is known, and nothing is shown.
beyond = nd.distance_transform_edt(~nd.binary_erosion((k16 != 255), iterations=1)) * KM > 45000
look = np.where(beyond, 10, np.where(wets, 9, np.where((k16 >= 128) & (k16 < 255), 128, np.where(k16 >= WET, 0, k16)))).astype('u1')
E, N = W0 + NI * BLOCK / 2, S0 + NJ * BLOCK / 2; mid = np.array([E, N], np.int64)
w = Writer(); w.plane('height', small, 1, side=NJ * BLOCK); w.plane('land', look, side=NJ * BLOCK)
def coarse(lines, tolerance):
    out = []
    for *a, r in lines:
        r = thin(r, tolerance); d = np.diff(r - mid, axis=0, prepend=0); out.append([*a, d[:, 0].tolist(), d[:, 1].tolist()])
    return out
size = w.write(f'{PACKS}/norge.bin', {'e': E, 'n': N, 'wide': NI * BLOCK, 'high': NJ * BLOCK, 'block': BLOCK, 'blocks': written, 'main': coarse(main, 120), 'rail': coarse(rails, 120), 'names': [[t, s, int(e - E), int(n - N)] for t, s, e, n in names]})
log('overview', round(size / 1e6, 2), 'MB', len(names), 'names')
