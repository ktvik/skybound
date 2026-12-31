import * as THREE from 'three';
import { clamp } from '@/core/math';
import { finishMaterial } from '@/models/kit/finishMaterial';
import { structureMaterial } from './features/structures';
import type { HeightField } from './heightField';
import { houseMaterial } from '@/models/buildings/mapped/material';
import { sunShadowUniforms as uniforms } from './shaders/sunShadow';
import { worldMaterial } from '@/models/kit/worldMaterial';

/** Layer of everything solid that is built or driven. */
const CASTER = 3, SIZE = 2048;
const SOLID = new Set<THREE.Material>([finishMaterial, structureMaterial, houseMaterial, worldMaterial]);

/** Depth of all that is built around the camera, drawn from the sun, and drawn anew only when something has moved. */
export class SunShadow {
  private readonly target = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthTexture: new THREE.DepthTexture(SIZE, SIZE, THREE.UnsignedIntType) });
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 6000);
  private readonly material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 2.2, polygonOffsetUnits: 6,
    vertexShader: `void main() {
      vec4 p = vec4(position, 1.);
      #ifdef USE_INSTANCING
        p = instanceMatrix * p;
      #endif
      gl_Position = projectionMatrix * (modelViewMatrix * p);
    }`,
    fragmentShader: 'void main() { gl_FragColor = vec4(1.); }',
  });
  private readonly at = new THREE.Vector3(0, -1e6, 0);
  private readonly sun = new THREE.Vector3();
  private radius = 0;
  private age = 0;
  private stale = true;
  on = true;

  constructor() {
    const d = this.target.depthTexture!;
    d.compareFunction = THREE.LessEqualCompare;
    d.minFilter = d.magFilter = THREE.LinearFilter;
    uniforms.tSunDepth.value = d;
    uniforms.uSunNear.value.y = 1 / SIZE;
    this.camera.layers.set(CASTER);
  }

  /** Marks what throws shadows in newly built surroundings. */
  tag(...groups: (THREE.Object3D | null)[]): void {
    for (const g of groups) g?.traverse((o) => { if ((o as THREE.Mesh).isMesh && SOLID.has((o as THREE.Mesh).material as THREE.Material)) o.layers.enable(CASTER); });
    this.stale = true;
  }

  /** `ground`: height of the land below the camera, `ahead`: where it looks. */
  bake(gl: THREE.WebGLRenderer, scene: THREE.Scene, eye: THREE.Vector3, ground: number, ahead: THREE.Vector3, sun: THREE.Vector3, moving: boolean): void {
    const high = Math.max(eye.y - ground, 0), use = this.on && high < 1500 && sun.y > 0.03;
    uniforms.uSunNear.value.x = use ? 1 : 0;
    if (!use) { this.stale = true; return; }
    const radius = 150 * 2 ** Math.round(clamp(Math.log2((130 + high * 1.1) / 150), 0, 2.6)), reach = radius * 0.45, flat = Math.hypot(ahead.x, ahead.z) || 1;
    const x = eye.x + (ahead.x / flat) * reach, z = eye.z + (ahead.z / flat) * reach;
    this.age++;
    const far = Math.hypot(x - this.at.x, z - this.at.z) > radius * 0.12 || Math.abs(ground - this.at.y) > radius * 0.3;
    if (!this.stale && !far && radius === this.radius && sun.dot(this.sun) > 0.999998 && !(moving && this.age > 4)) return;
    this.stale = false; this.age = 0; this.radius = radius;
    this.at.set(x, ground, z);
    this.sun.copy(sun);
    const c = this.camera;
    c.left = c.bottom = -radius; c.right = c.top = radius;
    c.position.copy(this.at).addScaledVector(sun, 3000);
    c.up.set(0, Math.abs(sun.y) > 0.99 ? 0 : 1, Math.abs(sun.y) > 0.99 ? 1 : 0);
    c.lookAt(this.at);
    c.updateMatrixWorld();
    // Whole cells only, or edges would crawl as one flies.
    const cell = (2 * radius) / SIZE, e = c.matrixWorldInverse.elements, sx = Math.round(e[12]! / cell) * cell - e[12]!, sy = Math.round(e[13]! / cell) * cell - e[13]!;
    c.left -= sx; c.right -= sx; c.bottom -= sy; c.top -= sy;
    c.updateProjectionMatrix();
    uniforms.uSunView.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const before = gl.getRenderTarget(), override = scene.overrideMaterial, auto = gl.shadowMap.autoUpdate, clear = gl.autoClear;
    gl.shadowMap.autoUpdate = false;
    gl.autoClear = true;
    scene.overrideMaterial = this.material;
    gl.setRenderTarget(this.target);
    gl.render(scene, c);
    scene.overrideMaterial = override;
    gl.setRenderTarget(before);
    gl.autoClear = clear;
    gl.shadowMap.autoUpdate = auto;
  }
}

