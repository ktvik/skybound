"""Flies every craft from every launch in a headless browser and checks the basics.
Needs: pip install playwright && playwright install chromium. Run `npm run build` first."""
from drive import Driver

CASES = [('paraglider', 'hillFoot', {}), ('paraglider', 'hillFoot', {'motor': 'paramotor'}), ('hangglider', 'hillFoot', {}),
         ('sailplane', 'aerotow', {}), ('sailplane', 'hillRoll', {}), ('wingsuit', 'cliff', {}), ('wingsuit', 'planeDrop', {}),
         ('parachute', 'planeDrop', {}), ('parachute', 'cliff', {})]
d = Driver(); d.init_tele(); failed = 0
for craft, launch, options in CASES:
    d.setup(craft=craft, launch=launch, craftOptions=options, near='hills', horizon='sea', seed=7, wind=3, thermals=.3, turbulence=.3)
    d.run(.5)
    if options: d.set(engine=1, throttle=1)
    d.act(True); d.run(10); d.act(False)
    if craft in ('wingsuit', 'parachute'): d.press('pull')
    r = d.run(20 if launch == 'hillRoll' else 12)[-1]
    ok = all(r[k] is not None and r[k] == r[k] for k in ('y', 'v', 'pi')) and not r['gr'] and r['agl'] > 5 and abs(r['bk']) < 60 and not r['td']
    failed += not ok
    print('ok  ' if ok else 'FAIL', craft, launch, options, r)
# Lines must be drawn where the simulation pulls, and the reserve must never open beside the main.
STATE = '''(() => { const c = skybound.inspect.session.craft, r = c.rig, m = r.main;
  return { gap: c.lineError, main: !!m, loose: r.loose.length, round: !!r.round, phase: c.phase,
    pull: m ? m.load : 0, slack: m ? Math.min(...m.lines.map((l) => l.tension)) : 0, weight: c.body.core.mass * 9.81 }; })()'''
def check(name, ok, info=''):
    global failed
    failed += not ok
    print('ok  ' if ok else 'FAIL', name, info)
for craft, launch in (('paraglider', 'hillFoot'), ('parachute', 'planeDrop')):
    d.setup(craft=craft, launch=launch, near='hills', horizon='sea', seed=7, wind=3, thermals=0, turbulence=0)
    d.act(True); d.run(10)
    if craft == 'parachute': d.press('pull')
    d.run(20); d.act(False)
    a = d.page.evaluate(STATE)
    check(f'{craft}: lines meet the wing', a['gap'] < .02, a)
    check(f'{craft}: line tension carries the pilot', .8 < a['pull'] / a['weight'] < 1.3 and a['slack'] >= 0)
    d.press('reserve'); d.run(.4); b = d.page.evaluate(STATE)
    check(f'{craft}: main cut before reserve', not b['main'] and b['loose'] == 1 and not b['round'], b)
    d.run(4); e = d.page.evaluate(STATE)
    check(f'{craft}: reserve open', e['phase'] == 'reserve' and (e['round'] or e['main']), e)
# The paraglider starts flat on its back with slack lines and is only raised by running.
FLAT = '''(() => { const m = skybound.inspect.session.craft.rig.main; return {
  height: Math.max(...m.sections.map((s) => m.ground.distanceToPoint(s.body.position))), pressure: m.pressure,
  slack: m.lines.filter((l) => l.tension === 0).length / m.lines.length, elevation: skybound.inspect.session.craft.rig.elevation }; })()'''
for wind in (0, 3, 7):
    d.setup(craft='paraglider', launch='hillFoot', near='hills', horizon='sea', seed=7, wind=wind, thermals=0, turbulence=0)
    d.run(3); f = d.page.evaluate(FLAT)
    check(f'paraglider flat on the ground, wind {wind}', f['height'] < .6 and f['pressure'] < .05 and f['slack'] > .5, f)
    d.act(True); d.run(14); t = d.run(.1)[-1]; d.act(False)
    check(f'paraglider launches from flat, wind {wind}', not t['gr'] and t['agl'] > 4, t)
