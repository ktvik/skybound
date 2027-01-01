# Skybound

A 3D flight simulator for the browser: paraglider (with optional paramotor), hang glider, sailplane, wingsuit and
parachute, over procedurally generated landscapes and real places in Norway on open map data. TypeScript, Three.js (WebGL 2), Rapier (rigid body physics, WebAssembly), Vite. No server needed.

```sh
npm install
npm run dev      # development with hot reload
npm run build    # type-check and build dist/index.html, with the maps beside it in dist/maps
npm test         # headless smoke test (needs Python + Playwright)
npm run new      # start new content: a boat, a train, a building, a map ...
python3 tools/places_test.py    # takes off from every site of every real place
python3 tools/transit_test.py   # trains, buses and ferries keep their timetables
python3 tools/squares_test.py   # flies across a map that is fetched in squares, with and without a connection
python3 tools/air_test.py       # starts in the air, and time, wind and weather while paused
python3 tools/norway_test.py     # the map of Norway, trips and flights from map to map
python3 tools/map_test.py       # overview map, waypoint, short and long trips
python3 tools/worker_test.py    # the worker builds the very same ground as the game
python3 tools/waves_test.py     # model and shader make the same sea, and it follows theory
python3 tools/sectors_test.py   # the sea in pieces is the same picture as the sea whole
python3 tools/cloth_test.py     # slack cloth and rope: never torn, never under ground, asleep when taut
node tools/refraction_test.mjs  # waves turn towards land after Snell's law, and never jump
node tools/balance_test.mjs     # sharpness goes down and up again without hunting
python3 tools/perf_bench.py     # what the main thread spends on fixed routes, and triangles; DIST=<build> picks the build
```

## Online

Play it at https://ktvik.github.io/skybound/. Every push to `main` is built and put there by `.github/workflows/pages.yml`
(Settings > Pages > Source: GitHub Actions). Pull requests are only built.

## Structure

