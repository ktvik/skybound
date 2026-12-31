import * as THREE from 'three';
import { TAU } from '@/core/math';

const SECTORS = 12;
/** Where the rings are divided, m, as seen from low down. Everything inside the first is always drawn. */
const BANDS = [25, 500];
/** How far a wave can carry a corner of the mesh sideways, and up or down, m. */
const SWAY = 12, RISE = 14;

/** Rings it lies between, and its corners at a distance of one and moved sideways: directions x, z; sway x, z. */
interface Part { mesh: THREE.Mesh; from: number; to: number; bulge: number; sides: [number, number, number, number][] }

/** Cuts the round mesh of the sea into pieces of cake, so the ones out of view cost nothing. They share their corners, so no seam shows. */
export class Sectors {
  private parts: Part[] = [];
  private readonly frustum = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private readonly at = new THREE.Vector3();

  /** @param near the piece in the middle; the others become its children. `radius` tells how far out a ring is just now. */
  constructor(private readonly near: THREE.Mesh, private readonly radius: (ring: number) => number) {}

  cut(position: THREE.BufferAttribute, spokes: number, rings: number): void {
    const w = spokes + 1, share = (r0: number, r1: number, s0: number, s1: number): THREE.BufferGeometry => {
      const index: number[] = [], g = new THREE.BufferGeometry();
      for (let j = r0 + 1; j <= r1; j++) for (let i = s0; i < s1; i++) { const o = j * w + i; index.push(o - w, o, o - w + 1, o - w + 1, o, o + 1); }
      g.setAttribute('position', position);
      g.setIndex(index);
      return g;
    };
    for (const { mesh } of this.parts) { this.near.remove(mesh); mesh.geometry.dispose(); }
    this.near.geometry.dispose();
    const cuts = BANDS.map((b) => { let j = 1; while (j < rings && this.radius(j) < b) j++; return j; });
    this.near.geometry = share(0, cuts[0]!, 0, spokes);
    this.parts = [];
    [...cuts, rings].forEach((to, b, all) => {
      if (!b) return;
      const from = all[b - 1]!;
      for (let s = 0; s < SECTORS; s++) {
        const s0 = Math.round((s * spokes) / SECTORS), s1 = Math.round(((s + 1) * spokes) / SECTORS), a0 = (s0 / spokes) * TAU, a1 = (s1 / spokes) * TAU, mid = (a0 + a1) / 2;
        const mesh = new THREE.Mesh(share(from, to, s0, s1), this.near.material), side = ([a, by]: readonly [number, number]): [number, number, number, number] => [Math.sin(a), Math.cos(a), Math.cos(mid) * by, -Math.sin(mid) * by];
        mesh.frustumCulled = false;
        mesh.renderOrder = this.near.renderOrder;
        this.near.add(mesh);
        // The outer side bulges out past the line between its ends.
        this.parts.push({ mesh, from, to, bulge: 1 / Math.cos((a1 - a0) / 2), sides: [side([a0, -SWAY]), side([a1, SWAY])] });
      }
    });
  }

  /** Shows the pieces this camera can see. The mesh follows the eye, so the pieces do too. */
  cull(camera: THREE.Camera): void {
    if (!this.near.visible) return;
    const { frustum, at } = this, e = camera.matrixWorld.elements, x = e[12]!, z = e[14]!;
    frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    for (const { mesh, from, to, bulge, sides } of this.parts) {
      const r0 = Math.max(0, this.radius(from) - SWAY), r1 = this.radius(to) * bulge + SWAY;
      // Out of view when all of it is on the wrong side of one of the planes.
      mesh.visible = frustum.planes.every((p) => sides.some(([dx, dz, sx, sz]) => {
        const y = p.normal.y > 0 ? RISE : -RISE;
        return p.distanceToPoint(at.set(x + dx * r0 + sx, y, z + dz * r0 + sz)) >= 0 || p.distanceToPoint(at.set(x + dx * r1 + sx, y, z + dz * r1 + sz)) >= 0;
      }));
    }
  }
  /** Shows everything, to compare. */
  all(): void { for (const { mesh } of this.parts) mesh.visible = true; }
}
