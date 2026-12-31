import type { BufferGeometry } from 'three';
import { MeshBuilder, type Finish, type P3 } from '../kit/meshBuilder';

export type Stance = 'stand' | 'walk' | 'climb' | 'downhill' | 'classic' | 'stride';

const SKIN: Finish = { color: 0xc99a7c, rough: 0.7 }, DARK: Finish = { color: 0x23272d, rough: 0.8 }, SHOE: Finish = { color: 0x1a1b1d, rough: 0.6 };
const JACKET: Finish = { color: 0xffffff, rough: 0.75, tint: 1 }, SKI: Finish = { color: 0xd8d4cb, rough: 0.35 }, POLE: Finish = { color: 0x30343a, rough: 0.5 };

/** Joints of the right half: hip to knee to foot, shoulder to elbow to hand. The left half has its own. */
interface Pose { hip: P3; neck: P3; legs: readonly [readonly [P3, P3], readonly [P3, P3]]; arms: readonly [readonly [P3, P3], readonly [P3, P3]]; skis?: boolean; poles?: number }

const POSES: Record<Stance, Pose> = {
  stand: { hip: [0, 0.92, 0], neck: [0, 1.5, 0], legs: [[[0.1, 0.48, -0.02], [0.11, 0.04, 0]], [[-0.1, 0.48, -0.02], [-0.11, 0.04, 0]]], arms: [[[0.26, 1.18, 0.02], [0.24, 0.92, -0.08]], [[-0.26, 1.18, 0.02], [-0.24, 0.92, -0.08]]] },
  walk: { hip: [0, 0.9, 0], neck: [0, 1.48, -0.05], legs: [[[0.1, 0.48, -0.16], [0.1, 0.05, -0.26]], [[-0.1, 0.46, 0.06], [-0.1, 0.1, 0.32]]], arms: [[[0.26, 1.18, 0.1], [0.24, 0.95, 0.02]], [[-0.27, 1.2, -0.08], [-0.22, 1.02, -0.26]]] },
  climb: { hip: [0, 0.9, 0.22], neck: [0, 1.46, 0.14], legs: [[[0.2, 0.72, -0.08], [0.18, 0.32, 0]], [[-0.13, 0.46, 0.02], [-0.12, 0.02, 0.02]]], arms: [[[0.3, 1.62, 0.02], [0.2, 1.86, -0.08]], [[-0.3, 1.24, 0.02], [-0.2, 1.4, -0.08]]] },
  downhill: { hip: [0, 0.72, 0.18], neck: [0, 1.18, -0.12], legs: [[[0.13, 0.46, -0.14], [0.13, 0.08, 0]], [[-0.13, 0.46, -0.14], [-0.13, 0.08, 0]]], arms: [[[0.36, 0.98, -0.08], [0.36, 0.86, -0.36]], [[-0.36, 0.98, -0.08], [-0.36, 0.86, -0.36]]], skis: true, poles: 0.55 },
  classic: { hip: [0, 0.86, 0], neck: [0, 1.36, -0.24], legs: [[[0.09, 0.5, -0.22], [0.09, 0.07, -0.26]], [[-0.09, 0.46, 0.12], [-0.09, 0.14, 0.46]]], arms: [[[0.25, 1.1, 0.16], [0.24, 0.94, 0.4]], [[-0.26, 1.12, -0.34], [-0.23, 1.16, -0.6]]], skis: true, poles: 0.3 },
  stride: { hip: [0, 0.86, 0], neck: [0, 1.36, -0.24], legs: [[[0.09, 0.46, 0.12], [0.09, 0.14, 0.46]], [[-0.09, 0.5, -0.22], [-0.09, 0.07, -0.26]]], arms: [[[0.26, 1.12, -0.34], [0.23, 1.16, -0.6]], [[-0.25, 1.1, 0.16], [-0.24, 0.94, 0.4]]], skis: true, poles: 0.3 },
};

/** A small figure facing -Z, feet at the origin, some 1.75 m tall. The jacket takes the instance colour. */
export function person(stance: Stance, helmet = 0xd8572a): BufferGeometry {
  const p = POSES[stance], b = new MeshBuilder(), lerp = (a: P3, c: P3, t: number): P3 => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t];
  b.rod(lerp(p.hip, p.neck, -0.12), lerp(p.hip, p.neck, 0.55), 0.13, 0.17, JACKET, 8).rod(lerp(p.hip, p.neck, 0.5), p.neck, 0.18, 0.1, JACKET, 8);
  const head = lerp(p.hip, p.neck, 1.32);
  b.sphere(0.105, { x: head[0], y: head[1], z: head[2] }, SKIN).sphere(0.128, { x: head[0], y: head[1] + 0.035, z: head[2] + 0.012 }, { color: helmet, rough: 0.35 }, 1, 0.86, 1.08);
  p.legs.forEach(([knee, foot], i) => {
    const s = i ? -1 : 1, hip: P3 = [p.hip[0] + s * 0.09, p.hip[1], p.hip[2]];
    b.rod(hip, knee, 0.095, 0.07, DARK, 7).rod(knee, foot, 0.068, 0.05, DARK, 7).box(0.1, 0.09, 0.27, { x: foot[0], y: foot[1], z: foot[2] - 0.05 }, SHOE);
    if (p.skis) b.box(stance === 'downhill' ? 0.085 : 0.05, 0.025, stance === 'downhill' ? 1.65 : 1.95, { x: foot[0], y: Math.min(foot[1], 0.06) - 0.035, z: foot[2] * (stance === 'downhill' ? 1 : 0.8) - 0.12 }, SKI);
  });
  p.arms.forEach(([elbow, hand], i) => {
    const s = i ? -1 : 1, at = lerp(p.hip, p.neck, 0.92), shoulder: P3 = [at[0] + s * 0.18, at[1], at[2]];
    b.rod(shoulder, elbow, 0.062, 0.05, JACKET, 6).rod(elbow, hand, 0.048, 0.036, JACKET, 6).sphere(0.05, { x: hand[0], y: hand[1], z: hand[2] }, DARK);
    if (p.poles) b.rod([hand[0], hand[1] + 0.06, hand[2]], [hand[0] + s * 0.05, 0.04, hand[2] + p.poles], 0.01, 0.008, POLE, 4);
  });
  return b.build();
}