d.setup(craft='parachute', launch='planeDrop', near='hills', horizon='sea', seed=7, wind=3, thermals=0, turbulence=0)
d.run(1)
w = d.page.evaluate("(() => { const c = skybound.inspect.session.craft; return { attached: c.attached, crouch: c.posture?.crouch, holds: !!c.posture?.hands, buttons: c.controls().length }; })()")
check('jump: waits on one knee in the open door', w['attached'] and w['crouch'] == 1 and w['holds'] and w['buttons'] == 0, w)
d.act(True); d.run(1.2)
w = d.page.evaluate("(() => { const c = skybound.inspect.session.craft; return { attached: c.attached, posture: c.posture, phase: c.phase }; })()")
check('jump: clear of the aeroplane', not w['attached'] and w['posture'] is None and w['phase'] == 'freefall', w)
# Big ears: the outermost A line is held by the pilot, the lines behind it hang loose.
d.setup(craft='paraglider', launch='hillFoot', near='hills', horizon='sea', seed=7, wind=3, thermals=0, turbulence=0)
d.act(True); d.run(18); d.act(False); d.set(ears=1); d.run(5)
e = d.page.evaluate("skybound.inspect.session.craft.rig.main.lines.slice(0, 3).map((l) => l.tension)")
check('big ears: outer A line tight, B and C slack', e[0] > 5 and e[1] < 2 and e[2] < 2, e)
# Sailplane: wing down, then level in the runner's hand.
d.setup(craft='sailplane', launch='aerotow', near='hills', horizon='sea', seed=7, wind=3, thermals=0, turbulence=0)
d.run(1); a = d.run(.1)[-1]['bk']; d.act(True); d.act(False); d.run(2.6); b = d.run(.1)[-1]['bk']
check('sailplane: rests on a wing until it is lifted', abs(a) > 6 and abs(b) < 1.5, (a, b))
# Steady camera when frames come unevenly, as they do on a phone.
SHAKE = '''(() => { const g = skybound, o = []; let s = 1; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 480; i++) { const dt = (rnd() < .06 ? 2 : 1) / 60 + (rnd() - .5) * .003; g.advance(dt, false);
    const T = g.inspect.renderer.camera; T.updateMatrixWorld(); const m = T.matrixWorld.elements, l = T.worldToLocal(g.inspect.session.craft.object.position.clone());
    o.push([dt, Math.asin(-m[9]), Math.atan2(m[8], m[10]), l.x / -l.z, l.y / -l.z]); }
  let worst = 0; for (let k = 1; k < 5; k++) { const v = []; for (let i = 1; i < o.length; i++) { let q = o[i][k] - o[i-1][k]; if (k === 2) q = Math.atan2(Math.sin(q), Math.cos(q)); v.push(q / o[i][0]); }
    for (let i = 1; i < v.length; i++) worst = Math.max(worst, Math.abs(v[i] - v[i-1])); } return worst * 57.3; })()'''
for craft, launch in (('parachute', 'cliff'), ('wingsuit', 'cliff'), ('parachute', 'planeDrop')):
    d.setup(craft=craft, launch=launch, near='hills', horizon='sea', seed=7, wind=3, thermals=.3, turbulence=.3)
    d.run(.5); d.act(True); d.act(False); w = d.page.evaluate(SHAKE)
    check(f'steady camera: {craft} {launch}', w < 12, round(w, 1))
# First person: the eyes stay in the head, and the shoulders help when looking far to the side.
EYES = '''(() => { const g = skybound, r = g.inspect.rig, c = g.inspect.session.craft; r.mode = 'pilot'; r.held = true;
  const run = (yaw) => { r.yaw = yaw; for (let i = 0; i < 60; i++) g.advance(1/60, false); return { yaw: r.gaze.yaw * 57.3, twist: (c.pilot ? c.pilot.twist : c.twist) * 57.3 }; };
  const a = run(.5), b = run(9), k = g.inspect.renderer.camera.position.clone().sub(c.object.position).length(); r.held = false; r.mode = 'chase';
  return { near: a, far: b, away: k }; })()'''
