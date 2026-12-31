import * as THREE from 'three';
import { ATMOSPHERE_GLSL, WORLD_OUTPUT_GLSL, atmosphereUniforms } from '@/world/shaders/atmosphere';

/** Vertex-coloured, instanced-capable material for buildings and other world props. */
export const worldMaterial = new THREE.ShaderMaterial({
  vertexColors: true,
  uniforms: { ...atmosphereUniforms },
  vertexShader: /* glsl */ `
    varying vec3 vWorld, vN, vCol, vLocal;
    void main() {
      vec4 p = vec4(position, 1.);
      vec3 n = normal;
      vLocal = position;
      #ifdef USE_INSTANCING
        p = instanceMatrix * p;
        n = mat3(instanceMatrix) * n;
      #endif
      vCol = color;
      #ifdef USE_INSTANCING_COLOR
        // White vertices take the instance colour; painted details keep their own.
        vCol = mix(color, instanceColor, step(.99, min(color.r, min(color.g, color.b))));
      #endif
      vec4 w = modelMatrix * p;
      vWorld = w.xyz;
      vN = mat3(modelMatrix) * n;
      gl_Position = projectionMatrix * (viewMatrix * w);
    }`,
  fragmentShader: /* glsl */ `
    ${ATMOSPHERE_GLSL}
    varying vec3 vWorld, vN, vCol, vLocal;
    void main() {
      vec3 n = normalize(vN) * (gl_FrontFacing ? 1. : -1.);
      float grime = .86 + .22 * vnoise(vLocal.xy * 3. + vLocal.z * 2.3);
      float ground = smoothstep(-.3, 2.2, vLocal.y) * .3 + .7;
      vec3 paint = mix(vCol * grime * ground * (1. - .25 * uWeather.x), vec3(.8, .84, .9), snowCover(vWorld, n.y));
      gl_FragColor = vec4(paint * irradiance(n, cloudShadow(vWorld)), 1.);
      ${WORLD_OUTPUT_GLSL}
    }`,
});

/** Paints a geometry with one colour. White means "use the instance colour". */
export function paint<T extends THREE.BufferGeometry>(g: T, hex: number): T {
  const c = new THREE.Color(hex);
  const n = g.attributes.position!.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
}
