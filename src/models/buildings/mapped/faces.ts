import * as THREE from 'three';

/** Collects flat faces with everything the shader wants to know. */
export class Faces {
  readonly pos: number[] = []; readonly nor: number[] = []; readonly col: number[] = []; readonly face: number[] = []; readonly seed: number[] = []; readonly base: number[] = [];
  private readonly c = new THREE.Color();
  private ox = 0; private oz = 0; private cos = 1; private sin = 0; private ground = 0; private s = 0;
  begin(x: number, z: number, cos: number, sin: number, ground: number, seed: number): void { this.ox = x; this.oz = z; this.cos = cos; this.sin = sin; this.ground = ground; this.s = seed; }
  /** Corners in the house's own axes; `f` gives metres along and up for each corner. */
  poly(p: readonly (readonly [number, number, number])[], f: readonly (readonly [number, number])[], hex: number, wall: number, kind: number): void {
    const [a, b, c] = [p[0]!, p[1]!, p[2]!], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    this.c.setHex(hex);
    for (let i = 1; i < p.length - 1; i++) for (const k of [0, i, i + 1]) {
      const [x, y, z] = p[k]!;
      this.pos.push(this.ox + x * this.cos + z * this.sin, this.ground + y, this.oz - x * this.sin + z * this.cos);
      this.nor.push(nx * this.cos + nz * this.sin, ny, -nx * this.sin + nz * this.cos);
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.face.push(f[k]![0], f[k]![1], wall, kind); this.seed.push(this.s); this.base.push(this.ground);
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), set = (n: string, a: number[], k: number): void => { g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); };
    set('position', this.pos, 3); set('normal', this.nor, 3); set('color', this.col, 3); set('aFace', this.face, 4); set('aSeed', this.seed, 1); set('aBase', this.base, 1);
    return g;
  }
}
