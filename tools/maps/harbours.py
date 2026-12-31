"""Piers, jetties, ferries and ships."""
import math, re
import numpy as np
from shapely.geometry import LineString
from scipy import ndimage as nd
from source import at, CELL, E0, features, field, HALF, line, log, N0, near, numbers, P, rings, ways
from terrain import ground, level, sea8
from town import quays

piers = []
for i, w in ways.items():
    if w[1].get('man_made') in ('pier', 'quay', 'breakwater') or w[1].get('waterway') == 'dock':
        p = line(w)
        if len(p) > 1: piers.append(dict(kind=w[1].get('man_made', 'pier'), area=bool(len(p) > 3 and np.hypot(*(p[0] - p[-1])) < .1), float=w[1].get('floating') == 'yes', **({'bare': True} if w[1].get('mooring') == 'no' or i in P.get('bare', ()) else {}), p=[round(float(v) * 10) for v in p.ravel()]))
for kind, x in features('BygningerOgAnlegg'):
    if kind in ('KaiBrygge', 'Flytebrygge', 'Molo'):
        for r in rings(x):
            if np.abs(r).max() < HALF - 60 and LineString(r).length > 6 and not any(np.hypot(*(np.array(q['p']).reshape(-1, 2) / 10 - r[0]).T).min() < 12 for q in piers):
                piers.append(dict(kind={'Molo': 'breakwater', 'KaiBrygge': 'quay'}.get(kind, 'pier'), area=False, float=kind == 'Flytebrygge', p=[round(float(v) * 10) for v in r.ravel()]))
def sail(via):
    """The way a skipper would take on a lake: short, but well off the shore. Returns the line and where it calls."""
    from skimage.graph import route_through_array
    lake = ~np.isnan(level); off = nd.distance_transform_edt(lake) * CELL; cost = np.where(lake, 1 + (90 / np.maximum(off, 6)) ** 2, 1e6)
    cells = np.argwhere((off > 20) & (off < 60)); at_ = [tuple(cells[np.hypot((cells[:, 1] + .5) * CELL - HALF - e, HALF - (cells[:, 0] + .5) * CELL - n).argmin()]) for e, n in via]
    line_, calls = [], []
    for a, b in zip(at_, at_[1:]):
        r = np.array(route_through_array(cost, a, b, geometric=True)[0]); q = np.c_[(r[:, 1] + .5) * CELL - HALF, HALF - (r[:, 0] + .5) * CELL]
        k = max(2, int(len(q) * CELL / 70)); t = np.linspace(0, len(q) - 1, k); s = nd.gaussian_filter1d(q, 5, axis=0, mode='nearest'); s[0], s[-1] = q[0], q[-1]
        line_ += [(np.interp(v, range(len(s)), s[:, 0]), np.interp(v, range(len(s)), s[:, 1])) for v in t[(1 if line_ else 0):]]; calls += [tuple(q[0])]
    return np.array(line_), calls + [tuple(q[-1])]
ferries = []
for f in P.get('ferries', []):   # `ends`: it goes to and fro, calling where the drawn line begins and stops
    if 'osm' in f:
        q = []
        for i in f['osm']:
            a = line(ways[i])
            if q and np.hypot(*(a[-1] - q[-1])) < np.hypot(*(a[0] - q[-1])): a = a[::-1]
            elif not q and 'stops' in f and i == f['osm'][-1] and np.hypot(*(a[0] - np.array(f['stops'][0]))) > np.hypot(*(a[-1] - np.array(f['stops'][0]))): a = a[::-1]
            q += list(a[1:] if q else a)
        q = np.array(q)
        if f.get('ends'):
            ok = np.abs(q).max(1) < HALF - 900; f['stops'] = [tuple(p) for p, o in ((q[0], ok[0]), (q[-1], ok[-1])) if o]; q = q[ok]   # turns out of sight where the map ends
    elif 'via' in f: q, f['stops'] = sail([(e - E0, n - N0) for e, n in f['via']])
    else: q = np.array(f['line'], float)
    stops = [int(np.hypot(*(q - np.array(s)).T).argmin()) for s in f['stops']]
    ferries.append(dict(vessel=f['vessel'], scale=f.get('scale', 1), speed=f['speed'], round='osm' in f and not f.get('ends'), stops=stops, **({'months': f['months']} if 'months' in f else {}), p=[[round(float(v) * 10) for v in q[:, k]] for k in (0, 1)]))
def surface(e, n):
    """Level of the lake at a berth, whose own cell may count as land."""
    j, i = int((HALF - n) / CELL), int((e + HALF) / CELL); a = level[j-3:j+4, i-3:i+4]
    return float(np.nanmedian(a)) if np.isfinite(a).any() else 0
