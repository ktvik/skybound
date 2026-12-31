import * as THREE from 'three';
import { geometryOf } from '@/core/three';
import { ATMOSPHERE_GLSL, WORLD_OUTPUT_GLSL, atmosphereUniforms } from '../shaders/atmosphere';

const PUFFS = 26;
/** How the wind carries it, m/s east and south. */
export const steamWind = { value: new THREE.Vector2() };

export interface Stack { x: number; y: number; z: number; size: number }

/** Steam from factory stacks: puffs that rise, swell, drift off with the wind and thin out. */
export function steam(list: readonly Stack[]): THREE.Points {
  const pos: number[] = [], puff: number[] = [];
  for (const s of list) for (let i = 0; i < PUFFS; i++) { pos.push(s.x, s.y, s.z); puff.push(i / PUFFS, s.size); }
  const p = new THREE.Points(geometryOf({ position: [pos, 3], aPuff: [puff, 2] }, undefined, false), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...atmosphereUniforms, uDrift: steamWind },
    vertexShader: /* glsl */ `
      ${ATMOSPHERE_GLSL}
      attribute vec2 aPuff;
      uniform vec2 uDrift;
      varying float vA, vSeed;
      varying vec3 vWorld;
      void main() {
        float t = fract(uTime / 16. + aPuff.x), age = t * 16.;
        vec3 w = position + vec3(uDrift.x, 0., uDrift.y) * age + vec3(0., 13. * (1. - exp(-age * .28)), 0.);
        w += (vec3(vnoise(vec2(aPuff.x * 40., age * .3)), vnoise(vec2(age * .3, aPuff.x * 60.)), vnoise(vec2(aPuff.x * 80., age * .25))) - .5) * age * .7;
        vWorld = w; vSeed = aPuff.x * 17.;
        vA = smoothstep(0., .04, t) * pow(1. - t, 1.7) * .5;
        vec4 e = viewMatrix * vec4(w, 1.);
        gl_Position = projectionMatrix * e;
        gl_PointSize = min((aPuff.y * (1.1 + age * .85)) * 900. / max(-e.z, 1.), 420.);
      }`,
    fragmentShader: /* glsl */ `
      ${ATMOSPHERE_GLSL}
      varying float vA, vSeed;
      varying vec3 vWorld;
      void main() {
        vec2 q = gl_PointCoord * 2. - 1.;
        float r = length(q), a = smoothstep(1., .1, r + (vnoise(q * 2.2 + vSeed) - .5) * .7) * vA;
        if (a < .004) discard;
        vec3 lit = vec3(.9) * (uSkyLight * .9 + uSunColor * cloudShadow(vWorld) * (.2 + .12 * -q.y));
        gl_FragColor = vec4(lit, a);
        ${WORLD_OUTPUT_GLSL}
      }`,
  }));
  p.frustumCulled = false;
  p.renderOrder = 5;
  return p;
}