for craft, launch, fly in (('paraglider', 'hillFoot', 12), ('hangglider', 'hillFoot', 10), ('sailplane', 'aerotow', 20), ('parachute', 'planeDrop', 0), ('parachute', 'planeDrop', 4), ('wingsuit', 'cliff', 4)):
    d.setup(craft=craft, launch=launch, near='hills', horizon='sea', seed=7, wind=3, thermals=0, turbulence=0)
    d.run(.5)
    if fly: d.act(True); d.run(fly)
    v = d.page.evaluate(EYES)
    check(f'first person: {craft} {launch} {fly}s', abs(v['near']['twist']) < 1 and v['far']['twist'] > 12 and v['far']['yaw'] > 88 and v['away'] < 1.6, v)
# Microlights: started and flown off the runway.
for craft in ('trike', 'threeaxis', 'gyrocopter'):
    d.setup(craft=craft, launch='runway', near='plains', horizon='sea', seed=7, wind=3, thermals=0, turbulence=0)
    d.run(1); d.act(True); d.act(False); d.run(1.5)
    if craft == 'gyrocopter': d.act(True); d.run(10); d.act(False)
    d.set(throttle=1); d.run(40); a = d.run(.1)[-1]; v = d.page.evaluate(EYES)
    check(f'{craft}: takes off and climbs', not a['gr'] and a['agl'] > 30 and not a['td'], a)
    check(f'first person: {craft}', v['far']['twist'] > 12 and v['far']['yaw'] > 88 and v['away'] < 1.9, v)
# Balloon: flat on the grass, filled by the burner, and the passenger can be flown and jump.
S = 'skybound.inspect.session'
d.setup(craft='balloon', launch='meadow', near='farmland', horizon='sea', seed=7, wind=3, thermals=0, turbulence=0)
d.run(3); f = d.page.evaluate(f'[{S}.craft.inflation.fill, {S}.craft.inflation.angle]')
check('balloon: lies flat until the burner is lit', f[0] == 0 and f[1] > 1.4, f)
d.set(burner=1); d.run(50); a = d.run(.1)[-1]; v = d.page.evaluate(EYES)
check('balloon: stands up and lifts off', not a['gr'] and a['agl'] > 10 and not a['td'], a)
check('first person: balloon', v['far']['twist'] > 12 and v['away'] < 1.9, v)
d.run(45); d.set(burner=0); d.run(3); d.press('swap'); d.run(.5)
k = d.page.evaluate(f'{S}.kind'); d.press('swap'); d.run(1); b = d.page.evaluate(f'{S}.kind')
check('balloon: change to the passenger and back', k == 'parachute' and b == 'balloon', (k, b))
h0 = d.page.evaluate(f'{S}.craft.body.position.y'); d.press('swap'); d.run(25); h1 = d.page.evaluate(f'{S}.companion.body.velocity.y')
check('balloon: pilot holds the height', abs(h1) < 1, h1)
d.act(True); d.act(False); d.run(2.5); d.press('pull'); a = d.run(9)[-1]
w = d.page.evaluate(f'({{ saved: {S}.save()?.kind, rise: {S}.companion.body.velocity.y, sink: {S}.craft.body.velocity.y }})')
check('balloon: jump, open and fly', w['saved'] == 'parachute' and -9 < w['sink'] < -1 and not a['td'], (w, a))
d.page.evaluate('async () => { const g = skybound; g.data.saved = JSON.parse(JSON.stringify(g.inspect.session.save())); await g.resumeSaved(); g.mode = "flying"; }')
a = d.run(4)[-1]; check('balloon: the jump can be resumed', d.page.evaluate(f'{S}.kind') == 'parachute' and not a['td'] and a['vs'] > -9, a)
# A helmet narrows the view, above and below much more than to the sides; a cap does not.
VIEW = '''(() => { const s = skybound.inspect.session.craft.helmeted, d = skybound.inspect.renderer.helmetView.material.uniforms.uLimits.value.image.data;
  const deg = (i) => { const h = d[i], e = (h >> 10) & 31, m = h & 1023; return Math.pow(2, e - 15) * (1 + m / 1024) * 57.3; }; return { worn: s, side: deg(0), up: deg(64), down: deg(192) }; })()'''
for craft, launch, worn in (('parachute', 'planeDrop', True), ('paraglider', 'hillFoot', True), ('sailplane', 'aerotow', False), ('balloon', 'meadow', False)):
    d.setup(craft=craft, launch=launch, near='hills', horizon='sea', seed=7, wind=3, thermals=0, turbulence=0)
    v = d.page.evaluate(VIEW); check(f'helmet view: {craft}', v['worn'] == worn and v['side'] > 80 and 25 < v['up'] < 45 and 20 < v['down'] < 40, v)
