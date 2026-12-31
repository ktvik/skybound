import * as THREE from 'three';
import { ASLEEP, seen } from '@/cloth/detail';
import { CORDURA, Sheet } from '@/cloth/sheet';
import { clamp, smoothstep } from '@/core/math';
import { RIG, type Pilot } from '../../common/pilot/pilot';

const U = 7;
const V = 6;

/** Fabric panels stretched between arms, body and legs; follows the pilot's pose. */
export class SuitMembrane {
  readonly mesh: THREE.Mesh;
  private readonly positions: Float32Array;
  private readonly geometry = new THREE.BufferGeometry();
  /** Left arm, right arm and legs, each simulated half way between its two faces. */
  private readonly cloths = [0, 1, 2].map(() => new Sheet(V + 1, U + 1, CORDURA));

  constructor(color: number, accent: number) {
    // Three panels (left arm, right arm, legs), each with a top and a bottom sheet.
    const sheets = 6;
    const per = (U + 1) * (V + 1);
    this.positions = new Float32Array(sheets * per * 3);
    const colors = new Float32Array(sheets * per * 3);
    const a = new THREE.Color(color), b = new THREE.Color(accent), c = new THREE.Color();
    const index: number[] = [];
    for (let s = 0; s < sheets; s++) for (let i = 0; i <= U; i++) for (let j = 0; j <= V; j++) {
      const v = s * per + i * (V + 1) + j;
      c.copy(s < 4 && i >= U - 2 ? b : a).multiplyScalar(j % 2 ? 1 : 0.86);
      colors.set([c.r, c.g, c.b], v * 3);
      if (i < U && j < V) {
        const n = v + V + 1;
        index.push(v, v + 1, n, v + 1, n + 1, n);
      }
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.geometry.setIndex(index);
    this.mesh = new THREE.Mesh(this.geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }));
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** Rebuilds the panels in the pilot's own frame (origin pelvis, +Y towards the head). */
  update(dt: number, p: Pilot, flutter: number, clock: number, wind: THREE.Vector3): void {
    const { spread, straddle, arm } = p.current;
    let k = 0;
    /** `turn` is the share of the chest's twist this point follows. */
    const put = (x: number, y: number, z: number, turn = 0): void => {
      const c = Math.cos(p.twist * turn), s = Math.sin(p.twist * turn);
      this.positions[k++] = x * c + z * s; this.positions[k++] = y; this.positions[k++] = z * c - x * s;
    };
    const wave = (i: number, j: number): number => Math.sin(clock * 41 + i * 1.3 + j * 2.1) * flutter * 0.012 * (j / V);
    for (const side of [-1, 1]) for (const face of [1, -1]) {
      for (let i = 0; i <= U; i++) for (let j = 0; j <= V; j++) {
        const u = i / U, v = j / V;
        // Leading edge along the arm, trailing edge from wrist down to the knee.
        const l = u * (RIG.upperArm + RIG.forearm + 0.02);
        const ax = RIG.shoulder.x - 0.03 + Math.sin(spread) * l, ay = RIG.shoulder.y + 0.03 - Math.cos(spread) * l, az = -Math.sin(arm) * l * 0.8;
        const bx = 0.12 + u * 0.02 + Math.sin(straddle) * RIG.thigh, by = -0.45;
        const ex = bx + (ax - bx) * Math.pow(u, 0.75), ey = by + (ay - by) * Math.pow(u, 0.75) - 0.05 * Math.sin(Math.PI * u);
        // The inner edge is sewn to the body, so it follows the waist.
        const x = ax + (ex - ax) * v * (1 - u * 0.05) - 0.1 * Math.sin(Math.PI * v) * (1 - u), y = ay + (ey - ay) * v;
        const thick = Math.sin(Math.PI * Math.pow(v, 0.6)) * (0.075 - 0.045 * u) + 0.012;
        put(side * x, y, az * (1 - v) + 0.015 + face * thick + 0.045 * Math.sin(Math.PI * v) * (1 - u) + wave(i, j), 1 - v);
      }
    }
    for (const face of [1, -1]) for (let i = 0; i <= U; i++) for (let j = 0; j <= V; j++) {
      const u = i / U, v = (j / V) * 2 - 1;
      const l = u * (RIG.thigh + RIG.shin - 0.01);
      const w = RIG.hip.x - 0.01 + Math.sin(straddle) * l;
      put(v * w, -0.05 - Math.cos(straddle) * l + 0.05 * (1 - v * v) * u, 0.01 + face * (0.055 * (1 - v * v) * (1 - u * 0.6)) + wave(j, i));
    }
    this.loosen(dt, flutter, spread, straddle, wind);
    this.geometry.attributes.position!.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }

  /** Taut between stretched limbs the panels only tremble at the hem. Drawn in, they flap like any loose sleeve. */
  private loosen(dt: number, flutter: number, spread: number, straddle: number, wind: THREE.Vector3): void {
    const { mesh, positions } = this, per = (U + 1) * (V + 1);
    if (!mesh.visible) return;
    mesh.updateWorldMatrix(true, false);
    const k = seen(at.setFromMatrixPosition(mesh.matrixWorld), 0.9), inside = back.copy(mesh.matrixWorld).invert();
    this.cloths.forEach((c, panel) => {
      const pulled = panel < 2 ? smoothstep(0.35, 1.05, spread) : smoothstep(0.06, 0.32, straddle), slack = 0.3 + 0.7 * (1 - pulled) * clamp(flutter * 2);
      const base = panel * 2 * per * 3;
      for (let i = 0; i <= U; i++) for (let j = 0; j <= V; j++) {
        const o = i * (V + 1) + j, a = base + o * 3, b = a + per * 3, u = i / U, v = j / V;
        // Arm wings are sewn on along the arm and the body, leg wings along both legs.
        const free = panel < 2 ? smoothstep(0, 0.9, v) * smoothstep(0, 0.35, u) : (1 - Math.abs(v * 2 - 1) ** 2) * smoothstep(0.1, 1, u);
        c.gain[o] = k * slack * free;
        at.set((positions[a]! + positions[b]!) / 2, (positions[a + 1]! + positions[b + 1]!) / 2, (positions[a + 2]! + positions[b + 2]!) / 2).applyMatrix4(mesh.matrixWorld).toArray(c.guide, o * 3);
      }
      c.ease();
      if (!c.update(dt, wind, null)) return;
      for (let o = 0; o < per; o++) {
        if (c.gain[o]! < ASLEEP) continue;
        // Turned like a direction: only how far it has strayed counts.
        at.set(c.at[o * 3]! - c.guide[o * 3]!, c.at[o * 3 + 1]! - c.guide[o * 3 + 1]!, c.at[o * 3 + 2]! - c.guide[o * 3 + 2]!);
        const l = at.length();
        at.transformDirection(inside).multiplyScalar(l);
        for (const q of [base + o * 3, base + (per + o) * 3]) { positions[q] = positions[q]! + at.x; positions[q + 1] = positions[q + 1]! + at.y; positions[q + 2] = positions[q + 2]! + at.z; }
      }
    });
  }
}

const at = new THREE.Vector3(), back = new THREE.Matrix4();