ships = [dict(vessel=s['vessel'], e=round(s['e'] * 10), n=round(s['n'] * 10), course=round(math.radians(s['course']) * 1000), months=s.get('months', list(range(1, 13))), **({'y': round(y * 10)} if (y := surface(s['e'], s['n'])) > .5 else {})) for s in P.get('ships', [])]
log('ferries', [(f['vessel'], len(f['p'][0]), f['stops']) for f in ferries])
# Where small boats lie. A boathouse gets a jetty of its own: the map shows the houses, seldom the jetties.
wetness = (~np.isnan(level)) | sea8; surf = np.where(sea8, 0, level); bed = np.where(wetness, np.nan_to_num(surf) - ground, 0)
def shore(e, n, reach):
    """Nearest water edge, the way out from it, and the level; None if the water is far or shallow."""
    j, i = int((HALF - n) / CELL), int((e + HALF) / CELL); k = int(reach / CELL) + 1
    if bed[j, i] > .25:
        # Asked for a spot on the water: go to the nearest land first.
        q = np.argwhere(~wetness[j-k:j+k+1, i-k:i+k+1]); q = q[np.hypot(*(q - k).T).argmin()]; j += q[0] - k; i += q[1] - k
    win = bed[max(0, j-k):j+k+1, max(0, i-k):i+k+1] > .25
    if not win.any(): return None
    yx = np.argwhere(win); d = np.hypot(yx[:, 0] - min(j, k), yx[:, 1] - min(i, k)); q = yx[d.argmin()]
    e1, n1 = (i - k + q[1] + .5) * CELL - HALF, HALF - (j - k + q[0] + .5) * CELL
    best = max(((at(bed, e1 + math.sin(a) * 26, n1 + math.cos(a) * 26, CELL)[0] + .5 * at(bed, e1 + math.sin(a) * 55, n1 + math.cos(a) * 55, CELL)[0], a) for a in np.arange(0, 6.28, .2618)))
    if best[0] < 3: return None
    a = best[1]; s = next((t for t in np.arange(-16, 24, 1.) if at(bed, e1 + math.sin(a) * t, n1 + math.cos(a) * t, CELL)[0] > .12), 0)
    lv = float(at(np.nan_to_num(surf), e1 + math.sin(a) * 20, n1 + math.cos(a) * 20, CELL)[0])
    return e1 + math.sin(a) * s, n1 + math.cos(a) * s, a, lv

moor = []
def berth(e, n, reach, kind, size, apart):
    s = shore(e, n, reach)
    if s and all(math.hypot(s[0] - m[0] / 10, s[1] - m[1] / 10) > apart for m in moor): moor.append([round(s[0] * 10), round(s[1] * 10), round(s[2] * 1000), round(s[3] * 10), kind, size])
for e, n, size in P.get('marinas', []): berth(e, n, 400, 1, size, 0)
for kind, x in features('BygningerOgAnlegg'):
    if kind == 'Bygning' and (field(x, 'bygningstype') or '') == '183':
        m_ = re.search(r'<gml:pos[^>]*>([^<]+)', x)
        if m_ and near(numbers(m_.group(1)), HALF - 200): berth(*numbers(m_.group(1))[0], 60, 0, 9, 34)
for w in ways.values():
    if w[1].get('building') == 'boathouse' and len(w[0]) > 3: berth(*line(w).mean(0), 60, 0, 9, 34)
log('jetties', len(moor), 'piers', len(piers))
# Ships at the quay: moved to the nearest stretch that is long enough, and laid alongside.
for v, e, n, scale, long, beam in P.get('alongside', []):
    e -= E0; n -= N0; best = min((s for q in quays for s in q if math.hypot(s[2] - s[0], s[3] - s[1]) > 220), key=lambda s: math.hypot((s[0] + s[2]) / 20 - e, (s[1] + s[3]) / 20 - n))
    a, b = np.array(best[:2]) / 10, np.array(best[2:4]) / 10; d = (b - a) / math.hypot(*(b - a)); t = float(np.clip((np.array([e, n]) - a) @ d, 0, math.hypot(*(b - a)))); o = -np.array(best[5:7]) / 100; q = a + d * t + o * (beam / 2 + 1.6)
    ships.append(dict(vessel=v, scale=scale, e=round(q[0] * 10), n=round(q[1] * 10), course=round(math.atan2(d[0], d[1]) * 1000), months=list(range(1, 13)))); print(v, 'moved', round(math.hypot(*(q - [e, n]))), 'm', flush=True)
