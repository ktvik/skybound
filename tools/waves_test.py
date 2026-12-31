"""The sea follows known formulas, and the shader comes to the same sea as the model that boats float on."""
import math, sys
from drive import Driver
FAILED = []
def check(what, ok, info=''): print('ok  ' if ok else 'FAIL', what, info, flush=True); None if ok else FAILED.append(what)

JS = '''async () => {
  const w = skybound.inspect.world, sea = w.sea, r = skybound.inspect.renderer.gl, Model = sea.waves.constructor, mat = sea.mesh.material, sun = w.shadow.constructor, G = 9.81;
  const frag = mat.fragmentShader, chunk = frag.slice(0, frag.indexOf('uniform sampler2D tSky')), T = sea.mesh.material.constructor, texOf = sea.empty.constructor;
  const cam = skybound.inspect.renderer.camera.position.clone().set(-1200, 40, -2650); let k = 0;
  for (; k < 900 && (!sea.bends.ready || sea.bends.mix < 1); k++) { sea.update(.05, cam, w.sky, w.weather.wind, 0); await new Promise((q) => setTimeout(q, 15)); }
  const live = sea.bends.ready; mat.uniforms.uBendOn.value.y = 0;
  const N = 64, rt = Object.assign(r.constructor, {}), Target = w.sky.panorama.constructor;
  const target = new Target(N, N, { type: 1015, format: 1023, minFilter: 1003, magFilter: 1003, depthBuffer: false }), u = { ...mat.uniforms, uPick: { value: 0 }, uAt: { value: [0, 0] }, uShelter: { value: { x: 1, y: 1, z: 0, w: 200, isVector4: true, toArray(a, o = 0) { a[o] = this.x; a[o + 1] = this.y; a[o + 2] = this.z; a[o + 3] = this.w; return a; } } } };
  // The same questions to the shader, over a grid of points with a bed, shelter and shore of our own choosing.
  const code = chunk.replace('vec4 seaSite(vec2 p) {', 'uniform vec4 uShelter; vec4 seaSite(vec2 p) { return vec4(uShelter.x, uShelter.y, uShelter.z, uShelter.w); }\\nvec4 oldSite(vec2 p) {');
  const m = new T({ uniforms: u, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: code + `
    uniform float uPick; uniform vec2 uAt; varying vec2 vUv;
    void main() { vec2 p = (floor(vUv * ${N}.) - 32.) * vec2(3.7, 4.3) + uAt; float jac; vec4 s; vec3 at = onSea(p, 0., jac, s);
      gl_FragColor = uPick < .5 ? vec4(at, jac) : vec4(shoaling(vUv.x * 5. + .05), shorePhaseAt(p, uShelter.w), breakerHeight(uShelter), shoreWave(p, uShelter)); }` });
  const quad = new w.sea.mesh.constructor(w.shadow.quad?.geometry ?? new (Object.getPrototypeOf(w.sea.mesh.geometry).constructor)(), m), geo = quad.geometry, BA = w.sea.mesh.geometry.attributes.position.constructor;
  geo.setAttribute('position', new BA(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); geo.setAttribute('uv', new BA(new Float32Array([0, 0, 2, 0, 0, 2]), 2)); quad.frustumCulled = false;
  const scene = new w.scene.constructor(); scene.add(quad); const px = new Float32Array(N * N * 4), out = [], old = r.toneMapping; r.toneMapping = 0;
  const shade = (pick) => { u.uPick.value = pick; r.setRenderTarget(target); r.render(scene, skybound.inspect.renderer.camera); r.readRenderTargetPixels(target, 0, 0, N, N, px); r.setRenderTarget(null); };
  for (const [wind, swell, bed, open, fetch, shore] of [[4, .4, -50, 1, 1, 200], [10, 1.2, -50, 1, 1, 200], [10, 1.2, -6, 1, 1, 200], [10, 1.2, -2.5, 1, .8, 200], [16, 2.4, -12, .7, .9, 200], [24, 2.9, -50, 1, 1, 200], [24, 2.9, -4, 1, 1, 200], [10, 1.2, -4, 1, .9, 70], [16, 2.4, -2, 1, 1, 25], [10, 1.5, -.6, .8, .6, 5]]) {
    const q = new Model((x, z, o) => Object.assign(o, { bed, swell: open, fetch, shore })); q.update(.1, wind, .5, swell, .2, 0, 0); for (let i = 0; i < 40; i++) q.update(.37, wind, .5, swell, .2, 0, 0);
    u.uWaveA = { value: q.a }; u.uWaveB = { value: q.b }; u.uHs = { value: [q.windHs, q.swellHs] }; u.uShorePhase = { value: q.shorePhase }; u.uSurf = { value: q.surf }; Object.assign(u.uShelter.value, { x: bed, y: open, z: fetch, w: shore }); m.uniforms = u; m.uniformsNeedUpdate = true;
    shade(0); let worst = 0, sum = 0, high = 0; const s = {};
    for (let i = 0; i < N * N; i++) { const h = q.at(px[i * 4], px[i * 4 + 2], s, 14).height, e = Math.abs(h - px[i * 4 + 1]); worst = Math.max(worst, e); sum += e; high = Math.max(high, Math.abs(h)); }
    out.push({ wind, swell, bed, shore, hs: Math.hypot(q.windHs, q.swellHs), high, worst, mean: sum / N / N });
  }
  // Now with the waves bent over a real bed, for whole maps and half way from one to the next.
  const bent = [];
  for (const mix of [1, .4]) {
    const was = sea.bends.now; if (mix < 1) { Object.assign(sea.bends, { was, mix, fresh: false, turns: [6.2831853, 0, 0, -6.2831853, 0, 0, 0, 0] }); u.tBendWas = { value: u.tBend.value }; u.uBendWas = { value: u.uBend.value }; u.uBendTurns.value[0].set(6.2831853, 0, 0, -6.2831853); }
    u.uBendOn.value.set(mix, 1);
    for (const [dx, dz] of [[0, 0], [600, -500], [-930, 300], [2500, 2500]]) {
      u.uAt.value = [cam.x + dx, cam.z + dz]; Object.assign(u.uShelter.value, { x: -14, y: 1, z: 1, w: 200 });
      const q = new Model((x, z, o) => Object.assign(o, { bed: -14, swell: 1, fetch: 1, shore: 200 }), (x, z, o) => sea.bends.sample(x, z, o)); for (let i = 0; i < 40; i++) q.update(.37, 10, sea.windTo, 1.4, sea.map.swellTo, 0, 0);
      u.uWaveA = { value: q.a }; u.uWaveB = { value: q.b }; u.uHs = { value: [q.windHs, q.swellHs] }; m.uniforms = u; m.uniformsNeedUpdate = true; shade(0);
      let sum = 0, worst = 0, most = 0; const s = {}, o = new Float32Array(24); for (let i = 0; i < N * N; i += 3) { const e = Math.abs(q.at(px[i * 4], px[i * 4 + 2], s, 14).height - px[i * 4 + 1]); sum += e; worst = Math.max(worst, e); sea.bends.sample(px[i * 4], px[i * 4 + 2], o); most = Math.max(most, Math.abs(o[0]), Math.abs(o[12])); }
      bent.push({ mix, dx, mean: sum / (N * N / 3), worst, most });
    }
  }
  u.uAt.value = [0, 0]; shade(1); const rise = []; for (let i = 0; i < N; i++) rise.push([(i + .5) / N * 5 + .05, px[i * 4]]);
  r.toneMapping = old;
  const hs = (wind, swell, bed) => { const q = new Model((x, z, o) => Object.assign(o, { bed, swell: 1, fetch: 1, shore: 600 })); q.update(.1, wind, .5, swell, .2, 0, 0); let s = 0; const o = {}; for (let i = 0; i < 6000; i++) s += q.at(i * 13.7, i * 7.1, o).height ** 2; return 4 * Math.sqrt(s / 6000); };
  // A turning wind must not make the sea jump where one is.
  const t = new Model((x, z, o) => Object.assign(o, { bed: -50, swell: 1, fetch: 1, shore: 600 })), o = {}; t.update(.1, 10, .5, 1, .2, 800, -300); const a = t.at(800, -300, o, 0).height; t.update(0, 10, 1.4, 1, .9, 800, -300); const b = t.at(800, -300, o, 0).height;
  return { live, bent, out, rise, calm: hs(10, .01, -200), storm: hs(24, 2.4, -200), shallow: [2, 4].map((d) => [d, hs(24, 2.4, -d)]), turn: Math.abs(a - b) };
}'''
d = Driver(390, 700); d.setup(near='coast', craft='paraglider', launch='hillFoot', seed=5)
r = d.page.evaluate(JS)
for q in r['out']: check(f"shader and model agree, wind {q['wind']} swell {q['swell']} bed {q['bed']} shore {q['shore']}", q['worst'] < 0.02 + 0.01 * q['hs'], {k: round(q[k], 4) for k in ('hs', 'high', 'worst', 'mean')})
check('the bed near the camera bends the waves', r['live'])
for q in r['bent']: check(f"bent waves agree, {q['mix']} of the way over, {q['dx']} m off", q['mean'] < .02 and q['worst'] < .25, {k: round(q[k], 3) for k in ('mean', 'worst', 'most')})
def linear(x):
    lo, hi = x, x + 5
    for _ in range(60):
        m = (lo + hi) / 2
        if m * math.tanh(m) < x: lo = m
        else: hi = m
    return 1 / math.sqrt((1 + 2 * lo / math.sinh(2 * lo)) * math.tanh(lo))
check('shoaling follows linear theory', all(abs(v - linear(x)) < .045 for x, v in r['rise']), max(abs(v - linear(x)) for x, v in r['rise']))
want = .0016 * 10 * math.sqrt(80000 / 9.81); check('JONSWAP height for 80 km of fetch', want * .8 < r['calm'] < want * 1.2, (r['calm'], want))
check('the sea breaks down over shoals', all(h < x for x, h in r['shallow']), (r['storm'], r['shallow'])); check('stays put when the wind turns', r['turn'] < .01, r['turn'])
print('page errors:', d.errors[:5]); d.close(); sys.exit(bool(FAILED or d.errors))
