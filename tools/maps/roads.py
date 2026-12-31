"""Roads joined into long lines with their heights, bridges and tunnels."""
import collections, pickle
import numpy as np
from scipy import ndimage as nd
from source import at, dtm, E0, HALF, line, log, N0, raw, ways

# ---------------------------------------------------------------- roads
def wkt(s): return np.array([[float(v) for v in p.split()[:3]] + ([0] if len(p.split()) < 3 else []) for p in s[s.index('(')+1:s.rindex(')')].strip('()').split(',')]) - [E0, N0, 0]
nv = pickle.load(open(f'{raw}/nvdb.pkl', 'rb'))
prop = lambda o, k: next((p['verdi'] for p in o.get('egenskaper', []) if p['navn'] == k and 'verdi' in p), None)
def lookup(kind, key):
    """Value of a road property by link sequence and position."""
    m = collections.defaultdict(list)
    for o in nv[kind]:
        v = prop(o, key)
        if v is None: continue
        for s in (o.get('lokasjon') or {}).get('stedfestinger', []): m[s.get('veglenkesekvensid')].append((s.get('startposisjon', 0), s.get('sluttposisjon', 1), v))
    return lambda l: next((v for a, b, v in m[l['veglenkesekvensid']] if a <= (l['startposisjon'] + l['sluttposisjon']) / 2 <= b), None)
aadt, width, limit = lookup('aadt', 'ÅDT, total'), lookup('width', 'Kjørebanebredde'), lookup('limit', 'Fartsgrense')
WIDTH = dict(E=6.6, R=6.4, F=5.8, K=4.8, P=3.2, S=3)
groups = collections.defaultdict(list)
for l in nv['links']:
    v = (l.get('vegsystemreferanse') or {}).get('vegsystem') or {}; cat = v.get('vegkategori', 'P')
    if l['typeVeg'] not in ('Enkel bilveg', 'Kanalisert veg', 'Rundkjøring', 'Rampe') or l['detaljnivå'] in ('Vegtrase', 'Kjørefelt'): continue
    if v.get('fase', 'V') != 'V': continue
    p = wkt(l['geometri']['wkt'])
    if len(p) < 2: continue
    med = {'U': -1, 'L': 0}.get(l['geometri'].get('medium') or l.get('medium') or '', 1)
    one = l['typeVeg'] == 'Kanalisert veg'
    w = width(l) or WIDTH.get(cat, 4)
    if one: w = min(w, 4.2)
    z = p[:, 2]; g = at(dtm, p[:, 0], p[:, 1])
    if med == 1: z = np.where((np.abs(z - g) > 2.5) | (z < -10), g, z)
    ref = f"{cat}{v.get('nummer', 0)}" if cat in 'ERF' else cat
    groups[(ref, bool(one), l['typeVeg'] == 'Rundkjøring')].append((np.c_[p[:, :2], z], med, w, limit(l) or (80 if cat in 'ERF' else 50 if cat == 'K' else 30), aadt(l) or 0))
def chain(parts):
    """Joins pieces end to end; every point keeps its own bridge or tunnel flag."""
    ends = collections.defaultdict(list); key = lambda q: (round(q[0] / 1.5), round(q[1] / 1.5))
    for i, a in enumerate(parts): ends[key(a[0][0])].append((i, 0)); ends[key(a[0][-1])].append((i, 1))
    used = set(); out = []
    def grow(i, end):
        run = []
        while True:
            p = parts[i][0][-1 if end else 0]; k = [(j, e) for j, e in ends[key(p)] if j not in used]
            if not k: return run
            d = parts[i][0][-1 if end else 0][:2] - parts[i][0][-2 if end else 1][:2]
            def turn(c):
                a = parts[c[0]][0]; q = (a[1] - a[0] if c[1] == 0 else a[-2] - a[-1])[:2]; return -float(d @ q) / (np.linalg.norm(d) * np.linalg.norm(q) + 1e-9)
            j, e = min(k, key=turn)
            if turn((j, e)) > -.3: return run
            used.add(j); run.append((j, e == 0)); i, end = j, e == 0
    for i in sorted(range(len(parts)), key=lambda i: -len(parts[i][0])):
        if i in used: continue
        used.add(i); fwd = grow(i, True); back = grow(i, False)
        seq = [(j, not f) for j, f in reversed(back)] + [(i, True)] + fwd
        pts = []
        for j, f in seq:
            a, med, w, v, q = parts[j]; a = a if f else a[::-1]
            for r in a[(1 if pts else 0):]: pts.append((*r, med, w, v, q))
            if len(pts) > 1 and med < 1: pts[-len(a)] = (*pts[-len(a)][:3], med, *pts[-len(a)][4:])
        out.append(np.array(pts))
    return out
