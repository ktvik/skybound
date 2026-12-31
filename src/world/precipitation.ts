import * as THREE from 'three';
import { clamp } from '@/core/math';
import { ATMOSPHERE_GLSL, atmosphereUniforms } from './shaders/atmosphere';

/** Half of the drops fill a small box around the eye, the rest a larger one, m. */
const NEAR = 9, WIDE = 34;

/**
 * Rain and snow around the camera. Drops wrap around in a box that follows the eye, and each is drawn as
 * the streak it leaves during one exposure. That streak follows its speed relative to the camera, so rain
 * comes straight down on a balloon and head-on in an aeroplane.
 */
export class Precipitation {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly before = new THREE.Vector3(1e9, 0, 0);
  private readonly speed = new THREE.Vector3();
  private readonly step = new THREE.Vector3();

  constructor() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { ...atmosphereUniforms, uShift: { value: new THREE.Vector3() }, uDrift: { value: new THREE.Vector3() }, uMove: { value: new THREE.Vector3() }, uAmount: { value: 0 }, uSnow: { value: 0 }, uPixel: { value: 0.001 } },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform vec3 uShift, uDrift, uMove;
        uniform float uAmount, uSnow, uPixel, uTime;
        varying float vAlpha, vAcross, vAlong;
        void main() {
          // Few and small in drizzle, many and large in a downpour.
          if (aSeed.w > uAmount) { gl_Position = vec4(2., 2., 2., 1.); return; }
          float box = fract(aSeed.w * 517.) < .5 ? ${NEAR}. : ${WIDE}., size = fract(aSeed.w * 91.7);
          float fall = mix(4.2 + 4.6 * size, .8 + .7 * size, uSnow);
          vec3 p = aSeed.xyz * box + uShift + vec3(0., -fall * uTime, 0.);
          p.xz += uSnow * vec2(sin(uTime * 1.3 + aSeed.x * 40.), cos(uTime * 1.1 + aSeed.z * 40.)) * .25;
          p = mod(p - cameraPosition + box * .5, box) - box * .5;
          vec3 v = uDrift + vec3(0., -fall, 0.) - uMove;
          float open = mix(.022, .007, uSnow), len = max(length(v) * open, mix(.02, .012, uSnow));
          vec3 along = normalize(v), side = normalize(cross(along, p) + 1e-5);
          float d = length(p), wide = max(mix(.0011 + .0009 * size, .006 + .005 * size, uSnow), d * uPixel * mix(.8, .9, uSnow));
          vec3 w = cameraPosition + p + along * (position.y - .5) * len + side * position.x * wide;
          vAcross = position.x; vAlong = position.y * 2. - 1.;
          float thin = mix(.0011 + .0009 * size, .006 + .005 * size, uSnow) / wide;
          vAlpha = mix(.75, .95, uSnow) * mix(mix(.62, .4, uSnow), 1., thin) * smoothstep(.55, 1.3, d) * smoothstep(box * .5, box * .33, d);
          gl_Position = projectionMatrix * (viewMatrix * vec4(w, 1.));
        }`,
      fragmentShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        uniform float uSnow;
        varying float vAlpha, vAcross, vAlong;
        void main() {
          float shape = mix((1. - vAcross * vAcross) * (1. - pow(abs(vAlong), 4.)), smoothstep(1., .3, length(vec2(vAcross, vAlong))), uSnow);
          // A drop shows the whole sky upside down, so it looks as bright as the sky around.
          vec3 col = mix((uHorizon * .55 + uSkyLight * .45) * 1.2 + .06 * uSkyLight, uSkyLight * 1.1 + uSunColor * .06, uSnow) + uWeather.z * vec3(.8, .9, 1.);
          gl_FragColor = vec4(min(col, 1.), vAlpha * shape * mix(.78, .9, uSnow));
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.visible = false;
    this.setCount(2200);
  }

  setCount(n: number): void {
    const seed = new Float32Array(n * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    this.mesh.geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    this.mesh.geometry.instanceCount = n;
  }

  /** @param rate mm/h here; @param snow share that falls as snow */
  update(dt: number, camera: THREE.Vector3, wind: THREE.Vector3, rate: number, snow: number, pixel: number): void {
    const u = this.mesh.material.uniforms;
    this.step.copy(camera).sub(this.before);
    this.before.copy(camera);
    if (dt > 1e-4 && this.step.length() < 200 * dt + 2) this.speed.lerp(this.step.divideScalar(dt).clampLength(0, 90), Math.min(1, dt * 8));
    this.mesh.visible = rate > 0.05;
    u.uShift!.value.addScaledVector(wind, dt);
    for (const k of ['x', 'y', 'z'] as const) u.uShift!.value[k] %= NEAR * WIDE;
    u.uDrift!.value.copy(wind);
    u.uMove!.value.copy(this.speed);
    u.uAmount!.value = clamp(1 - Math.exp(-rate / (snow > 0.5 ? 1.6 : 4)));
    u.uSnow!.value = snow;
    u.uPixel!.value = pixel;
  }
}