/** Side of the map of mountain shadows in cells and in m, rows done per frame, and distances looked along the ray, in cells. */
const N = 224, SIDE = 22400, CELL = SIDE / N, ROWS = 7;
const STEPS: readonly number[] = Array.from({ length: 22 }, (_, i) => 1.5 * 1.21 ** i);

/** Shade of the terrain on itself: a valley loses the sun long before it sets. Worked out a few rows at a time. */
export class ReliefShade {
  private heights = new Float32Array(N * N);
  private readonly next = new Uint16Array(N * N);
  private readonly shown: Float32Array = new Float32Array(N * N);
  private readonly work: Float32Array = new Float32Array(N * N);
  private readonly texture: THREE.DataTexture;
  private field: HeightField | null = null;
  private readonly corner = new THREE.Vector2();
  private readonly sun = new THREE.Vector3(0, -9, 0);
  private row = 0;
  private stage: 'idle' | 'heights' | 'shade' = 'idle';

  constructor() {
    this.texture = new THREE.DataTexture(this.next, N, N, THREE.RedFormat, THREE.HalfFloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    uniforms.tRelief.value = this.texture;
  }

  /** New land: everything at once, before the first picture. */
  reset(field: HeightField, x: number, z: number, sun: THREE.Vector3): void {
    this.field = field;
    this.begin(x, z, sun);
    while (this.stage !== 'idle') this.advance(sun);
  }
  /** The land is known better than before: its shade is worked out again when there is time. */
  refresh(): void { this.dirty = true; }
  private dirty = false;
  private begin(x: number, z: number, sun: THREE.Vector3): void {
    this.corner.set(Math.round((x - SIDE / 2) / CELL) * CELL, Math.round((z - SIDE / 2) / CELL) * CELL);
    this.row = 0; this.stage = 'heights';
    this.sun.copy(sun);
  }
  update(x: number, z: number, sun: THREE.Vector3): void {
    if (!this.field) return;
    if (this.stage === 'idle') {
      const u = uniforms.uRelief.value;
      if (Math.hypot(x - u.x - SIDE / 2, z - u.y - SIDE / 2) > 3000 || this.dirty) { this.dirty = false; this.begin(x, z, sun); }
      else if (sun.dot(this.sun) < 0.99998) { this.sun.copy(sun); this.row = 0; this.stage = 'shade'; }
    }
    this.advance(sun);
  }
  private advance(sun: THREE.Vector3): void {
    if (this.stage === 'idle') return;
    const end = Math.min(N, this.row + ROWS), h = this.heights;
    if (this.stage === 'heights') {
      for (let j = this.row; j < end; j++) for (let i = 0; i < N; i++) h[j * N + i] = Math.max(this.field!.height(this.corner.x + (i + 0.5) * CELL, this.corner.y + (j + 0.5) * CELL), 0);
      this.row = end;
      if (end === N) { this.row = 0; this.stage = 'shade'; this.sun.copy(sun); }
      return;
    }
    const flat = Math.hypot(this.sun.x, this.sun.z) || 1e-3, dx = this.sun.x / flat, dz = this.sun.z / flat, drop = (Math.max(this.sun.y, 0.004) / flat) * CELL;
    for (let j = this.row; j < end; j++) for (let i = 0; i < N; i++) {
      let top = -500;
      for (const t of STEPS) {
        const u = i + dx * t, v = j + dz * t, a = Math.floor(u), b = Math.floor(v);
        if (a < 0 || b < 0 || a >= N - 1 || b >= N - 1) break;
        const s = u - a, r = v - b, k = b * N + a, y = (h[k]! * (1 - s) + h[k + 1]! * s) * (1 - r) + (h[k + N]! * (1 - s) + h[k + N + 1]! * s) * r - drop * t;
        if (y > top) top = y;
      }
      this.work[j * N + i] = top;
    }
    this.row = end;
    if (end < N) return;
    this.stage = 'idle';
    this.shown.set(this.work);
    for (let k = 0; k < N * N; k++) this.next[k] = THREE.DataUtils.toHalfFloat(this.work[k]!);
    this.texture.needsUpdate = true;
    uniforms.uRelief.value.set(this.corner.x, this.corner.y, 1 / SIDE, 1);
  }

  /** Sun left behind the mountains at a point, 0..1. */
  at(p: THREE.Vector3): number {
    const u = uniforms.uRelief.value, i = Math.floor((p.x - u.x) / CELL), j = Math.floor((p.z - u.y) / CELL);
    return u.w && i >= 0 && j >= 0 && i < N && j < N ? clamp((p.y - this.shown[j * N + i]! + 8) / 22) : 1;
  }
}
