"""The real country, fetched while flying. Needs the network, for it asks the map services themselves: is the ground as high as they say, is it there in time,
are the seams tight, does the worker draw the same ground, and what happens when contact is lost and comes back?"""
import json, math, sys, time, urllib.parse, urllib.request
from drive import Driver
FAILED = []
def check(what, ok, info=''): print('ok  ' if ok else 'FAIL', what, info, flush=True); None if ok else FAILED.append(what)
d = Driver(300, 220); d.init_tele(); p = d.page; p.set_default_timeout(280000)
p.evaluate("(() => { const r = skybound.inspect.renderer; r.render = () => undefined; })()")
E0, N0 = -4000, 6740000
CUT = [False]
p.context.route(lambda u: 'localhost' not in u and u.startswith('https'), lambda r: r.abort() if CUT[0] or 'fonts' in r.request.url else r.continue_())
def begin(e, n, agl=400):
    t = time.time(); d.setup(near='norge', site='', craft='paraglider', launch='planeDrop', seed=5, aloft={'agl': agl, 'at': {'e': e, 'n': n, 'name': ''}}, wind=2, thermals=0); return time.time() - t
# Moves the eye along in real time, and lets the window of squares, the ground and the woods keep up as they do in the game.
FLY = '''async ([speed, course, secs, up]) => { const i = skybound.inspect, w = i.world, s = w.squares, f = w.field, m = f.map, V = i.renderer.camera.position; skybound.eye ??= { e: m.frame.east(0, 0), n: m.frame.north(0, 0) }; const at = skybound.eye, c = V.clone();
  let last = performance.now(), t = 0, frames = 0, coarse = 0, none = 0; const ms = [];
  while (t < secs) { await new Promise((r) => setTimeout(r, 0)); const now = performance.now(), dt = Math.min(.1, (now - last) / 1000); if (dt < 1 / 60) continue; last = now; t += dt;
    at.e += Math.sin(course) * speed * dt; at.n += Math.cos(course) * speed * dt; c.set(m.frame.x(at.e, at.n), 0, m.frame.z(at.e, at.n)); c.y = f.top(c.x, c.z) + up; const a = performance.now(); s.update(dt, c, 2); ms.push(performance.now() - a); w.terrain.update(c, 4); w.trees.update(c, 1.6); frames++;
    const q = s.list[m.square(at.e, at.n)]; if (q.state !== 'here') none++; else if (q.grade < 2) coarse++; }
  ms.sort((a, b) => b - a); return { frames, coarse: coarse / frames, none: none / frames, worst: ms[0], thousandth: ms[Math.floor(ms.length / 1000)], grades: s.list.filter((q) => q.state === 'here').map((q) => q.grade).join('') }; }'''
fly = lambda *a: p.evaluate(FLY, list(a))
CONTACT = "Object.fromEntries([...document.querySelectorAll('.contact li')].map((l) => [l.querySelector('strong').textContent.split(',')[0], l.querySelector('i').className.split(' ')[1]]))"

def down():
    """Whether the railway service itself is out of order, which happens."""
    try: urllib.request.urlopen('https://wfs.geonorge.no/skwms1/wfs.banenettverk?service=WFS&version=2.0.0&request=GetFeature&typeNames=app:Stasjonsnode&count=1', timeout=20); return False
    except Exception: return True

