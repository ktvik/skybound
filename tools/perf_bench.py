"""Flies fixed routes and tells what the main thread spends on them. Drawing is left out, as a machine without a graphics card says nothing about it;
the triangles are counted in a few real frames instead. Usage: perf_bench.py [name of the run] [slowdown] [routes]. DIST picks the build."""
import json, os, sys
os.environ['QUERY'] = '?perf'
from drive import Driver

NAME, SLOW = (sys.argv + ['run'])[1], float((sys.argv + ['', '1'])[2] if len(sys.argv) > 2 else 1)
PARTS = ['terrain', 'squares', 'charts', 'trees', 'houses', 'grass']
SETUP = dict(craft='sailplane', launch='aerotow', seed=5)
# Name, setup, route in metres (east, north of the map, or x, -z of made-up country), height over ground, m/s, how fast the pilot looks round, rad/s.
ROUTES = {
    'inland': (dict(near='egersund', site='vikesaa', craft='paraglider', launch='meadow', seed=5), [(-6500, 1500), (-4200, 5200)], 250, 45, 0),
    'town': (dict(near='egersund', site='vardberg', craft='paraglider', launch='hillFoot', seed=5), [(-12800, -7600), (-10400, -11000)], 250, 45, 0),
    'coast': (dict(near='egersund', site='vardberg', craft='paraglider', launch='hillFoot', seed=5), [(-14500, -7500), (-10000, -13500)], 120, 45, 0),
    # Out over the open sea, looking to and fro.
    'offshore': (dict(near='egersund', site='vardberg', craft='paraglider', launch='hillFoot', seed=5), [(-17000, -9000), (-23000, -16000)], 400, 80, 0.4),
    'circling': (dict(near='egersund', site='vikesaa', craft='paraglider', launch='meadow', seed=5), [(-6000, 2500), (-5600, 3100)], 200, 14, 0.5),
    'made-up': (dict(near='fjord', craft='paraglider', launch='hillFoot', seed=5), [(0, 500), (0, 3200)], 250, 45, 0),
}
JS = '''async ([from, to, up, speed, turn, frames]) => {
  const g = skybound, i = g.inspect, w = i.world, r = i.renderer, cam = r.camera, F = w.field.map?.frame, X = (p) => F ? F.x(...p) : p[0], Z = (p) => F ? F.z(...p) : -p[1];
  const ax = X(from), az = Z(from), bx = X(to), bz = Z(to), L = Math.hypot(bx - ax, bz - az), dt = 1 / 60, craft = i.session.craft.object;
  let s = 0, head = Math.atan2(bx - ax, bz - az), y = null;
  const place = () => { const t = Math.min(1, s / L), x = ax + (bx - ax) * t, z = az + (bz - az) * t, want = Math.max(w.field.top(x, z), 0) + up; y = y === null ? want : y + (want - y) * 0.02;
    cam.position.set(x, y, z); cam.lookAt(x + Math.sin(head), y - 0.18, z + Math.cos(head)); cam.updateMatrixWorld(); craft.position.set(x + Math.sin(head) * 8, y - 2, z + Math.cos(head) * 8); };
  g.nextLook = 1e9; g.mode = 'flying'; g.persistFlight = () => {}; i.session.update = () => {}; i.rig.update = place; place();
  await w.warmUp(cam.position, () => {});
  const real = r.render, p = (await 0, window.__perf), took = [], build = [], parts = {}, most = {}; let pend = 0, waiting = 0, inView = 0; const slowest = []; r.render = () => {};
  const at = performance.now();
  for (let k = 0; s < L; k++) {
    s += speed * dt; head += turn * dt; const t0 = performance.now(); p.frame(); g.advance(dt, true); const ms = performance.now() - t0; took.push(ms);
    let b = 0; for (const [n, v] of p.now) { parts[n] = (parts[n] ?? 0) + v; most[n] = Math.max(most[n] ?? 0, v); if (PARTS.includes(n)) b += v; } build.push(b);
    if (ms > 6) slowest.push([+ms.toFixed(1), k, Object.fromEntries([...p.now].filter((e) => e[1] > 1).map(([n, v]) => [n, +v.toFixed(1)]))]);
    pend = Math.max(pend, w.terrain.pending); waiting += w.terrain.pending;
    let miss = 0; for (const q of w.terrain.queue) if (!q.stale) { const m = q.size / 2, dx = q.x + m - cam.position.x, dz = q.z + m - cam.position.z, d = Math.hypot(dx, dz), v = q.size * .71 + 120; if (d < v || dx * Math.sin(head) + dz * Math.cos(head) > d * .5 - v) miss++; } inView += miss;
    await new Promise((q) => setTimeout(q, Math.max(0, 16.6 - (performance.now() - t0))));
  }
  const spread = (v) => { const q = [...v].sort((a, b) => a - b), n = Math.max(1, Math.floor(q.length / 100)); return [q.reduce((a, b) => a + b, 0) / q.length, q.slice(-n).reduce((a, b) => a + b, 0) / n]; };
  r.render = real; r.clouds = false;
  // Triangles, all told and of each kind.
  const info = r.gl.info; info.autoReset = false; const count = () => { info.reset(); r.render(w.sky, w.scene, craft.position); return [info.render.triangles, info.render.calls]; };
  count(); const whole = count(), kinds = {};
  for (const [n, o] of Object.entries({ terrain: w.terrain.group, sea: w.sea.mesh, trees: w.trees.mesh, grass: w.groundCover.mesh, scenery: w.scenery.group, squares: w.squares?.group, structures: w.structures, sky: w.sky.mesh, craft })) if (o?.visible) { const n0 = o.visible; o.visible = false; const c = count(); o.visible = n0; kinds[n] = [whole[0] - c[0], whole[1] - c[1]]; }
  const n = took.length; for (const k in parts) parts[k] = [parts[k] / n, most[k]];
  slowest.sort((a, b) => b[0] - a[0]); const blame = {}; for (const [, , q] of slowest) { const [top] = Object.entries(q).sort((a, b) => b[1] - a[1])[0] ?? ['?']; blame[top] = (blame[top] ?? 0) + 1; }
  return { slowest: slowest.slice(0, 12), blame, frames: n, fps: n / (performance.now() - at) * 1000, work: spread(took), building: spread(build), over8: took.filter((v) => v > 8.3).length / n, over16: took.filter((v) => v > 16.6).length / n, queue: [waiting / n, pend, inView / n], worker: w.builder ? [w.builder.ready, w.builder.made, w.builder.spent] : null, parts, triangles: whole[0], calls: whole[1], kinds, heap: performance.memory?.usedJSHeapSize / 1e6 };
}'''.replace('PARTS', json.dumps(PARTS))
WAVES = '''() => { const s = skybound.inspect.world.sea; let h = 0; const run = (n) => { const t = performance.now(); for (let i = 0; i < n; i++) h += s.at(i * 1.7 % 900, i * 2.3 % 900).height; return (performance.now() - t) / n * 1000; }; run(20000); return [run(100000), h]; }'''

