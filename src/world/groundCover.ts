import { GUST_GLSL, gustUniforms } from './shaders/gusts';
import * as THREE from 'three';
import { hash2, mulberry32 } from '@/core/random';
import type { Palette, Surface } from '@/landscapes';
import { plotAt } from './features/fields';
import type { HeightField } from './heightField';
import { ATMOSPHERE_GLSL, WORLD_OUTPUT_GLSL, atmosphereUniforms } from './shaders/atmosphere';
import { TorusGrid } from './torusGrid';

const CELL = 12;
const SUB = 4;

/** Height, spread (m) and colour of the plants on each kind of ground. */
const PLANTS = {
  grass: { h: 0.34, w: 0.5, tint: null, tip: 1.35 },
  meadow: { h: 0.55, w: 0.55, tint: null, tip: 1.6 },
  wheat: { h: 0.82, w: 0.42, tint: [0.42, 0.33, 0.13], tip: 1.5 },
  green: { h: 0.45, w: 0.42, tint: [0.15, 0.2, 0.07], tip: 1.4 },
  rape: { h: 0.95, w: 0.5, tint: [0.2, 0.24, 0.06], tip: 3 },
  stubble: { h: 0.16, w: 0.3, tint: [0.36, 0.32, 0.17], tip: 1.1 },
  forest: { h: 0.42, w: 0.7, tint: null, tip: 1.2 },
} as const;
type Plant = keyof typeof PLANTS;

/**
 * Real blades of grass and crops around the camera, only near the ground. They give
 * fields depth and make height and speed readable during take-off and landing.
 */
export class GroundCover {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly place: THREE.InstancedBufferAttribute;
  private readonly look: THREE.InstancedBufferAttribute;
  private readonly grid: TorusGrid;
  private readonly cover: Surface = { forest: 0, farm: 0, sand: 0, snowline: 0 };
  private readonly h = new Float32Array((SUB + 1) ** 2);
  private readonly grass = new THREE.Color();
  private readonly wood = new THREE.Color();
  private readonly tint = new THREE.Color();