print('start', round(begin(E0, N0), 1), 's')
check('the square below is as well known as it gets from the start', p.evaluate("(() => { const s = skybound.inspect.world.squares; return s.list[s.map.square(s.map.frame.east(0, 0), s.map.frame.north(0, 0))].grade; })()") == 2)
r = fly(40, 1.2, 100, 300); check('144 km/h for 100 s: always over fine ground', r['coarse'] == 0 and r['none'] == 0, r)
check('without holding up the game', r['thousandth'] < 12, (r['worst'], r['thousandth']))
# As high as the survey says, where no road, stream or lake has been dug.
at = p.evaluate("""() => { const w = skybound.inspect.world, f = w.field, m = f.map, s = m.module.survey, o = [], e0 = skybound.eye.e, n0 = skybound.eye.n; for (let k = 0; o.length < 50 && k < 900; k++) { const e = e0 + Math.cos(k * 2.4) * k * 2, n = n0 + Math.sin(k * 2.4) * k * 2, x = m.frame.x(e, n), z = m.frame.z(e, n); if (m.water(x, z) > -1e3) continue; if (Math.abs(f.height(x, z) - m.height(x, z)) > .01) continue; o.push([Math.round((e + s.e) * 10) / 10, Math.round((n + s.n) * 10) / 10, f.height(x, z)]); } return o; }""")
def measured(pts): return [q['z'] for q in json.load(urllib.request.urlopen('https://ws.geonorge.no/hoydedata/v1/punkt?koordsys=25833&geojson=false&punkter=' + urllib.parse.quote(json.dumps([q[:2] for q in pts])), timeout=40))['punkter']]
off = sorted(abs(a[2] - z) for a, z in zip(at, measured(at)) if z is not None); check('the ground is as high as Kartverket says', off[len(off) // 2] < 1 and off[int(len(off) * .9)] < 4, ('median', round(off[len(off) // 2], 2), 'm, nine in ten within', round(off[int(len(off) * .9)], 2)))
# Across the border between two fine squares the ground goes on, and lakes lie equally high.
seam = p.evaluate("""() => { const w = skybound.inspect.world, s = w.squares, m = w.field.map, out = []; s.list.forEach((q, k) => { const r = s.list[k + 1]; if (q.grade !== 2 || r?.grade !== 2 || (k + 1) % s.count === 0) return; const e = ((k % s.count) + 1) * s.side - m.reach, n0 = Math.floor(k / s.count) * s.side - m.reach; for (let t = 20; t < s.side; t += 40) { const h = (d) => m.height(m.frame.x(e + d, n0 + t), m.frame.z(e + d, n0 + t)); out.push(Math.abs(h(-.01) - h(.01))); } }); out.sort((a, b) => b - a); return { n: out.length, worst: out[0], tenth: out[Math.floor(out.length / 10)] }; }""")
check('no step between one square and the next', seam['n'] > 50 and seam['worst'] < .6, seam)
same = p.evaluate("""async () => { const w = skybound.inspect.world, b = w.builder, m = w.field.map; for (let i = 0; i < 100 && !b.ready; i++) await new Promise((r) => setTimeout(r, 50)); if (!b.ready) return 'not ready'; const X = m.frame.x(skybound.eye.e, skybound.eye.n), Z = m.frame.z(skybound.eye.e, skybound.eye.n); let diff = 0, n = 0;
  for (const size of [128, 512, 2048]) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const x = Math.floor((X + i * size * 1.7) / size) * size, z = Math.floor((Z + j * size * 1.7) / size) * size, node = { x, z, size, mesh: null, children: null, lo: 1e9, hi: -1e9 }, theirs = new Promise((r) => b.chunk(x, z, size, r)); w.terrain.build(node); const u = new Uint8Array(node.mesh.userData.chunk.buffer), got = await theirs; if (!got) return 'gave up'; const v = new Uint8Array(got.data); n++; for (let k = 0; k < u.length; k++) if (u[k] !== v[k]) { diff++; break; } w.terrain.discard(node); } return { n, diff }; }""")
check('the worker has the very same ground', isinstance(same, dict) and same['n'] == 75 and same['diff'] == 0, same)
what = p.evaluate("(() => { const s = skybound.inspect.world.squares, l = [...s.exact].map((k) => s.lists.get(k).buildings.length), f = skybound.inspect.world.field.features.known(); return { houses: l.reduce((a, b) => a + b, 0), roads: f.routes.size, streams: f.rivers.size }; })()"); check('houses, roads and streams are there', all(v > 20 for v in what.values()), what)
# Contact is lost in flight, far from anything that was fetched before.
p.evaluate("delete skybound.eye"); begin(310000, 7000000); CUT[0] = True; r = fly(70, .4, 75, 400); check('without contact one flies on over coarser ground', r['none'] == 0 and '1' in r['grades'], r)
state = p.evaluate("(() => { skybound.openSettings(); return new Promise((r) => setTimeout(() => r(" + CONTACT + "), 3000)); })()"); check('which the settings show in red', list(state.values()).count('bad') >= 5, state)
CUT[0] = False; r = fly(0, 0, 75, 400); check('and the gaps are filled when contact is back', fly(1, 0, 2, 400)['coarse'] == 0, r)
p.evaluate("document.querySelector('.contact .secondary').click()"); time.sleep(6); state = p.evaluate(CONTACT); check('which the settings show in green', all(v == 'good' or k == 'Jernbane' and down() for k, v in state.items()), state)
# No contact from the start.
CUT[0] = True; t = begin(560000, 7740000); r = fly(20, 0, 5, 300); check('without contact from the start there is country all the same', r['none'] == 0 and t < 40, (round(t, 1), r)); CUT[0] = False
errors = [e for e in d.errors if 'Failed to load resource' not in e and 'Access to fetch' not in e]; check('no errors', not errors, errors[:4]); d.close(); print('FAILED', FAILED) if FAILED else print('all good'); sys.exit(bool(FAILED))
