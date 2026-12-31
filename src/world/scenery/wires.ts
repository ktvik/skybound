import * as THREE from 'three';
import { clamp } from '@/core/math';
import { ATMOSPHERE_GLSL, WORLD_OUTPUT_GLSL, atmosphereUniforms } from '../shaders/atmosphere';

/** Ropes and wires as ribbons that turn to the eye. Never thinner than a pixel: farther out they pale instead. */
const wireMaterial = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  uniforms: { ...atmosphereUniforms },
  vertexShader: /* glsl */ `
    attribute vec3 color, aAlong;
    attribute vec2 aSide; // -1 or 1, radius
    varying vec3 vWorld, vCol, vN;
    varying float vA, vS;
    void main() {
      vec3 eye = cameraPosition - position;
      float dist = length(eye), pixel = dist * 2. / (projectionMatrix[1][1] * 780.), r = max(aSide.y, pixel * .62);
      vec3 across = normalize(cross(aAlong, eye) + vec3(1e-5));
      vWorld = position + across * aSide.x * r;
      vN = normalize(cross(across, aAlong)); vCol = color; vS = aSide.x;
      vA = clamp(aSide.y / r * 1.5, .0, 1.) * smoothstep(9000., 5000., dist);
      gl_Position = projectionMatrix * (viewMatrix * vec4(vWorld, 1.));
    }`,
  fragmentShader: /* glsl */ `
    ${ATMOSPHERE_GLSL}
    varying vec3 vWorld, vCol, vN;
    varying float vA, vS;
    void main() {
      gl_FragColor = vec4(vCol * irradiance(normalize(vN + vec3(0., .4, 0.)), cloudShadow(vWorld)), 1.);
      ${WORLD_OUTPUT_GLSL}
      gl_FragColor.a = vA * smoothstep(1., .55, abs(vS));
    }`,
});

export class Wires {
  private readonly pos: number[] = []; private readonly along: number[] = []; private readonly side: number[] = []; private readonly col: number[] = [];
  private readonly index: number[] = [];
  private readonly c = new THREE.Color();

  add(points: readonly THREE.Vector3[], radius: number, hex: number): this {
    this.c.setHex(hex);
    const first = this.pos.length / 3;
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 1)]!, b = points[Math.min(points.length - 1, i + 1)]!;
      for (const s of [-1, 1]) {
        this.pos.push(p.x, p.y, p.z); this.along.push(b.x - a.x, b.y - a.y, b.z - a.z); this.side.push(s, radius); this.col.push(this.c.r, this.c.g, this.c.b);
      }
      if (i) { const o = first + i * 2; this.index.push(o - 2, o - 1, o, o - 1, o + 1, o); }
    });
    return this;
  }
  get empty(): boolean { return !this.index.length; }
  build(): THREE.Mesh {
    const g = new THREE.BufferGeometry(), set = (n: string, a: number[], k: number): void => { g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); };
    set('position', this.pos, 3); set('aAlong', this.along, 3); set('aSide', this.side, 2); set('color', this.col, 3);
    g.setIndex(this.index);
    const m = new THREE.Mesh(g, wireMaterial);
    m.renderOrder = 4;
    return m;
  }
}

/** A hanging rope between two points: `sag` is how far the middle drops, m. */
export function hang(a: THREE.Vector3, b: THREE.Vector3, sag: number, steps: number): THREE.Vector3[] {
  return Array.from({ length: steps + 1 }, (_, i) => { const t = i / steps, p = a.clone().lerp(b, t); p.y -= 4 * sag * t * (1 - t); return p; });
}

const CELL = 128;
const e = new THREE.Vector3(), q = new THREE.Vector3();

/** Wires, masts and other thin things one can fly into. */
export class Snags {
  private readonly cells = new Map<number, { a: THREE.Vector3; b: THREE.Vector3; r: number }[]>();
  private key(i: number, j: number): number { return i * 16384 + j; }

  line(points: readonly THREE.Vector3[], r: number): void { for (let i = 1; i < points.length; i++) this.rod(points[i - 1]!, points[i]!, r); }
  rod(a: THREE.Vector3, b: THREE.Vector3, r: number): void {
    const s = { a, b, r }, lo = (u: number, v: number): number => Math.floor((Math.min(u, v) - 12) / CELL), hi = (u: number, v: number): number => Math.floor((Math.max(u, v) + 12) / CELL);
    for (let i = lo(a.x, b.x); i <= hi(a.x, b.x); i++) for (let j = lo(a.z, b.z); j <= hi(a.z, b.z); j++) {
      const list = this.cells.get(this.key(i, j));
      if (list) list.push(s); else this.cells.set(this.key(i, j), [s]);
    }
  }
  hit(p: THREE.Vector3, radius: number): boolean {
    for (const s of this.cells.get(this.key(Math.floor(p.x / CELL), Math.floor(p.z / CELL))) ?? []) {
      e.subVectors(s.b, s.a); q.subVectors(p, s.a);
      const t = clamp(q.dot(e) / (e.lengthSq() || 1));
      if (q.addScaledVector(e, -t).lengthSq() < (s.r + radius) ** 2) return true;
    }
    return false;
  }
}
