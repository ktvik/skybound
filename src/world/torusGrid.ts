import * as THREE from 'three';

/**
 * Keeps a square window of cells filled around the camera. Cells wrap around like
 * a torus, so moving only refreshes the rows that enter, and each cell owns a fixed
 * slice of an instance buffer. Shared by trees and buildings.
 */
export class TorusGrid {
  private readonly keys: Float64Array;
  private readonly todo: { i: number; j: number; d: number }[] = [];
  private lastX = NaN;
  private lastZ = NaN;

  constructor(
    readonly cell: number,
    readonly count: number,
    private readonly fill: (slot: number, cellX: number, cellZ: number) => void,
  ) {
    this.keys = new Float64Array(count * count).fill(NaN);
  }

  /** Forget everything, e.g. when the world is regenerated. */
  invalidate(): void {
    this.keys.fill(NaN);
    this.lastX = NaN;
  }

  /** Has the cells that touch some area filled again. */
  refresh(touches: (x: number, z: number, size: number) => boolean): void {
    if (this.lastX !== this.lastX) return;
    const { cell, count } = this, half = Math.floor(count / 2);
    if (!touches((this.lastX - half) * cell, (this.lastZ - half) * cell, count * cell)) return;
    for (let j = this.lastZ - half; j < this.lastZ - half + count; j++) for (let i = this.lastX - half; i < this.lastX - half + count; i++) if (touches(i * cell, j * cell, cell)) this.stale.add(this.slot(i, j));
    this.lastX = NaN;
  }
  /** Slots that keep what they show until they are filled again. */
  private readonly stale = new Set<number>();

  get pending(): number { return this.todo.length; }

  update(camera: THREE.Vector3, budgetMs: number): void {
    const { cell, count, keys, todo } = this;
    const cx = Math.floor(camera.x / cell);
    const cz = Math.floor(camera.z / cell);
    if (cx !== this.lastX || cz !== this.lastZ) {
      this.lastX = cx;
      this.lastZ = cz;
      todo.length = 0;
      const half = Math.floor(count / 2);
      for (let j = cz - half; j < cz - half + count; j++) for (let i = cx - half; i < cx - half + count; i++) {
        const s = this.slot(i, j);
        if (keys[s] !== this.key(i, j) || this.stale.has(s)) todo.push({ i, j, d: (i - cx) ** 2 + (j - cz) ** 2 });
      }
      todo.sort((a, b) => b.d - a.d);
    }
    const end = performance.now() + budgetMs;
    while (todo.length && performance.now() < end) {
      const { i, j } = todo.pop()!;
      const slot = this.slot(i, j);
      this.fill(slot, i, j);
      this.stale.delete(slot);
      keys[slot] = this.key(i, j);
    }
  }

  /** Slot holding a cell, or -1 while it is not filled. */
  find(i: number, j: number): number {
    const s = this.slot(i, j);
    return this.keys[s] === this.key(i, j) ? s : -1;
  }

  private slot(i: number, j: number): number {
    const m = this.count;
    return (((j % m) + m) % m) * m + (((i % m) + m) % m);
  }

  private key(i: number, j: number): number { return i * 1e6 + j; }
}
