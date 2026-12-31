"""Take-offs from `map.toml` with their height from the scan, as `survey.json`. Needs no rebuild of the map:

    python3 survey.py egersund /path/to/cache
"""
import json, math, sys
import numpy as np
from pyproj import Transformer
from maps import FOLDER, grid, read

geo = Transformer.from_crs(4258, 25833, always_xy=True)


def survey(name, cache):
    """Writes the file and returns the bearing of true north on the map grid, degrees."""
    P = read(name); side, _, fine = grid(P); T = 1024; tiles = {}

    def cell(r, c):
        k = (c // T, r // T)
        if k not in tiles: tiles[k] = np.load(f'{cache}/{name}/dtm2_{k[0]}_{k[1]}.npy')
        v = float(tiles[k][r % T, c % T]); return v if v > -100 else 0.

    def height(e, n):
        c, r = (e + side / 2) / fine - .5, (side / 2 - n) / fine - .5; i, j = int(c), int(r); u, v = c - i, r - j
        return (cell(j, i) * (1 - u) + cell(j, i + 1) * u) * (1 - v) + (cell(j + 1, i) * (1 - u) + cell(j + 1, i + 1) * u) * v

    def local(s):
        e, n = geo.transform(s['lon'], s['lat']) if 'lat' in s else (s['e'], s['n'])
        return round(e - P['e'], 1), round(n - P['n'], 1)
    sites = []
    for s in P['sites']:
        e, n = local(s)
        if 'landing' in s: s = {**s, 'landing': dict(zip('en', local(s['landing'])))}
        sites.append({**{k: v for k, v in s.items() if k not in ('lat', 'lon')}, 'e': e, 'n': n, 'y': round(height(e, n), 1)})
    north = round(math.degrees(math.atan2(*(np.array(geo.transform(P['lon'], P['lat'] + .01)) - np.array(geo.transform(P['lon'], P['lat']))))), 3)
    with open(f'{FOLDER}/{name}/survey.json', 'w') as f: json.dump(dict(e=P['e'], n=P['n'], side=side, lat=P['lat'], lon=P['lon'], north=north, sites=sites), f, ensure_ascii=False, indent=1)
    return north


if __name__ == '__main__': survey(sys.argv[1], sys.argv[2]); print(sys.argv[1], 'survey.json written')
