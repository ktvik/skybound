# Skybound: performance and waves

Notes for whoever goes on with this. English code and comments, one file per thing, texts in `locales`. The build is one HTML file that must also run from disk.
The boat simulator is a game of its own; its wave module was ported, not shared.

## Done

- **Measuring**: telemetry in the settings or `?perf`, `tools/perf_bench.py` (`src/game/perf.ts`).
- **Chunks of terrain in a worker** (`src/world/ground`). Same code as the game's own, compared byte for byte by `tools/worker_test.py`. Falls back to building on the page.
- **Copies that are not there are no longer drawn** (`src/core/crowd.ts`). Not in the plan; found by counting triangles. Houses, cars, trains and boats that were hidden were scaled to nothing but still sent to the graphics card, twice per frame.
- **Grass is left out of the far half of the view**, which begins beyond the last blade.
- **Wave module from the boat simulator** (`src/world/sea`): JONSWAP wind sea, shoaling, sharper crests and breaking over shoals, breakers from 110 m out, long waves that turn towards land (solved in the same worker). Breakers were raised (1.35 H^0.8, after Komar and Gaughan) and widened after the first trial, where no lines could be seen coming in from the air.
- **Sea in 12 sectors and 3 bands** (`sectors.ts`); the innermost is always drawn.
- **Sharpness comes back** when there is time (`src/game/sharpness.ts`). A step up that does not hold is undone and the next try waits twice as long.
- **Surf and run-up joined**: distances close to land go by the depth (`SHORE_SLOPE`), so the breaker reaches nought where land and water meet; it keeps its speed to the end, and the sheet on the beach starts as the foam gets there. `tools/surf_shots.py` shows it from above.
- **Slack cloth and rope** (`src/cloth`): a layer that is only drawn, on top of the flight physics. One rule: rigidity = 1 - gain, gain = how slack a part is times how large it looks (`detail.ts`). `sheet.ts` is the cloth, `drape.ts` lays it over a mesh on the graphics card with wrinkles, `strands.ts` the lines. Used by canopies, round reserve, balloon, hang glider and trike sail, wingsuit, tow rope, crown line and valve line. Taut parts cost nothing. Checked by `tools/cloth_test.py`; two flights of 40 s give the same numbers with and without it. Cost here: 1.6 to 1.7 ms a frame at worst (balloon or paraglider on the ground), 0.2 ms in flight. Wear is not simulated: it would not be seen.
- **Stiff things that give** (`src/cloth/flex.ts`): glider wings bend and swing with the load (0.42 m at the tip for each g), sails bulge between the battens and hum at the hem. Done in the vertex shader, faded out by the same rule of gain.
- **Canopies, lines and envelope are culled** like everything else; they used to be drawn even behind the camera.

- **Two ways to steer, in every craft but the balloon** (`craft.free`), a compass band, keys and gamepad of one's own choice, cameras square behind that stay as turned. Tests: `controls_test.py`, `input_test.py`, `camera_test.py`. Assisted flight is the same as before: two flights of 40 s, identical at every sample. Weight shift had no effect without help before this; it does now.
- **Keys and buttons for each craft** (`bindings_test.py`): stored as `<craft>:<control>.<part>`, older shared choices are copied to every craft at start. `input_test.py` still reads the old name `stick.right` in one line and stops there; the rest passes with the new name. The player is asked before that test is changed.
- **View button and drone fly-by** (`view_test.py`): asked for by the player. The last view check in `camera_test.py` ("and then lists the views", by a second tap) describes the button as it was and fails now; not changed without asking.
- **Woods** (`trees_test.py`): density of their own (`stands.ts`). The first version of 31 December drew trees that turned, trembled and grew up from nothing; the player saw it at once, the tests did not. Now they stand still in the land, all of them close by and one in four far off, and come in dot by dot where they are tiny. Do not bring back flutter, scaling by distance, or reach that follows the frame rate.
- **The real country, fetched on the way** (`src/maps/live`, `live_test.py`, needs the network): asked for by the player, who wants it as precise as can be close by and not misleading at the horizon. Measured here: fine ground always there at 144 km/h, median 0.3 m from Kartverket's own point heights, no step between squares, same ground in the worker byte for byte, gaps filled some ten seconds after contact is back. A start takes 8 to 16 s the first time. Passing into the next piece of country stops the flight for 4 to 5 s on this server (was 6.5).
- **Services that fail** (`fallback_test.py`, needs the network): asked for by the player. Each source in turn hangs, answers rubbish or answers with an error, at the start and in the middle of a flight, and the game goes on over the coarse map. Silence counts as failure after 12 s, a slow answer that goes on coming does not; no start waits more than some 13 s for real ground, and hardly at all when a source is known to be down. Answers are looked over before they are used or kept. Passing into the next country waits in the air until it is at hand. Better ground that comes late is not put in under somebody who is less than 40 m above it. When heights or land cover are missing the whole square is coarse; the other sources are replaced one by one.
- **Place**: the list of places is gone; `src/ui/finder.ts` has postcode, place name and address, favourites (`src/game/favourites.ts`) and the map. Made-up country can no longer be chosen, but is still there for the tests and for when the maps cannot be read.
- **Map sources** in the settings with red, yellow and green (`src/ui/contact.ts`), and weather as it is now (MET).
- **A flight as an address** (`src/game/link.ts`, `link_test.py`): `?loc=&alt=&date=&time=&craft=&weather=` and more, listed at the top of the file; asked for by the player, with postcode, place name and coordinates. It goes before the flight chosen last, until something is changed in the menu. The share button (menu and pause) writes one, always to the GitHub page when the game runs inside another page.
- Not checked: a real gamepad (only a simulated one), and whether the Claude app lets a page see one. If the page is refused, the settings say so.
- A paraglider reaches some 95 degrees in wingovers with good timing (full brake, trimmers in); a whole loop was not reached in 16 tries with different techniques.
- After a reload the first pictures log shadow-texture warnings in the test browser, as the version before did.

