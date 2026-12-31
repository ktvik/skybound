import * as THREE from 'three';
import { screenTriangle } from '@/core/three';
import { ATMOSPHERE_GLSL, atmosphereUniforms } from '../shaders/atmosphere';
import { LOW_SUN } from './field';
import { DENSITY } from './volume';

/** Side of the map in pixels, half its side in m, and how many frames a new one takes. */
const SIZE = 512, HALF = 24000, STRIPS = 32;

/**
 * Shadows of the heaps. For every spot on a level plane a ray goes to the sun through the same droplets that are
 * drawn, so a shadow has the outline of its cloud, and a tower throws a long one when the sun is low.
 * Anything on that ray, high or low, finds its light with one lookup.
 */
export class CloudShade {
  private maps: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private strip = 0;
  private epoch = -1;
  /** What the map being made, and the one in use, are made for. */
  private readonly at = new THREE.Vector4();
  private readonly lean = new THREE.Vector2();
  private readonly used = new THREE.Vector3(0, -9, 0);
  private base = 0;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  /** Heaps only: the layer goes on for ever and is looked up directly. */
  private readonly heapsOnly = { value: new THREE.Vector4() };

  constructor(noise: THREE.Data3DTexture) {
    const map = (): THREE.WebGLRenderTarget => new THREE.WebGLRenderTarget(SIZE, SIZE, { format: THREE.RGBAFormat, type: THREE.HalfFloatType, depthBuffer: false });
    this.maps = [map(), map()];
    const quad = screenTriangle(new THREE.ShaderMaterial({
      uniforms: { ...atmosphereUniforms, uCloudAt: this.heapsOnly, tCloudShade: { value: null }, tNoise: { value: noise }, uAt: { value: this.at }, uLean: { value: this.lean }, uSunUp: { value: 1 } },
      depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
      vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        ${DENSITY}
        uniform vec4 uAt;
        uniform vec2 uLean;
        uniform float uSunUp;
        varying vec2 vUv;
        const float STEPS = 80.;
        void main() {
          // Undo the stretching of the lookup.
          vec2 w = vUv * 2. - 1., d = w / (4. - 3. * abs(w)), xz = uAt.xy + d / uAt.w;
          float tall = uCloudFar.w, cloud = 0., highest = 0., ends = 0.;
          vec2 enter = abs((xz + uLean * (uCloudLayer.x - uAt.z) - uCloudFar.xy) * uCloudFar.z - .5);
          float known = smoothstep(.5, .44, max(enter.x, enter.y));
          if (tall > 12.) for (float i = 0.; i < STEPS; i++) {
            // Regular steps, and detail no finer than they are: noise here would show as frayed edges on the land.
            // Most cloud is low down, also under towers.
            float a = i / STEPS, b = (i + 1.) / STEPS, k = tall > 1500. ? 1.6 : 1.;
            float up = tall * pow(.5 * (a + b), k), thick = tall * (pow(b, k) - pow(a, k));
            float y = uCloudLayer.x + up;
            vec2 c = density(vec3(xz.x + uLean.x * (y - uAt.z), y, xz.y + uLean.y * (y - uAt.z)), 1e3, clamp(log2(thick / uSunUp / 60.), 1., 4.));
            if (c.x <= .002) continue;
            cloud += c.x * thick / uSunUp; highest = max(highest, c.y); ends = mix(ends, up + .5 * thick, min(c.x * 4., 1.));
          }
          // Small heaps let a good deal of light round their edges; storms do not.
          float dark = mix(.66, .93, smoothstep(500., 1200., highest)) * (1. - exp(-.03 * cloud));
          dark = mix(uCloudShadow, dark, known);
          gl_FragColor = vec4(dark, dark * (uCloudLayer.x + mix(400., ends, known) - uAt.z) / 1000., 0., 1.);
        }`,
    }));
    quad.frustumCulled = false;
    this.quad = quad;
    this.scene.add(quad);
    atmosphereUniforms.tCloudShade.value = this.maps[0].texture;
  }
  private readonly quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  /** Makes the next strip, or everything at once when the clouds or the sun have jumped. */
  bake(gl: THREE.WebGLRenderer, eye: THREE.Vector3, epoch: number): void {
    const u = atmosphereUniforms, sun = u.uSunDir.value, base = u.uCloudLayer.value.x, shown = u.uShadeAt.value;
    const jump = epoch !== this.epoch || sun.dot(this.used) < 0.9999 || Math.abs(base - this.base) > 40 || Math.hypot(eye.x - shown.x, eye.z - shown.y) > 3000;
    if (jump) this.strip = 0;
    if (this.strip === 0) {
      const up = Math.max(sun.y, LOW_SUN);
      // A plane between the land and the clouds, so that shadows on neither fall far from the middle of the map.
      this.at.set(eye.x, eye.z, base - 600, 1 / HALF);
      this.lean.set(sun.x / up, sun.z / up);
      this.quad.material.uniforms.uSunUp!.value = up;
      this.used.copy(sun);
      this.base = base;
      this.epoch = epoch;
    }
    this.heapsOnly.value.copy(u.uCloudAt.value).setW(0);
    const next = this.maps[1], rows = SIZE / STRIPS, before = gl.getRenderTarget();
    next.scissorTest = true;
    next.scissor.set(0, this.strip * rows, SIZE, jump ? SIZE : rows);
    gl.setRenderTarget(next);
    gl.render(this.scene, this.camera);
    gl.setRenderTarget(before);
    this.strip = jump ? 0 : (this.strip + 1) % STRIPS;
    if (this.strip) return;
    this.maps.reverse();
    u.tCloudShade.value = next.texture;
    shown.copy(this.at);
    u.uShadeLean.value.copy(this.lean);
  }
}