if __name__ == '__main__':
    out, only = {}, sys.argv[3].split(',') if len(sys.argv) > 3 else ROUTES
    for name in only:
        setup, (a, b), up, speed, turn = ROUTES[name]
        d = Driver(390, 780); d.setup(**setup)
        if SLOW > 1: d.page.context.new_cdp_session(d.page).send('Emulation.setCPUThrottlingRate', {'rate': SLOW})
        d.page.evaluate('skybound.data.preferences.labels = false')
        r = out[name] = d.page.evaluate(JS, [a, b, up, speed, turn, 0])
        if name == 'coast': r['wave_us'] = d.page.evaluate(WAVES)[0]
        f = lambda v: f'{v:6.2f}'
        print(f"{name:9} work {f(r['work'][0])} worst1% {f(r['work'][1])}  building {f(r['building'][0])} worst1% {f(r['building'][1])}  >8.3ms {r['over8']*100:4.1f}%  >16.6ms {r['over16']*100:4.1f}%  queue {r['queue'][0]:.1f}/{r['queue'][1]} in view {r['queue'][2]:.2f}  tri {r['triangles']/1000:.0f}k calls {r['calls']}  heap {r['heap']:.0f} MB", flush=True)
        print('          parts', {k: [round(v, 2) for v in x] for k, x in r['parts'].items()}); print('          tri', {k: [round(v[0] / 1000), v[1]] for k, v in r['kinds'].items()}, f"wave {r.get('wave_us', 0):.2f} us" if 'wave_us' in r else '', flush=True)
        print('          frames over 6 ms, by what took most:', r['blame'], ' slowest:', r['slowest'][:5], flush=True)
        if d.errors: print('ERRORS', d.errors[:3])
        d.close()
    json.dump(out, open(f'/tmp/perf-{NAME}.json', 'w'), indent=1)
