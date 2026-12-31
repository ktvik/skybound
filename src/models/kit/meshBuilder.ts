// Ported from the boat simulator.
import { BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, Euler, Matrix4, Quaternion, SphereGeometry, TubeGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Patterns drawn by `finishMaterial`. */
export const Pattern = { none: 0, cladding: 1, teak: 2, concrete: 3, clinker: 4, tiles: 5, timber: 6, canvas: 7, stone: 8 } as const;
export type PatternId = (typeof Pattern)[keyof typeof Pattern];

/** How a part looks. `glow` lights up at night, `tint` 1 takes the instance colour. */
export interface Finish {
  color: number | string;
  rough?: number;
  metal?: number;
  glow?: number;
  pattern?: PatternId;
  tint?: number;
}
export interface Place { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number }
export type P3 = readonly [number, number, number];

const v = (p: P3): Vector3 => new Vector3(p[0], p[1], p[2]);
const UP = new Vector3(0, 1, 0);

/** Collects parts into one geometry that carries its materials per corner: one boat or house is one draw call. */
export class MeshBuilder {
  private readonly parts: BufferGeometry[] = [];
  /** Share of the corners to keep, and the smallest part worth drawing, m. */
  private static detail = 1;
  private static least = 0;

  /** Runs a recipe with fewer corners and without small parts, for things seen from afar. */
  static coarse<T>(make: () => T): T {
    this.detail = 0.34; this.least = 0.5;
    try { return make(); } finally { this.detail = 1; this.least = 0; }
  }
  private static cut(n: number, least: number): number { return Math.max(least, Math.round(n * this.detail)); }


  geo(g: BufferGeometry, f: Finish, m?: Matrix4): this {
    if (MeshBuilder.least > 0) {
      g.computeBoundingBox();
      const s = g.boundingBox!.getSize(new Vector3()).toArray().sort((a, b) => b - a);
      if (s[0]! < MeshBuilder.least || s[1]! < MeshBuilder.least * 0.1) return this;
    }
    const n = g.getAttribute('position').count;
    const c = new Color(f.color);
    const color = new Float32Array(n * 3);
    const mat = new Float32Array(n * 4);
    const tint = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      color.set([c.r, c.g, c.b], i * 3);
      mat.set([f.rough ?? 0.6, f.metal ?? 0, f.glow ?? 0, f.pattern ?? 0], i * 4);
      tint[i] = f.tint ?? 0;
    }
    g.setAttribute('color', new BufferAttribute(color, 3));
    g.setAttribute('aMat', new BufferAttribute(mat, 4));
    g.setAttribute('aTint', new BufferAttribute(tint, 1));
    if (m) g.applyMatrix4(m);
    this.parts.push(g.index ? g : this.indexed(g));
    return this;
  }
  private indexed(g: BufferGeometry): BufferGeometry {
    g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i));
    return g;
  }
  private static matrix(p: Place): Matrix4 {
    return new Matrix4().compose(new Vector3(p.x ?? 0, p.y ?? 0, p.z ?? 0), new Quaternion().setFromEuler(new Euler(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0, 'YXZ')), new Vector3(1, 1, 1));
  }

  box(w: number, h: number, d: number, p: Place, f: Finish): this {
    const g = new BoxGeometry(w, h, d);
    const uv = g.getAttribute('uv');
    const nor = g.getAttribute('normal');
    for (let i = 0; i < uv.count; i++) {
      const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i));
      uv.setXY(i, uv.getX(i) * (ax > 0.5 ? d : w), uv.getY(i) * (ay > 0.5 ? d : h));
    }
    return this.geo(g, f, MeshBuilder.matrix(p));
  }
  rounded(w: number, h: number, d: number, r: number, p: Place, f: Finish): this {
    const g = MeshBuilder.least ? new BoxGeometry(w, h, d) : new BoxGeometry(w, h, d, 3, 3, 3);
    if (MeshBuilder.least) return this.geo(g, f, MeshBuilder.matrix(p));
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const a = new Vector3(), c = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      a.fromBufferAttribute(pos, i);
      const snap = (q: number, half: number): number => (Math.abs(q) > half - 1e-4 ? q : Math.sign(q) * (half - r));
      a.set(snap(a.x, w / 2), snap(a.y, h / 2), snap(a.z, d / 2));
      c.set(Math.max(-w / 2 + r, Math.min(w / 2 - r, a.x)), Math.max(-h / 2 + r, Math.min(h / 2 - r, a.y)), Math.max(-d / 2 + r, Math.min(d / 2 - r, a.z)));
      a.sub(c);
      if (a.lengthSq() > 1e-10) {
        a.normalize();
        nor.setXYZ(i, a.x, a.y, a.z);
        a.multiplyScalar(r).add(c);
        pos.setXYZ(i, a.x, a.y, a.z);
      }
    }
    return this.geo(g, f, MeshBuilder.matrix(p));
  }
  sphere(r: number, p: Place, f: Finish, sx = 1, sy = 1, sz = 1): this {
    return this.geo(new SphereGeometry(r, MeshBuilder.cut(14, 6), MeshBuilder.cut(10, 4)).scale(sx, sy, sz), f, MeshBuilder.matrix(p));
  }
  rod(a: P3, b: P3, r1: number, r2: number, f: Finish, seg = 8): this {
    const p = v(a), q = v(b);
    const d = q.clone().sub(p);
    const len = d.length();
    const g = new CylinderGeometry(r2, r1, len, MeshBuilder.cut(seg, 4), 1);
    const m = new Matrix4().compose(p.add(q).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(UP, d.normalize()), new Vector3(1, 1, 1));
    return this.geo(g, f, m);
  }
  /** Straight bar between two points, `w` wide and `h` tall. */
  beam(a: P3, b: P3, w: number, h: number, f: Finish): this {
    const d = v(b).sub(v(a)), l = d.length();
    return this.box(w, h, l, { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2, ry: Math.atan2(d.x, d.z), rx: -Math.asin(d.y / l) }, f);
  }
  tube(points: readonly P3[], r: number, f: Finish, seg = 6, closed = false): this {
    const curve = new CatmullRomCurve3(points.map(v), closed, 'catmullrom', 0.35);
    return this.geo(new TubeGeometry(curve, Math.max(6, MeshBuilder.cut(points.length * 5, 4)), r, MeshBuilder.cut(seg, 3), closed), f);
  }
  surface(nu: number, nv: number, fn: (u: number, v: number) => P3, f: Finish, uvScale: [number, number] = [1, 1]): this {
    nu = MeshBuilder.cut(nu, Math.min(nu, 2)); nv = MeshBuilder.cut(nv, Math.min(nv, 2));
    const pos = new Float32Array((nu + 1) * (nv + 1) * 3);
    const uv = new Float32Array((nu + 1) * (nv + 1) * 2);
    const idx: number[] = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const o = j * (nu + 1) + i;
        pos.set(fn(i / nu, j / nv), o * 3);
        uv.set([(i / nu) * uvScale[0], (j / nv) * uvScale[1]], o * 2);
        if (i < nu && j < nv) idx.push(o, o + 1, o + nu + 1, o + 1, o + nu + 2, o + nu + 1);
      }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return this.geo(g, f);
  }
  prism(tri: readonly (readonly [number, number])[], z0: number, z1: number, p: Place, f: Finish): this {
    const pos: number[] = [];
    const n = tri.length;
    for (let i = 1; i < n - 1; i++) {
      pos.push(tri[0]![0], tri[0]![1], z1, tri[i]![0], tri[i]![1], z1, tri[i + 1]![0], tri[i + 1]![1], z1);
      pos.push(tri[0]![0], tri[0]![1], z0, tri[i + 1]![0], tri[i + 1]![1], z0, tri[i]![0], tri[i]![1], z0);
    }
    for (let i = 0; i < n; i++) {
      const a = tri[i]!, b = tri[(i + 1) % n]!;
      pos.push(a[0], a[1], z0, b[0], b[1], z0, b[0], b[1], z1, a[0], a[1], z0, b[0], b[1], z1, a[0], a[1], z1);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    const uv = new Float32Array((pos.length / 3) * 2);
    for (let i = 0; i < pos.length / 3; i++) uv.set([Math.abs(pos[i * 3]!) + pos[i * 3 + 2]!, pos[i * 3 + 1]!], i * 2);
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return this.geo(g, f, MeshBuilder.matrix(p));
  }
  /** Take over a geometry another builder made. */
  append(g: BufferGeometry): this { this.parts.push(g); return this; }
  get empty(): boolean {
    return this.parts.length === 0;
  }
  build(): BufferGeometry {
    const g = mergeGeometries(this.parts, false);
    if (!g) throw new Error('Could not merge geometry');
    for (const p of this.parts) p.dispose();
    this.parts.length = 0;
    g.computeBoundingSphere();
    return g;
  }
}
