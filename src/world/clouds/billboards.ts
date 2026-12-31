import * as THREE from 'three';
import { mulberry32, range } from '@/core/random';
import { Noise2D } from '@/core/noise';
import type { Thermal, Weather } from '@/flight/weather';
import { ATMOSPHERE_GLSL, atmosphereUniforms } from '../shaders/atmosphere';

const PUFFS = 28;
const MAX_CLOUDS = 60;

/** Soft, lumpy puff sprite: R = light variation, A = density. */
function puffTexture(size: number): THREE.DataTexture {
  const n = new Noise2D(11);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x / size) * 2 - 1, v = (y / size) * 2 - 1;
    const f = n.fbm(u * 2.1, v * 2.1, 5, 0.55);
    const d = Math.max(0, 1 - Math.hypot(u, v) * 1.12 + f * 0.5);
    const a = Math.min(1, d * 1.7) * Math.min(1, (1 - Math.max(Math.abs(u), Math.abs(v))) * 7);
    const i = (y * size + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = 150 + n.fbm(u * 3 + 9, v * 3, 4) * 105;
    data[i + 3] = a * a * (3 - 2 * a) * 255;
  }
  const t = new THREE.DataTexture(data, size, size);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Cumulus built from billboards. Each cloud caps a thermal, so they mark lift. */
export class CloudBillboards {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly offsets = new Float32Array(MAX_CLOUDS * PUFFS * 4);
  private readonly shades = new Float32Array(MAX_CLOUDS * PUFFS * 2);
  private readonly attrOffset: THREE.InstancedBufferAttribute;
  private readonly attrShade: THREE.InstancedBufferAttribute;
  private timer = 0;

  constructor() {
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.attributes.position!);
    this.attrOffset = new THREE.InstancedBufferAttribute(this.offsets, 4);
    this.attrShade = new THREE.InstancedBufferAttribute(this.shades, 2);
    this.geometry.setAttribute('aOffset', this.attrOffset);
    this.geometry.setAttribute('aShade', this.attrShade);
    this.mesh = new THREE.Mesh(this.geometry, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...atmosphereUniforms, tPuff: { value: puffTexture(128) } },
      vertexShader: /* glsl */ `
        attribute vec4 aOffset; // centre, radius
        attribute vec2 aShade;  // height in cloud 0..1, spin
        varying vec2 vUv;
        varying vec3 vWorld;
        varying float vHeight;
        varying vec2 vQuad;
        void main() {
          float c = cos(aShade.y), s = sin(aShade.y);
          vUv = mat2(c, s, -s, c) * position.xy * .5 + .5;
          vQuad = position.xy;
          vHeight = aShade.x;
          vec4 mv = viewMatrix * vec4(aOffset.xyz, 1.);
          vWorld = aOffset.xyz;
          mv.xy += position.xy * aOffset.w;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        uniform sampler2D tPuff;
        varying vec2 vUv, vQuad;
        varying vec3 vWorld;
        varying float vHeight;
        void main() {
          vec4 t = texture2D(tPuff, vUv);
          float dist = distance(vWorld, cameraPosition);
          float a = t.a * .8 * smoothstep(60., 420., dist);
          if (a < .01) discard;
          vec3 v = normalize(vWorld - cameraPosition);
          float top = clamp(vHeight + vQuad.y * .22 + (t.r - .58) * .55, 0., 1.);
          vec3 lit = mix(uSkyLight * .62 + .05, uSunColor * .36 + uSkyLight * .45, smoothstep(.02, .75, top));
          // Silver lining towards the sun.
          lit += uSunGlow * pow(max(dot(v, uSunDir), 0.), 8.) * (1. - t.a) * .7;
          gl_FragColor = vec4(aerial(min(lit, vec3(1.)), vWorld), a);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  update(dt: number, camera: THREE.Vector3, weather: Weather): void {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.25;
    const list: Thermal[] = weather.thermalsNear(camera.x, camera.z, MAX_CLOUDS).filter((t) => t.cloud > 0.05);
    const puffs: { d: number; x: number; y: number; z: number; r: number; h: number; s: number }[] = [];
    for (const t of list) {
      const rng = mulberry32(t.seed);
      const size = t.cloud * range(rng, 340, 700) * weather.vigour(t);
      const c = weather.thermalCentre(t, weather.cloudBase);
      const stretch = range(rng, 1, 1.9);
      for (let i = 0; i < PUFFS; i++) {
        const a = rng() * 6.283;
        const q = Math.sqrt(rng());
        // Flat base, billowing middle.
        const h = Math.pow(rng(), 1.3) * (1 - q * 0.75);
        const r = size * range(rng, 0.32, 0.55) * (1 - q * 0.35);
        const x = c.x + Math.cos(a) * q * size * stretch;
        const z = c.z + Math.sin(a) * q * size;
        const y = weather.cloudBase + r * 0.55 + h * size * 1.15;
        puffs.push({ d: (x - camera.x) ** 2 + (y - camera.y) ** 2 + (z - camera.z) ** 2, x, y, z, r, h: h + 0.12, s: rng() * 6.283 });
      }
    }
    puffs.sort((a, b) => b.d - a.d);
    puffs.forEach((p, i) => {
      this.offsets.set([p.x, p.y, p.z, p.r], i * 4);
      this.shades.set([p.h, p.s], i * 2);
    });
    this.geometry.instanceCount = puffs.length;
    this.attrOffset.needsUpdate = this.attrShade.needsUpdate = true;
  }
}
