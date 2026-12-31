import * as THREE from 'three';
import atlasUrl from '@/assets/trees/trees.webp?url';
import speciesJson from '@/assets/trees/trees.json';
import { loadTexture } from '@/core/assets';
import { hash2, mulberry32 } from '@/core/random';
import { smoothstep } from '@/core/math';
import type { Landscape, Surface } from '@/landscapes';
import type { HeightField } from './heightField';
import { ATMOSPHERE_GLSL, WORLD_OUTPUT_GLSL, atmosphereUniforms } from './shaders/atmosphere';
import { TorusGrid } from './torusGrid';

const CELL = 160;
/** Trees per cell edge at full density: made-up woods, and scanned ones. */
const SIDE = 8, SIDE_REAL = 12;
/** Final height in metres per species (the pine and olive scans are young trees). */
const HEIGHT = [19, 15, 14, 13, 8];
/** Wider crowns than the scans, which grew in dense stands. */
const WIDEN = [1.55, 1.4, 1.25, 1.05, 1.05];
/** Solid crown radius relative to frame size. */
const CROWN = [0.2, 0.19, 0.2, 0.36, 0.36];
/** Distance within which trees cast silhouettes on the ground, m. */
const SHADOW_RANGE = 620;

/**
 * Forests drawn as camera-facing impostors. The atlas holds each scanned tree seen
 * from four elevations, so crowns look right from the side and from above.
 */
export class Trees {
  readonly mesh = new THREE.Group();
  private readonly crowns: THREE.Mesh;
  private readonly shadows: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly grid: TorusGrid;
  private readonly place: THREE.InstancedBufferAttribute;
  private readonly look: THREE.InstancedBufferAttribute;
  private readonly tilt: THREE.InstancedBufferAttribute;
  private readonly cover: Surface = { forest: 0, farm: 0, sand: 0, snowline: 0 };
  private readonly count: number;
  private readonly side: number;
  private readonly perCell: number;

  constructor(texture: THREE.Texture, private field: HeightField, private landscapes: readonly [Landscape, Landscape, Landscape], range: number) {
    this.side = field.map ? SIDE_REAL : SIDE;
    this.perCell = this.side * this.side;
    this.count = Math.ceil((range * 2) / CELL);
    const max = this.count * this.count * this.perCell;
    this.place = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.look = new THREE.InstancedBufferAttribute(new Uint8Array(max * 4), 4, true);
    this.tilt = new THREE.InstancedBufferAttribute(new Int8Array(max * 2), 2, true);
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.attributes.position!);
    this.geometry.setAttribute('aPlace', this.place);
    this.geometry.setAttribute('aLook', this.look);
    this.geometry.setAttribute('aTilt', this.tilt);
    this.geometry.instanceCount = max;
    this.grid = new TorusGrid(CELL, this.count, (slot, i, j) => this.fillCell(slot, i, j));

