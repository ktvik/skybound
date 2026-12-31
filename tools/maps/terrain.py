"""Ground with beds dug under the water, the level of the water, and the wide country around."""
import cv2
import numpy as np
from scipy import ndimage as nd
from maps import WIDE, WIDE_N
from source import areas, CELL, dtm, FINE, HALF, log, P, raster, raw, SIDE

# ---------------------------------------------------------------- water
def slope_shore(g, level, wet, rim, off, cell):
    """Gives the ground one even slope through the shore line. With a steep bank on one side and a shallow bed on the
    other the line would follow the edges of the cells instead of the shore on the map."""
    bank = rim & (off > -1.6 * cell); bed = wet & (off < 1.6 * cell)
    if not bank.any(): return
    away = np.maximum(np.abs(off), .15 * cell)
    # Steepness as the bank has it, evened out along the shore.
    k = np.where(bank, np.clip((g - level) / away, .12, 1.2), 0); w = bank.astype('f4')
    k = nd.uniform_filter(k, 5) / np.maximum(nd.uniform_filter(w, 5), 1e-6); near = nd.uniform_filter(w, 5) > 1e-4
    line = level - k * off
    # Further up the bank the true ground takes over again.
    t = np.clip(-off / cell - .6, 0, 1)
    g[bank] = np.where(near, line * (1 - t) + np.maximum(g, line) * t, g)[bank]
    t = np.clip(off / cell - .6, 0, 1)
    g[bed] = np.where(near, line * (1 - t) + np.minimum(g, line) * t, g)[bed]

def water(d, cell, half=HALF, centre=(0, 0)):
    """Dig beds under lakes, rivers and sea. Returns the ground and the level of fresh water (nan where dry)."""
    lake = raster(areas['Innsjø'] + areas['InnsjøRegulert'], cell, half=half, centre=centre) > 0
    river = (raster(areas['Elv'], cell, half=half, centre=centre) > 0) & ~lake
    sea = (raster(areas['Havflate'], cell, half=half, centre=centre) > 0)
    if P.get('sea', True): sea |= (d <= .25) & (nd.binary_dilation(sea, iterations=3) | (d <= 0.01))
    lake &= ~sea; river &= ~sea
    def inside(m, polys):
        # Metres from the shore, positive on water, finer than the grid: that keeps shore lines smooth.
        if cell <= FINE: return nd.gaussian_filter((nd.distance_transform_edt(m) - nd.distance_transform_edt(~m)) * cell, 1.2)
        f = raster(polys, FINE, half=half, centre=centre) > 0
        d = cv2.distanceTransform(f.astype('u1'), cv2.DIST_L2, 5) - cv2.distanceTransform((~f).astype('u1'), cv2.DIST_L2, 5); k = int(cell / FINE)
        return (d.reshape(m.shape[0], k, m.shape[1], k).mean((1, 3)) * FINE)
    level = np.full(d.shape, np.nan, 'f4'); g = d.copy()
    # Metres from the nearest shore, positive on water. All water in one: where a river meets a lake there is no shore.
    off = inside(lake | river | sea, areas['Innsjø'] + areas['InnsjøRegulert'] + areas['Elv'] + areas['Havflate'])
    ids, n = nd.label(lake)
    if n:
        med = nd.median(d, ids, np.arange(1, n + 1)); level[lake] = np.asarray(med, 'f4')[ids[lake] - 1]
        g[lake] = level[lake] - np.clip(off[lake] * .16, -.3, 28)
    if river.any():
        # Water runs on the lowest smooth surface under the noise in the scan.
        k = max(3, int(24 / cell) | 1)
        low = nd.uniform_filter(nd.minimum_filter(np.where(river, d, 1e4), 3 if cell > 4 else 5), 1); low = np.where(low > 9e3, d, low)
        w = river.astype('f4'); s = nd.uniform_filter(low * w, k) / np.maximum(nd.uniform_filter(w, k), 1e-6)
        level[river] = s[river]
        g[river] = level[river] - np.clip(.1 + off[river] * .2, -.2, 2.6)
    wet = lake | river
    if wet.any():
        # The surface reaches one cell under the bank, so the ground itself draws the shore line.
        reach = max(1, int(round(8 / cell)))
        dist, idx = nd.distance_transform_edt(~wet, return_indices=True)
        rim = (dist <= reach * 1.5) & ~wet & ~sea
        level[rim] = level[tuple(i[rim] for i in idx)]
        g[rim] = np.maximum(g[rim], level[rim] + .1 + .12 * dist[rim] * cell)
        slope_shore(g, level, wet, rim, off, cell)
    if sea.any():
        # Tidal flats that the scan has at sea level count as sea, too.
        out = np.maximum(off, np.where(nd.binary_erosion(sea, iterations=2), nd.distance_transform_edt(sea) * cell, -9))
        g[sea] = -np.clip(out[sea] * P.get('shelf', .16) + .05, -.3, 90)
        shore = nd.binary_dilation(sea, iterations=2) & ~sea & ~wet
        g[shore] = np.maximum(g[shore], .35)
        edge = np.where(sea, np.maximum(out, .3 * cell * (out <= 0)), np.minimum(out, -.15 * cell))
        slope_shore(g, np.zeros_like(g), sea, nd.binary_dilation(sea) & ~sea & ~wet, edge, cell)
    return g, level, sea
d8 = dtm.reshape(SIDE // CELL, CELL // FINE, SIDE // CELL, CELL // FINE).mean((1, 3))
ground, level, sea8 = water(d8, CELL)
log('water', int((~np.isnan(level)).sum() * CELL ** 2 / 1e6), 'km2 fresh', int(sea8.sum() * CELL ** 2 / 1e6), 'km2 sea')

wide = np.load(f'{raw}/wide.npy'); wide = np.where(wide > -100, wide, 0)
wsea = wide <= .3
wc = WIDE / WIDE_N
wide = np.where(wsea, -np.minimum(nd.distance_transform_edt(wsea) * wc * .12 + .6, 90), np.maximum(wide, .5)).astype('f4')
# Lakes out there show as perfectly level ground.
flat = (nd.maximum_filter(wide, 3) - nd.minimum_filter(wide, 3) < .06) & ~wsea
flat = nd.binary_dilation(flat, iterations=1) & (np.abs(wide - nd.median_filter(wide, 5)) < .05) & ~wsea
ids, k_ = nd.label(flat); flat &= nd.sum_labels(flat, ids, np.arange(k_ + 1))[ids] >= 14
wlevel = np.where(flat, wide, np.nan); wide = np.where(flat, wide - 6, wide)
rim = nd.binary_dilation(flat) & ~flat & ~wsea
idx = nd.distance_transform_edt(~flat, return_distances=False, return_indices=True)
if flat.any(): wlevel[rim] = wide[tuple(i[rim] for i in idx)] + 6; wide[rim] = np.maximum(wide[rim], wlevel[rim] + 1.5)
