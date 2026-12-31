import * as THREE from 'three';
import { tangent } from '../../features/polyline';
import { disposeTree, instanced, upright } from '@/core/three';
import { bracket, clamp, smoothstep } from '@/core/math';
import { MeshBuilder } from '@/models/kit/meshBuilder';
import { finishMaterial } from '@/models/kit/finishMaterial';
import type { LayerModule } from '../../layer';
import { carriers, carrierShape, LIFTS, ropewayTower, type RopewaySpec } from '@/models/ropeways';
import { Snags, Wires, hang } from '../wires';

const v = new THREE.Vector3(), w = new THREE.Vector3(), m = new THREE.Matrix4();
/** Time at the stations between two trips, s. */
const STOP = 45;

/** The way of the carriers on one side, by distance. */
class Way {
  readonly at: number[] = [0];
  constructor(readonly points: readonly THREE.Vector3[]) { for (let i = 1; i < points.length; i++) this.at.push(this.at[i - 1]! + points[i]!.distanceTo(points[i - 1]!)); }
  get length(): number { return this.at[this.at.length - 1]!; }
  /** Writes the point and returns the heading. */
  sample(s: number, out: THREE.Vector3): number {
    const lo = bracket(this.at, s), hi = lo + 1;
    const a = this.points[lo]!, b = this.points[hi]!;
    out.lerpVectors(a, b, clamp((s - this.at[lo]!) / (this.at[hi]! - this.at[lo]! || 1)));
    return Math.atan2(b.x - a.x, b.z - a.z);
  }
}

