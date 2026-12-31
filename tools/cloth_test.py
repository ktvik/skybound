"""Slack cloth and rope: awake only where there is something to see, never torn, never under ground, and flight is the same without them."""
import json, sys
from drive import Driver
FAILED = []
def check(what, ok, info=''): print('ok  ' if ok else 'FAIL', what, info, flush=True); None if ok else FAILED.append(what)
d = Driver(300, 300); d.init_tele()
SHEETS = '''const c = skybound.inspect.session.craft, all = []; const add = (o, n) => { if (o) all.push([n, o]); };
  for (const m of c.meshes?.values() ?? []) add(m.drape.sheet, 'wing'); if (c.rig?.round) add(c.round.drape.sheet, 'round'); add(c.envelope?.drape.sheet, 'bag'); for (const s of c.membrane?.cloths ?? []) add(s, 'suit');'''
LOOK = '() => {' + SHEETS + ''' let bad = 0, awake = 0, far = 0, low = 1e9, long = 0; const F = skybound.inspect.world.field;
  for (const [, s] of all) { if (!s.awake) continue; awake++; for (let i = 0; i < s.n; i++) { const o = i * 3, d = Math.hypot(s.at[o] - s.guide[o], s.at[o + 1] - s.guide[o + 1], s.at[o + 2] - s.guide[o + 2]); if (!Number.isFinite(d)) bad++; far = Math.max(far, d / s.fabric.reach); if (s.gain[i] > .5) low = Math.min(low, s.at[o + 1] - F.height(s.at[o], s.at[o + 2]));
    if (i % s.w < s.w - 1 && s.gain[i] > .9 && s.gain[i + 1] > .9) long = Math.max(long, Math.hypot(s.at[o] - s.at[o + 3], s.at[o + 1] - s.at[o + 4], s.at[o + 2] - s.at[o + 5]) / s.restU[i]); } }
  return { bad, awake, far, low, long }; }'''
def flight(craft, launch, do):
    d.setup(craft=craft, launch=launch, near='hills', horizon='sea', seed=7, wind=4, thermals=.3, turbulence=.4)
    return do()
def paraglide():
    out = []; d.act(True); worst = {'far': 0, 'long': 0, 'low': 9, 'bad': 0}
    for _ in range(40):
        d.run(.1); r = d.page.evaluate(LOOK); worst = {'far': max(worst['far'], r['far']), 'long': max(worst['long'], r['long']), 'low': min(worst['low'], r['low'] or 9), 'bad': worst['bad'] + r['bad']}
    out.append(worst); d.run(12); out.append(d.page.evaluate(LOOK)); d.set(ears=1); d.run(4); out.append(d.page.evaluate(LOOK)); d.set(ears=0); d.act(False)
    return out
a = flight('paraglider', 'hillFoot', paraglide)
check('wing on the ground holds together', a[0]['bad'] == 0 and a[0]['long'] < 1.35 and a[0]['far'] <= 1.01, a[0])
check('and stays above the grass', a[0]['low'] > -.25, a[0]['low']); check('a full wing is rigid', a[1]['awake'] == 0); check('folded ears are cloth again', a[2]['awake'] == 1, a[2])
def jump():
    d.act(True); d.run(5); d.act(False); d.press('pull'); out = []
    for _ in range(8): d.run(.3); out.append(d.page.evaluate(LOOK))
    d.run(4); out.append(d.page.evaluate(LOOK)); d.press('cutaway'); d.run(1.5); out.append(d.page.evaluate(LOOK)); return out
b = flight('parachute', 'planeDrop', jump)
check('an opening canopy is loose, then sets', b[1]['awake'] == 1 and b[8]['awake'] == 0 and not any(q['bad'] for q in b), [round(q['far'], 2) for q in b]); check('cut away it crumples', b[9]['awake'] == 1, b[9])
def fill():
    d.act(True); d.set(burner=1); out = []
    for _ in range(12): d.run(1.5); out.append(d.page.evaluate(LOOK))
    return out