# A closed deck: grey light under it, white inside, blue sky and full sun on top.
d.setup(craft='threeaxis', launch='runway', near='plains', horizon='sea', seed=7, wind=3, thermals=0, turbulence=0, cover=1, base=600)
d.run(1); d.act(True); d.act(False); d.run(1.5); d.set(throttle=1); d.run(14)
LOOK = '''(dy) => { const I = skybound.inspect, b = I.session.craft.body, r = I.renderer, w = I.world;
  b.position.y = w.weather.cloudBase + dy; b.core.position.y = b.position.y; b.space.write(b.core); }'''
PIXEL = '''() => { const I = skybound.inspect, r = I.renderer, w = I.world, gl = r.gl.getContext(), px = new Uint8Array(4), c = I.session.craft.object.position;
  r.render(w.sky, w.scene, c); gl.readPixels(gl.drawingBufferWidth * .5, gl.drawingBufferHeight * .93, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return { px: [...px].slice(0, 3), sun: r.daylight, clouds: r.clouds }; }'''
seen = {}
for name, dy in (('under', -200), ('inside', 90), ('above', 600)):
    d.page.evaluate(LOOK, dy); d.run(.3); d.shot('/tmp/smoke_deck.png', frames=1); seen[name] = d.page.evaluate(PIXEL)
grey = lambda v: max(v['px']) - min(v['px']) < 26
check('cloud deck: under, inside, above', all(v['clouds'] for v in seen.values()) and grey(seen['under']) and grey(seen['inside']) and min(seen['inside']['px']) > 110
      and seen['above']['px'][2] - seen['above']['px'][0] > 30 and seen['under']['sun'] < .2 and seen['above']['sun'] == 1, seen)

# Hands stay on what they hold, whatever the controls do.
HEAD = """(() => { const P = skybound.inspect.session.craft.pilot; P.torso.updateWorldMatrix(true, true);
  const e = P.head.matrixWorld.elements, t = P.torso.matrixWorld.elements, up = e[4]*t[4] + e[5]*t[5] + e[6]*t[6], ahead = e[8]*t[8] + e[9]*t[9] + e[10]*t[10];
  return Math.acos(Math.max(-1, Math.min(1, up, ahead))) * 57.3; })()"""
clear = 9
HANDS = "Math.max(...skybound.inspect.session.craft.pilot.miss)"
for craft, launch, x, y in (('trike', 'runway', 'barX', 'barY'), ('hangglider', 'hillFoot', 'barX', 'barY'), ('gyrocopter', 'runway', 'stickX', 'stickY'),
                            ('threeaxis', 'runway', 'stickX', 'stickY'), ('balloon', 'meadow', None, None), ('parachute', 'planeDrop', None, None)):
    d.setup(craft=craft, launch=launch, near='plains', horizon='sea', seed=7, wind=2, thermals=0, turbulence=0); d.run(.5)
    worst = d.page.evaluate(HANDS)
    if craft != 'parachute':
        d.act(True); d.run(1.5); d.act(False)
        if launch == 'runway': d.set(throttle=1)
        d.run(18 if launch == 'runway' else 6); worst = max(worst, d.page.evaluate(HANDS))
    for a in (-1, 0, 1):
        for b in (-1, 1):
            if not x: continue
            d.set(**{x: a, y: b})
            for _ in range(4): d.run(.25); worst = max(worst, d.page.evaluate(HANDS))
            if craft == 'trike': clear = min(clear, d.page.evaluate('skybound.inspect.session.craft.model.barClearance'))
            d.set(**{x: 0, y: 0}); d.run(1)
    check(f'hands hold on: {craft}', worst < .02, round(worst, 3))
    # The head must still sit upright on the shoulders after all that.
    d.run(4); tilt = d.page.evaluate(HEAD); check(f'head on its shoulders: {craft}', tilt < 60, round(tilt, 1))
    if craft == 'trike': check('trike: bar stays clear of the front strut', clear > 0, round(clear, 3))
