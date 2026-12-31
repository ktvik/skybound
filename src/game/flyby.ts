import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '@/core/math';

/** Where the drone is seen from the craft: to the right, up and ahead, in shares of the usual distance to a camera. */
type Point = readonly [right: number, up: number, ahead: number];
interface Shot { path: readonly Point[]; seconds: number }

/** Passes as a drone pilot would fly them. Each may be mirrored, stretched and timed a little differently. */
const SHOTS: readonly Shot[] = [
  // Meets the craft, sweeps close by its side and falls behind.
  { path: [[1.5, 0.25, 4.2], [1, 0.15, 1.9], [0.85, 0.25, 0], [1.2, 0.7, -2.4]], seconds: 7 },
  // Comes from low ahead, climbs over it and looks down on its back.
  { path: [[0.6, -0.5, 3.4], [0.5, 0.35, 1.5], [0.45, 1.15, 0], [0.7, 0.9, -2.6]], seconds: 8 },
  // Overtakes from below and turns round in front.
  { path: [[-1.3, -0.7, -2.6], [-1.1, -0.5, -0.7], [-0.95, 0.05, 1], [0.35, 0.5, 2.7]], seconds: 8.5 },
  // Half a circle round the nose, coming down.
  { path: [[2.3, 1.3, -0.9], [1.7, 0.8, 1.2], [-0.2, 0.35, 1.8], [-1.6, 0.05, 0.3]], seconds: 9 },
  // Starts close and draws back until the country is all round.
  { path: [[0.75, 0.05, -0.5], [1.1, 0.25, -1], [2, 0.9, -2.1], [3, 2, -3.8]], seconds: 8.5 },
  // Far out to the side, in close, and away over the top.
  { path: [[4, 0.8, 1.6], [1.8, 0.2, 0.9], [0.9, 0.15, -0.3], [-1.3, 1.3, -1.9]], seconds: 8 },
];

/** One pass of the drone, and then it is over. */
export class Flyby {
  private static last = -1;
  private readonly curve: THREE.CatmullRomCurve3;
  readonly index: number;
  private readonly seconds: number;
  private time = 0;

  /**
   * @param way course when it starts; the drone keeps to it even if the craft turns
   * @param trouble how much the ground is in the way at an offset from the craft, m
   */
  constructor(way: number, private readonly distance: number, private readonly nearest: number, trouble: (offset: THREE.Vector3) => number) {
    const s = Math.sin(way), c = Math.cos(way), at = new THREE.Vector3();
    let best = Infinity, chosen = 0, curve: THREE.CatmullRomCurve3 | null = null;
    for (let n = 0; n < SHOTS.length * 2; n++) {
      const index = n % SHOTS.length, side = n < SHOTS.length ? 1 : -1, wide = distance * lerp(0.9, 1.2, Math.random());
      const line = new THREE.CatmullRomCurve3(SHOTS[index]!.path.map(([right, up, ahead]) => {
        const r = right * side * wide, a = ahead * wide;
        return new THREE.Vector3(c * r + s * a, up * wide, s * r - c * a);
      }), false, 'centripetal');
      // Chance decides between those with a clear view, and the same is not shown twice running.
      let cost = Math.random() * distance + (index === Flyby.last ? distance * 4 : 0);
      for (let t = 0; t <= 1; t += 0.2) cost += trouble(line.getPoint(t, at));
      if (cost < best) { best = cost; chosen = index; curve = line; }
    }
    this.curve = curve!;
    this.index = Flyby.last = chosen;
    this.seconds = SHOTS[chosen]!.seconds * lerp(0.9, 1.15, Math.random());
  }

  get over(): boolean { return this.time >= this.seconds; }

  /** Moves on and tells where the drone is, seen from the craft. */
  step(dt: number, out: THREE.Vector3): THREE.Vector3 {
    this.time += dt;
    const t = clamp(this.time / this.seconds);
    // Sets off and arrives gently without quite standing still.
    this.curve.getPoint(lerp(t, smoothstep(0, 1, t), 0.6), out);
    const d = out.length();
    return d < this.nearest ? out.multiplyScalar(this.nearest / Math.max(d, 0.01)) : out;
  }

  /** The lens draws in a little when it is far away, degrees. */
  lens(gap: number): number { return lerp(58, 36, smoothstep(1.2, 4, gap / this.distance)); }
}
