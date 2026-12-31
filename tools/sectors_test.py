"""The sea drawn piece by piece is the same picture, pixel for pixel, as the sea drawn whole, whichever way one looks."""
import sys
from drive import Driver
d = Driver(390, 560); d.setup(near='coast', craft='paraglider', launch='hillFoot', seed=5, wind=14)
r = d.page.evaluate('''() => {
  const g = skybound, i = g.inspect, w = i.world, r = i.renderer, cam = r.camera, gl = r.gl.getContext(), out = [], p = i.session.craft.object;
  w.sea.update(.1, cam.position, w.sky, w.weather.wind, .5); r.clouds = false; p.visible = false;
  // Only the sea: everything else would take minutes to draw here.
  for (const o of w.scene.children) if (o !== w.sea.mesh && o !== w.sky.mesh) { o.visible = false; Object.defineProperty(o, 'visible', { get: () => false, set() {} }); }
  const grab = (whole) => { w.sea.whole = whole; r.render(w.sky, w.scene, p.position); const { drawingBufferWidth: W, drawingBufferHeight: H } = gl, a = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, a); const parts = w.sea.mesh.children.filter((m) => m.visible).length; return [a, parts]; };
  for (const [y, yaw, pitch, roll] of [[3, 0, 0, 0], [3, 1.1, -.6, .3], [20, 2.4, -.1, 0], [20, 3.9, -1.5, 0], [150, 5, -.4, -.8], [900, .7, -.3, 0], [900, 2, -1.2, 1], [2500, 4.4, -.2, 0]]) {
    cam.position.set(0, y, -3200); cam.rotation.set(pitch, yaw, roll, 'YXZ'); cam.updateMatrixWorld(); w.sea.update(0, cam.position, w.sky, w.weather.wind, .5);
    grab(true); const [a] = grab(true), [b, parts] = grab(false); let n = 0; for (let q = 0; q < a.length; q++) if (a[q] !== b[q]) n++;
    out.push([y, yaw, pitch, n, parts, w.sea.mesh.children.length]);
  }
  return out;
}''')
bad = [q for q in r if q[3]]
for q in r: print('FAIL' if q[3] else 'ok  ', f'from {q[0]} m, bearing {q[1]}, pitch {q[2]}: {q[3]} different values, {q[4]} of {q[5]} pieces in the nearer half')
print('ok  ' if any(q[4] < q[5] / 2 for q in r) else 'FAIL', 'most pieces are left out'); print('page errors:', d.errors[:4]); d.close(); sys.exit(bool(bad or d.errors))