# Webbing never passes through a sleeve, from hands up to full brake.
for craft, launch, options, l, r in (('paraglider', 'hillFoot', {}, 'brakeL', 'brakeR'), ('paraglider', 'hillFoot', {'motor': 'paramotor'}, 'brakeL', 'brakeR'), ('parachute', 'planeDrop', {}, 'toggleL', 'toggleR')):
    d.setup(craft=craft, launch=launch, craftOptions=options, near='hills', horizon='sea', seed=7, wind=3, thermals=0, turbulence=0); d.run(.5)
    if options: d.set(engine=1, throttle=1)
    d.act(True); d.run(10); d.act(False)
    if craft == 'parachute': d.press('pull'); d.run(6)
    d.run(3); gaps = []
    for a, b in ((0, 0), (.3, .3), (.6, .1), (.1, .6), (0, 0)):
        d.set(**{l: a, r: b}); d.run(.8); gaps.append(round(d.page.evaluate('skybound.inspect.session.craft.strapGap'), 3))
    check(f'risers clear of the arms: {craft} {options}', min(gaps) > .06, gaps)
# Burner: the hand works the handle, and the flame is there from every side, straight below included.
d.setup(craft='balloon', launch='meadow', near='plains', horizon='sea', seed=7, wind=2, thermals=0, turbulence=0); d.run(1); d.act(True); d.set(burner=1); d.run(40); d.act(False); d.run(6)
GRIP = """(() => { const c = skybound.inspect.session.craft, V = c.object.position.constructor, f = c.pilot.fist(1, c.object, new V()), h = c.basket.burner.handle(new V()); h.y += 1.62;
  return [h.y, f.distanceTo(h), c.basket.burner.main.mesh.visible]; })()"""
d.set(burner=0); d.run(2); shut = d.page.evaluate(GRIP); d.set(burner=1); d.run(1); wide = d.page.evaluate(GRIP)
check('burner: hand pulls the handle down, flame lit', shut[1] < .02 and wide[1] < .02 and shut[0] - wide[0] > .08 and wide[2] and not shut[2], (shut, wide))
# Cameras: level horizon, craft in the middle, bumps smoothed away, and every one can be turned by hand.
import math
CAM = """([mode, n, drag]) => { const I = skybound.inspect, r = I.rig, o = []; if (mode) r.choose(mode); if (drag) { r.held = true; r.drag(drag, 0); }
  for (let i = 0; i < n; i++) { skybound.advance(1 / 60, false); const p = I.session.craft.object.position, k = r.camera; k.updateMatrixWorld();
    const q = p.clone().project(k), e = k.matrixWorld.elements; o.push([p.y, k.position.y, q.x, q.y, Math.atan2(e[1], Math.hypot(e[0], e[2])) * 57.3, Math.atan2(e[8], e[10])]); }
  r.held = false; return o; }"""
rough = lambda a, k: math.sqrt(sum((a[i + 1][k] - 2 * a[i][k] + a[i - 1][k]) ** 2 for i in range(1, len(a) - 1)) / len(a)) * 3600
d.setup(craft='paraglider', launch='hillFoot', near='hills', horizon='sea', seed=7, wind=5, thermals=1, turbulence=1); d.run(.5); d.act(True)
a = d.page.evaluate(CAM, ['chase', 700, 0])[60:]; d.act(False)
check('chase camera glides over the bumps of a launch', rough(a, 1) < .5 * rough(a, 0), (round(rough(a, 0), 2), round(rough(a, 1), 2)))
d.set(brakeL=.5)
for mode in ('close', 'chase', 'orbit', 'side', 'top', 'flyby', 'tower'):
    a = d.page.evaluate(CAM, [mode, 240, 0]); b = d.page.evaluate(CAM, ['', 30, 120])
    turned = abs(math.remainder(b[-1][5] - a[-1][5], 2 * math.pi)); off = max(abs(x[2]) for x in a), max(abs(x[3]) for x in a)
    check(f'camera {mode}: level, centred, turns by hand', max(abs(x[4]) for x in a) < .01 and off[0] < .3 and off[1] < .95 and turned > .2, (off, round(turned, 2)))