/** Gondolas, cable cars, chairlifts and drag lifts where they really run. */
const ropeways: LayerModule = {
  id: 'ropeways', order: 20, local: 'near',
  create({ field, rng, month }) {
    const { map } = field;
    if (!map || !map.header.ropes.length) return null;
    const { frame, header, module } = map, group = new THREE.Group(), wires = new Wires(), steel = new MeshBuilder(), snags = new Snags();
    const lines: { spec: RopewaySpec; up: Way; down: Way; mesh: THREE.InstancedMesh | null; n: number; time: number }[] = [];
    for (const rope of header.ropes) {
      const base = LIFTS[rope.kind] ?? LIFTS.chair_lift!, spec: RopewaySpec = { ...base, ...module.ropeways?.[rope.name] };
      const last = rope.p.length - 1;
      // Where the rope is held, for each side of the line.
      const sides: [THREE.Vector3[], THREE.Vector3[]] = [[], []];
      const feet = rope.p.map(([e, n]) => frame.spot(e, n));
      rope.p.forEach(([, , , tall], i) => {
        const { x, z } = feet[i]!, { x: dx, z: dz } = tangent(feet, i);
        const ground = field.height(x, z), least = carriers.get(spec.body).drop + (i === 0 || i === last ? 0.6 : 2), h = Math.max(spec.heights?.[i] ?? tall / 10, least), lean = spec.lean?.[i] ?? 0;
        for (const s of [0, 1] as const) sides[s].push(new THREE.Vector3(x - dz * (s ? 1 : -1) * spec.gauge / 2 - dx * lean, ground + h, z + dx * (s ? 1 : -1) * spec.gauge / 2 - dz * lean));
        if (i === 0 || i === last || spec.bare?.includes(i)) return;
        const deep = Math.max(1, ground - Math.min(field.height(x + 4, z), field.height(x - 4, z), field.height(x, z + 4), field.height(x, z - 4)));
        ropewayTower(steel, spec, h, upright(m, v.set(x, ground, z), Math.atan2(-dx, -dz)), deep, lean);
        snags.rod(new THREE.Vector3(x, ground, z), new THREE.Vector3(x - dx * lean, ground + h, z - dz * lean), spec.tracks ? 1.4 : 0.5);
      });
      const ways = sides.map((hold) => {
        const all: THREE.Vector3[] = [];
        for (let i = 1; i < hold.length; i++) {
          const a = hold[i - 1]!, b = hold[i]!, l = a.distanceTo(b), steps = Math.max(8, Math.round(l / 16));
          let sag = l * spec.sag;
          // The rope clears the ground: where the hill bulges it is stretched tighter.
          for (let k = 1; k < steps; k++) {
            const t = k / steps, room = a.y + (b.y - a.y) * t - field.height(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) - carriers.get(spec.body).drop - 1.5;
            sag = Math.min(sag, Math.max(0, room) / (4 * t * (1 - t)));
          }
          const line = hang(a, b, sag, steps);
          snags.line(line, 0.08);
          if (spec.tracks) {
            for (let k = 0; k < spec.tracks; k++) { const o = (k - (spec.tracks - 1) / 2) * 0.84; wires.add(line.map((p) => p.clone().add(v.set((b.z - a.z) / l * o, 0, -(b.x - a.x) / l * o))), 0.026, 0x3a3e42); }
            wires.add(hang(a, b, sag, steps).map((p) => p.setY(p.y - 0.35)), 0.018, 0x2c2f33);
          } else wires.add(line, spec.body === 'bar' ? 0.011 : 0.022, 0x2c2f33);
          all.push(...(i > 1 ? line.slice(1) : line));
        }
        return new Way(all);
      });
      const [up, down] = ways as [Way, Way], hangs = carriers.get(spec.body), winter = month <= 4 || month >= 12;
      const n = hangs.stored && !winter ? 0 : spec.cabins || (hangs.spacing ? Math.floor((up.length * 2) / hangs.spacing) : 0);
      let mesh: THREE.InstancedMesh | null = null;
      if (n > 0) {
        mesh = instanced(carrierShape(spec.body), finishMaterial, n);
        for (let i = 0; i < n; i++) mesh.setColorAt(i, new THREE.Color(spec.colours[i % spec.colours.length]!));
        group.add(mesh);
      }
      // Ski lifts stand still outside the season.
      const still = spec.run === 'still' || (hangs.winter && !winter);
      lines.push({ spec: still ? { ...spec, speed: 0 } : spec, up, down, mesh, n, time: rng() * 400 });
    }
    group.add(wires.build());
    if (!steel.empty) group.add(new THREE.Mesh(steel.build(), finishMaterial));
    const cabins: THREE.Vector3[] = [];
    return {
      object: group,
      update(dt, camera) {
        cabins.length = 0;
        for (const l of lines) {
          if (!l.mesh) continue;
          const near = Math.hypot(l.up.points[0]!.x - camera.x, l.up.points[0]!.z - camera.z) - l.up.length < 7000;
          l.mesh.visible = near;
          l.time += dt;
          if (!near) continue;
          const L = l.up.length, { spec } = l;
          for (let i = 0; i < l.n; i++) {
            let s: number, way = l.up;
            if (spec.run !== 'loop') {
              // Up and down in turn, easing in and out of the stations.
              const trip = spec.speed ? L / spec.speed + 14 : 1, t = l.time % (2 * (trip + STOP)), k = spec.speed ? (t < trip ? smoothstep(0, 1, t / trip) * 0.35 + (t / trip) * 0.65 : t < trip + STOP ? 1 : t < 2 * trip + STOP ? 1 - (smoothstep(0, 1, (t - trip - STOP) / trip) * 0.35 + ((t - trip - STOP) / trip) * 0.65) : 0) : 0;
              s = 4 + (L - 8) * (i % 2 ? 1 - k : k);
              way = i % 2 ? l.down : l.up;
            } else {
              const r = (l.time * spec.speed + (i / l.n) * 2 * L) % (2 * L);
              if (r < L) s = r; else { s = 2 * L - r; way = l.down; }
            }
            const heading = way.sample(s, w);
            l.mesh.setMatrixAt(i, upright(m, w, heading + (way === l.down ? Math.PI : 0)));
            if (spec.tracks) cabins.push(w.clone().setY(w.y - carriers.get(spec.body).drop + 1.6));
          }
          l.mesh.instanceMatrix.needsUpdate = true;
        }
      },
      hit: (p, r) => snags.hit(p, r) || cabins.some((c) => c.distanceToSquared(p) < (r + 2.4) ** 2),
      dispose: () => disposeTree(group),
    };
  },
};
export default ropeways;
