"""Cuts a finished map into pieces the game can fetch while flying:

    python3 tiles.py egersund
Reads packs/<id>.bin. Writes public/maps/<id>.bin (the coarse ground, and everything there is little of), and in public/maps/<id>/
    t<i>_<j>.bin   one square: fine ground, roads, streams and street furniture
    h<i>_<j>.bin   the houses of GROUP x GROUP squares, fetched further out than the rest
    lines.bin      every road and stream, for the overview map
Square 0, 0 lies in the south-west.
"""
import glob, os, sys
import numpy as np
from scipy.spatial import cKDTree
from maps import PACKS, WHOLE
from packfile import Writer, read

SIDE, GROUP, APRON, COARSE = 3840, 4, 3, 4
STREET = ['park', 'graves', 'lamps']


def coarse(a, k): h, w = a.shape; return a.reshape(h // k, k, w // k, k).swapaxes(1, 2).reshape(h // k, w // k, k * k)
def touches(p, box):
    e, n = np.asarray(p[0]) / 10, np.asarray(p[1]) / 10; a, b, c, d = box
    return bool(np.any((np.minimum(e[1:], e[:-1]) < c) & (np.maximum(e[1:], e[:-1]) > a) & (np.minimum(n[1:], n[:-1]) < d) & (np.maximum(n[1:], n[:-1]) > b)))


def on_road(head, ground, half):
    """Height, half width and bed for each point of the bus routes, which are only lines on the map."""
    P = [(r['p'][0][i] / 10, r['p'][1][i] / 10, r['p'][2][i], max(r['w'] / 2 + .35, 1.7), r['p'][3][i]) for r in head['routes'] for i in range(len(r['p'][0]))]
    P = np.array(P); tree = cKDTree(P[:, :2]); cell = 2 * half / ground.shape[0]
    for b in head.get('buses') or []:
        e, n = (np.array(q) / 10 for q in b['p']); q = np.stack([e, n], 1)
        # The same corner cutting as `smoothLine(line, 1)` in the game.
        cut = [q[0]]
        for i in range(len(q) - 1):
            if i > 0: cut.append(q[i] * .75 + q[i + 1] * .25)
            if i < len(q) - 2: cut.append(q[i] * .25 + q[i + 1] * .75)
        cut = np.array(cut + [q[-1]]); d, k = tree.query(cut, distance_upper_bound=30)
        low = [ground[int((half - n) / cell), int((e + half) / cell)] for e, n in cut]
        b['road'] = [[int(P[j][2]) if j < len(P) else round(float(low[i]) * 10) for i, j in enumerate(k)], [round(P[j][3] * 10) if j < len(P) else 30 for j in k], [int(P[j][4]) if j < len(P) else 1 for j in k]]


def cut(name):
    head, planes = read(f'{WHOLE}/{name}.bin'); by = {p['id']: a for p, a in planes if p['id'] != 'patch'}
    side = planes[0][0]['side']; half, count = side / 2, side // SIDE
    assert count * SIDE == side, f'{side} m does not divide into squares of {SIDE} m'
    out = f'{PACKS}/{name}'; os.makedirs(out, exist_ok=True)
    for f in glob.glob(f'{out}/*.bin'): os.remove(f)
    on_road(head, by['ground'], half)
    for i, r in enumerate(head['routes']): r['id'] = i
    for i, r in enumerate(head['rivers']): r['id'] = i
    spread = {k: head.pop(k) or [] for k in [*STREET, 'buildings', 'routes', 'rivers'] if k in head}
    sizes = {}
    at = lambda b: (int((b[0] / 10 + half) // SIDE), int((b[1] / 10 + half) // SIDE))
    street = {k: {} for k in STREET}
    for k in STREET:
        for s in spread.get(k, []): street[k].setdefault(at(s), []).append(s)
    for j in range(count):
        for i in range(count):
            w = Writer(); e, n = (i + .5) * SIDE - half, (j + .5) * SIDE - half; box = (e - SIDE / 2 - 100, n - SIDE / 2 - 100, e + SIDE / 2 + 100, n + SIDE / 2 + 100)
            for id, scale in (('ground', 6), ('level', 8), ('land', 1), ('cover', 1), ('tall', 1)):
                a = by[id]; m = a.shape[0] // count; p = np.pad(a, APRON, mode='edge'); r = (count - 1 - j) * m; c = i * m
                w.plane(id, p[r:r + m + 2 * APRON, c:c + m + 2 * APRON], scale, side=SIDE * (m + 2 * APRON) / m, e=e, n=n, **({'level': True} if id == 'level' else {}))
            h = {k: street[k].get((i, j), []) for k in STREET}
            for k in ('routes', 'rivers'): h[k] = [r for r in spread[k] if touches(r['p'], box)]
            sizes[f't{i}_{j}'] = w.write(f'{out}/t{i}_{j}.bin', h)
    groups = {}
    for b in spread['buildings']: i, j = at(b); groups.setdefault((i // GROUP, j // GROUP), []).append(b)
    for j in range(-(-count // GROUP)):
        for i in range(-(-count // GROUP)): sizes[f'h{i}_{j}'] = Writer().write(f'{out}/h{i}_{j}.bin', {'buildings': groups.get((i, j), [])})
    sizes['lines'] = Writer().write(f'{out}/lines.bin', {k: spread[k] for k in ('routes', 'rivers')})
    base = Writer()
    g = coarse(by['ground'], COARSE); base.plane('mid', g.mean(2), 4, side=side)
    l = coarse(by['level'], COARSE); wet = np.isfinite(l).sum(2) * 2 >= COARSE ** 2
    with np.errstate(all='ignore'): base.plane('midLevel', np.where(wet, np.nanmedian(l, axis=2), np.nan), 4, side=side, level=True)
    l = coarse(by['land'], COARSE); base.plane('midLand', np.argmax([(l == v).sum(2) for v in range(int(l.max()) + 1)], axis=0).astype('u1'), side=side)
    base.plane('midCover', coarse(by['cover'], COARSE // 2).mean(2).round().astype('u1'), side=side)
    for p, a in planes:
        if p['side'] != side: base.plane(p['id'], a, p['scale'], side=p['side'], **{k: p[k] for k in ('e', 'n') if k in p})
    head['tiles'] = {'side': SIDE, 'count': count, 'group': GROUP}
    for k in ('buildings', 'routes', 'rivers'): head[k] = []
    whole = base.write(f'{PACKS}/{name}.bin', head)
    t = [v for k, v in sizes.items() if k[0] == 't']; print(name, f'base {whole / 1e6:.2f} MB, {len(t)} squares {sum(t) / 1e6:.2f} MB, largest {max(t) / 1e3:.0f} kB, houses {sum(v for k, v in sizes.items() if k[0] == "h") / 1e3:.0f} kB, lines {sizes["lines"] / 1e3:.0f} kB')


if __name__ == '__main__':
    for name in sys.argv[1:]: cut(name)
