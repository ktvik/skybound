import * as THREE from 'three';
import { ATMOSPHERE_GLSL, atmosphereUniforms } from './shaders/atmosphere';
import { SURF_CLOCK_GLSL, surfUniforms } from './shaders/surf';

/** Rocks that can throw spray at one time, and drops in each burst. */
const SPOTS = 180, DROPS = 60;
const RANGE = 1500;

/**
 * White water thrown into the air where waves run into rock. Every drop is worked out in the vertex
 * shader from the shared wave clock, so a burst rises just as the crest reaches the stone.
 */
export class Spray {
  readonly mesh: THREE.Points;
  private readonly spot: THREE.BufferAttribute;
  private readonly force: THREE.BufferAttribute;
  private rocks = new Float32Array(0);
  private readonly last = new THREE.Vector3(1e9, 0, 0);

  constructor() {
    const g = new THREE.BufferGeometry(), n = SPOTS * DROPS, seed = new Float32Array(n * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    this.spot = new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.force = new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    g.setAttribute('aSpot', this.spot);
    g.setAttribute('aForce', this.force);
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { ...atmosphereUniforms, ...surfUniforms, uHeight: { value: 800 } },
      vertexShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        ${SURF_CLOCK_GLSL}
        attribute vec4 aSpot; // x, z, way out to sea
        attribute vec4 aSeed;
        attribute float aForce;
        uniform float uHeight;
        varying float vAlpha;
        varying vec3 vWorld;
        void main() {
          vec2 p = aSpot.xy, sea = aSpot.zw, side = vec2(-sea.y, sea.x);
          float clock = surfClock(p), id = floor(clock);
          float age = fract(clock) * PERIOD - aSeed.w * .35;
          float facing = smoothstep(-.35, .6, -dot(sea, uSwell));
          // Only the bigger waves of a set throw anything up, and seldom in the same place twice.
          float hit = uSea * aForce * facing * mix(.45, 1., surfPiece(p, id)) * smoothstep(.25, .8, hash12(vec2(id, floor(p.x) + floor(p.y) * .37)) * .6 + surfAlong(p) * .5);
          float up = (6. + 10. * aSeed.x) * sqrt(hit);
          // Water that meets a wall goes up and back, then the wind takes the finest drops.
          vec2 v = sea * (.1 + .8 * aSeed.y) * sqrt(hit) + side * (aSeed.z - .5) * 3.6 * hit;
          float t = max(age, 0.), drag = 1. / (1. + .35 * t);
          vec3 w = vec3(p.x, .15, p.y);
          w.xz += side * (aSeed.y - .5) * 9. + sea * .6 + v * t * drag + uSwell * t * t * .4 * aSeed.x;
          w.y += up * t * drag - 4.9 * t * t;
          vWorld = w;
          float life = smoothstep(0., .1, age) * smoothstep(2.3, .7, t) * step(-.3, w.y);
          vAlpha = life * smoothstep(.1, .3, hit) * mix(1., .55, aSeed.x);
          vec4 e = viewMatrix * vec4(w, 1.);
          gl_Position = projectionMatrix * e;
          float metres = (.45 + 1.1 * aSeed.z) * (.55 + .6 * t) * (.5 + hit);
          gl_PointSize = clamp(metres * uHeight * projectionMatrix[1][1] * .5 / max(-e.z, .1), 1., 90.);
          vAlpha *= smoothstep(${RANGE}., ${RANGE * 0.6}., -e.z);
          if (vAlpha < .01) gl_Position = vec4(2., 2., 2., 1.);
        }`,
      fragmentShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        varying float vAlpha;
        varying vec3 vWorld;
        void main() {
          vec2 q = gl_PointCoord * 2. - 1.;
          float r = dot(q, q);
          if (r > 1.) discard;
          float grain = .65 + .6 * vnoise(gl_PointCoord * 6. + vWorld.xz * 3.);
          vec3 light = uSunColor * .32 * cloudShadow(vWorld) + uSkyLight * .8;
          gl_FragColor = vec4(aerial(filmic(vec3(.86, .9, .92) * light), vWorld), vAlpha * (1. - r) * grain);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  reset(rocks: Float32Array | null): void {
    this.rocks = (rocks ?? new Float32Array(0)) as Float32Array<ArrayBuffer>;
    this.last.set(1e9, 0, 0);
    this.mesh.visible = this.rocks.length > 0;
  }

  /** Hands the pool of bursts to the rocks nearest the camera. */
  update(camera: THREE.Vector3, height: number): void {
    if (!this.mesh.visible) return;
    (this.mesh.material as THREE.ShaderMaterial).uniforms.uHeight!.value = height;
    if (camera.distanceToSquared(this.last) < 60 ** 2) return;
    this.last.copy(camera);
    const { rocks } = this, near: [number, number][] = [];
    for (let i = 0; i < rocks.length; i += 5) {
      const d = Math.hypot(rocks[i]! - camera.x, camera.y, rocks[i + 1]! - camera.z);
      if (d < RANGE) near.push([d, i]);
    }
    near.sort((a, b) => a[0] - b[0]);
    const n = Math.min(near.length, SPOTS);
    for (let k = 0; k < n; k++) {
      const i = near[k]![1];
      for (let j = k * DROPS; j < (k + 1) * DROPS; j++) {
        this.spot.setXYZW(j, rocks[i]!, rocks[i + 1]!, rocks[i + 2]!, rocks[i + 3]!);
        this.force.setX(j, rocks[i + 4]!);
      }
    }
    this.mesh.geometry.setDrawRange(0, n * DROPS);
    this.spot.needsUpdate = this.force.needsUpdate = true;
  }
}