def thin(p, tol=.35, longest=60):
    """Drop points that say nothing; keep changes between ground, bridge and tunnel."""
    keep = {0, len(p) - 1} | {i for i in range(1, len(p)) if p[i, 3] != p[i-1, 3]}
    cuts = sorted(keep)
    for a, b in zip(cuts, cuts[1:]):
        stack = [(a, b)]
        while stack:
            i, j = stack.pop()
            if j - i < 2: continue
            s = p[i, :3]; e = p[j, :3]; d = e - s; L = d @ d or 1; q = p[i+1:j, :3]; t = np.clip(((q - s) @ d) / L, 0, 1)
            m = np.linalg.norm((q - s - t[:, None] * d) * [1, 1, .7], axis=1); k = int(m.argmax())
            if m[k] > tol or L > longest ** 2: k = k if m[k] > tol else (j - i) // 2 - 1; k += i + 1; keep.add(k); stack += [(i, k), (k, j)]
    return p[sorted(keep)]
def smooth_z(p, reach):
    d = np.r_[0, np.hypot(*np.diff(p[:, :2], axis=0).T).cumsum()]
    if d[-1] < 8: return p
    s = np.arange(0, d[-1], 4.); z = np.interp(s, d, p[:, 2]); z = nd.gaussian_filter1d(z, reach / 4, mode='nearest'); p = p.copy(); p[:, 2] = np.interp(d, s, z); return p
pack_line = lambda p: [[round(float(v) * 10) for v in p[:, 0]], [round(float(v) * 10) for v in p[:, 1]], [round(float(v) * 10) for v in p[:, 2]], [int(v) for v in p[:, 3]]]
routes = []
for (ref, one, ring), parts in groups.items():
    for p in chain(parts):
        L = np.hypot(*np.diff(p[:, :2], axis=0).T).sum(); cat = ref[0]
        if L < (60 if cat == 'P' else 25) or np.abs(p[:, :2]).max(1).min() > HALF: continue
        p = p[np.abs(p[:, :2]).max(1) < HALF - 30]
        if len(p) < 2: continue
        p = thin(smooth_z(p, 10), .5 if cat in 'PS' else .3)
        track = cat in 'PS' and float(np.median(p[:, 4])) < 4 and L > 180
        routes.append(dict(k='track' if track else 'road', c=cat, w=round(float(np.median(p[:, 4])), 1), v=int(np.median(p[:, 5])), q=int(np.max(p[:, 6])), one=one, p=pack_line(p)))
for w in ways.values():
    if w[1].get('aeroway') == 'runway' and len(w[0]) == len(line(w)) and w[0][0] != w[0][-1]:
        p = line(w); d = np.hypot(*(p[-1] - p[0])); t = np.linspace(0, 1, 21)[:, None]; q = p[0] + (p[-1] - p[0]) * t; z = np.polyval(np.polyfit(t[:, 0], at(dtm, q[:, 0], q[:, 1]), 2), t[:, 0])
        routes.append(dict(k='road', c='S', w=float(w[1].get('width', 25)), v=0, q=0, one=False, runway=True, p=pack_line(np.c_[q, z, np.ones(21)])))
for i, w in ways.items():
    if i.startswith('drawn') and w[1].get('highway') == 'footway':
        p = line(w); s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; t = np.linspace(0, s[-1], max(2, int(s[-1] / 6))); e, n = (np.interp(t, s, p[:, k]) for k in (0, 1))
        routes.append(dict(k='track', c='P', w=float(w[1].get('width', 2.5)), v=0, q=0, one=False, p=pack_line(np.c_[e, n, at(dtm, e, n), np.ones(len(t))])))
log('roads', len(routes), 'lines', sum(len(r['p'][0]) for r in routes), 'points', round(sum(np.hypot(np.diff(r['p'][0]), np.diff(r['p'][1])).sum() for r in routes) / 1e4), 'km')
