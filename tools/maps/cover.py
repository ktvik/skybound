"""Woods, and what the ground is used for."""
import math, os
import numpy as np
from scipy import ndimage as nd
from maps import WIDE_N
from source import areas, CELL, dtm, FINE, line, log, P, raster, raw, SIDE, ways
from terrain import ground, level, sea8
from buildings import buildings, KIND, rise, taken
from town import apron

# ---------------------------------------------------------------- woods and fields
def up(m, k): return np.repeat(np.repeat(m, k, 0), k, 1)
slope = np.hypot(*np.gradient(nd.uniform_filter(dtm, 3), FINE))
high = np.clip(rise, 0, 40)
high[nd.binary_dilation(taken > 0, iterations=2)] = 0
high[slope > 1.7] = 0
yards = [[line(w)] for w in ways.values() if len(w[0]) > 3 and (w[1].get('landuse') == 'cemetery' or w[1].get('amenity') == 'grave_yard') and len(line(w)) > 2]
high[raster(yards, FINE) > 0] = 0      # trees in churchyards are few and known one by one
wet2 = up((~np.isnan(level) & nd.binary_erosion(~np.isnan(level))) | sea8, 4); high[wet2] = 0
tree = nd.binary_opening(high > 2, np.ones((2, 2)))
high = np.where(tree, high, 0)
k = 8; n16 = SIDE // FINE // 8
cover = tree.reshape(n16, k, n16, k).mean((1, 3))
tall = np.zeros((n16, n16), 'f4'); blocks = high.reshape(n16, k, n16, k).transpose(0, 2, 1, 3).reshape(n16, n16, k * k)
tall = np.percentile(blocks, 92, axis=2); tall = np.where(tall < 2, blocks.max(2), tall)
cover8, tall8 = np.round(np.clip(cover * 1.15, 0, 1) * 31) * 8, np.clip(tall, 0, 40)
CLASS = [('Myr', 3), ('ÅpentOmråde', 0), ('Tettbebyggelse', 2), ('Industriområde', 7), ('DyrketMark', 1), ('SportIdrettPlass', 6), ('Golfbane', 6), ('Gravplass', 6), ('Steinbrudd', 7), ('Steintipp', 7), ('SnøIsbre', 5), ('Lufthavn', 6), ('Rullebane', 6)]
land = np.zeros_like(ground, 'u1')
for k_, v in CLASS: raster(areas[k_], CELL, v, land)
raster(yards, CELL, 6, land)
paved = [[line(w)] for w in ways.values() if len(w[0]) > 3 and w[0][0] == w[0][-1] and (w[1].get('amenity') == 'parking' or w[1].get('aeroway') in ('apron', 'helipad') or (w[1].get('highway') in ('pedestrian', 'service') and w[1].get('area') == 'yes') or w[1].get('landuse') in ('retail',) or w[1].get('place') == 'square')]
raster([p for p in paved if len(p[0]) > 2], CELL, 8, land)
if P.get('town'):
    # Streets, yards and quays fill the ground between houses that stand close, and along the harbour.
    near = lambda m: nd.uniform_filter(m.astype('f4'), int(40 / FINE)).reshape(SIDE // CELL, CELL // FINE, SIDE // CELL, CELL // FINE).mean((1, 3))
    # Villas stand in their gardens; it is between shops, halls and old wooden rows that the ground is paved.
    def corners(b): c, s, w, d = math.cos(b[4] / 1000), math.sin(b[4] / 1000), b[2] / 20, b[3] / 20; return np.array([[b[0] / 10 + u * w * c - v * d * s, b[1] / 10 + u * w * s + v * d * c] for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    urban = near(raster([[corners(b)] for b in buildings if b[9] in (KIND['block'], KIND['hall'], KIND['town'])], FINE)); homes = near(taken)
    ap = apron.reshape(SIDE // CELL, CELL // FINE, SIDE // CELL, CELL // FINE).max((1, 3)) > 0
    land[((urban > .2) | ap | (land == 7)) & (ground > .2)] = 8
    land[(land == 0) & (homes > .05) & (ground > .2)] = 2      # gardens and parks between them
if os.path.exists(f'{raw}/widedom.npy'):
    dd = np.load(f'{raw}/widedom.npy') - np.load(f'{raw}/widedtm.npy'); m = ((dd > 2.5) & (dd < 45)).astype('f4')
    wcover = nd.uniform_filter(m, 5)[::2, ::2]
else: wcover = np.zeros((WIDE_N, WIDE_N), 'f4')
wcover = np.round(np.clip(wcover * 1.1, 0, 1) * 15) * 17
log('woods', round(float(cover.mean()), 2), 'wide', round(float(wcover.mean() / 255), 2), 'farm', round(float((land == 1).mean()), 3))
