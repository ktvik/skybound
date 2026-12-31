import * as THREE from 'three';
import { screenTriangle } from '@/core/three';
import { sightLimits } from '@/crafts/common/pilot/helmet';

const DIRECTIONS = 256;

/**
 * The inside of a full-face helmet around the view. It sits still against the head, so it frames
 * the picture whichever way the pilot looks. Too close to the eye to be in focus, hence the soft edge.
 */
export class HelmetView {
  private readonly scene = new THREE.Scene();
  private readonly material: THREE.ShaderMaterial;

  /** @param eye where the eyes sit in the helmet's own space */
  constructor(eye: THREE.Vector3) {
    // Half floats can be filtered on every phone; 32-bit ones cannot.
    const limits = new THREE.DataTexture(Uint16Array.from(sightLimits(eye, DIRECTIONS), (v) => THREE.DataUtils.toHalfFloat(v)), DIRECTIONS, 1, THREE.RedFormat, THREE.HalfFloatType);
    limits.wrapS = THREE.RepeatWrapping;
    limits.minFilter = limits.magFilter = THREE.LinearFilter;
    limits.needsUpdate = true;
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { uLimits: { value: limits }, uUnproject: { value: new THREE.Matrix4() }, uLight: { value: 1 }, uUp: { value: new THREE.Vector3(0, 1, 0) } },
      vertexShader: /* glsl */ `
        uniform mat4 uUnproject;
        varying vec3 vRay;
        void main() {
          vec4 far = uUnproject * vec4(position.xy, 1., 1.);
          // Left undivided by depth so it stays linear across the screen.
          vRay = far.xyz / far.w;
          vRay /= -vRay.z;
          gl_Position = vec4(position.xy, 0., 1.);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uLimits;
        uniform float uLight;
        uniform vec3 uUp;
        varying vec3 vRay;
        float grain(vec2 p) { return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
          vec3 d = normalize(vRay);
          float turn = atan(d.y, d.x) / 6.2831853, limit = texture2D(uLimits, vec2(turn, .5)).r;
          float past = acos(clamp(-d.z, -1., 1.)) - limit;
          float cover = smoothstep(-.028, .022, past);
          // Rubber seal first, then the padded lining.
          float lining = smoothstep(.035, .075, past), seal = smoothstep(.0, .02, past) * (1. - smoothstep(.022, .05, past));
          // Daylight falls in through the opening and reaches the near parts of the lining.
          vec2 n = -normalize(d.xy + 1e-5);
          float sky = .5 + .5 * dot(normalize(vec3(n, .35)), uUp), reach = exp(-max(past, 0.) * 5.);
          float weave = .9 + .2 * grain(vec2(turn * 900., past * 420.)) * lining;
          vec3 c = mix(vec3(.018, .019, .021), vec3(.125, .13, .14) * weave, lining) + seal * vec3(.045, .048, .052);
          c *= uLight * (.35 + 1.25 * sky) * mix(.3, 1.15, reach);
          // The lens takes a little light everywhere and gathers a faint sheen at its rim.
          float lens = .05 + .1 * smoothstep(-.3, 0., past);
          gl_FragColor = vec4(mix(vec3(.03, .035, .04), c, cover), mix(lens, 1., cover));
        }`,
    });
    this.scene.add(screenTriangle(this.material));
  }

  /** Draw on top of a finished picture. @param light brightness of the day, about 1 in full sun */
  render(gl: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, light: number): void {
    const u = this.material.uniforms;
    u.uUnproject!.value.copy(camera.projectionMatrixInverse);
    u.uLight!.value = light;
    u.uUp!.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
    gl.render(this.scene, camera);
  }
}
