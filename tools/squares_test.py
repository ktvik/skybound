"""Flies right across a map that comes in squares: the ground below must always be there, and no frame may take long. Then once more with the line cut."""
import base64, sys, time
from drive import Driver

FAILED = []
def check(what, ok, info=''): print('ok  ' if ok else 'FAIL', what, info); None if ok else FAILED.append(what)

d = Driver(700, 500); p = d.page
# As slow as a phone far from the mast.
p.route('**/maps/egersund/*', lambda r: (time.sleep(.15), r.continue_()))
d.setup(near='egersund', site='vardberg', craft='paraglider', launch='hillFoot', seed=5)
p.evaluate('''() => { window.cross = async (from, to, speed, warm) => {
  const i = skybound.inspect, w = i.world, f = w.field.map.frame, cam = i.renderer.camera, at = cam.position.clone(), [ax, az, bx, bz] = [f.x(...from), f.z(...from), f.x(...to), f.z(...to)], L = Math.hypot(bx - ax, bz - az), dt = 1 / 60;
  at.set(ax, 700, az); if (warm) await w.warmUp(at, () => {});
  const took = []; let coarse = 0, bare = 0; const s = w.squares;
  for (let x = 0; x < L; x += speed * dt) {
    const t0 = performance.now(), t = x / L; at.set(ax + (bx - ax) * t, 700, az + (bz - az) * t); cam.position.copy(at); w.update(dt, at, at, 2, true); took.push(performance.now() - t0);
    const q = s.list[w.field.map.square(f.east(at.x, at.z), f.north(at.x, at.z))]; coarse += q.state !== 'here'; bare += q.detail !== 'near';
    await new Promise((r) => setTimeout(r, Math.max(0, 16 - (performance.now() - t0))));
  }
  took.sort((a, b) => a - b); return { frames: took.length, coarse, bare, typical: took[took.length >> 1], slow: took.filter((v) => v > 16).length, worst: took.at(-1), here: s.list.filter((q) => q.state === 'here').length };
}; window.look = (e, n, up, toE, toN) => { const i = skybound.inspect, r = i.renderer, w = i.world, f = w.field.map.frame, c = r.camera, x = f.x(e, n), z = f.z(e, n); c.position.set(x, up, z); c.lookAt(f.x(toE, toN), 0, f.z(toE, toN)); c.updateMatrixWorld();
  for (let k = 0; k < 3; k++) w.update(0, c.position, c.position, 2, false); r.render(w.sky, w.scene, i.session.craft.object.position, { map: w.shadow, ground: w.field.top(x, z) }); return document.querySelector('canvas.view').toDataURL('image/jpeg', .9); } }''')
def look(path, *a): open(path, 'wb').write(base64.b64decode(p.evaluate('(a) => look(...a)', list(a)).split(',')[1]))
r = p.evaluate('cross([-12500, 11000], [-11500, -8500], 40, true)')
check('ground is there all the way', r['coarse'] == 0, r); check('and what stands on it', r['bare'] == 0); check('no more than a few slow frames', r['slow'] < 12)
look('/tmp/squares-town.jpg', -11500, -8500, 500, -11600, -10900)
p.unroute('**/maps/egersund/*'); p.route('**/maps/egersund/*', lambda q: q.abort())
r = p.evaluate('cross([-11500, -8500], [12000, 9000], 200, false)')
check('without a connection the coarse map holds', r['coarse'] > 0 and r['worst'] < 200, r)
look('/tmp/squares-cut.jpg', 12000, 9000, 900, 9000, 9500)
p.unroute('**/maps/egersund/*')
r = p.evaluate('cross([12000, 9000], [11000, 8300], 40, false)'); check('and it recovers', p.evaluate('skybound.inspect.world.squares.settle(skybound.inspect.renderer.camera.position).then(() => true)'), r)
look('/tmp/squares-back.jpg', 12000, 9000, 900, 9000, 9500)
errors = [e for e in d.errors if 'Failed to fetch' not in e]; print('page errors:', errors[:5]); d.close()
sys.exit(bool(FAILED or errors))
