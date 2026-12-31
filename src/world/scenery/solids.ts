import type * as THREE from 'three';

/** Something with four walls: centre, turn (cos, sin of the angle from east), half width and half depth, foot and top. */
export interface Block { x: number; z: number; cos: number; sin: number; w: number; d: number; bottom: number; top: number }

const CELL = 64;
const key = (x: number, z: number): number => Math.floor(x / CELL) * 8192 + Math.floor(z / CELL);

/** Blocks one can fly into, found through a grid of small cells. */
export class Blocks {
  private readonly cells = new Map<number, Block[]>();

  add(b: Block): void {
    const r = Math.hypot(b.w, b.d) + 8;
    for (let i = Math.floor((b.x - r) / CELL); i <= Math.floor((b.x + r) / CELL); i++) for (let j = Math.floor((b.z - r) / CELL); j <= Math.floor((b.z + r) / CELL); j++) {
      const k = key(i * CELL, j * CELL), list = this.cells.get(k);
      if (list) list.push(b); else this.cells.set(k, [b]);
    }
  }
  /** Whether a sphere touches one of them. */
  hit(p: THREE.Vector3, radius: number): boolean {
    for (const b of this.cells.get(key(p.x, p.z)) ?? []) {
      if (p.y - radius > b.top || p.y + radius < b.bottom) continue;
      const dx = p.x - b.x, dz = p.z - b.z;
      if (Math.abs(dx * b.cos - dz * b.sin) < b.w + radius && Math.abs(dx * b.sin + dz * b.cos) < b.d + radius) return true;
    }
    return false;
  }
}