## Measured

Server without a graphics card, so this is work on the main thread, not frame time on a phone. Before -> after, slowest hundredth of the frames:

| Route | Building, ms | Frames over 8.3 ms | Triangles |
| --- | --- | --- | --- |
| Coast by Egersund | 10.1 -> 6.0 | 3.2 % -> 0.2 % | 9.8 M -> 4.6 M |
| Made-up fjord | 6.5 -> 2.1 | 0.1 % -> 0 | 5.3 M -> 1.0 M |

- A look-up of the waves: 1.36 -> 0.71 us without bending, about 1.0 to 1.1 us with it.
- Memory with the worker: some 60 MB more at Egersund, no difference to be seen in made-up country. The HTML grew from 12.4 to 12.7 MB.
- Two flights of 40 s, before and after: the same position and speed at every sample.
- `squares_test.py` and `air_test.py` depend on how fast the machine is: on a slow day both fail alike with this version and with older ones (single frames, and clicks that time out).
- `squares_test.py` failed one check before the changes ("no more than a few slow frames", also when run alone) and passes now.

Assumed, not measured: how much of this a phone gains, above all on its graphics chip.

This is what the live game is built from.

First trial on the player's phone (made-up country or a small map, medium length flight): 37.5 ms a frame, of which 6.3 ms on the main thread, at the lowest sharpness (377x709). So the pictures wait for the graphics chip, or for a browser that holds 30 a second; the button "Finn flaskehalsen" (`src/game/trials.ts`) tells which.

## Tried and taken out

- **Building what lies ahead first**: the queue was short already, and just as many chunks in view were waiting (0.23 on average both ways).
- **Coarse sea bed where it is deep**: a third fewer chunks over open sea, but those were under one per cent of the triangles, and no frame got shorter.
- **Hiding chunks behind the camera**: three.js did so already.
- **Map squares and grown country to a worker** (task 6): not done. The long steps that are left come from `Squares.furnish`, which builds houses and other layers, not from reading squares or growing country.

Not wanted, by decision: hiding buildings behind terrain as a first step, dropping noise detail at a distance, another Noise2D or other seeds, changes to flight model, time step or ground contact, removing ReliefShade.
The boat simulator's `offing.ts` was left out; it is taken as zero.

## Next

Left of the streaming: bridges and quays are as plain as the roads; power lines and far houses still come from the coarse map; railways fall back on it when the service is down. Made-up country can be taken out when the tests that fly in `fjord`, `hills` and so on have another place (ask first).

1. Try it on a phone: turn on telemetry in the settings and press "Finn flaskehalsen".
2. Split the longest steps of `Squares.furnish` (single ones take 10 to 30 ms here).
3. Passing into the next piece of country without a stop.
4. Seen from straight above, the waterline on sand is stepped when a wave has drained away: the ground drops steeply there and its mesh has cells of two metres.
