import * as THREE from 'three';
import { createRegistry } from '@/core/registry';
import { MeshBuilder, Pattern } from '../kit/meshBuilder';
import { DARK, STEEL } from './kit/finishes';
import type { Carrier, RopewaySpec } from './kit/types';

export type { RopewaySpec } from './kit/types';

/** Everything that can hang from a rope, by id. */
export const carriers = createRegistry<Carrier>('carrier', import.meta.glob<{ default: Carrier }>(['./*.ts', '!./index.ts'], { eager: true }));

const DRAG: RopewaySpec = { run: 'loop', cabins: 0, speed: 3, gauge: 2.6, tracks: 0, body: 'bar', colours: [0x2b2e31], sag: 0.012 };

/** By the kinds OpenStreetMap tells apart. */
export const LIFTS: Record<string, RopewaySpec> = {
  chair_lift: { run: 'loop', cabins: 0, speed: 4.5, gauge: 5.4, tracks: 0, body: 'chair', colours: [0x2b2e31], sag: 0.018 },
  drag_lift: DRAG, 't-bar': DRAG, 'j-bar': DRAG, platter: DRAG, rope_tow: DRAG,
  gondola: { run: 'loop', cabins: 12, speed: 5, gauge: 6, tracks: 0, body: 'large', colours: [0x30343a], sag: 0.03 },
  cable_car: { run: 'shuttle', cabins: 2, speed: 7, gauge: 8, tracks: 2, body: 'large', colours: [0xe8e8e4], sag: 0.035 },
};

/** Shape of a carrier. */
export function carrierShape(body: string): THREE.BufferGeometry {
  const b = new MeshBuilder();
  carriers.get(body).build(b);
  return b.build();
}

/** A tower standing at the origin, ground at y = 0, that carries the rope at `h` and at x = +-gauge/2. The line runs along z. */
export function ropewayTower(b: MeshBuilder, spec: RopewaySpec, h: number, at: THREE.Matrix4, deep: number, lean = 0): void {
  const t = new MeshBuilder(), g = spec.gauge / 2, kind = carriers.get(spec.body).tower;
  if (kind === 'lattice') {
    // Lattice on four legs, wider at the foot, with a crosshead and saddles.
    const foot = Math.min(4.6, 1.3 + h * 0.11), head = 1.15, n = Math.max(2, Math.round(h / 5.5));
    const leg = (x: number, z: number, k: number): [number, number, number] => { const s = foot + (head - foot) * k; return [x * s, h * k - (k === 0 ? deep : 0), z * s + lean * k]; };
    for (let i = 0; i < n; i++) {
      const k0 = i / n, k1 = (i + 1) / n;
      for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) t.rod(leg(x, z, k0), leg(x, z, k1), 0.3, 0.3, STEEL, 7);
      for (const [p, q] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]] as const) {
        t.rod(leg(p[0], p[1], k1), leg(q[0], q[1], k1), 0.15, 0.15, STEEL, 5).rod(leg(p[0], p[1], k0), leg(q[0], q[1], k1), 0.12, 0.12, STEEL, 5);
      }
    }
    t.box(spec.gauge + 2.4, 0.7, 1.4, { y: h - 0.5, z: lean }, STEEL);
    for (const x of [-g, g]) t.box(0.5, 0.3, 6, { x, y: h - 0.1, z: lean }, DARK);
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) t.box(1.6, 1.4 + deep, 1.6, { x: x * foot, z: z * foot, y: 0.3 - deep / 2 }, { color: 0x9a978f, rough: 0.9, pattern: Pattern.concrete });
  } else {
    const r = kind;
    t.rod([0, -deep, 0], [0, h - 0.2, 0], r * 1.25, r, STEEL, 10).box(spec.gauge + 0.6, r * 0.9, r * 1.1, { y: h - 0.35 }, STEEL);
    for (const x of [-g, g]) t.box(0.22, 0.4, r > 0.3 ? 3.4 : 1.2, { x, y: h - 0.18 }, DARK);
  }
  const g0 = t.build();
  g0.applyMatrix4(at);
  b.append(g0);
}
