import * as THREE from 'three';
import { clamp, damp, smoothstep } from '@/core/math';
import type { Pilot } from '../../common/pilot/pilot';

/** Outline of the closed harness: [distance below the pelvis, half width], shoulders to tail. */
const OUTLINE = [[-0.52, 0.13], [-0.49, 0.185], [-0.42, 0.22], [-0.3, 0.238], [0, 0.25], [0.4, 0.235], [0.85, 0.2], [1.1, 0.15], [1.24, 0.08], [1.27, 0.004]] as const;
const TOP = OUTLINE[0][0], TAIL = OUTLINE[OUTLINE.length - 1]![0];
const DEPTH = 0.86, CENTRE = 0.045;
/** From here down the bag hangs free of the body when unzipped. */
const HINGE = 0.06;
const ROWS = 38, COLS = 30, NODES = 8;
/** An elastic cord folds the empty tail up so the pilot does not trip on it. */
const FOLDED = 0.74;
const STEP = 1 / 240;

const halfWidth = (s: number): number => {
  let i = 1;
  while (i < OUTLINE.length - 1 && OUTLINE[i]![0] < s) i++;
  const [s0, r0] = OUTLINE[i - 1]!, [s1, r1] = OUTLINE[i]!;
  // Rounded in between, so neither the shoulder rim nor the tail shows a corner.
  const t = clamp((s - s0) / (s1 - s0));
  return s1 >= TAIL ? r1 + (r0 - r1) * Math.sqrt(1 - t * t) : r0 + (r1 - r0) * t;
};
/** Height of the back seam above the body axis when the bag is filled. */
const seam = (s: number): number => CENTRE + halfWidth(s) * DEPTH;

const a = new THREE.Vector3(), b = new THREE.Vector3(), along = new THREE.Vector3(), out = new THREE.Vector3(), side = new THREE.Vector3();
const inverse = new THREE.Matrix4();

/**
 * Cocoon harness. The pilot wears the upper half all the time. The leg bag is open at the front and
 * hangs from the back plate as a chain with weight and air drag, resting against the legs; in the
 * air the legs slide into it and the zip closes it from the tail up.
 */
export class Cocoon {
  readonly object: THREE.Mesh;
  private readonly position: THREE.BufferAttribute;
  /** Back seam of the leg bag, world space, with the previous positions for Verlet integration. */
  private readonly nodes = Array.from({ length: NODES }, () => new THREE.Vector3());
  private readonly before = Array.from({ length: NODES }, () => new THREE.Vector3());
  private readonly local = Array.from({ length: NODES }, () => new THREE.Vector3());
  private readonly legs = [0, 1].map(() => Array.from({ length: 4 }, () => new THREE.Vector3()));
  private zip = 0;
  private settled = false;

