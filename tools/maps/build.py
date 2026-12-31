"""Turns the raw data for one map into the pack the game loads.

    python3 build.py voss /path/to/cache
What to build is told by src/maps/<id>/map.toml. Writes public/maps/<id>.bin (see packfile.py; with `tiles = true` cut into squares by tiles.py) and src/maps/<id>/survey.json.
Coordinates in the pack are metres east and north of the grid centre; heights are metres above sea level.

Each step is a module of its own: source, terrain, buildings, roads, railway, structures, ski, harbours, town, cover.
"""
import os
import numpy as np
from scipy import ndimage as nd
from pois import pois
from refresh import trees
from transit import transit
from survey import survey
from maps import pack, WIDE
from packfile import Writer
from tiles import cut
from names import names
from source import cache, dtm, E0, FINE, HALF, log, N0, name, P, raw, SIDE
from terrain import ground, level, water, wide, wlevel
from buildings import buildings, tanks
from roads import routes
from railway import rail, stations
from structures import ferrata, marks, mirrors, power, rivers, ropes, turbines
from ski import pistes
from harbours import ferries, moor, piers, ships
from town import fences, graves, lamps, park, pitches, quays
from cover import cover8, land, tall8, wcover

# ---------------------------------------------------------------- pack
out = Writer(); plane = out.plane
plane('ground', ground, 6, side=SIDE); plane('level', level, 8, side=SIDE, level=True); plane('land', land, side=SIDE)
plane('cover', cover8.astype('u1'), side=SIDE); plane('tall', np.round(tall8).astype('u1'), side=SIDE)
plane('wide', wide, 2, side=WIDE); plane('wideLevel', wlevel, 4, side=WIDE, level=True); plane('wideCover', wcover.astype('u1'), side=WIDE)
for i, (e, n, side) in enumerate(P.get('patches', [])):
    r0, c0, m = int((HALF - n - side / 2) / FINE), int((e - side / 2 + HALF) / FINE), int(side / FINE)
    g, _, _ = water(nd.gaussian_filter(dtm, .6)[r0:r0+m, c0:c0+m], FINE, side / 2, (e, n)); plane('patch', g, 8, side=side, e=e, n=n)

north = survey(name, cache)
head = dict(version=1, id=name, lat=P['lat'], lon=P['lon'], north=north, buildings=buildings, routes=routes, rail=rail, stations=stations, rivers=rivers, ropes=ropes, power=power, ferrata=ferrata, piers=piers, moor=moor, pistes=pistes, ferries=ferries, ships=ships, mirrors=mirrors, turbines=turbines, marks=marks, tanks=tanks, quays=quays, park=park, graves=graves, fences=fences, pitches=pitches, lamps=lamps, pois=pois(P, raw, HALF - 700), names=names(raw, E0, N0, HALF),
            trees=trees(P))
transit(P, raw, head)
os.makedirs(os.path.dirname(pack(name)), exist_ok=True)
size = out.write(pack(name), head)
log(f'pack {size/1e6:.2f} MB')
if P.get('tiles'): cut(name)