    this.shadows = new THREE.Mesh(this.geometry, shadowMaterial(texture));
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = 1;
    this.crowns = new THREE.Mesh(this.geometry, new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { ...atmosphereUniforms, tAtlas: { value: texture }, uRange: { value: (this.count * CELL) / 2 }, uWiden: { value: WIDEN }, uCraft: this.craft },
      vertexShader: /* glsl */ `
        attribute vec4 aPlace; // root position, frame size (0 = empty)
        attribute vec4 aLook;  // species / 8, hue, brightness, mirror
        uniform float uRange;
        uniform vec4 uWeather;
        uniform vec4 uCraft; // position, 1 while following
        uniform float uWiden[5];
        varying vec2 vUv, vQuad;
        varying vec3 vWorld, vTint;
        varying float vDist, vFade;
        void main() {
          float size = aPlace.w;
          vec3 centre = aPlace.xyz + vec3(0., size * .5, 0.);
          vec3 toCam = cameraPosition - centre;
          vDist = length(toCam);
          // Shrink away at the edge of the forest window instead of popping.
          vec2 edge = abs(aPlace.xz - cameraPosition.xz);
          size *= smoothstep(uRange, uRange * .86, max(edge.x, edge.y));
          if (size < .05) { gl_Position = vec4(2., 2., 2., 1.); return; }
          // Trees between the camera and the craft turn sparse instead of blocking the view.
          vec3 line = uCraft.xyz - cameraPosition;
          float reach = length(line), t = dot(centre - cameraPosition, line) / max(reach, 1.);
          float off = distance(centre, cameraPosition + line / max(reach, 1.) * clamp(t, 0., reach));
          vFade = uCraft.w * smoothstep(size * .75, size * .45, off) * smoothstep(reach, reach - size * .4, t) * smoothstep(-size, 0., t);
          vec3 dir = toCam / vDist;
          vec3 right = normalize(vec3(dir.z, 0., -dir.x) + vec3(1e-4, 0., 0.));
          vec3 up = cross(dir, right);
          int sp = int(aLook.x * 8. + .5);
          float widen = uWiden[sp];
          vec3 w = centre + right * position.x * size * widen + up * position.y * size;
          vWorld = w;
          vQuad = position.xy * 2.;
          float el = degrees(asin(clamp(dir.y, 0., 1.)));
          float row = floor(clamp(el / 30. + .5, 0., 3.));
          vec2 cell = position.xy + .5;
          if (aLook.w > .5) cell.x = 1. - cell.x;
          vUv = (vec2(float(sp), 3. - row) + mix(vec2(.012), vec2(.988), cell)) / vec2(5., 4.);
          // Broad-leaved trees turn in autumn, each in its own shade.
          float leaf = step(2.5, aLook.x * 8.) * uWeather.w;
          vTint = mix(vec3(1.), mix(vec3(2.6, 1.15, .3), vec3(2.3, .55, .25), aLook.y), leaf * .85) * mix(vec3(.84, .95, .78), vec3(1.2, 1.08, .8), aLook.y) * mix(1.1, 1.6, aLook.z);
          gl_Position = projectionMatrix * (viewMatrix * vec4(w, 1.));
        }`,
      fragmentShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        uniform sampler2D tAtlas;
        varying vec2 vUv, vQuad;
        varying vec3 vWorld, vTint;
        varying float vDist, vFade;
        void main() {
          vec4 t = texture2D(tAtlas, vUv);
          if (t.a < mix(.42, .22, smoothstep(80., 900., vDist))) discard;
          if (hash12(floor(gl_FragCoord.xy)) < vFade * .82) discard;
          // Fake a rounded crown for the sun, darker towards the trunk.
          vec3 dir = normalize(cameraPosition - vWorld);
          vec3 right = normalize(vec3(dir.z, 0., -dir.x));
          vec3 n = normalize(right * vQuad.x * 1.6 + cross(dir, right) * (vQuad.y * .8 + .35) + dir * .5);
          float low = smoothstep(-1., .5, vQuad.y);
          vec3 light = irradiance(n, cloudShadow(vWorld)) * .85 + uSunColor * .16;
          // Snow settles on the branches that face the sky.
          float frost = snowCover(vWorld, .9) * smoothstep(-.1, .75, n.y + (t.g - .2) * .6 + vQuad.y * .25);
          t.rgb = mix(t.rgb * vTint, vec3(.7, .75, .82), frost * .75);
          gl_FragColor = vec4(t.rgb * light * mix(.55, 1.1, low), 1.);
          ${WORLD_OUTPUT_GLSL}
        }`,
    }));
    this.crowns.frustumCulled = false;
    this.mesh.add(this.crowns, this.shadows);
  }

  static texture(): Promise<THREE.Texture> {
    return loadTexture(atlasUrl).then((t) => { t.anisotropy = 2; return t; });
  }

  /** Camera helper: trees in front of this point are thinned out. */
  readonly craft = { value: new THREE.Vector4() };

  get range(): number { return (this.count * CELL) / 2; }
  get pending(): number { return this.grid.pending; }

  reset(field: HeightField, landscapes: readonly [Landscape, Landscape, Landscape]): void {
    this.field = field;
    this.landscapes = landscapes;
    this.grid.invalidate();
  }

  /** Whether this set can show another world without being built anew. */
  fits(field: HeightField): boolean { return (field.map ? SIDE_REAL : SIDE) === this.side; }

  refresh(touches: (x: number, z: number, size: number) => boolean): void { this.grid.refresh(touches); }
  update(camera: THREE.Vector3, budgetMs: number): void { this.grid.update(camera, budgetMs); }

  dispose(): void {
    this.geometry.dispose();
    (this.crowns.material as THREE.Material).dispose();
    (this.shadows.material as THREE.Material).dispose();
  }

  /** True when a sphere touches a trunk or crown. */
  hit(p: THREE.Vector3, radius: number): boolean {
    const a = this.place.array as Float32Array, look = this.look.array as Uint8Array;
    const reach = radius + 9;
    for (let j = Math.floor((p.z - reach) / CELL); j <= Math.floor((p.z + reach) / CELL); j++) for (let i = Math.floor((p.x - reach) / CELL); i <= Math.floor((p.x + reach) / CELL); i++) {
      const slot = this.grid.find(i, j);
      if (slot < 0) continue;
      for (let o = slot * this.perCell * 4, end = o + this.perCell * 4; o < end; o += 4) {
        const size = a[o + 3]!;
        if (size <= 0) continue;
        const species = Math.round((look[o]! / 255) * 8), up = (p.y - a[o + 1]!) / size;
        if (up < 0 || up * size > size * (speciesJson[species]!.height / speciesJson[species]!.size) + radius) continue;
        // Bare trunk below, crown above, tapering towards the top.
        const crown = up < 0.25 ? 0.03 : CROWN[species]! * Math.min(1, Math.max(0.15, (1.02 - up) * 2.2));
        if (Math.hypot(p.x - a[o]!, p.z - a[o + 2]!) < crown * size + radius) return true;
      }
    }
    return false;
  }

  private fillCell(slot: number, ci: number, cj: number): void {
    const rng = mulberry32(hash2(ci, cj, 77));
    const { field, cover } = this;
    const place = this.place.array as Float32Array;
    const look = this.look.array as Uint8Array;
    const base = slot * this.perCell;
    const step = CELL / this.side;
    // Skip bare country quickly.
    let any = 0;
    for (const [u, v] of [[0.2, 0.2], [0.8, 0.3], [0.5, 0.5], [0.3, 0.8], [0.8, 0.8]] as const) {
      const x = (ci + u) * CELL, z = (cj + v) * CELL;
      const h = field.height(x, z);
      field.surface(x, z, h, 0.1, cover);
      any = Math.max(any, h > 1 ? cover.forest + 0.05 : 0);
    }
    for (let k = 0; k < this.perCell; k++) {
      const o = base + k;
      place[o * 4 + 3] = 0;
      if (any <= 0) continue;
      const x = (ci * this.side + (k % this.side) + rng()) * step;
      const z = (cj * this.side + Math.floor(k / this.side) + rng()) * step;
      const chance = rng(), kind = rng(), grow = rng(), hue = rng(), light = rng(), flip = rng();
      if (any < 0.06 && chance > 0.05) continue;
      const h = field.height(x, z);
      if (h < 2.5) continue;
      const sx = (field.height(x + 3, z) - h) / 3, sz = (field.height(x, z + 3) - h) / 3;
      const slope = 1 - 1 / Math.sqrt(1 + sx * sx + sz * sz);
      if (slope > 0.4) continue;
      this.tilt.setXY(o, Math.max(-1, Math.min(1, sx)), Math.max(-1, Math.min(1, sz)));
      field.surface(x, z, h, slope, cover);
      const open = 1 - field.clearing(x, z);
      const real = field.map;
      // Up there the scan has seen cairns and masts, not trees.
      if (real && real.module.birch > 0 && h > real.module.birch * 1.22) continue;
      const treeline = real ? 1 : smoothstep(cover.snowline - 280, cover.snowline - 520, h);
      const density = real ? cover.forest * 1.05 * open : Math.max(cover.forest * 0.98, 0.022 * open * treeline);
      if (chance > density) continue;
      const r = field.region;
      const l = this.landscapes[r[0]! > 0.5 ? 0 : r[1]! > r[2]! ? 1 : 2]!;
      let s = 0, acc = l.trees[0];
      while (s < 4 && kind > acc) acc += l.trees[++s]!;
      // Spruce and pine give way to birch towards the tree line.
      if (real && h > real.module.birch * (0.75 + 0.5 * hue)) s = 3;
      const meta = speciesJson[s]!;
      const crown = real?.crown(x, z) ?? 0;
      const height = crown > 0 ? Math.max(2.5, crown * (0.72 + 0.4 * grow)) : HEIGHT[s]! * (0.6 + 0.65 * grow) * (0.65 + 0.35 * Math.min(1, treeline + 0.15));
      place[o * 4] = x; place[o * 4 + 1] = h - 0.35; place[o * 4 + 2] = z;
      place[o * 4 + 3] = (height * meta.size) / meta.height;
      look[o * 4] = (s / 8) * 255; look[o * 4 + 1] = hue * 255; look[o * 4 + 2] = light * 255; look[o * 4 + 3] = flip > 0.5 ? 255 : 0;
    }
    // Old trees the map knows by themselves take whatever slots are left: broad crowns, a little wider than those in a wood.
    let free = 0;
    for (const t of field.map?.planted(ci * CELL, cj * CELL, CELL) ?? []) {
      while (free < this.perCell && place[(base + free) * 4 + 3]! > 0) free++;
      if (free === this.perCell) break;
      const o = base + free, meta = speciesJson[3]!, r = hash2(Math.round(t.x), Math.round(t.z), 5) >>> 0;
      place[o * 4] = t.x; place[o * 4 + 1] = field.height(t.x, t.z) - 0.2; place[o * 4 + 2] = t.z; place[o * 4 + 3] = (t.height * meta.size) / meta.height;
      look[o * 4] = (3 / 8) * 255; look[o * 4 + 1] = r & 255; look[o * 4 + 2] = (r >> 8) & 127; look[o * 4 + 3] = r & 65536 ? 255 : 0;
    }
    this.place.addUpdateRange(base * 4, this.perCell * 4);
    this.look.addUpdateRange(base * 4, this.perCell * 4);
    this.tilt.addUpdateRange(base * 2, this.perCell * 2);
    this.place.needsUpdate = this.look.needsUpdate = this.tilt.needsUpdate = true;
  }
}

/** Tree silhouettes laid on the ground along the sun, following the slope. */
function shadowMaterial(texture: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { ...atmosphereUniforms, tAtlas: { value: texture }, uWiden: { value: WIDEN } },
    vertexShader: /* glsl */ `
      ${ATMOSPHERE_GLSL}
      attribute vec4 aPlace, aLook;
      attribute vec2 aTilt; // terrain gradient
      uniform float uWiden[5];
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        float size = aPlace.w, dist = distance(aPlace.xyz, cameraPosition);
        vAlpha = smoothstep(${SHADOW_RANGE}., ${SHADOW_RANGE * 0.6}., dist);
        if (size < .05 || vAlpha <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        vec2 away = -normalize(uSunDir.xz);
        float stretch = min(length(uSunDir.xz) / max(uSunDir.y, .05), 3.2);
        int sp = int(aLook.x * 8. + .5);
        vec2 g = vec2(-away.y, away.x) * position.x * size * uWiden[sp] + away * (position.y + .5) * size * stretch;
        vec3 w = aPlace.xyz + vec3(g.x, dot(g, aTilt) + .5 + dist * .004, g.y);
        vUv = (vec2(float(sp), 3.) + mix(vec2(.012), vec2(.988), position.xy + .5)) / vec2(5., 4.);
        vAlpha *= cloudShadow(aPlace.xyz);
        gl_Position = projectionMatrix * (viewMatrix * vec4(w, 1.));
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tAtlas;
      uniform vec3 uSunColor;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        float a = texture2D(tAtlas, vUv, 1.).a * vAlpha * clamp(uSunColor.r * .26, 0., .58);
        if (a < .02) discard;
        gl_FragColor = vec4(.012, .018, .022, a);
      }`,
  });
}
