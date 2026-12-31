"""Houses, halls, tanks: outline, height and ridge from the scan; what they are from the maps."""
import collections, glob, math, re
import cv2
import numpy as np
from shapely.geometry import Polygon
from scipy import ndimage as nd
from source import areas, at, CELL, dom, dtm, E0, features, field, FINE, HALF, line, log, N0, near, numbers, P, raster, raw, rings, ways

# ---------------------------------------------------------------- buildings
rise = dom - dtm
KIND = dict(house=0, barn=1, cabin=2, block=3, church=4, shed=5, rorbu=6, hall=7, town=8)
old = [(e - E0, n - N0, r) for e, n, r in P.get('old', [])]     # old wooden quarters: centre and radius
in_old = lambda q: any(math.hypot(q[0] - e, q[1] - n) < r for e, n, r in old)
def osm_kind(t, area):
    b = t.get('building', 'yes')
    if b in ('church', 'chapel') or t.get('amenity') == 'place_of_worship': return 'church'
    if b in ('barn', 'farm_auxiliary', 'cowshed', 'stable'): return 'barn'
    if b in ('cabin', 'hut', 'bungalow'): return 'cabin'
    if b in ('garage', 'garages', 'shed', 'boathouse', 'carport', 'service', 'roof', 'outbuilding'): return 'shed'
    if b in ('industrial', 'warehouse', 'container', 'hangar', 'transportation', 'riding_hall', 'sports_hall', 'sports_centre'): return 'hall'
    if b in ('apartments', 'industrial', 'commercial', 'retail', 'warehouse', 'school', 'hotel', 'office', 'public', 'hospital', 'train_station', 'sports_hall', 'kindergarten', 'civic') or area > 420: return 'block'
    return 'house' if area > 45 else 'shed'
def n50_kind(code, area):
    c = int(code or 0)
    if c == 671: return 'church'      # 672 and up are prayer houses and chapels of rest, which have no tower
    if 240 <= c < 250: return 'barn'
    if 160 <= c < 180: return 'cabin'
    if 180 <= c < 200: return 'shed'
    if 210 <= c < 240 and area > 150: return 'hall'
    if c >= 140 and c < 160 or c >= 200: return 'block' if area > 260 else 'house'
    return 'house' if area > 45 else 'shed'

