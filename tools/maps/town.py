"""A town in detail: quay walls, parked cars, graves, pitches and street lamps, and fences."""
import math
import cv2
import numpy as np
from shapely.geometry import Point, Polygon
from scipy import ndimage as nd
from source import areas, at, dtm, FINE, HALF, line, P, raster, ways
from buildings import rect_of, taken

# Quays: shore lines that stand straight up from the water beside houses, as the scan shows them.
quays, park, graves, pitches, lamps, fences = [], [], [], [], [], []
apron = None      # ground close behind the quays
if P.get('town'):
    fs = raster(areas['Havflate'], FINE) > 0; fs |= (dtm <= .3) & nd.binary_dilation(fs, iterations=4)
    used = nd.binary_dilation(cv2.resize(taken, None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA) > 0, iterations=4); firm = raster(areas['Industriområde'] + areas['Tettbebyggelse'], FINE * 4) > 0
    for c in cv2.findContours(cv2.medianBlur(fs.astype('u1'), 3), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)[0]:
        if len(c) < 12: continue
        c = cv2.approxPolyDP(c, 1.1, True)[:, 0].astype(float); c = np.c_[(c[:, 0] + .5) * FINE - HALF, HALF - (c[:, 1] + .5) * FINE]; run = []
        for a, b in zip(c, np.roll(c, -1, 0)):
            l = math.hypot(*(b - a)); ok = False
            if l > 7:
                d = (b - a) / l; t = np.arange(2, l, 3); m_ = a + d * t[:, None]; best = None
                for nx in ((-d[1], d[0]), (d[1], -d[0])):
                    g1, g2, g3 = (at(dtm, m_[:, 0] + nx[0] * s, m_[:, 1] + nx[1] * s) for s in (5, 9, 14))
                    if np.median(g1) > .7 and np.median(g1) < 4.6 and np.median(np.abs(g2 - g1)) < .45 and np.median(np.abs(g3 - g2)) < .7: best = (float(np.median(g1)), nx)
                if best:
                    j, i = np.clip(((HALF - m_[:, 1]) / FINE / 4).astype(int), 0, used.shape[0] - 1), np.clip(((m_[:, 0] + HALF) / FINE / 4).astype(int), 0, used.shape[0] - 1); ok = (used[j, i] | firm[j, i]).mean() > .5
            if ok: run.append((a, b, *best))
            if (not ok or b is c[0]) and run:
                if sum(math.hypot(*(q[1] - q[0])) for q in run) > 14: quays.append([[round(float(v) * 10) for v in q[0]] + [round(float(v) * 10) for v in q[1]] + [round(q[2] * 10), round(q[3][0] * 100), round(q[3][1] * 100)] for q in run])
                run = []
    apron = np.zeros_like(taken)
    for q in quays:
        for s in q: cv2.line(apron, *[(int((s[k] / 10 + HALF) / FINE), int((HALF - s[k + 1] / 10) / FINE)) for k in (0, 2)], 1, int(40 / FINE))
    print('quays', len(quays), 'runs', round(sum(math.hypot(s[2] - s[0], s[3] - s[1]) for q in quays for s in q) / 10), 'm', flush=True)
    rnd = np.random.default_rng(7); built = lambda e, n: taken[min(max(int((HALF - n) / FINE), 0), taken.shape[0] - 1), min(max(int((e + HALF) / FINE), 0), taken.shape[1] - 1)] > 0
    def spots(poly, dx, dy, share, keep):
        """Rows of things on an area, along its long side."""
        (cx, cy), (w, h), a = rect_of(poly); pg = Polygon(poly).buffer(-1.2)
        if w < h: w, h, a = h, w, a + math.pi / 2
        for y in np.arange(-h / 2 + dy * .4, h / 2, dy):
            for x in np.arange(-w / 2 + dx, w / 2 - dx / 2, dx):
                e, n = cx + x * math.cos(a) - y * math.sin(a), cy + x * math.sin(a) + y * math.cos(a)
                if rnd.random() < share and pg.contains(Point(e, n)) and not built(e, n): keep.append([round(e * 10), round(n * 10), round(float(at(dtm, e, n)[0]) * 10), round((a + (0 if rnd.random() < .5 else math.pi)) * 1000)])
    for w in ways.values():
        if len(w[0]) < 4 or w[0][0] != w[0][-1]: continue
        p = line(w)
        if len(p) < 4 or np.abs(p).max() > HALF - 100: continue
        if w[1].get('amenity') == 'parking': spots(p, 2.7, 8.2, .6, park)
        if w[1].get('amenity') == 'grave_yard' or w[1].get('landuse') == 'cemetery': spots(p, 2.2, 4, w[1].get('density', .75), graves)
        if w[1].get('leisure') in ('pitch', 'track') and Polygon(p).area > 700:
            (cx, cy), (a, b), g = rect_of(p); a, b, g = (a, b, g) if a > b else (b, a, g + math.pi / 2)
            pitches.append([round(cx * 10), round(cy * 10), round(a * 10), round(b * 10), round(g * 1000), round(float(np.median(at(dtm, p[:, 0], p[:, 1]))) * 10), int(b < 38 or w[1].get('sport', 'soccer') not in ('soccer', 'multi'))])
    drawn = [Polygon(line(w)).buffer(0) for i, w in ways.items() if i.startswith('drawn') and w[1].get('landuse') == 'cemetery']
    for r in areas['Gravplass']:
        if not any(Polygon(r[0]).buffer(0).intersects(q) for q in drawn): spots(r[0], 2.2, 4, .7, graves)
    house = nd.uniform_filter(cv2.resize((taken > 0).astype('f4'), None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA), 9)
    for w in ways.values():
        h_ = w[1].get('highway')
        if h_ in ('residential', 'primary', 'secondary', 'tertiary', 'trunk', 'unclassified') and w[1].get('tunnel') is None and w[1].get('lit') != 'no':
            p = line(w)
            if len(p) < 2: continue
            s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; half = {'primary': 5, 'trunk': 5, 'secondary': 4.4}.get(h_, 3.6)
            for t in np.arange(12, s[-1], 34):
                k = min(np.searchsorted(s, t), len(p) - 1); d = p[k] - p[k - 1]; d = d / max(np.hypot(*d), 1e-6); q = p[k - 1] + d * (t - s[k - 1]) + np.array([-d[1], d[0]]) * half
                if np.abs(q).max() > HALF - 100: continue
                deck = w[1].get('bridge') is not None
                if (deck or house[int((HALF - q[1]) / FINE / 4), int((q[0] + HALF) / FINE / 4)] > .06) and not built(*q): lamps.append([round(q[0] * 10), round(q[1] * 10), -9999 if deck else round(float(at(dtm, *q)[0]) * 10), round(math.atan2(d[0], -d[1]) * 1000)])
    print('parked', len(park), 'graves', len(graves), 'pitches', len(pitches), 'lamps', len(lamps), flush=True)

# Fences, stone walls and hedges somebody has drawn.
for i, w in ways.items():
    kind = w[1].get('barrier')
    if not i.startswith('drawn') or kind not in ('fence', 'wall', 'hedge', 'gate'): continue
    p = line(w); fences.append([w[1].get('fence_type', kind), [round(float(v) * 10) for v in p[:, 0]], [round(float(v) * 10) for v in p[:, 1]]])
