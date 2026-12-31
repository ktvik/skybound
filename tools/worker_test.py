"""The worker that builds terrain must come to exactly the same ground as the game itself, byte for byte, also after squares have come and gone; and the game must do without it."""
import os, sys
from drive import Driver

FAILED = []
def check(what, ok, info=''): print('ok  ' if ok else 'FAIL', what, info, flush=True); None if ok else FAILED.append(what)

COMPARE = '''async ([seed, around]) => {
  const w = skybound.inspect.world, t = w.terrain, b = w.builder; for (let i = 0; i < 200 && !b.ready; i++) await new Promise((r) => setTimeout(r, 50));
  if (!b.ready) return { ready: false };
  let s = seed; const rng = () => (s = (s * 16807) % 2147483647) / 2147483647, bad = []; let n = 0, most = 0;
  for (let k = 0; k < 160; k++) {
    // Chunks as the tree has them, small ones near the middle and large ones far out.
    const size = 64 * 2 ** Math.floor(rng() * 8), reach = Math.max(6000, size * 3), x = Math.floor((around[0] + (rng() - .5) * reach) / size) * size, z = Math.floor((around[1] + (rng() - .5) * reach) / size) * size;
    const node = { x, z, size, mesh: null, children: null, lo: 1e9, hi: -1e9 };
    const theirs = new Promise((done) => b.chunk(x, z, size, done)); t.build(node);
    const mine = node.mesh.userData.chunk, got = await theirs; if (!got) return { ready: false, why: 'gave up' };
    const a = new Uint8Array(mine.buffer), c = new Uint8Array(got.data); let d = 0; for (let i = 0; i < a.length; i++) d += a[i] !== c[i];
    if (d) { const p = new Float32Array(got.data, 0, mine.position.length); let e = 0; for (let i = 1; i < p.length; i += 3) e = Math.max(e, Math.abs(p[i] - mine.position[i])); most = Math.max(most, e); bad.push([x, z, size, d, e]); }
    if (node.lo !== got.lo || node.hi !== got.hi) bad.push([x, z, size, 'range']);
    n++; t.discard(node);
  }
  return { ready: true, chunks: n, different: bad.length, most, first: bad.slice(0, 3) };
}'''
MOVE = '''async ([e, n]) => { const w = skybound.inspect.world, F = w.field.map.frame, c = w.field.top(0, 0), p = skybound.inspect.renderer.camera.position.clone().set(F.x(e, n), c + 600, F.z(e, n)); await w.squares.settle(p); for (let k = 0; k < 90; k++) { w.update(1 / 60, p, p, 2, true); await new Promise((r) => setTimeout(r, 16)); } return [p.x, p.z, w.squares.list.filter((s) => s.state === 'here').length]; }'''

def same(d, name, around=(0, 0)):
    for seed in (7, 1234): r = d.page.evaluate(COMPARE, [seed, list(around)]); check(f'{name}: same ground', r['ready'] and not r['different'], r)

d = Driver(390, 700)
for near, launch in (('fjord', 'hillFoot'), ('coast', 'cliff'), ('farmland', 'aerotow'), ('whaleCoast', 'meadow'), ('hills', 'hillRoll'), ('canyon', 'planeDrop')):
    d.setup(near=near, craft={'cliff': 'wingsuit', 'aerotow': 'sailplane', 'meadow': 'balloon', 'hillRoll': 'hangglider', 'planeDrop': 'parachute'}.get(launch, 'paraglider'), launch=launch, seed=11); same(d, near)
for near, site in (('voss', None), ('reine', None)):
    d.setup(near=near, craft='paraglider', launch='hillFoot', seed=5); same(d, near)
d.setup(near='egersund', site='vardberg', craft='paraglider', launch='hillFoot', seed=5); same(d, 'egersund')
for spot in ((9000, 9000), (-11600, -9500)):
    x, z, here = d.page.evaluate(MOVE, list(spot)); same(d, f'egersund, {here} squares after a trip to {spot}', (x, z))
d.setup(near='norge', craft='paraglider', aloft={'agl': 800, 'at': {'e': 146009, 'n': 6851895, 'name': 'x'}}); same(d, 'norge')
errors = list(d.errors)
r = d.page.evaluate('''async () => { const w = skybound.inspect.world; w.builder.stop(); const p = skybound.inspect.renderer.camera.position.clone(); p.x += 9000; for (let k = 0; k < 400; k++) { w.terrain.update(p, 12); if (!w.terrain.pending) break; } return [w.builder.ready, w.terrain.pending]; }''')
check('goes on by itself when the worker is lost', r == [False, 0], r)
d.close()
os.environ['QUERY'] = '?noworker'
d = Driver(390, 700); d.setup(near='fjord', craft='paraglider', launch='hillFoot', seed=11); r = d.page.evaluate('[skybound.inspect.world.builder.ready, skybound.inspect.world.builder.made, skybound.inspect.world.terrain.pending]')
check('starts without a worker', r == [False, 0, 0], r)
print('page errors:', (errors + d.errors)[:5]); d.close(); sys.exit(bool(FAILED or errors or d.errors))