buildings, taken = [], raster([], FINE)
works = raster(areas['Industriområde'], CELL) > 0       # large unnamed buildings there are halls
def add(rect, kind, outline=None, paint=None):
    (cx, cy), (w, d), ang = rect            # metres, angle of the w axis from east, radians, anticlockwise
    if w > d: w, d, ang = d, w, ang + math.pi / 2     # ridge runs along the long side d
    if abs(cx) > HALF - 40 or abs(cy) > HALF - 40 or w < 2: return
    u, v = np.meshgrid(np.linspace(-.42, .42, 7), np.linspace(-.42, .42, 9))
    e = cx + u * w * math.cos(ang) - v * d * math.sin(ang); n = cy + u * w * math.sin(ang) + v * d * math.cos(ang)
    top = at(rise, e.ravel(), n.ravel()); g = at(dtm, e.ravel(), n.ravel())
    ok = top[top > 1.4]
    base = float(np.percentile(g, 30)); low = float(g.min())
    if len(ok) < 12: ridge, eaves = {'shed': (3.4, 2.4), 'cabin': (4.6, 2.7), 'barn': (9, 5), 'block': (7, 7), 'hall': (8, 8), 'town': (8.6, 5.6)}.get(kind, (7.2, 4.8))
    else:
        ridge = float(np.percentile(ok, 88)); side = at(rise, *(q.ravel() for q in (cx + np.array([-.40, .40]) [:, None] * w * math.cos(ang) - v[:, 0] * d * math.sin(ang), cy + np.array([-.40, .40])[:, None] * w * math.sin(ang) + v[:, 0] * d * math.cos(ang))))
        eaves = float(np.median(side[side > 1])) if (side > 1).sum() > 4 else ridge * .7
    ridge = min(max(ridge, 2.4), {'church': 60, 'block': 60, 'hall': 60, 'shed': 6, 'cabin': 7.5, 'house': 11.5}.get(kind, 14)); eaves = min(max(eaves - .3, 2.1, ridge * .45), ridge)
    # A roof steeper than about 50 degrees is noise from trees; a nearly flat one is flat.
    eaves = max(eaves, ridge - w * .5 * 1.15)
    if ridge - eaves < .8 and kind in ('house', 'cabin', 'barn', 'rorbu', 'shed', 'town'): eaves = max(2.1, ridge - w * .3)
    if kind == 'block' and w > 13 or kind == 'hall' and (outline or ridge - eaves < .9): eaves = ridge
    turn = ang % math.pi
    if kind == 'church':
        # The tower stands at the south end of the long axis, or with half a turn at the other: where the scan is highest, or else in the west.
        a, b = np.meshgrid(np.linspace(-.3, .3, 5) * w, np.linspace(.3, .55, 7) * d)
        end = lambda s: (cx - s * b.ravel() * math.sin(turn), cy + s * b.ravel() * math.cos(turn)); one, two = (float(np.max(at(rise, *end(s)))) for s in (-1, 1))
        if two - one > 1.5 or abs(two - one) <= 1.5 and math.sin(turn) > 0: turn += math.pi
    buildings.append([round(cx * 10), round(cy * 10), round(w * 10), round(d * 10), round(turn * 1000), round(base * 10), round((base - low + .5) * 10), round(eaves * 10), round(ridge * 10), KIND[kind]] + ([outline or 0, *paint] if paint else [outline] if outline else []))
def rect_of(p):
    (cx, cy), (w, h), a = cv2.minAreaRect(np.asarray(p, 'f4').reshape(-1, 1, 2)); return (cx, cy), (w, h), math.radians(a)
def place(p, kind_of, paint=None):
    poly = Polygon(p).buffer(0)
    if poly.is_empty or poly.area < 9: return
    if poly.geom_type != 'Polygon': poly = max(poly.geoms, key=lambda g: g.area)
    r = rect_of(np.array(poly.exterior.coords)); full = r[1][0] * r[1][1]
    kind = kind_of(poly.area)
    if kind == 'block' and max(abs(r[0][0]), abs(r[0][1])) < HALF - 60 and works[int((HALF - r[0][1]) / CELL), int((r[0][0] + HALF) / CELL)]: kind = 'hall'
    if kind in ('house', 'block', 'hall') and poly.area < 430 and in_old(r[0]): kind = 'town'
    q = np.array(poly.simplify(.7).exterior.coords)
    odd = poly.area / max(full, 1) < .78 and poly.area > 140 and len(q) < 30 and kind != 'church'
    add(r, kind, [round(float(v) * 10) for v in q[:-1].ravel()] if odd else None, paint)
    raster([[q]], FINE, 1, taken)
tanks = []
for i, w in ways.items():
    if len(w[0]) < 4 or not ('building' in w[1] or w[1].get('man_made') in ('storage_tank', 'silo', 'water_tower')): continue
    p = line(w)
    if len(p) < 4 or np.abs(p.mean(0)).max() > HALF - 60: continue
    if w[1].get('man_made') in ('storage_tank', 'silo', 'water_tower') or w[1].get('building') in ('digester', 'silo', 'slurry_tank'):
        c = p[:-1].mean(0); r = math.sqrt(max(Polygon(p).buffer(0).area, 1) / math.pi); u = np.linspace(-.5, .5, 5); a, b = np.meshgrid(u * r, u * r)
        up_ = float(np.percentile(at(rise, c[0] + a.ravel(), c[1] + b.ravel()), 70)); raster([[p]], FINE, 1, taken)
        tanks.append([round(c[0] * 10), round(c[1] * 10), round(r * 10), round(float(at(dtm, c[0] + a.ravel(), c[1] + b.ravel()).min()) * 10), round(max(up_, r * .9, 3) * 10), {'silo': 1, 'water_tower': 2}.get(w[1].get('man_made'), 0)])
    elif i in P.get('replace', ()): raster([[p]], FINE, 1, taken)      # modelled by hand, see landmarks/ of the map
    else: place(p, lambda a, t=w[1]: osm_kind(t, a), P.get('paint', {}).get(i))