c = flight('balloon', 'meadow', fill)
check('the bag fills without tearing', not any(q['bad'] for q in c) and max(q['long'] for q in c) < 1.35 and min(q['low'] for q in c) > -.4, [max(q['long'] for q in c), min(q['low'] for q in c)])
# Stiff things that give: nothing on the ground, a steady rise in flight, a swing in rough air, and none of it far off.
d.setup(craft='sailplane', launch='aerotow', near='hills', horizon='sea', seed=7, wind=4, thermals=0, turbulence=0); d.run(1)
TIP = "() => { const o = []; for (let i = 0; i < 240; i++) { skybound.advance(1/30, false); o.push(skybound.inspect.session.craft.model.flex.tip); } return [Math.min(...o), Math.max(...o)]; }"
still = d.page.evaluate('skybound.inspect.session.craft.model.flex.tip'); d.act(True); d.act(False); d.run(40); calm = d.page.evaluate(TIP)
check('wings hang as built on the ground and rise in flight', still == 0 and .3 < calm[0] and calm[1] < .55, [still, calm])
d.setup(craft='sailplane', launch='aerotow', near='hills', horizon='sea', seed=7, wind=12, thermals=1, turbulence=1); d.run(1); d.act(True); d.act(False); d.run(40); rough = d.page.evaluate(TIP)
check('and swing in rough air', rough[1] - rough[0] > 2 * (calm[1] - calm[0]) and rough[1] < 1.6, rough)
# The switch in the settings.
r = d.page.evaluate("() => { const g = skybound, p = () => !!document.querySelector('.perf'), set = (telemetry) => { g.applyPreferences({ ...g.data.preferences, telemetry }); for (let i = 0; i < 3; i++) g.loop(performance.now()); }; g.manual = true; const a = p(); set(true); g.manual = false; const now = performance.now(); return new Promise((ok) => setTimeout(() => { const b = p(); set(false); ok([a, b, p()]); }, 6000)); }")
check('telemetry is turned on and off in the settings', r == [False, True, False], r); d.page.evaluate('skybound.manual = true')
# The price, for the largest of them, on a frame of 1/30 s.
d.setup(craft='balloon', launch='meadow', near='hills', horizon='sea', seed=7, wind=4); d.run(.5)
print('     ', d.page.evaluate('() => { const c = skybound.inspect.session.craft, s = c.envelope.drape.sheet, w = c.body.velocity.clone(); w.set(3, 0, 1); for (let i = 0; i < 60; i++) s.update(1/30, w, null); const t = performance.now(); for (let i = 0; i < 100; i++) s.update(1/30, w, null); return `lying balloon: ${((performance.now() - t) / 100).toFixed(2)} ms a frame, ${s.n} points`; }'))
d.setup(craft='paraglider', launch='hillFoot', near='hills', horizon='sea', seed=7, wind=4); d.run(.5)
print('     ', d.page.evaluate('() => { const c = skybound.inspect.session.craft, m = [...c.meshes.values()][0], go = () => { const t = performance.now(); for (let i = 0; i < 100; i++) m.update(c.object, null, c.grasps, i, 1/30); return ((performance.now() - t) / 100).toFixed(2); }; go(); return `paraglider on the ground, cloth and lines: ${go()} ms a frame`; }'))
d.act(True); d.run(16)
print('     ', d.page.evaluate('() => { const c = skybound.inspect.session.craft, m = [...c.meshes.values()][0], go = () => { const t = performance.now(); for (let i = 0; i < 100; i++) m.update(c.object, null, c.grasps, i, 1/60); return ((performance.now() - t) / 100).toFixed(2); }; go(); return `paraglider in flight: ${go()} ms a frame`; }'))
print('page errors:', d.errors[:5]); d.close(); sys.exit(bool(FAILED or d.errors))
