import * as THREE from 'three';
import { ATMOSPHERE_GLSL, atmosphereUniforms } from '../shaders/atmosphere';
import { SURF_CLOCK_GLSL } from '../shaders/surf';
import { WAVES_GLSL, seaUniforms } from './waves.glsl';

/**
 * Foam and marks that lie on the waves. Instances of a flat patch in xz; every corner is carried by the same
 * waves as the sea. `body` sets `float a` (cover) from `vUv` and may change `vec3 c`.
 */
export function seaDecal(body: string, attributes = '', carry = ''): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...atmosphereUniforms, ...seaUniforms },
    vertexShader: /* glsl */ `
      ${ATMOSPHERE_GLSL}
      ${SURF_CLOCK_GLSL}
      ${WAVES_GLSL}
      ${attributes}
      varying vec2 vUv; varying vec3 vWorld; varying vec4 vMark;
      void main() {
        vUv = uv; vMark = vec4(0.);
        ${carry}
        float jac; vec4 site;
        vec3 w = (instanceMatrix * vec4(position, 1.)).xyz;
        float d = distance(w, cameraPosition);
        // Patches higher up lie on a lake.
        float lake = instanceMatrix[3][1];
        vWorld = lake > .5 ? vec3(w.x, lake, w.z) : onSea(w.xz, max(1., d * .05), jac, site);
        // Lifted a little towards the eye, so the coarser mesh of the sea never covers it.
        vec3 at = vWorld + normalize(cameraPosition - vWorld) * min(.12 + d * .012, d * .5);
        gl_Position = projectionMatrix * (viewMatrix * vec4(at, 1.));
      }`,
    fragmentShader: /* glsl */ `
      ${ATMOSPHERE_GLSL}
      varying vec2 vUv; varying vec3 vWorld; varying vec4 vMark;
      void main() {
        vec3 c = vec3(.8, .84, .86) * (uSkyLight * .8 + uSunColor * cloudShadow(vWorld) * .3);
        float a = 0.;
        ${body}
        if (a < .004) discard;
        gl_FragColor = vec4(aerial(filmic(c), vWorld), min(a, 1.));
        #include <colorspace_fragment>
      }`,
  });
}
/** Flat patch of `n` x `m` cells, 1 m wide, from z = 0 back to 1. */
export function patch(n: number, m: number, centred = false): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, n, m).rotateX(-Math.PI / 2).translate(0, 0, centred ? 0 : 0.5);
  const uv = g.attributes.uv as THREE.BufferAttribute, p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) + 0.5, p.getZ(i) + (centred ? 0.5 : 0));
  return g;
}
