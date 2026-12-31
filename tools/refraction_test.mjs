/** Waves over an uneven bed against theory, and that the sea never jumps while the maps follow the camera. Runs without a browser: node tools/refraction_test.mjs */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'vite';

const root = resolve(import.meta.dirname, '..'), dir = mkdtempSync(join(tmpdir(), 'bends-')), entry = join(dir, 'entry.ts');
writeFileSync(entry, ['components', 'refraction', 'bendField', 'bendWork', 'waveModel'].map((f) => `export * from '${root}/src/world/sea/${f}';`).join('\n'));
await build({ configFile: false, root, logLevel: 'error', resolve: { alias: { '@': `${root}/src`, three: `${root}/node_modules/three/build/three.module.js` } }, build: { outDir: dir, emptyOutDir: false, minify: false, lib: { entry, formats: ['es'], fileName: 'out' } } });
const { COMPONENTS, FEELERS, BEND_FAR, BEND_NEAR, BEND_N, bendGrid, headings, readBend, solveBend, wavenumber, BendField, BendWork } = await import(join(dir, 'out.js'));

let failed = 0;
const check = (what, ok, info = '') => { console.log(ok ? 'ok  ' : 'FAIL', what, info); if (!ok) failed++; };
const finish = (g) => { let s; do s = g.next(); while (!s.done); return s.value; };
const TAU = Math.PI * 2;
/** Answer from kd tanh(kd) = k0 d. */
const exact = (k0, d) => { let lo = k0, hi = k0 * 40; for (let i = 0; i < 70; i++) { const m = (lo + hi) / 2; if (m * Math.tanh(m * d) < k0) lo = m; else hi = m; } return lo; };
const solve = (height, x, z, dirs) => { const far = bendGrid(x, z, BEND_FAR), near = bendGrid(x, z, BEND_NEAR); finish(solveBend(far, height, dirs, null)); finish(solveBend(near, height, dirs, far)); return near; };
/** Wave number and direction at a spot, as model and shader read them. */
const local = (g, w, dir, x, z) => { const e = 16, d = readBend(g, w, x, z), { k } = COMPONENTS[w], kx = k * Math.sin(dir) + (readBend(g, w, x + e, z) - d) / e, kz = k * Math.cos(dir) + (readBend(g, w, x, z + e) - d) / e; return { k: Math.hypot(kx, kz), dir: Math.atan2(kx, kz) }; };

let worst = 0;
for (const L of [230, 118, 60, 25]) for (const d of [2, 5, 10, 25, 60, 150]) worst = Math.max(worst, Math.abs(wavenumber(TAU / L, d) / exact(TAU / L, d) - 1));
check('the wave number follows the dispersion relation', worst < 0.012, worst);
{
  const dirs = headings(0, 0), g = solve(() => -6, 0, 0, dirs), off = COMPONENTS.slice(0, FEELERS).map((c, w) => Math.abs(local(g, w, dirs[w], 0, 0).k / exact(c.k, 6) - 1));
  check('over an even shoal every wave is as short as theory has it', Math.max(...off) < 0.03, Math.max(...off));
}
{
  // The bed rises to the north (-z). The waves run north-west, 35 degrees askew.
  const dir = Math.PI + 0.6, dirs = Array(FEELERS).fill(dir), g = solve((_x, z) => Math.max(-120, -5 - Math.max(0, z + 300) * 0.06), 0, 0, dirs);
  for (const w of [0, 2, 4]) { const k0 = COMPONENTS[w].k, at = local(g, w, dir, 0, -300), want = Math.asin((k0 * Math.sin(0.6)) / exact(k0, 5)), got = Math.PI - Math.abs(at.dir); check(`wave ${w} turns towards land after Snell's law`, Math.abs(got - want) < 0.05 && at.k / exact(k0, 5) > 0.95, [got, want]); }
}
{
  const g = solve((x, z) => (Math.hypot(x, z) < 160 ? 5 : -Math.min(80, 2 + (Math.hypot(x, z) - 160) * 0.2)), 0, 0, headings(0.3, 0.3)), n = BEND_N;
  let most = 0;
  for (let j = 1; j < n; j++) for (let i = 1; i < n; i++) for (const w of [0, 4, 7]) { const o = (j * n + i) * FEELERS + w; most = Math.max(most, Math.abs(g.data[o] - g.data[o - FEELERS]), Math.abs(g.data[o] - g.data[o - FEELERS * n])); }
  check('smooth enough to draw in the lee of an islet', most / g.cell < 0.85, most / g.cell);
}
{
  const floor = (x, z) => -Math.max(2, 14 + 9 * Math.sin(x * 0.004) * Math.cos(z * 0.005)), work = new BendWork(), f = new BendField((x, z, d) => Promise.resolve(finish(work.solve(floor, x, z, d))));
  const a = new Float32Array(FEELERS * 3), b = new Float32Array(FEELERS * 3), turns = (p, q, w) => Math.abs(Math.atan2(Math.sin(p[w * 3] - q[w * 3]), Math.cos(p[w * 3] - q[w * 3]))), wait = () => new Promise((r) => setTimeout(r));
  let jump = 0, slope = 0, maps = 0; const real = f.solve; f.solve = (...v) => { maps++; return real(...v); };
  // Ten minutes at 25 m/s, with a turn of the wind on the way. Seen from the camera and from 500 m off.
  for (let i = 0, x = 0; i < 6000; i++, x += 2.5) {
    const wind = i < 3000 ? 0.8 : 1.3, spots = [[x, 0], [x + 350, -350]], before = spots.map(([p, q]) => { f.sample(p, q, a); return a.slice(); });
    f.update(0.1, x, 0, 0.4, wind); await wait();
    spots.forEach(([p, q], s) => { f.sample(p, q, b); for (let w = 0; w < FEELERS; w++) { jump = Math.max(jump, turns(before[s], b, w)); slope = Math.max(slope, Math.hypot(b[w * 3 + 1], b[w * 3 + 2]) / COMPONENTS[w].k); } });
  }
  check('the sea never jumps while the maps move along', jump < 0.2, `${jump.toFixed(3)} rad in 0.1 s at most, ${maps} maps`);
  check('no wave bends beyond reason', slope < 4, slope);
}
{
  const t = performance.now(), work = new BendWork(), floor = (x, z) => -20 - 15 * Math.sin(x * 0.003) * Math.cos(z * 0.004), r = finish(work.solve(floor, 0, 0, headings(0, 0))), one = performance.now() - t;
  finish(work.solve(floor, 350, 0, headings(0, 0)));
  console.log(`     both maps ${one.toFixed(0)} ms, the fine one alone ${(performance.now() - t - one).toFixed(0)} ms, ${r.near.half.length} half floats`);
  check('deep water and dry land ask for nothing', finish(new BendWork().solve(() => -200, 0, 0, headings(0, 0))) === null && finish(new BendWork().solve(() => 20, 0, 0, headings(0, 0))) === null);
}
process.exit(failed ? 1 : 0);
