import * as THREE from 'three';

/**
 * Many copies of one shape, each with a number of its own, of which few are out at a time. The graphics card has to work
 * through every corner of a copy scaled to nothing, so only those that are there are handed to it: they are kept side by
 * side at the front, and `count` says how many. Use the numbers as with any InstancedMesh; HIDDEN takes one away.
 */
export class Crowd extends THREE.InstancedMesh {
  /** Where each number is drawn, or -1, and whose turn it is at each place. */
  private readonly place: Int32Array;
  private readonly owner: Int32Array;
  private hues: Float32Array | null = null;

  /** @param size how many there can be */
  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, readonly size: number) {
    super(geometry, material, size);
    this.place = new Int32Array(size).fill(-1);
    this.owner = new Int32Array(size);
    this.count = 0;
    this.frustumCulled = false;
  }

  override setMatrixAt(i: number, m: THREE.Matrix4): this {
    // Three fills in the first ones before there is a crowd.
    if (!this.place) return super.setMatrixAt(i, m);
    const e = m.elements, at = this.place[i]!;
    if (e[0] === 0 && e[2] === 0 && e[5] === 0) {
      if (at < 0) return this;
      // The last one takes over the empty place.
      const last = --this.count, who = this.owner[last]!, a = this.instanceMatrix.array;
      this.place[i] = -1;
      if (last === at) return this;
      a.copyWithin(at * 16, last * 16, last * 16 + 16);
      this.owner[at] = who; this.place[who] = at;
      this.tint(who);
      return this;
    }
    if (at >= 0) return super.setMatrixAt(at, m);
    const next = this.count++;
    this.place[i] = next; this.owner[next] = i;
    this.tint(i);
    return super.setMatrixAt(next, m);
  }
  override getMatrixAt(i: number, m: THREE.Matrix4): THREE.Matrix4 { return this.place[i]! < 0 ? m.makeScale(0, 0, 0) : super.getMatrixAt(this.place[i]!, m); }

  override setColorAt(i: number, c: THREE.Color): this {
    if (!this.hues) {
      this.hues = new Float32Array(this.size * 3).fill(1);
      this.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.size * 3).fill(1), 3);
    }
    c.toArray(this.hues, i * 3);
    this.tint(i);
    return this;
  }
  /** Brings the colour of a number to where it is drawn. */
  private tint(i: number): void {
    const at = this.place[i]!, c = this.instanceColor;
    if (at < 0 || !this.hues || !c) return;
    for (let k = 0; k < 3; k++) c.array[at * 3 + k] = this.hues[i * 3 + k]!;
    c.needsUpdate = true;
  }
}