log('tanks', len(tanks))
mapped = len(buildings)
nearby = nd.binary_dilation(taken > 0, iterations=4)
labels = None
def stand(e, n, code, sure=True):
    """A building known only by a point and its type. The scan tells how large it is; if it sees nothing there, only those we are `sure` of are built."""
    if max(abs(e), abs(n)) > HALF - 60: return
    c, q = int((e + HALF) / FINE), int((HALF - n) / FINE)
    if nearby[q, c] or taken[q, c]: return
    win = rise[q-14:q+15, c-14:c+15] > 2.1
    lab, k = nd.label(win); near_mid = lab[10:19, 10:19]; ids = np.unique(near_mid[near_mid > 0])
    best = None
    for i in ids:
        yx = np.argwhere(lab == i); a = len(yx) * FINE ** 2
        if 24 < a < 900:
            rc = rect_of(np.stack([e + (yx[:, 1] - 14) * FINE, n - (yx[:, 0] - 14) * FINE], 1)); f = a / max((rc[1][0] + 2) * (rc[1][1] + 2), 1)
            if f > .62 and (best is None or a > best[0]): best = (a, (rc[0], (rc[1][0] + 1.2, rc[1][1] + 1.2), rc[2]))
    if best and best[0] > 260 and n50_kind(code, 80) in ('house', 'cabin', 'shed'): best = None      # trees, or a hole in the scan by the water
    if best: add(best[1], n50_kind(code, best[0]))
    elif not sure: return
    else:
        # Lie along the slope when the scan tells nothing.
        gx, gy = at(dtm, e + 6, n)[0] - at(dtm, e - 6, n)[0], at(dtm, e, n + 6)[0] - at(dtm, e, n - 6)[0]
        k = n50_kind(code, 80); add(((e, n), {'cabin': (6.5, 9), 'shed': (4, 6), 'barn': (10, 18)}.get(k, (8, 10)), math.atan2(gy, gx)), k)
    b = buildings[-1]; cv2.circle(taken, (c, q), 4, 1, -1)
for kind, x in features('BygningerOgAnlegg'):
    if kind != 'Bygning': continue
    r = rings(x); code = field(x, 'bygningstype')
    if r:
        p = r[0]
        if near(p, HALF - 60) and not at(taken.astype('f4'), *p.mean(0))[0] > .3: place(p, lambda a: n50_kind(code, a))
        continue
    m = re.search(r'<gml:pos[^>]*>([^<]+)', x)
    if m: stand(*numbers(m.group(1))[0], code)
# The building register knows every house and garage, also those no map has drawn yet.
known = len(buildings)
for f in P.get('register', []):
    text = open(glob.glob(f'{raw}/*{f}*MatrikkelenBygning_GML.gml')[0], encoding='utf8').read()
    for x in re.split(r'<gml:featureMember>', text)[1:]:
        m = re.search(r'<gml:pos[^>]*>([^<]+)', x); code = field(x, 'bygningstype') or '999'
        if m and field(x, 'bygningsstatus') in ('TB', 'FA', 'MB'): stand(*numbers(m.group(1))[0], code, code not in ('181', '182', '249', '999'))
log('from the register', len(buildings) - known)
log('buildings', mapped, 'mapped,', len(buildings), 'in all', collections.Counter(b[9] for b in buildings))