  constructor(color: number, accent: number) {
    const g = new THREE.BufferGeometry(), count = (ROWS + 1) * (COLS + 1);
    this.position = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const colors = new Float32Array(count * 3), index: number[] = [];
    const base = new THREE.Color(color), trim = new THREE.Color(accent);
    for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= COLS; i++) {
      const n = j * (COLS + 1) + i, f = Math.abs(i / COLS - 0.5) * 2;
      (f > 0.36 && f < 0.47 && j > 3 && j < ROWS - 5 ? trim : base).toArray(colors, n * 3);
      if (i < COLS && j < ROWS) { const m = n + COLS + 1; index.push(n, m, n + 1, n + 1, m, m + 1); }
    }
    g.setAttribute('position', this.position);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setIndex(index);
    this.object = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.66, side: THREE.DoubleSide }));
    this.object.castShadow = this.object.receiveShadow = true;
    this.object.frustumCulled = false;
  }

  /**
   * Call once per frame after the pilot is posed. The mesh must be a child of the pilot's root.
   * @param prone 0 upright on foot, 1 lying with the legs in the bag
   * @param air velocity of the pilot through the air, m/s
   * @param floor height of the ground, world space
   */
  update(dt: number, pilot: Pilot, prone: number, air: THREE.Vector3, floor: number): void {
    pilot.root.updateWorldMatrix(true, false);
    const world = pilot.root.matrixWorld;
    inverse.copy(world).invert();
    pilot.legLine(0, this.legs[0]!);
    pilot.legLine(1, this.legs[1]!);
    const goal = prone > 0.9 ? 1 : 0;
    this.zip = dt > 1 ? goal : damp(this.zip, goal, goal ? 2.6 : 5, dt);
    const fit = smoothstep(0.45, 0.95, prone);
    const link = ((TAIL - HINGE) / (NODES - 1)) * (FOLDED + (1 - FOLDED) * fit);

    a.set(0, -HINGE, seam(HINGE)).applyMatrix4(world);
    if (!this.settled || dt > 1 || a.distanceToSquared(this.nodes[0]!) > 9) {
      this.nodes.forEach((p, i) => { p.set(0, -HINGE - i * link, seam(HINGE)).applyMatrix4(world); this.before[i]!.copy(p); });
      this.settled = true;
      dt = 1.5;
    }
    this.hang(dt, world, link, air, floor);
    this.nodes.forEach((p, i) => {
      const s = HINGE + ((TAIL - HINGE) * i) / (NODES - 1);
      this.local[i]!.copy(p).applyMatrix4(inverse).lerp(b.set(0, -s, seam(s)), fit);
    });
    this.shape(fit);
  }

  /** Verlet chain: weight, drag in the lee of the pilot, and contact with legs and ground. */
  private hang(dt: number, world: THREE.Matrix4, link: number, air: THREE.Vector3, floor: number): void {
    const n = Math.min(360, Math.max(1, Math.ceil(dt / STEP))), h = dt / n, keep = Math.exp(-5.5 * h);
    const first = this.nodes[0]!, from = first.clone(), to = a.clone();
    // Friction works on the motion relative to the pilot; the passing air is dealt with separately.
    const carry = to.clone().sub(from).divideScalar(n);
    const down = new THREE.Vector3(0, -1, 0).transformDirection(world);
    const push = air.clone().multiplyScalar(-0.028 * air.length()).clampLength(0, 9);
    for (let k = 1; k <= n; k++) {
      first.lerpVectors(from, to, k / n);
      for (let i = 1; i < NODES; i++) {
        const p = this.nodes[i]!, q = this.before[i]!;
        along.subVectors(p, q).clampLength(0, 25 * h).sub(carry).multiplyScalar(keep).add(carry);
        q.copy(p);
        p.add(along).addScaledVector(push, h * h);
        p.y -= 9.81 * h * h;
      }
      for (let it = 0; it < 3; it++) {
        // The back plate keeps the first link in line with the spine.
        this.nodes[1]!.lerp(along.copy(first).addScaledVector(down, link), 0.25);
        for (let i = 1; i < NODES; i++) {
          const p = this.nodes[i]!, o = this.nodes[i - 1]!;
          along.subVectors(p, o);
          const d = along.length() || 1e-6, e = (d - link) / d;
          if (i === 1) p.addScaledVector(along, -e);
          else { p.addScaledVector(along, -e * 0.5); o.addScaledVector(along, e * 0.5); }
          // Padding and battens stop the bag from folding double.
          if (i > 1) {
            const far = this.nodes[i - 2]!, s = along.subVectors(p, far).length() || 1e-6;
            if (s < link * 1.88) { along.multiplyScalar(0.5 * ((link * 1.88) / s - 1)); p.add(along); this.before[i]!.addScaledVector(along, 0.9); }
          }
          this.rest(p, this.before[i]!, world);
          if (p.y < floor + 0.03) p.y = floor + 0.03;
        }
      }
    }
  }

  /** Keeps a point of the back seam behind the legs. Soft cloth: contact stops it but does not throw it. */
  private rest(p: THREE.Vector3, before: THREE.Vector3, world: THREE.Matrix4): void {
    out.copy(p).applyMatrix4(inverse);
    let z = -Infinity;
    for (const leg of this.legs) for (let i = 1; i < leg.length; i++) {
      const u = leg[i - 1]!, v = leg[i]!, hi = Math.max(u.y, v.y), lo = Math.min(u.y, v.y);
      if (out.y > hi + 0.05 || out.y < lo - 0.05) continue;
      const t = clamp((out.y - u.y) / (v.y - u.y || 1e-6)), thick = 0.125 - 0.02 * (i - 1);
      z = Math.max(z, u.z + (v.z - u.z) * t + thick);
    }
    z = Math.min(z, 0.42); // a heel kicked up further than this just slides out over the edge
    if (out.z >= z) return;
    out.z = z;
    out.applyMatrix4(world);
    before.addScaledVector(p.sub(out), -0.85);
    p.copy(out);
  }

  private shape(fit: number): void {
    const { position, local } = this;
    for (let j = 0; j <= ROWS; j++) {
      const t = j / ROWS, s = TOP + (TAIL - TOP) * (t + 0.035 * Math.sin(2 * Math.PI * t));
      const free = clamp((s - HINGE) / (TAIL - HINGE)), r = halfWidth(s);
      if (s <= HINGE) { a.set(0, -s, seam(s)); along.set(0, -1, 0); }
      else {
        const x = free * (NODES - 1), i = Math.min(NODES - 2, Math.floor(x));
        // Catmull-Rom through the chain keeps the fabric smooth between nodes.
        const p0 = local[Math.max(0, i - 1)]!, p1 = local[i]!, p2 = local[i + 1]!, p3 = local[Math.min(NODES - 1, i + 2)]!, f = x - i;
        for (const c of ['x', 'y', 'z'] as const) {
          a[c] = 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * f + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * f * f + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * f * f * f);
        }
        const q0 = local[i]!, q1 = local[i + 1]!, m0 = local[Math.max(0, i - 1)]!, m1 = local[Math.min(NODES - 1, i + 2)]!;
        along.subVectors(q1, m0).normalize().lerp(b.subVectors(m1, q0).normalize(), f).normalize();
      }
      side.set(1, 0, 0).addScaledVector(along, -along.x).normalize();
      out.crossVectors(along, side).normalize();
      // The zip runs from the tail up to the waist; below the waist an open bag is a loose trough.
      const closed = smoothstep(0, 1, clamp(this.zip * 1.7 - 0.7 * (1 - free)));
      const open = (1 - closed) * smoothstep(-0.12, 0.3, s);
      const wrap = Math.PI * (1 - 0.52 * open), slack = open * (1 - fit);
      const w = r * (1 - 0.16 * slack), d = r * DEPTH * (1 - 0.35 * slack);
      for (let i = 0; i <= COLS; i++) {
        const phi = ((i / COLS) * 2 - 1) * wrap, n = j * (COLS + 1) + i;
        // Loose edges curl and crease a little.
        const crease = slack * 0.012 * Math.sin(phi * 5 + s * 9) * Math.min(1, r * 8);
        const lift = d * (Math.cos(phi) - 1) + crease, x = w * Math.sin(phi);
        position.setXYZ(n, a.x + side.x * x + out.x * lift, a.y + side.y * x + out.y * lift, a.z + side.z * x + out.z * lift);
      }
    }
    position.needsUpdate = true;
    this.object.geometry.computeVertexNormals();
  }
}
