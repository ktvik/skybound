import * as THREE from 'three';
import { disposeTree, instanced, upright } from '@/core/three';
import { mulberry32 } from '@/core/random';
import { MeshBuilder } from '@/models/kit/meshBuilder';
import { finishMaterial } from '@/models/kit/finishMaterial';
import { person } from '@/models/people/person';
import type { LayerModule } from '../../layer';
import { Snags, Wires, hang } from '../wires';

const STEEL = { color: 0xb8bfc4, rough: 0.4, metal: 0.6 };
const JACKETS = [0xc2341f, 0x1f6fb0, 0xe0a020, 0x2f7d46, 0xd85a88, 0x3a3f47, 0xe07020];

/** Climbing paths of steel: the cable and rungs in the wall, hanging bridges, ladders, and the people on them. */
const ferrata: LayerModule = {
  id: 'ferrata', order: 50,
  create({ field, month }) {
    const { map } = field;
    if (!map || !map.header.ferrata.length) return null;
    const { frame, header } = map, wires = new Wires(), steel = new MeshBuilder(), snags = new Snags(), group = new THREE.Group();
    const walks: { points: THREE.Vector3[]; on: 'climb' | 'walk' }[] = [], n = new THREE.Vector3(), v = new THREE.Vector3();
    const at = (e: number, north: number): THREE.Vector3 => { const { x, z } = frame.spot(e, north); return field.foot(x, z); };
    /** Best foothold for the end of a bridge: the highest ground close by, on the side it comes from. */
    const anchor = (p: THREE.Vector3, other: THREE.Vector3): THREE.Vector3 => {
      const best = p.clone();
      for (let k = -4; k <= 10; k += 1) {
        const t = k / Math.max(1, Math.hypot(p.x - other.x, p.z - other.z)), x = p.x + (p.x - other.x) * t, z = p.z + (p.z - other.z) * t, y = field.height(x, z);
        if (y > best.y && y < p.y + 14) best.set(x, y, z);
      }
      return best;
    };
    for (const f of header.ferrata) {
      const pts = f.p.map(([e, north]) => at(e, north));
      if (f.kind === 'bridge' || f.kind === 'ladder') {
        let a = pts[0]!, b = pts[pts.length - 1]!;
        const l0 = a.distanceTo(b);
        if (l0 < 12) continue;
        [a, b] = [anchor(a, b), anchor(b, a)];
        a.y += 0.5; b.y += 0.5;
        const ladder = f.kind === 'ladder', l = a.distanceTo(b), deck = hang(a, b, ladder ? l * 0.01 : l * 0.03, Math.max(8, Math.round(l / 3))), dx = (b.x - a.x) / l, dz = (b.z - a.z) / l, w = ladder ? 0.32 : 0.24;
        for (const s of [-1, 1]) {
          const side = v.set(-dz * s * w, 0, dx * s * w).clone(), high = v.set(-dz * s * (w + 0.24), 1.15, dx * s * (w + 0.24)).clone();
          wires.add(deck.map((p) => p.clone().add(side)), 0.012, 0x9aa1a6);
          if (!ladder) {
            const rail = hang(a, b, l * 0.026, deck.length - 1).map((p) => p.add(high));
            wires.add(rail, 0.011, 0x9aa1a6);
            deck.forEach((p, i) => { if (i % 1 === 0) wires.add([p.clone().add(side), rail[i]!], 0.004, 0x8a9196); });
          }
          for (const e of [a, b]) steel.rod([e.x + side.x * 2, e.y - 1.4, e.z + side.z * 2], [e.x + side.x * 2, e.y + (ladder ? 0.4 : 1.4), e.z + side.z * 2], 0.05, 0.05, STEEL, 6);
        }
        // Narrow plates to step on, or rungs.
        const steps = Math.floor(l / (ladder ? 0.34 : 0.55)), yaw = Math.atan2(dx, dz);
        for (let i = 1; i < steps; i++) {
          const t = (i / steps) * (deck.length - 1), k = Math.floor(t), p = v.lerpVectors(deck[k]!, deck[Math.min(k + 1, deck.length - 1)]!, t - k);
          steel.box(w * 2 + 0.05, 0.025, ladder ? 0.05 : 0.17, { x: p.x, y: p.y + 0.02, z: p.z, ry: yaw }, STEEL);
        }
        snags.line(deck, 0.7);
        if (l > 30) walks.push({ points: deck, on: ladder ? 'climb' : 'walk' });
        continue;
      }
      if (f.kind !== 'route') continue;
      // Follow the wall in short steps so the cable lies on the rock.
      const line: THREE.Vector3[] = [];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1]!, b = pts[i]!, k = Math.max(1, Math.round(a.distanceTo(b) / 3));
        for (let j = i > 1 ? 1 : 0; j <= k; j++) {
          const x = a.x + ((b.x - a.x) * j) / k, z = a.z + ((b.z - a.z) * j) / k;
          field.normal(x, z, n, 2);
          line.push(field.foot(x, z).addScaledVector(n, 0.12));
        }
      }
      wires.add(line.map((p) => p.clone().setY(p.y + 1)), 0.008, 0x9aa1a6);
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1]!, b = line[i]!, rise = b.y - a.y;
        if (Math.abs(rise) < 1.6) continue;
        for (let k = 0; k < Math.abs(rise) / 0.42; k++) {
          const p = v.lerpVectors(a, b, (k * 0.42) / Math.abs(rise));
          field.normal(p.x, p.z, n, 2);
          steel.box(0.34, 0.03, 0.03, { x: p.x + n.x * 0.12, y: p.y, z: p.z + n.z * 0.12, ry: Math.atan2(n.x, n.z) }, STEEL);
        }
      }
      if (line.length > 14) walks.push({ points: line, on: 'climb' });
    }
    group.add(wires.build());
    if (!steel.empty) group.add(new THREE.Mesh(steel.build(), finishMaterial));

    // Open from May to October. Groups of a few on every stretch, moving at the pace of the slowest.
    const people: { walk: (typeof walks)[number]; s: number; pace: number; colour: number }[] = [], rng = mulberry32(31);
    if (month >= 5 && month <= 10) for (const w of walks) {
      const l = w.points.length - 1, many = w.on === 'walk' ? 4 : Math.min(26, Math.round(l / 5));
      for (let i = 0; i < many; i++) people.push({ walk: w, s: ((i + (i % 5) * 0.3) / many) * l, pace: w.on === 'walk' ? 0.16 : 0.03, colour: JACKETS[Math.floor(rng() * JACKETS.length)]! });
    }
    const fleets = (['climb', 'walk'] as const).map((k) => instanced(person(k), finishMaterial, Math.max(1, people.filter((p) => p.walk.on === k).length)));
    group.add(...fleets);
    const used = [0, 0], c = new THREE.Color();
    for (const p of people) { const k = p.walk.on === 'climb' ? 0 : 1; fleets[k]!.setColorAt(used[k]!++, c.setHex(p.colour)); }
    const m = new THREE.Matrix4();
    const centre = walks[0]?.points[0];
    return {
      object: group,
      update(dt, camera) {
        const near = !!centre && centre.distanceTo(camera) < 3500;
        for (const f of fleets) f.visible = near;
        if (!near) return;
        used[0] = used[1] = 0;
        for (const p of people) {
          const { points } = p.walk, last = points.length - 1;
          p.s = (p.s + p.pace * dt) % last;
          const i = Math.floor(p.s), a = points[i]!, b = points[i + 1]!, k = p.walk.on === 'climb' ? 0 : 1;
          v.lerpVectors(a, b, p.s - i);
          let yaw = Math.atan2(-(b.x - a.x), -(b.z - a.z));
          if (k === 0 && field.normal(v.x, v.z, n, 2.5).y < 0.75) yaw = Math.atan2(n.x, n.z);
          fleets[k]!.setMatrixAt(used[k]!++, upright(m, v, yaw));
        }
        for (const f of fleets) f.instanceMatrix.needsUpdate = true;
      },
      hit: (p, r) => snags.hit(p, r),
      dispose: () => disposeTree(group),
    };
  },
};
export default ferrata;
