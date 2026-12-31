import * as THREE from 'three';
import { ATMOSPHERE_GLSL, atmosphereUniforms } from '../shaders/atmosphere';
import { patch, seaDecal } from '../sea/decal';

const BURSTS = 10, DROPS = 130, RINGS = 14;

/** Blows, splashes and rings of foam. Each drop is worked out in the shader from the time its burst began. */
export class WhaleEffects {
  readonly object = new THREE.Group();
  private readonly burst: THREE.BufferAttribute;
  private readonly kind: THREE.BufferAttribute;
  private readonly rings: THREE.InstancedMesh;
  private readonly mark = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 2).fill(-999), 2);
  private nextBurst = 0;
  private nextRing = 0;
  private readonly height = { value: 800 };

  constructor() {
    const n = BURSTS * DROPS, g = new THREE.BufferGeometry(), seed = new Float32Array(n * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    this.burst = new THREE.BufferAttribute(new Float32Array(n * 4).fill(-999), 4);
    this.kind = new THREE.BufferAttribute(new Float32Array(n * 2), 2);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    g.setAttribute('aBurst', this.burst);
    g.setAttribute('aKind', this.kind);
    const drops = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { ...atmosphereUniforms, uHeight: this.height },
      vertexShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        attribute vec4 aSeed, aBurst; // place, start
        attribute vec2 aKind;         // 0 blow, 1 splash; size
        uniform float uHeight;
        varying float vA; varying vec3 vWorld;
        void main() {
          float age = uTime - aBurst.w - aSeed.w * mix(.5, .3, aKind.x), k = aKind.y, life = mix(2.6, 2.4, aKind.x) * (.6 + .6 * aSeed.z), t = clamp(age / life, 0., 1.);
          float a = aSeed.x * 6.2832, r = sqrt(aSeed.y);
          vec3 v; float size;
          if (aKind.x < .5) {
            // Bushy and about as wide as it is high, then it drifts off as mist.
            float q = 1. - exp(-max(age, 0.) * 3.2);
            v = vec3(cos(a) * r * 1.05, 1.15 + 2.1 * aSeed.z, sin(a) * r * 1.05) * q * k;
            v.xz += -uRain.zw * 7.5 * max(age, 0.) * .5; v.y -= .35 * age * age * k;
            size = (.35 + 1.3 * t) * k; vA = (1. - t) * (1. - t) * .5;
          } else {
            float up = 5. + 7. * aSeed.z * (1. - .5 * r), out2 = 1.5 + 4. * r;
            float s = max(age, 0.);
            v = vec3(cos(a) * (1.5 * r + out2 * s), up * s - 4.9 * s * s, sin(a) * (1.5 * r + out2 * s)) * vec3(k, 1., k) * vec3(1., sqrt(k), 1.);
            size = (.7 + 1.5 * t) * k; vA = (1. - t) * .8 * step(-.4, v.y);
          }
          vA *= step(0., age) * step(age, life);
          vWorld = aBurst.xyz + v;
          vec4 e = viewMatrix * vec4(vWorld, 1.);
          gl_Position = projectionMatrix * e;
          gl_PointSize = vA < .01 ? 0. : clamp(size * uHeight * projectionMatrix[1][1] * .5 / max(-e.z, .1), 1.5, 160.);
        }`,
      fragmentShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        varying float vA; varying vec3 vWorld;
        void main() {
          vec2 q = gl_PointCoord * 2. - 1.; float r = dot(q, q);
          if (r > 1. || vA < .01) discard;
          vec3 light = uSunColor * .34 * cloudShadow(vWorld) + uSkyLight * .8;
          gl_FragColor = vec4(aerial(filmic(vec3(.86, .9, .92) * light), vWorld), vA * (1. - r) * (.6 + .6 * vnoise(gl_PointCoord * 5. + vWorld.xz * 2.)));
          #include <colorspace_fragment>
        }`,
    }));
    drops.frustumCulled = false; drops.renderOrder = 6;
    const ring = patch(16, 16, true);
    ring.setAttribute('aMark', this.mark);
    this.rings = new THREE.InstancedMesh(ring, seaDecal(/* glsl */ `
      float age = vMark.x, r = length(vUv - .5) * 2., n = vnoise(vWorld.xz * .55) * .55 + vnoise(vWorld.xz * 1.7 + 3.) * .45;
      float grown = 1. - exp(-age * mix(.35, .9, vMark.y));
      if (vMark.y > .5) a = smoothstep(grown, grown * .55, r + (n - .5) * .35) * smoothstep(.2, .6, n + .35 - age * .035) * smoothstep(16., 3., age);
      else {
        // A slick: the upwelling smooths the ripples, so it mirrors the sky.
        float e = r + (n - .5) * .12;
        c = uHorizon * .32; a = .16 * smoothstep(grown, grown * .82, e) * smoothstep(30., 12., age) + .16 * smoothstep(.07, 0., abs(e - grown)) * n * smoothstep(12., 2., age);
      }`, 'attribute vec2 aMark;', 'vMark.xy = vec2(uTime - aMark.x, aMark.y);'), RINGS);
    this.rings.frustumCulled = false; this.rings.renderOrder = 3;
    const none = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < RINGS; i++) this.rings.setMatrixAt(i, none);
    this.object.add(drops, this.rings);
  }

  setHeight(px: number): void { this.height.value = px; }

  private emit(x: number, y: number, z: number, kind: number, size: number): void {
    const o = (this.nextBurst++ % BURSTS) * DROPS, now = atmosphereUniforms.uTime.value;
    for (let i = o; i < o + DROPS; i++) { this.burst.setXYZW(i, x, y, z, now); this.kind.setXY(i, kind, size); }
    this.burst.needsUpdate = this.kind.needsUpdate = true;
  }
  private lay(x: number, z: number, foam: boolean, size: number): void {
    const i = this.nextRing++ % RINGS;
    this.mark.setXY(i, atmosphereUniforms.uTime.value, foam ? 1 : 0); this.mark.needsUpdate = true;
    this.rings.setMatrixAt(i, new THREE.Matrix4().makeScale(size, 1, size).setPosition(x, 0, z)); this.rings.instanceMatrix.needsUpdate = true;
  }
  blow(x: number, y: number, z: number, size: number): void { this.emit(x, y, z, 0, size); }
  splash(x: number, z: number, size: number): void { this.emit(x, 0.2, z, 1, size); this.emit(x, 0.2, z, 1, size * 1.5); this.lay(x, z, true, 26 * size); }
  print(x: number, z: number, size: number): void { this.lay(x, z, false, 15 * size); }
}
