"""Textures for houses, quays and roads, from ambientCG (CC0) by way of the copy at github.com/zuujis-cc0.

    python3 tools/build_walls.py <cache folder>
Each surface becomes two 512 px tiles: `<name>_d` holds colour relative to its mean (mid grey = 1), so any paint can be
laid over it; `<name>_n` holds the slope of the surface in red and green and roughness in blue.
"""
import os, sys, urllib.request
import cv2, numpy as np
SETS = dict(siding=('wood-siding', 'WoodSiding009'), boards=('planks', 'Planks008'), slate=('roofing-tiles', 'RoofingTiles003'), pantile=('roofing-tiles', 'RoofingTiles013A'),
            plaster=('painted-plaster', 'PaintedPlaster012'), brick=('bricks', 'Bricks005'), concrete=('concrete', 'Concrete007'), sheet=('corrugated-steel', 'CorrugatedSteel005'), asphalt=('asphalt', 'Asphalt004'))
cache = sys.argv[1]; out = os.path.join(os.path.dirname(__file__), '../src/assets/walls'); os.makedirs(out, exist_ok=True)
def read(repo, a, kind):
    f = f'{cache}/{a}_{kind}.jpg'
    if not os.path.exists(f): open(f, 'wb').write(urllib.request.urlopen(f'https://raw.githubusercontent.com/zuujis-cc0/ambientcg-materials-{repo}/main/{a}/1K-JPG/{a}_1K-JPG_{kind}.jpg', timeout=60).read())
    return cv2.resize(cv2.imread(f), (512, 512), interpolation=cv2.INTER_AREA).astype('f4') / 255
for name, (repo, a) in SETS.items():
    c = read(repo, a, 'Color') ** 2.2
    try: c = c * (.35 + .65 * read(repo, a, 'AmbientOcclusion'))
    except Exception: pass
    # Even out large blotches, which would show as a grid on a big wall.
    low = cv2.GaussianBlur(np.tile(c, (3, 3, 1)), (0, 0), 90)[512:1024, 512:1024]; c = c / (low * .6 + c.mean((0, 1)) * .4)
    grey = c.mean(2, keepdims=True); c = grey + (c - grey) * (.45 if name == 'brick' else .15)
    if name in ('slate', 'pantile'): c = 1 + (np.clip(c, .3, 1.9) - 1) * (.3 if name == 'slate' else .8)
    cv2.imwrite(f'{out}/{name}_d.jpg', np.clip(c * 127.5, 0, 255), [cv2.IMWRITE_JPEG_QUALITY, 84])
    n = read(repo, a, 'NormalGL'); r = read(repo, a, 'Roughness')[..., 0]
    cv2.imwrite(f'{out}/{name}_n.jpg', np.dstack([r, n[..., 1], n[..., 2]]) * 255, [cv2.IMWRITE_JPEG_QUALITY, 86])
    print(name, a, os.path.getsize(f'{out}/{name}_d.jpg') // 1024, os.path.getsize(f'{out}/{name}_n.jpg') // 1024, 'kB')