d.set(brakeL=0)
# Weather: the season sets the light, the snow and the temperature; days glide into one another; storms rain and flash.
W = "skybound.inspect.world"
def day(**k): d.setup(craft='trike', launch='runway', near='hills', horizon='alps', seed=7, **k); d.run(.5)
day(weather='fair', month=7, hour=13); july = d.page.evaluate(f"[{W}.forecast.temperature, {W}.sky.day, {W}.forecast.sun.height * 57.3]")
day(weather='fair', month=1, hour=13); january = d.page.evaluate(f"[{W}.forecast.temperature, {W}.sky.day, {W}.forecast.sun.height * 57.3]")
check('seasons: sun height and temperature', 48 < july[2] < 54 and 4 < january[2] < 11 and july[0] > 12 and january[0] < 5, (july, january))
day(weather='fair', month=1, hour=23); dark = d.page.evaluate(f"[{W}.sky.day, {W}.forecast.sun.height, {W}.sky.stars.mesh.visible]")
check('night: dark with stars', dark[0] < .3 and dark[1] < -.3 and dark[2], dark)
# The moon against the almanac: it covers the sun in the eclipse of 2 August 2027, and is full on the evening of 22 January.
SKY = f"(() => {{ const u = {W}.sky.material.uniforms, s = u.uSunAt.value, m = u.uMoonAt.value, l = {W}.sky.stars.mesh.material.uniforms.uLimit.value; return [Math.acos(s.dot(m)) * 57.3, {W}.forecast.moon.lit, Math.asin(m.y) * 57.3, l, {W}.forecast.sun.height * 57.3]; }})()"
day(weather='fair', month=8, day=2, hour=12); eclipse = d.page.evaluate(SKY)
day(weather='fair', month=1, day=22, hour=18); early = d.page.evaluate(SKY); day(weather='fair', month=1, day=22, hour=22); late = d.page.evaluate(SKY)
check('moon: phase and path across the sky', eclipse[0] < 1.6 and early[1] > .99 and 5 < early[2] < 15 and 30 < late[2] < 42, (eclipse, early, late))
day(weather='fair', month=9, day=2, hour=21); dusk = d.page.evaluate(SKY); day(weather='fair', month=9, day=2, hour=23.5); deep = d.page.evaluate(SKY)
check('stars come out as it darkens, and fade by moonlight', dusk[3] < 1.5 and deep[3] > 7 and late[3] < deep[3] - 1.5, (dusk[3], deep[3], late[3]))
day(weather='rain', month=7, hour=12); d.act(True); d.act(False); d.run(1.5); d.set(throttle=1); d.run(20)
for _ in range(8): d.shot('/tmp/smoke_rain.jpg', frames=8, warm=False)  # rain is worked out with the picture
wet = d.page.evaluate(f"[{W}.rain, {W}.snow, {W}.weather.soak]"); check('rain falls and soaks', wet[0] > .5 and wet[1] < .1 and wet[2] > .01, wet)
day(weather='rain', month=1, hour=12); d.run(1); d.shot('/tmp/smoke_snow.jpg'); cold = d.page.evaluate(f"[{W}.rain, {W}.snow]"); check('winter: snow instead', cold[0] > .2 and cold[1] > .5, cold)
day(weather='thunder', month=7, hour=16); d.run(5)
storm = d.page.evaluate(f"{W}.weather.storms.cells.map(c => c.power)"); check('thunderstorm nearby', len(storm) and max(storm) > .4, storm)
KIND = f"{W}.forecast.kind"
JUMP = f"""(() => {{ const f = {W}.forecast, seen = [f.kind]; let last = f.air.cover, step = 0, base = f.air.base ?? 0;
  for (let i = 0; i < 4000; i++) {{ f.advance(.5); step = Math.max(step, Math.abs(f.air.cover - last)); last = f.air.cover; if (seen.at(-1) !== f.kind) seen.push(f.kind); }}
  return {{ seen, step }}; }})()"""