| Folder | Contents |
| --- | --- |
| `src/core` | Maths, small Three.js helpers (`three.ts`), noise, random numbers, storage (IndexedDB), asset loading, module registry |
| `src/crafts/<id>` | One folder per craft. `index.ts` describes it, the other files build it |
| `src/crafts/<id>/model` | Its shape, a file for each larger part |
| `src/crafts/common` | Shared by crafts: `pilot`, `canopy`, `aircraft` (engine, stick controls), `build` (materials, putting parts together), ground handling, skydiving |
| `src/launches/<id>` | Ways to start: foot launch, rolling start, aerotow, jump plane, cliff |
| `src/launches/common` | Landforms (ridge, cliff, airstrip) and the aeroplane |
| `src/landscapes/near/<id>` | Ground around the launch |
| `src/landscapes/horizon/<id>` | Scenery on the horizon |
| `src/landscapes/common` | Terrain shapes and palettes that both reuse |
| `src/physics` | Rapier wrapper: bodies, joints, substeps, origin that follows the craft |
| `src/flight` | Aerodynamics and weather |
| `src/flight/canopy` | Paragliders and parachutes: wing sections, lines, legs, round reserve, the pilot's hands |
| `src/cloth` | Slack cloth and rope, drawn on top of the rigid shapes: rigidity = 1 - gain (`detail.ts`). In between, stiff things that give a little are bent by the graphics card (`flex.ts`) |
| `src/world/ground` | Everything needed to work out a chunk of terrain, and the worker that does it (`ground.worker.ts`; `builder.ts` is the game's end). Game and worker make the ground with the same `groundwork` |
| `src/world` | Terrain mesh, water, sky, clouds, trees, grass and crops, airflow arrows |
| `src/world/sea` | Waves (`waveModel.ts` and its GLSL twin `waves.glsl.ts`: change one, change both), how the long ones bend over the bed (`refraction.ts` solves it in the worker, `bendField.ts` shows it), shelter, surface in sectors, foam on the waves |
| `src/models` | **Every model that is not a craft, one file each**, in a folder per sort: `boats`, `trains`, `buses`, `vehicles`, `ropeways`, `buildings`, `structures`, `people`, `animals`, `nature`. What a sort shares is in its `kit`; what all share is in `models/kit` (mesh builder, finishes, parts) |
| `src/world/boats`, `src/world/harbour` | Fleets of boats, wakes, harbours, seamarks |
| `src/world/whales` | Humpbacks: shape, movement, blows and splashes |
| `src/world/features` | Rivers, ponds, roads and railway: planning, terrain shaping, bridges, tunnels, walls |
| `src/world/props/kinds` | Static objects (houses, barns, ...), one file each |
| `src/maps/<id>` | A mapped area: `map.toml` (what to fetch and build, take-offs, points of interest, bus stops), `index.ts` (look), `timetable.ts`, `landmarks/*.ts` (buildings modelled by hand, each at its UTM position), `locales`, and `survey.json`, which the tools write. The packs are `public/maps/<id>.bin`, fetched when needed |
| `src/maps/common` | Reads a pack, turns it to the take-off, hands roads and rail to `world/features`. `timetable.ts` tells where a train, bus or boat is at any time, `poi.ts` holds the symbols of the map |
| `tools/maps` | Fetches open data and makes the packs |
| `src/ui/map` | Overview map: `source.ts` describes the world with north up, `relief.ts` paints the ground, `view.ts` is the screen |
| `src/world/layer.ts` | The contract for everything of one kind in the world, moving or not: `create`, `update`, `hit`, `dispose` |
| `src/world/scenery` | Shared by the kinds below: tiles and distance (`chunks.ts`), solid boxes (`solids.ts`), wires (`wires.ts`), steam |
| `src/world/scenery/kinds` | What only real places have: houses, ropeways, power lines, quays, ferries, wind turbines, ski runs, one file each |
| `src/world/sunShadow.ts` | Shadow map of everything built near the camera, and shade of mountains out to 11 km |
| `src/world/traffic/kinds` | Moving things (cars, trains, tractors, boats, birds, airliner), one file each |
| `src/controls` | Touch widgets built from the control list each craft returns, keyboard and gamepad (`bindings.ts`: which input works what; `gamepad.ts` reads it; `device.ts`: what the player steers with, which decides whether the widgets are on the screen) |
| `src/ui`, `src/game` | Menu, instruments, dialogs, gestures, camera, sound, game loop. `travel.ts` moves a flight, `weatherReport.ts` tells of the weather, `frameClock.ts` evens out frames |
| `src/i18n` | Translation loader and central texts |
| `tools` | Scripts that prepared the assets, `new.mjs` for new content, and tests |

Folders are discovered at build time (`import.meta.glob`), so there is no central list to edit.

## Physics

Every craft is a body in Rapier with mass and inertia; aerodynamics only adds forces and torques.

Under a canopy nothing is scripted. The wing is a chain of rigid sections with ball joints, and each section has its own
airflow, lift, drag and cell pressure. Lines are springs that can only pull (Hooke's law plus damping and air drag), with
equal and opposite forces on harness and fabric. Trim speed, pendulum, turns, flare, stall, collapse, opening shock and
launch follow from that. Brakes deflect the trailing edge, speed bar and risers change line lengths, and leaning moves
the harness. `handling.ts` holds the reflexes of a trained pilot; it moves only hands and weight.

A paraglider starts empty and flat on its back behind the pilot. Running snaps the A lines tight, they peel the nose off
the grass, air fills the cells and the wing climbs overhead. With a tailwind it stays on the ground, as it should.

The fabric is skinned to the same bodies and lines are drawn between the same points the simulation pulls on. Tune wings
in `src/crafts/common/canopies.ts`. Simplifications: sections are rigid, lines per section are bundled into three rows,
and air carried by the wing counts as extra mass in all directions.

## Steering

- **Assisted** (`env.assist`): one simple stick, bank held, clear of the stall, wheel and slider by themselves. **Free**: `craft.free` is set, `controls()` returns every control, with full travel. It can be changed in the air.
- Free paraglider: both brakes, speedbar, trimmers, weight shift, C risers, big ears, collapse of either side, B-stall. Free parachute: toggles, front or rear risers held in the same two hands, harness, slider.
- In free flight the pitch rate follows the lift itself (`aero.ts`), so a loop is a matter of speed and pull: about 190 km/h in the sailplane, 130 km/h with power in the three-axis microlight.
- What a craft can have is in its `controls.ts`; the module's `controls()` lists it all (`common/offers.ts`), so the settings can show any craft without building it. Keys and buttons are kept for each craft by itself.
- Every control needs a gamepad input in `PAD` (or `pad` on the control), different from the others there at the same time; `input_test.py` checks it.
- The compass shows true north. The maps' grid leans from it, by 7.5 degrees at Voss.
- The view button: a tap puts angle and distance back, holding it lists the views. The fly-by (`game/flyby.ts`) is one pass of a drone out of several, and goes back to the view before it.
- The cameras behind go by the nose, not by the course over the ground, and hold still through a loop.

## Woods

`src/world/trees`. What a wood is like is its own affair (`stands.ts`): it is told apart from the others and measured, and how closely its trees stand follows from its size, the way to the next one, how deep inside one is and how old that part is. Where the land is scanned, the number of crowns is as seen and only what stands between and below them is filled in, by the height of the trees.
Trees stand in squares of 320 m (`cell.ts`), sorted so that the card only gets as many as can be seen. One in four is drawn very far out, the rest of the wood somewhat less far, and what fills it up between them close by. Each is left out one by one where it is a few dots high. Trees never grow, turn or tremble: within 260 m they are pictures that stand still and cross each other, further off one that faces the camera.
Grass and trees move with the same gusts (`shaders/gusts.ts`): a steady lean and a slow swing, nothing faster. Snow makes them stiff, rain dark.

## Measuring

Turn on telemetry in the settings, or add `?perf` to the address, for a panel with time per frame, mean and worst hundredth, time spent building, and triangles. `worker` and `sectors` can be switched off and on while flying. `?noworker` does without the worker altogether.

## Extending

`npm run new -- <kind> <id> [copy of]` starts anything from something that already works, gives it its own id, names and place in the
menu, and says what to change. `npm run new` alone lists the kinds and what there is of each. Everything is found by where it lies, so
there is nothing to register. Texts lie in a `locales` folder beside what they belong to.

| Kind | Example | What it is |
| --- | --- | --- |
| `boat` | `boat pilotboat` | One file. `cruise` says how it is seen under way, `moored` where it lies |
| `train`, `bus` | `train class76` | One file. Used by name in a `timetable.ts`; a train with `roams` also runs in made-up country |
| `carrier` | `carrier gondola` | Cabin or chair of a ropeway |
| `landmark` | `landmark loen/bridge` | A building or structure on a mapped area |
| `prop`, `scenery`, `traffic` | `traffic ducks` | What is strewn over the land, what maps have, what moves. The shape itself belongs in `src/models` |
| `craft`, `launch`, `near`, `horizon` | `craft kite` | A folder: aircraft, way to start, ground, scenery on the horizon |
| `map` | `map lysebotn 24500 6592300 59.05 6.65 "1133_Strand"` | A real place |
| `language` | `language de` | Every text of the game, ready to be translated |

**Layers of the world** (`scenery`, `traffic`) are a file with a `LayerModule`. Random numbers come from the `id`, so other kinds stay as
they were. Use `Crowd` (`src/core/crowd.ts`) for many copies of which few are out at a time, `Fleet`, `Flotilla`, `TrainPool` and `Wakes` for what moves, `Tiles`, `Chunks` and `Blocks` for what stands, `Track` and
`Way` to follow a road or railway.

**Rivers, roads and railway:** set `features` (0..1 each) in a near landscape. `STANDARDS` in `features/routes.ts` holds
grade, width and the limits that decide between cutting, bridge and tunnel.

### Mapped areas

`npm run new -- map` makes the folder. Then, in `tools/maps`: `python3 fetch.py <id> <raw>` downloads, `scout.py` helps to find slopes, edges and
fields, `build.py` writes the pack and `survey.json`. The place is in the menu once `survey.json` is there. `build.py` only packs; each step is a module beside it.

- `refresh.py <raw> <id>...` brings names, points of interest, single trees, bus routes and stations of finished packs up to date in seconds.
- `survey.py` does the same for take-offs alone.
- Points of interest are found in OpenStreetMap and N50; `pois` in `map.toml` come first. `town`, `old`, `trees` and `alongside` make a detailed town, see Egersund.
- Several names can share one map (`places` in `index.ts`, `area` of a take-off), so that one flies from one to the next.
- Roads, shores and fields are laid out round the origin, so travelling more than 3.5 km builds the world anew with the origin (`pivot`) at the destination.
- `packs` in `src/maps/common/pack.ts` is a `PackSource`: the one place that knows where maps come from.

### Maps in squares

With `tiles = true` in `map.toml` a map is fetched while flying instead of all at once, so its size no longer matters to memory. `side` must then be a multiple of 3840 m. The whole pack is kept in `packs/`, and `tools/maps/tiles.py <id>` (run by `build.py` and `refresh.py`) cuts it into

- `public/maps/<id>.bin`: ground at a quarter of the detail for everywhere, and all lists that are short,
- `public/maps/<id>/t<i>_<j>.bin`: fine ground, roads, streams and street furniture of one square,
- `h<i>_<j>.bin`: the houses of 4 x 4 squares, which are fetched out to 20 km, and `lines.bin` for the overview map.

`src/world/squares.ts` decides what to fetch, builds it a few milliseconds per frame (`src/core/slices.ts`), and lets go behind. A module in `scenery/kinds` with `local: 'near'` or `'far'` is made once per square with only what stands there; `split` cuts long lists into parts. `src/world/charts.ts` moves the pictures of shore, sea and roads along. Whatever has not arrived is drawn from the coarse ground.

### All of Norway

`tools/maps/norway_fetch.py` and `norway.py` turn Kartverket's height model and N250 into `public/maps/norge.bin` (overview: 1 km heights, main roads, towns) and `public/maps/norge/b<i>_<j>.bin` (one block of 65 536 m: heights every 128 m, kind of land every 64 m, shores, streams, roads, railways, power lines, houses and names).

- **A flight as an address** (`src/game/link.ts`): for instance `?loc=61.63645,8.31248&alt=800&date=2027-01-02&time=15:16&craft=sailplane&weather=fair`. `loc` takes latitude and longitude, a postcode, a place name or an address.
- **The real country on the way** (`src/maps/live`): where there is no map of our own the squares are fetched while one flies, straight from those who keep the data, in a worker. `net.ts` is the only door out: a few questions at a time, tried again, left alone for a while when they fail, and kept on the device (Cache API). `land.ts` puts a square together in three grades: 24 m cells out to 12 km (sixteen squares in one question), 6 m within 3 km with every house, road, stream and tree height, and 2 m right round the player when he is low. `bed.ts` digs under lakes, rivers and sea, `lines.ts` makes roads, streams and railways, `houses.ts` reads outlines off the map and heights off the scan. What cannot be had comes from the coarse map below, and is asked for again when there is contact.
  Sources: heights of ground and surface (WCS), land cover, water and building outlines (WMS `wms.topo`) from Kartverket, NVDB roads, NVE Elvenett, Bane NOR railways by way of Geonorge, MET for the weather (`src/weather/live.ts`), Kartverket's addresses and place names for the search (`search.ts`). All answer a page on any site; a sandbox that forbids other hosts (such as a Claude artifact) leaves the coarse map. NVDB wants the header `X-Client`.
  The colours of the 1:50 000 layers are read as kinds of land; the layers go blank when a cell is more than some 20 m, so whole groups ask for twice as many cells. Near water the finest ground gives way to the squares, for the 1:50 000 layers are blank there too.
  The window moves with the player. Some 19 km from the middle the next piece of country takes over (`Game.cross`); it is grown beforehand in the background (`growAhead`), and everything fetched lies on a grid for all of Norway, so nothing is asked for twice.
- `src/maps/common/country.ts` grows country from these blocks round any point: it fills in knolls and gullies between the known heights, lays roads and streams on the ground, digs beds, and builds farms and streets. The outcome is a `Pack` in squares under the name `norge@<east>_<north>`, so nothing else in the game needs to know. The same point always comes out the same.
- `src/maps/common/atlas.ts` serves the overview map: coarse for the whole country, blocks in full where one zooms in.
- `placeAt` in `src/maps/index.ts` picks the best map for a point: a detailed one if there is one, else grown country. `Game.cross` moves a flight on when the map below runs out or a detailed one begins; `planCrossing` in `src/game/travel.ts` carries course, speed, altitude and waypoint over.
- `tools/norway_test.py` tests all of it.

### Starting in the air

`FlightSetup.aloft` holds height and point; `src/game/aloft.ts` makes a flight of it. Each craft tells its speed, power and usual height in `cruise`.
- Maps load over HTTP, so a build opened straight from disk offers made-up country only.

### Timetables

`timetable.ts` of a map lists lines and departures as they are printed, for an ordinary weekday. `[[buses]]`, `[[sidings]]` and the `id` and
`names` of `[[ferries]]` in `map.toml` tie them to the ground. Where a vehicle is follows from the clock alone: `trips` turns departures into calls,
`duties` lets a train or boat that has come to a stop go back from there, and gives those that meet a track each. The clock runs true
even with changeable weather, when the daylight runs ten times faster. Trains that stop at one station on the map are timed there; crossing loops out on the line are only hinted at.


## Weather

`src/weather/seasons/*.ts` hold eight typical days per season, ordered so that each can turn into the next. They are written
by hand around the 1991-2020 monthly temperatures for Voss; they are not measured days. `forecast.ts` holds a day, or glides
from one to the next while the clock runs ten times faster. `almanac.ts` gives the sun, moon and star time for a date at
60.6 N. `storms.ts` grows and decays thunderstorms with rain and outflow. The sky (`world/sky.ts`) is computed from
scattering in the air, and `world/clouds` marches rays through the same clouds that give shade, rain and lift.
Only one pixel in nine gets a ray each frame; `GATHER` in `volume.ts` moves the earlier results along with the view and averages them.
Heaps are mapped twice, finely out to 8 km and coarsely out to 24. `clouds/shade.ts` sends a ray to the sun through these same clouds for every spot of a map, which is where all shadows come from.

**New weather day:** add it to the list of its season, between days it could turn into.

**Hands:** use `Pilot.hold()` for anything a pilot grips. It leans the body when the arms are too short, and records how far
each hand misses in `Pilot.miss`, which the smoke test checks at every extreme of the controls.

## Assets (CC0 unless noted)

- Maps: [Kartverket](https://www.kartverket.no) terrain and surface models and N50 (CC BY 4.0); Statens vegvesen NVDB and Bane NOR
  Banenettverk (NLOD); timetables from Entur (NLOD) by way of togspor.no and havspor.no, and from the companies; [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL). Changed: simplified and resampled, trees and
  building heights read from the scan. Do not use for navigation or real flying.
- Walls and roofs: [ambientCG](https://ambientcg.com), prepared with `tools/build_walls.py`.
- Terrain textures and scanned trees: [Poly Haven](https://polyhaven.com). Trees are baked to impostors.
- Sea, boats and harbours: ported from the author's boat simulator.
- Whales: own model, proportions and behaviour after [Norwegian Polar Institute](https://npolar.no/en/species/humpback-whale/) and [NOAA Stellwagen Bank](https://stellwagen.noaa.gov/visit/whalewatching/whale-behaviors.html).
- Milky Way: [eso0932a](https://www.eso.org/public/images/eso0932a/), credit ESO/S. Brunier, CC BY 4.0. Changed: stars removed, scaled down.
- 25 700 stars (Hipparcos, to magnitude 7.5): [d3-celestial](https://github.com/ofrohn/d3-celestial) by Olaf Frohn, BSD-3-Clause.
- Moon: [CGI Moon Kit](https://svs.gsfc.nasa.gov/4720), NASA's Scientific Visualization Studio, from Lunar Reconnaissance Orbiter data.
  `tools/build_night_sky.py` makes all three from their sources.
- Sailplane: "Glider Flying" by EGPJET, uploaded by app4soft on [OpenGameArt](https://opengameart.org/node/110800).
  Ailerons, flaps, elevator and rudder were cut into separate parts.
- Pilot body and hands: [MakeHuman](https://github.com/makehumancommunity/makehuman) base mesh (CC0). `tools/build_pilot.py <makehuman/data> src/assets/pilot` drapes the flight suit with a cloth simulation in Blender (`pip install bpy`) and bakes the folds.
- Cars and tractor: [Kenney Car Kit](https://kenney.nl/assets/car-kit), baked to vertex colours.
- Jump plane, tow plane and airliner: [Zuujis aircraft pack](https://github.com/zuujis-cc0/free-game-assets-aircraft). The cabin and door
  opening were added with `tools/build_jump_door.py`.
- Trains after photographs and data sheets of types 72, 73, 75, El 18 and coaches of types 5 and 7. Without the companies' names and logos.
- Paraglider, hang glider, wingsuit, parachutes, helmet, harnesses, trains, buses, boats, birds and buildings are generated in code.