  /** @param window cells per side; @param perCell tufts per cell */
  constructor(private field: HeightField, palette: Palette, window: number, private readonly perCell: number) {
    const max = window * window * perCell;
    this.place = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.look = new THREE.InstancedBufferAttribute(new Uint8Array(max * 4), 4, true);
    tuft(this.geometry);
    this.geometry.setAttribute('aPlace', this.place);
    this.geometry.setAttribute('aLook', this.look);
    this.geometry.instanceCount = max;
    this.grid = new TorusGrid(CELL, window, (slot, i, j) => this.fill(slot, i, j));
    this.reset(field, palette);
    this.mesh = new THREE.Mesh(this.geometry, new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { ...atmosphereUniforms, uRange: { value: (window * CELL) / 2 }, ...gustUniforms, uWind: { value: new THREE.Vector3() }, uBlob: { value: new THREE.Vector4(0, 0, 1, 0) } },
      vertexShader: /* glsl */ `
        attribute vec4 aPlace; // root, height
        attribute vec4 aLook;  // tint, turn
        uniform float uRange;
        uniform vec3 uWind;
        varying vec3 vWorld, vCol;
        varying float vUp;
        ${ATMOSPHERE_GLSL}
        ${GUST_GLSL}
        void main() {
          float d = distance(aPlace.xz, cameraPosition.xz);
          float size = aPlace.w * smoothstep(uRange, uRange * .62, d);
          size *= 1. - .93 * smoothstep(-60., 60., aPlace.y - uWeather.y);
          if (size < .02) { gl_Position = vec4(2., 2., 2., 1.); return; }
          float a = aLook.w * 6.2831853, c = cos(a), s = sin(a);
          vec3 p = position;
          float spread = .35 + aPlace.w * .75;
          vec3 w = aPlace.xyz + vec3((c * p.x - s * p.z) * spread, p.y * size, (s * p.x + c * p.z) * spread);
          // Gusts roll across the field.
          // Small gusts of its own on top of the great ones that go through the trees.
          float gust = vnoise((w.xz - uGust.xy * 1.5) / 7.) * .55 + gustAt(w.xz) * .55;
          float bend = p.y * p.y * (.12 + gust * .7) * (.15 + length(uWind) * .09) * aPlace.w;
          w.xz += normalize(uWind.xz + vec2(1e-4)) * bend + sin(uTime * 5. + aLook.w * 40.) * .012 * p.y;
          w.y -= bend * .35;
          vWorld = w;
          vUp = p.y;
          vCol = aLook.rgb * aLook.rgb * uGreen;
          gl_Position = projectionMatrix * (viewMatrix * vec4(w, 1.));
        }`,
      fragmentShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        uniform vec4 uBlob;
        varying vec3 vWorld, vCol;
        varying float vUp;
        void main() {
          float shade = cloudShadow(vWorld) * (1. - uBlob.w * smoothstep(1., .25, distance(vWorld.xz, uBlob.xy) / uBlob.z));
          vec3 light = irradiance(vec3(0., 1., 0.), shade);
          // Dark roots and tips that let sunlight through.
          vec3 v = normalize(vWorld - cameraPosition);
          light += uSunColor * shade * vUp * .35 * pow(max(dot(v, uSunDir), 0.), 3.);
          gl_FragColor = vec4(vCol * light * mix(.42, 1.25, vUp), 1.);
          ${WORLD_OUTPUT_GLSL}
        }`,
    }));
    this.mesh.frustumCulled = false;
  }

  reset(field: HeightField, palette: Palette): void {
    this.field = field;
    this.grass.setHex(palette.grass);
    this.wood.setHex(palette.forest);
    this.grid.invalidate();
  }

  update(camera: THREE.Vector3, agl: number, wind: THREE.Vector3, blob: THREE.Vector4, budgetMs: number): void {
    this.mesh.visible = agl < 75;
    if (agl > 110) return;
    const u = (this.mesh.material as THREE.ShaderMaterial).uniforms;
    u.uWind!.value.copy(wind);
    u.uBlob!.value.copy(blob);
    this.grid.update(camera, budgetMs);
  }

  /** Blades further off than this are gone, m. */
  get range(): number { return (this.mesh.material as THREE.ShaderMaterial).uniforms.uRange!.value as number; }
  refresh(touches: (x: number, z: number, size: number) => boolean): void { this.grid.refresh(touches); }
  get pending(): number { return this.grid.pending; }

  dispose(): void {
    this.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }

  private fill(slot: number, ci: number, cj: number): void {
    const { field, cover, h, perCell } = this;
    const rng = mulberry32(hash2(ci, cj, 31));
    const place = this.place.array as Float32Array, look = this.look.array as Uint8Array;
    const x0 = ci * CELL, z0 = cj * CELL, step = CELL / SUB, base = slot * perCell;
    let water = false;
    for (let j = 0; j <= SUB; j++) for (let i = 0; i <= SUB; i++) {
      const v = (h[j * (SUB + 1) + i] = field.height(x0 + i * step, z0 + j * step));
      if (v < 1.5) water = true;
    }
    const slope = Math.hypot(h[SUB]! - h[0]!, h[SUB * (SUB + 1)]! - h[0]!) / CELL;
    const mid = h[Math.floor(h.length / 2)]!;
    field.surface(x0 + CELL / 2, z0 + CELL / 2, mid, 1 - 1 / Math.sqrt(1 + slope * slope), cover);
    const f = field.features;
    const wet = f.waterDistance(x0 + CELL / 2, z0 + CELL / 2) < 12, road = f.roadDistance(x0 + CELL / 2, z0 + CELL / 2, true) < 14;
    const { strip, mown } = field.landform;
    const bare = slope > 0.75 || mid > cover.snowline - 60 || cover.sand > 0.6;
    for (let k = 0; k < perCell; k++) {
      const o = (base + k) * 4;
      place[o + 3] = 0;
      const u = rng() * SUB, v = rng() * SUB, pick = rng(), grow = rng(), turn = rng();
      if (bare) continue;
      const x = x0 + u * step, z = z0 + v * step;
      const i = Math.min(SUB - 1, Math.floor(u)), j = Math.min(SUB - 1, Math.floor(v)), a = u - i, b = v - j, q = j * (SUB + 1) + i;
      const y = (h[q]! * (1 - a) + h[q + 1]! * a) * (1 - b) + (h[q + SUB + 1]! * (1 - a) + h[q + SUB + 2]! * a) * b;
      if (water && y < 1.6) continue;
      if (wet && f.waterDistance(x, z) < 0.8) continue;
      if (road && f.roadDistance(x, z, true) < 0.9) continue;
      let plant: Plant = cover.forest > 0.35 ? 'forest' : 'grass';
      let short = 1;
      if (mown) short = 0.16 + 0.84 * Math.min(1, Math.max(0, Math.hypot(x - mown.x, z - mown.z) / mown.radius - 1) * 3);
      if (strip && Math.abs(x - strip.x) < strip.halfWidth && Math.abs(z - strip.z) < strip.halfLength) short = 0.22;
      else if (Math.hypot(x - field.target.x, z - field.target.z) < field.target.radius + 2) short = 0.25;
      else if (cover.farm > 0.2) {
        const plot = plotAt(x, z);
        if (f.fields.at(x, z) >= 0.5) {
          if (plot.edge < 3) plant = 'meadow';
          else if (plot.crop === 'soil') continue;
          else plant = plot.crop === 'pasture' ? 'grass' : plot.crop;
        }
      }
      const p = PLANTS[plant];
      if (plant === 'forest' && pick > 0.45) continue;
      if (p.tint) this.tint.setRGB(p.tint[0], p.tint[1], p.tint[2]);
      else this.tint.copy(plant === 'forest' ? this.wood : this.grass);
      if (plant === 'rape' && pick < 0.6) this.tint.setRGB(0.62, 0.5, 0.05);
      if (plant === 'meadow' && pick < 0.06) this.tint.setRGB(0.6, 0.58, 0.5);
      this.tint.multiplyScalar(0.78 + 0.4 * grow);
      place[o] = x; place[o + 1] = y - 0.04; place[o + 2] = z;
      place[o + 3] = p.h * short * (0.65 + 0.7 * grow);
      // Square-root encoding keeps precision in dark greens.
      look[o] = Math.sqrt(this.tint.r) * 255; look[o + 1] = Math.sqrt(this.tint.g) * 255; look[o + 2] = Math.sqrt(this.tint.b) * 255; look[o + 3] = turn * 255;
    }
    this.place.addUpdateRange(base * 4, perCell * 4);
    this.look.addUpdateRange(base * 4, perCell * 4);
    this.place.needsUpdate = this.look.needsUpdate = true;
  }
}

/** A handful of bent blades, each one tapering quad. */
function tuft(g: THREE.InstancedBufferGeometry): void {
  const rng = mulberry32(3);
  const pos: number[] = [], idx: number[] = [];
  for (let b = 0; b < 7; b++) {
    const a = rng() * 6.283, r = rng() * 0.42, lean = 0.12 + rng() * 0.3, top = 0.6 + rng() * 0.4, w = 0.035 + rng() * 0.03;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, dx = Math.cos(a + 0.6) * lean, dz = Math.sin(a + 0.6) * lean, px = -Math.sin(a) * w, pz = Math.cos(a) * w;
    const n = pos.length / 3;
    pos.push(x - px, 0, z - pz, x + px, 0, z + pz, x + dx * 0.35 - px * 0.7, top * 0.6, z + dz * 0.35 - pz * 0.7, x + dx * 0.35 + px * 0.7, top * 0.6, z + dz * 0.35 + pz * 0.7, x + dx, top, z + dz);
    idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2, n + 2, n + 3, n + 4);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
}
