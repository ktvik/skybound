import * as THREE from 'three';
import { pisteLamp } from '@/models/structures/pisteLamp';
import { Crowd } from '@/core/crowd';
import { disposeTree, geometryOf, HIDDEN, UP } from '@/core/three';
import { mulberry32, range } from '@/core/random';
import { MeshBuilder } from '@/models/kit/meshBuilder';
import { finishMaterial } from '@/models/kit/finishMaterial';
import { person } from '@/models/people/person';
import { atmosphereUniforms } from '../../shaders/atmosphere';
import type { LayerModule } from '../../layer';
import { Chunks } from '../chunks';

const SUITS = [0xc2341f, 0x1f6fb0, 0xe0a020, 0x2f7d46, 0xd85a88, 0x2b2f36, 0xe07020, 0x7a4aa0, 0x20a0a0, 0xe6e6e2], STEP = 9;

interface Run { x: Float32Array; y: Float32Array; z: Float32Array; downhill: boolean }
interface Skier { run: Run; s: number; dir: 1 | -1; speed: number; swing: number; width: number; rest: number; heading: number }

/** People on the ski runs and tracks of the map wherever snow lies, groomed tracks, and lamps along lit ones. */
const skiing: LayerModule = {
  id: 'skiing', order: 60, local: 'near', split: { pistes: 100 },
  create({ field, month }) {
    const { map } = field;
    if (!map || !map.header.pistes.length || (month > 5 && month < 11)) return null;
    const { frame, header } = map, rng = mulberry32(77), runs: Run[] = [], tracks = new Chunks(), lamps = new MeshBuilder();
    for (const p of header.pistes) {
      const n = p.p[0].length, run: Run = { x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), downhill: p.kind === 'downhill' };
      for (let i = 0; i < n; i++) { const { x, z } = frame.spot(p.p[0][i]!, p.p[1][i]!); run.x[i] = x; run.z[i] = z; run.y[i] = field.height(run.x[i]!, run.z[i]!); }
      runs.push(run);
      if (!run.downhill) {
        // A strip of combed snow, slightly raised so it wins over the ground.
        for (let a = 0; a < n - 1; a += 60) {
          const b = Math.min(n - 1, a + 60), pos: number[] = [], uv: number[] = [], idx: number[] = [];
          for (let i = a; i <= b; i++) {
            const q = Math.max(0, i - 1), r = Math.min(n - 1, i + 1), l = Math.hypot(run.x[r]! - run.x[q]!, run.z[r]! - run.z[q]!) || 1, nx = -(run.z[r]! - run.z[q]!) / l, nz = (run.x[r]! - run.x[q]!) / l;
            for (const o of [-1.9, 1.9]) { const x = run.x[i]! + nx * o, z = run.z[i]! + nz * o; pos.push(x, field.height(x, z) + 0.13, z); uv.push(o, i * STEP); }
            if (i > a) { const k = (i - a) * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
          }
          const g = geometryOf({ position: [pos, 3], uv: [uv, 2] }, idx);
          tracks.add(new THREE.Mesh(new MeshBuilder().geo(g, { color: 0xdfe6ee, rough: 0.55 }).build(), finishMaterial), 2600);
        }
      }
      if (p.lit) for (let i = 2; i < n; i += 5) {
        const x = run.x[i]! + 3, z = run.z[i]!, y = field.height(x, z);
        pisteLamp(lamps, x, y, z);
      }
    }
    const down = runs.filter((r) => r.downhill), track = runs.filter((r) => !r.downhill), people: Skier[] = [];
    const spread = (list: Run[], total: number, gap: number): void => {
      const metres = list.reduce((a, r) => a + r.x.length * STEP, 0), count = Math.min(total, Math.round(metres / gap));
      for (let i = 0; i < count; i++) {
        // Longer runs get more people.
        let at = rng() * metres, run = list[0]!;
        for (const r of list) { run = r; if ((at -= r.x.length * STEP) < 0) break; }
        people.push({ run, s: rng() * (run.x.length - 2) * STEP, dir: run.downhill || rng() < 0.6 ? 1 : -1, speed: run.downhill ? range(rng, 6, 13) : range(rng, 2.4, 4.6), swing: rng() * 6.28, width: range(rng, 3, 9), rest: 0, heading: NaN });
      }
    };
    if (down.length) spread(down, 170, 70);
    if (track.length) spread(track, 130, 140);
    const kinds = (['downhill', 'classic', 'stride'] as const).map((k) => new Crowd(person(k, k === 'downhill' ? 0x2a2e35 : 0x274a7a), finishMaterial, Math.max(1, people.filter((p) => p.run.downhill === (k === 'downhill')).length)));
    // Both strides share the order of the skiers, so jackets stay with their owners.
    let a = 0, b = 0;
    const c = new THREE.Color(), slots = people.map((p) => { c.setHex(SUITS[Math.floor(rng() * SUITS.length)]!); if (p.run.downhill) { kinds[0]!.setColorAt(a, c); return a++; } kinds[1]!.setColorAt(b, c); kinds[2]!.setColorAt(b, c); return b++; });
    const group = new THREE.Group();
    group.add(tracks.group, ...kinds);
    if (!lamps.empty) group.add(new THREE.Mesh(lamps.build(), finishMaterial));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), tilt = new THREE.Quaternion(), v = new THREE.Vector3(), ahead = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), axis = new THREE.Vector3();
    /** Where someone is after `s` metres of a run, with the turns of a skier. */
    const spot = (p: Skier, s: number, out: THREE.Vector3): void => {
      const { run } = p, t = Math.min(Math.max(s / STEP, 0), run.x.length - 1.001), i = Math.floor(t), f = t - i, x = run.x[i]! + (run.x[i + 1]! - run.x[i]!) * f, z = run.z[i]! + (run.z[i + 1]! - run.z[i]!) * f;
      const l = Math.hypot(run.x[i + 1]! - run.x[i]!, run.z[i + 1]! - run.z[i]!) || 1, side = run.downhill ? Math.sin(s / 9 + p.swing) * p.width : p.dir * 0.85;
      out.set(x - ((run.z[i + 1]! - run.z[i]!) / l) * side, 0, z + ((run.x[i + 1]! - run.x[i]!) / l) * side);
      out.y = field.height(out.x, out.z);
    };
    let time = 0;
    return {
      object: group,
      update(dt, camera) {
        time += dt;
        const line = atmosphereUniforms.uWeather.value.y + 60;
        tracks.update(camera);
        for (const t of tracks.group.children) if (t.visible) t.visible = (t as THREE.Mesh).geometry.boundingSphere!.center.y > line;
        people.forEach((p, k) => {
          const slot = slots[k]!, last = (p.run.x.length - 1) * STEP;
          if (p.rest > 0) p.rest -= dt;
          else {
            p.s += p.dir * p.speed * dt;
            if (p.s >= last) { if (p.run.downhill) { p.s = 0; p.rest = 4; } else { p.dir = -1; p.s = last; } } else if (p.s <= 0) { p.dir = 1; p.s = 0; }
          }
          spot(p, p.s, v);
          const skiers = p.run.downhill ? [kinds[0]!] : [kinds[1]!, kinds[2]!];
          if (v.y < line || v.distanceToSquared(camera) > 3200 ** 2) { for (const f of skiers) f.setMatrixAt(slot, HIDDEN); return; }
          spot(p, p.s + p.dir * 1.6, ahead);
          const dx = ahead.x - v.x, dz = ahead.z - v.z, l = Math.hypot(dx, dz) || 1, turn = p.run.downhill ? -Math.sin(p.s / 9 + p.swing) * 0.38 : 0;
          q.setFromAxisAngle(UP, Math.atan2(-dx, -dz)).multiply(tilt.setFromAxisAngle(axis.set(1, 0, 0), Math.atan2(ahead.y - v.y, l))).multiply(tilt.setFromAxisAngle(axis.set(0, 0, 1), turn));
          m.compose(v.setY(v.y + 0.15), q, one);
          const left = Math.sin(time * 5.2 + p.swing) > 0;
          skiers.forEach((f, i) => f.setMatrixAt(slot, skiers.length === 1 || (i === 0) === left ? m : HIDDEN));
        });
        for (const f of kinds) f.instanceMatrix.needsUpdate = true;
      },
      dispose: () => disposeTree(group),
    };
  },
};
export default skiing;