day(weather='fair', month=7, hour=8, changing=True); turn = d.page.evaluate(JUMP); check('weather may turn, without jumps', len(turn['seen']) > 2 and turn['step'] < .02, turn)
day(weather='fair', month=7, hour=8, changing=False); still = d.page.evaluate(JUMP); check('stable weather stays', len(still['seen']) == 1, still)
errors = [e for e in d.errors if 'GL Driver Message' not in e]
# A tower's shadow reaches far when the sun is low, on the side away from it, and heaps are mapped to the horizon.
d.setup(craft='threeaxis', launch='runway', near='hills', seed=7, weather='thunder', month=7, hour=20.3); d.run(1); d.shot('/tmp/smoke_shade.jpg')
v = d.page.evaluate("""() => { const w = skybound.inspect.world, s = w.weather.storms.cells[0], sun = w.sky.sun, c = w.clouds, n = Math.hypot(sun.x, sun.z), up = sun.y / n, b = w.weather.cloudBase;
  const high = s.height * s.power ** .8 * .6, P = skybound.inspect.session.craft.object.position, at = (side, dx = 0, dz = 0) => c.daylight(P.clone().set(s.x - side * sun.x / n * (b + high) / up + dx, 0, s.z - side * sun.z / n * (b + high) / up + dz), sun, b);
  let far = 0; for (let x = -20000; x <= 20000; x += 200) for (const z of [-15000, 15000]) if (c.wide.at(P.x + x, P.z + z)?.[0] > 100) far++;
  return { away: at(1), towards: Math.max(at(-1), at(-1, 700), at(-1, -700), at(-1, 0, 700), at(-1, 0, -700)), // a small heap may drift over one spot
     throw: Math.round((b + high) / up), far }; }""")
check('long shadow of a tower, and heaps far away', v['away'] < .3 and v['towards'] > .8 and v['throw'] > 6000 and v['far'] > 5, v)
# The whale coast: deep water with whales, a harbour, and boats that stay on the sea.
COAST = """() => { const w = skybound.inspect.world, f = w.field, get = (n) => w.scene.getObjectByName(n), W = get('whales'), B = get('boats'), h = f.features.harbour, m = skybound.inspect.renderer.camera.matrix.clone();
  let boats = 0, dry = 0; const fleets = []; B?.traverse((o) => { if (o.near) fleets.push(o); }); for (const b of fleets) for (const q of [b.near, b.far]) for (let k = 0; k < q.count; k++) { q.getMatrixAt(k, m); boats++; if (f.height(m.elements[12], m.elements[14]) > -.4) dry++; }
  let sum = 0, high = 0; for (let i = 0; i < 400; i++) { const y = w.sea.at(1000 + i * 7.3, -3000 - i * 3.1).height; sum += y; high = Math.max(high, Math.abs(y)); }
  return { whales: W?.userData.whales.length ?? 0, shallow: (W?.userData.whales ?? []).filter((v) => f.height(v.x, v.z) > -20).length, harbour: h?.kind ?? null, boats, dry, mean: +(sum / 400).toFixed(3), high: +high.toFixed(2), target: Math.round(f.target.y) }; }"""
for seed in (7, 21, 99):
    d.setup(craft='paraglider', launch='hillFoot', near='whaleCoast', horizon='sea', seed=seed, weather='fair', month=7, hour=14); d.shot('/tmp/smoke_coast.jpg'); v = d.page.evaluate(COAST)
    check(f'whale coast {seed}', v['whales'] >= 2 and not v['shallow'] and v['harbour'] and v['boats'] > 12 and not v['dry'] and abs(v['mean']) < .2 and .1 < v['high'] < 3 and v['target'] >= 3, v)
W = "skybound.inspect.world.scene.getObjectByName('whales').userData.whales[0]"
v = d.page.evaluate(f"(() => {{ const w = {W}, top = () => Math.max(...w.joints.map((j) => j.y)); w.breach(); let leap = -99; for (let k = 0; k < 200; k++) {{ w.update(1 / 30, 0, 0); leap = Math.max(leap, top()); }} w.skip(9); let tail = -99; for (let k = 0; k < 500; k++) {{ w.update(1 / 30, 0, 0); tail = Math.max(tail, w.joints.at(-1).y); }} return {{ leap, tail, after: top() }}; }})()")
check('whale leaps, lifts its flukes, dives', v['leap'] > 6 and v['tail'] > 1.2 and v['after'] < -5, v)
print('page errors:', errors)
d.close()
raise SystemExit(1 if failed or errors else 0)
