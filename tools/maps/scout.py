"""Prints slope, aspect and drop around possible take-offs, to help choose sites."""
import sys, numpy as np
from maps import grid, read
from pyproj import Transformer
name, cache = sys.argv[1], sys.argv[2]; P = read(name); SIDE, _, F = grid(P); H = SIDE / 2; M = SIDE // F // 1024
geo = Transformer.from_crs(4258, 25833, always_xy=True); back = Transformer.from_crs(25833, 4258, always_xy=True)
D = np.empty((M * 1024, M * 1024), 'f4')
for j in range(M):
    for i in range(M): D[j*1024:(j+1)*1024, i*1024:(i+1)*1024] = np.load(f'{cache}/{name}/dtm2_{i}_{j}.npy')
D[D < -100] = 0
def h(e, n):
    c = np.clip((np.asarray(e) - P['e'] + H) / F, 0, M * 1024 - 2).astype(int); r = np.clip((P['n'] + H - np.asarray(n)) / F, 0, M * 1024 - 2).astype(int); return D[r, c]
north = np.degrees(np.arctan2(*(np.array(geo.transform(P['lon'], P['lat'] + .01)) - np.array(geo.transform(P['lon'], P['lat'])))))
def report(label, e, n, r=120):
    """Best running ground near a point: 14-30 degrees, even, with a big drop ahead."""
    best = []
    for de in range(-r, r + 1, 6):
        for dn in range(-r, r + 1, 6):
            x, y = e + de, n + dn; z = h(x, y)
            gx, gy = (h(x + 12, y) - h(x - 12, y)) / 24, (h(x, y + 12) - h(x, y - 12)) / 24; s = np.degrees(np.arctan(np.hypot(gx, gy)))
            if not 12 < s < 32: continue
            a = np.arctan2(-gx, -gy); t = np.arange(0, 60, 4.); q = h(x + np.sin(a) * t, y + np.cos(a) * t); rough = np.abs(q - np.polyval(np.polyfit(t, q, 1), t)).max()
            far = [z - h(x + np.sin(a) * d, y + np.cos(a) * d) for d in (150, 400, 1000)]
            best.append((far[1] * .5 + far[0] - 25 * rough - .15 * np.hypot(de, dn) - 1.5 * abs(s - 22), x, y, z, s, (np.degrees(a) - north) % 360, rough, *far))
    best.sort(reverse=True)
    for b in best[:3]: print(label, 'e %.0f n %.0f h %.0f slope %.0f true heading %.0f rough %.1f drop %.0f %.0f %.0f' % b[1:])
def edge(label, e, n, r=250):
    """Sheer edges: greatest drop within a few metres."""
    X, Y = np.meshgrid(np.arange(e - r, e + r, 4), np.arange(n - r, n + r, 4)); Z = h(X, Y); out = []
    for k in range(24):
        a = k * np.pi / 12; f = lambda d: Z - h(X + np.sin(a) * d, Y + np.cos(a) * d)
        s = np.minimum(np.minimum(f(12) - 6, f(40) * .5 - 18), np.minimum(f(90) * .5 - 45, f(200) * .4 - 60)) ; i = np.unravel_index(s.argmax(), s.shape); out.append((s[i], X[i], Y[i], Z[i], (np.degrees(a) - north) % 360, *(f(d)[i] for d in (6, 12, 24, 40, 90, 200, 500, 1000))))
    out.sort(reverse=True)
    for b in out[:4]: print(label, 'EDGE score %.0f e %.0f n %.0f h %.0f true %.0f drops ' % b[:5] + ' '.join('%.0f' % v for v in b[5:]))
def fields(e, n, r=2500, top=6):
    """Level open ground for landings: dry, clear of trees and houses, some 120 m across."""
    from scipy import ndimage as nd
    O = np.empty_like(D)
    for j in range(M):
        for i in range(M): O[j*1024:(j+1)*1024, i*1024:(i+1)*1024] = np.load(f'{cache}/{name}/dom2_{i}_{j}.npy')
    c, q = int((e - P['e'] + H) / F), int((P['n'] + H - n) / F); k = r // F; r0, c0 = max(0, q - k), max(0, c - k); a = D[r0:q+k, c0:c+k]; o = O[r0:q+k, c0:c+k] - a
    s = np.hypot(*np.gradient(nd.uniform_filter(a, 9), F)); bad = nd.maximum_filter(((np.abs(o) > 1.5) | (a < 1.2) | (nd.maximum_filter(a, 9) - nd.minimum_filter(a, 9) < .06)).astype('u1'), 55)
    v = nd.uniform_filter(s, 55) + bad * 9
    for _ in range(top):
        i = np.unravel_index(v.argmin(), v.shape); x, y = P['e'] - H + (i[1] + c0) * F, P['n'] + H - (i[0] + r0) * F; print('field e %.0f n %.0f h %.0f slope %.1f%%' % (x, y, a[i], v[i] * 100)); v[max(0, i[0]-120):i[0]+120, max(0, i[1]-120):i[1]+120] = 9
