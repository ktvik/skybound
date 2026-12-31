import * as THREE from 'three';
import { ATMOSPHERE_GLSL, atmosphereUniforms } from '../shaders/atmosphere';

/** A light at night. `period` 0 burns steadily; `on` is the lit share of a period. `reach`: size of the glow close by, m. */
export interface Lamp { x: number; y: number; z: number; color: number; period: number; on: number; reach: number }

/** Glow of lanterns, lighthouses and quays. They stay visible from afar and go out by day. */
export function lampGlow(list: readonly Lamp[]): THREE.Points {
  const g = new THREE.BufferGeometry(), c = new THREE.Color();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap((l) => [l.x, l.y, l.z]), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(list.flatMap((l) => c.setHex(l.color).toArray()), 3));
  g.setAttribute('aLamp', new THREE.Float32BufferAttribute(list.flatMap((l) => [l.period, l.on, l.reach]), 3));
  const p = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true, uniforms: { ...atmosphereUniforms },
    vertexShader: /* glsl */ `
      ${ATMOSPHERE_GLSL}
      attribute vec3 aLamp;
      varying vec3 vC;
      void main() {
        vec4 e = viewMatrix * vec4(position, 1.);
        float d = length(e.xyz), dark = smoothstep(.3, .05, dot(uSkyLight, vec3(.333)));
        float lit = aLamp.x > 0. ? smoothstep(aLamp.y + .02, aLamp.y - .02, fract(uTime / aLamp.x + position.x * .37)) : 1.;
        vC = color * dark * lit * exp(-d * uHaze * .8) * clamp(220. / (d * .12 + 60.), .25, 1.4);
        gl_Position = projectionMatrix * e;
        gl_PointSize = dark * lit < .01 ? 0. : clamp(aLamp.z * 900. / max(d, 1.), 3., 60.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vC;
      void main() {
        float r = length(gl_PointCoord * 2. - 1.);
        gl_FragColor = vec4(vC * (exp(-r * r * 9.) + .12 * max(0., 1. - r)), 1.);
        #include <colorspace_fragment>
      }`,
  }));
  p.frustumCulled = false;
  p.renderOrder = 6;
  return p;
}
