"""Streams, ropeways, power lines, climbing paths, wind turbines, mirrors and named points."""
import json, math, re
import numpy as np
from shapely.geometry import LineString
from scipy import ndimage as nd
from source import at, dtm, E0, features, FINE, geo, HALF, line, log, N0, near, numbers, P, points, rings, streams, ways
from buildings import rise
from roads import pack_line

# ---------------------------------------------------------------- streams
rivers = []
for w, r in streams:
    p = np.c_[r, at(dtm, r[:, 0], r[:, 1])]; p = p[np.abs(p[:, :2]).max(1) < HALF - 60]
    if len(p) < 3: continue
    d = np.r_[0, np.hypot(*np.diff(p[:, :2], axis=0).T).cumsum()]
    if d[-1] < 150: continue
    s = np.arange(0, d[-1], 14.); e, n = np.interp(s, d, p[:, 0]), np.interp(s, d, p[:, 1])
    z = np.min([at(dtm, e + a, n + b) for a in (-3, 0, 3) for b in (-3, 0, 3)], 0)
    if z[0] < z[-1]: e, n, z = e[::-1], n[::-1], z[::-1]
    z = np.minimum.accumulate(z) - .15
    rivers.append(dict(w={2: .9, 3: 3.2}.get(w, 2), p=pack_line(np.c_[e, n, z, np.ones(len(z))])[:3]))
log('streams', len(rivers), sum(len(r['p'][0]) for r in rivers))

# ---------------------------------------------------------------- ropeways, power lines, paths of steel
def pylon_height(q): return float(at(nd.maximum_filter(rise[max(0, int((HALF - q[1]) / FINE) - 6):int((HALF - q[1]) / FINE) + 7, max(0, int((q[0] + HALF) / FINE) - 6):int((q[0] + HALF) / FINE) + 7], 9), 0, 0, 1, 6.5)[0])
ropes = []
for i, w in ways.items():
    t = w[1]; kind = t.get('aerialway') or t.get('disused:aerialway') or t.get('abandoned:aerialway')
    if not kind or kind in ('station', 'pylon', 'zip_line', 'goods') : continue
    p = line(w)
    if len(p) < 2 or np.hypot(*(p[-1] - p[0])) < 120: continue
    g = at(dtm, p[:, 0], p[:, 1])
    ropes.append(dict(id=i, kind=kind, name=t.get('name', ''), p=[[round(float(a) * 10), round(float(b) * 10), round(float(z) * 10), round(min(max(pylon_height((a, b)), 3), 60) * 10)] for (a, b), z in zip(p, g)]))
# Cable cars that only the topographic map has.
for kind, x in features('BygningerOgAnlegg'):
    if kind == 'Taubane' and 'taubane' in P:
        for r in rings(x):
            if near(r, HALF - 60) and LineString(r).length > 300 and not any(np.hypot(*(np.array(q['p'])[:, :2] / 10 - r[0]).T).min() < 250 for q in ropes):
                g = at(dtm, r[:, 0], r[:, 1]); r, g = (r, g) if g[0] < g[-1] else (r[::-1], g[::-1])
                ropes.append(dict(id='n50', kind='cable_car', name=P.get('taubane', ''), p=[[round(float(a) * 10), round(float(b) * 10), round(float(z) * 10), round(min(max(pylon_height((a, b)), 3), 60) * 10)] for (a, b), z in zip(r, g)]))
log('ropeways', [(r['kind'], r['name'], len(r['p'])) for r in ropes])
power = []
for kind, x in features('BygningerOgAnlegg'):
    if kind == 'LuftledningLH':
        for r in rings(x):
            if not near(r, HALF - 50) or LineString(r).length < 300: continue
            out = [r[0]]
            for a, b_ in zip(r, r[1:]):
                L = np.hypot(*(b_ - a)); k = max(1, int(round(L / 230))); out += [a + (b_ - a) * i / k for i in range(1, k + 1)]
            out = np.array([q for q in out if np.abs(q).max() < HALF - 30])
            if len(out) > 1: power.append([[round(float(v) * 10) for v in out[:, 0]], [round(float(v) * 10) for v in out[:, 1]]])
ferrata = []
for i, w in ways.items():
    t = w[1]
    if t.get('highway') in ('via_ferrata', 'ladder') or 'ferrata' in json.dumps(t).lower():
        p = line(w)
        if len(p) < 2: continue
        ferrata.append(dict(kind='bridge' if t.get('bridge') else 'ladder' if t.get('highway') == 'ladder' else 'path' if t.get('highway') in ('path', 'footway') else 'route', name=t.get('name', ''), p=[[round(float(a) * 10), round(float(b) * 10), round(float(z) * 10)] for (a, b), z in zip(p, at(dtm, p[:, 0], p[:, 1]))]))
turbines = []
if P.get('wind'):
    farms = [(*[a - b for a, b in zip(geo.transform(lo, la), (E0, N0))], hub, rotor) for la, lo, hub, rotor in P['wind']]
    for kind, x in features('BygningerOgAnlegg'):
        if kind == 'Vindkraftverk':
            e, n = numbers(re.search(r'<gml:pos[^>]*>([^<]+)', x).group(1))[0]; f = min(farms, key=lambda f: math.hypot(f[0] - e, f[1] - n)); turbines.append([round(e * 10), round(n * 10), f[2], f[3]])
    log('turbines', len(turbines))
mirrors = [[round(q[0] * 10), round(q[1] * 10)] for q, t in points.values() if t.get('power') == 'heliostat']
marks = [dict(id=i, t={k: t[k] for k in t if k in ('name', 'man_made', 'tourism', 'natural', 'historic', 'amenity', 'ele', 'free_flying:site')}, p=[round(q[0] * 10), round(q[1] * 10)]) for i, (q, t) in points.items() if t.get('natural') == 'peak' or 'free_flying:site' in t]
