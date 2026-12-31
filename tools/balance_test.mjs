/** The sharpness goes down on a slow machine, comes back when there is time, and does not go to and fro. node tools/balance_test.mjs */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'vite';

const root = resolve(import.meta.dirname, '..'), dir = mkdtempSync(join(tmpdir(), 'balance-'));
await build({ configFile: false, root, logLevel: 'error', resolve: { alias: { '@': `${root}/src` } }, build: { outDir: dir, lib: { entry: `${root}/src/game/sharpness.ts`, formats: ['es'], fileName: 'out' } } });
const { Balance } = await import(join(dir, 'out.js'));
let failed = 0;
const check = (what, ok, info = '') => { console.log(ok ? 'ok  ' : 'FAIL', what, info); if (!ok) failed++; };
/** A machine that needs `cost(time)` ms for a full picture, on a screen of 60 Hz. */
const fly = (seconds, cost) => {
  const b = new Balance(), log = [];
  let ups = 0, slow = 0, frames = 0;
  for (let t = 0; t < seconds; frames++) {
    const ms = cost(t) * (0.35 + 0.65 * b.now.picture ** 2) * (0.7 + 0.3 * b.now.clouds ** 2), dt = (Math.ceil(ms / 16.667) * 16.667) / 1000, before = b.now.picture * b.now.clouds;
    if (dt > 1 / 32) slow++;
    if (b.frame(dt, true)) { const now = b.now.picture * b.now.clouds; if (now > before) ups++; log.push([Math.round(t), +now.toFixed(2)]); }
    t += dt;
  }
  return { b, log, ups, slow: slow / frames };
};
{ const r = fly(600, () => 12); check('a quick machine keeps all of it', !r.log.length); }
{ const r = fly(1800, () => 26); check('a slow one settles, and tries less and less often', r.ups <= 7 && r.slow < 0.03, `${r.ups} tries in half an hour, ${(r.slow * 100).toFixed(1)} % slow frames`); }
{ const r = fly(600, (t) => (t < 60 ? 40 : 12)); check('what a hard stretch took comes back', r.b.now.picture === 1 && r.b.now.clouds === 1, JSON.stringify(r.log)); }
{ let n = 0; const r = fly(600, () => (++n % 40 ? 12 : 60)); check('single hitches change nothing', !r.log.length); }
process.exit(failed ? 1 : 0);
