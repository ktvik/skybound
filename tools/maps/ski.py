"""Ski runs and tracks."""
import collections
import numpy as np
from source import at, dtm, features, HALF, line, log, near, rings, ways

# Ski runs from top to bottom, and tracks; a run drawn as an area is reduced to the line down its middle.
pistes = []
def piste(p, kind, lit):
    p = p[np.abs(p).max(1) < HALF - 60]
    if len(p) < 2: return
    if kind == 'downhill':
        z = at(dtm, p[:, 0], p[:, 1])
        if np.hypot(*(p[0] - p[-1])) < 2 and len(p) > 5:
            q = p[:-1]; z = z[:-1]; a = int(z.argmax()); q = np.roll(q, -a, 0); z = np.roll(z, -a); b = int(z.argmin())
            if b < 2 or b > len(q) - 2: return
            half = lambda c: np.stack([np.interp(np.linspace(0, 1, 24), np.r_[0, np.hypot(*np.diff(c, axis=0).T).cumsum()] / np.hypot(*np.diff(c, axis=0).T).sum(), c[:, k]) for k in (0, 1)], 1)
            p = (half(q[:b + 1]) + half(np.r_[q[b:], q[:1]][::-1])) / 2; z = at(dtm, p[:, 0], p[:, 1])
        if z[0] < z[-1]: p = p[::-1]; z = z[::-1]
        if z[0] - z[-1] < 25: return
    d = np.r_[0, np.hypot(*np.diff(p, axis=0).T).cumsum()]
    if d[-1] < 150: return
    s = np.arange(0, d[-1], 9.); pistes.append(dict(kind=kind, lit=bool(lit), p=[[round(float(v) * 10) for v in np.interp(s, d, p[:, k])] for k in (0, 1)]))
for w in ways.values():
    t = w[1].get('piste:type')
    if t in ('downhill', 'nordic', 'sled') and len(w[0]) > 1: piste(line(w), 'nordic' if t == 'nordic' else 'downhill', w[1].get('piste:lit') == 'yes')
drawn = [np.array(q['p']).T / 10 for q in pistes if q['kind'] == 'nordic']
for kind, x in features('BygningerOgAnlegg'):
    if kind == 'Lysløype':
        for r in rings(x):
            if near(r, HALF - 60) and not any(np.hypot(*(q - r[len(r) // 2]).T).min() < 25 for q in drawn): piste(r, 'nordic', True)
log('ski', collections.Counter((q['kind'], q['lit']) for q in pistes), round(sum(len(q['p'][0]) for q in pistes) * 9 / 1000), 'km')
