"""Railway lines and stations."""
import collections, glob, re
import numpy as np
from scipy import ndimage as nd
from maps import WIDE, WIDE_N
from source import at, cache, dtm, HALF, log, numbers, raw
from roads import chain, pack_line

# ---------------------------------------------------------------- railway
rail, stations = [], []
b = open(glob.glob(f'{cache}/../bane/z/*.gml')[0], encoding='utf8').read()
val = lambda k, o: (re.findall(r'<(?:\w+:)?%s\b[^>]*>([^<]*)<' % k, o) or [''])[0]
seen, tracks = set(), collections.defaultdict(list)
for o in re.split(r'<(?:gml|wfs):(?:featureMember|member)>', b)[1:]:
    if re.match(r'\s*<(\w+:)?Banelenke', o):
        s = val('posList', o)
        if not s or s in seen: continue
        seen.add(s); a = numbers(s)
        if (np.abs(a).max(1) < HALF + 3000).any(): tracks[(val('banenavn', o), val('banestatus', o))].append((np.c_[a, np.zeros(len(a))], {'U': -1, 'L': 0, 'B': 2}.get(val('medium', o), 1), 0, 0, 0))
    elif 'Stasjonsnode' in o[:80] and not val('gyldigTil', o):
        a = numbers(val('pos', o))
        if len(a) and np.abs(a).max() < HALF - 200: stations.append([val('stasjonsnavn', o), val('stasjonstype', o), round(float(a[0, 0]) * 10), round(float(a[0, 1]) * 10)])
wd = np.load(f'{raw}/wide.npy')
def surface(e, n):
    inside = (np.abs(e) < HALF - 4) & (np.abs(n) < HALF - 4)
    return np.where(inside, at(dtm, e, n), at(wd, e, n, WIDE / WIDE_N, WIDE / 2))
for (nm, status), parts in tracks.items():
    for p in chain(parts):
        d = np.r_[0, np.hypot(*np.diff(p[:, :2], axis=0).T).cumsum()]
        if d[-1] < 400: continue
        s = np.arange(0, d[-1], 10.); e, n = np.interp(s, d, p[:, 0]), np.interp(s, d, p[:, 1]); med = p[np.minimum(np.searchsorted(d, s), len(p) - 1), 3]
        z = surface(e, n); open_ = med >= 1
        if open_.sum() < 4: continue
        # Height is known where the line is in the open; straight between the portals and over bridges.
        solid = nd.binary_erosion(open_, iterations=2) if nd.binary_erosion(open_, iterations=2).any() else open_
        z = np.interp(s, s[solid], z[solid]); z = nd.gaussian_filter1d(nd.median_filter(z, 15, mode='nearest'), 6, mode='nearest')
        g = .028 * 10 if 'Flåm' not in nm else .056 * 10
        for _ in range(3):
            for i in range(1, len(z)): z[i] = min(max(z[i], z[i-1] - g), z[i-1] + g)
            for i in range(len(z) - 2, -1, -1): z[i] = min(max(z[i], z[i+1] - g), z[i+1] + g)
        q = np.c_[e, n, z, np.where(med == 2, 1, med)]
        q = q[np.abs(q[:, :2]).max(1) < HALF - 20]
        if len(q) > 40: rail.append(dict(name=nm, live=status == 'I', p=pack_line(q[::1])))
rail.sort(key=lambda r: -len(r['p'][0]))
log('rail', [(r['name'], r['live'], len(r['p'][0]) * 10, round(min(r['p'][2]) / 10), round(max(r['p'][2]) / 10), collections.Counter(r['p'][3])) for r in rail], stations)
