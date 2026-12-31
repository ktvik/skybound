import * as THREE from 'three';
import { pilotAsset } from './pilotAsset';

/** Air moving past the pilot; shared by everything that flaps. */
export interface WindUniforms {
  /** Direction the air moves in the pilot's own frame, unit length. */
  uAirflow: { value: THREE.Vector3 };
  /** 0 still air, 1 full free-fall speed. */
  uFlutter: { value: number };
  /** Accumulated phase, so the rate can follow the speed without jumps. */
  uFlap: { value: number };
}
export const windUniforms = (): WindUniforms => ({ uAirflow: { value: new THREE.Vector3(0, 0, 1) }, uFlutter: { value: 0 }, uFlap: { value: 0 } });

const VERTEX = /* glsl */ `
attribute float loose;
uniform vec3 uAirflow;
uniform float uFlutter, uFlap;
varying vec3 vRest;
varying float vSlack;
/** Travelling ripples: height in w, gradient in xyz. */
vec4 ripple(vec3 p, vec3 k, float rate, float amp) {
  float a = dot(p, k) - uFlap * rate;
  return amp * vec4(k * cos(a), sin(a));
}`;

// Cloth on the side facing the air is pressed flat, on the lee side it lifts and flaps.
const NORMAL = /* glsl */ `
#include <beginnormal_vertex>
vec3 flapPosition = vec3(0.0);
#ifdef USE_SKINNING
{
  vec3 posed = mat3(getBoneMatrix(skinIndex.x)) * normal;
  float lee = smoothstep(-0.75, 0.55, dot(posed, uAirflow));
  float slack = loose * (0.18 + 0.82 * lee);
  vec4 r = ripple(position, vec3(9.0, -34.0, 13.0), 1.0, 0.0062)
         + ripple(position, vec3(-31.0, -47.0, 22.0), 1.63, 0.0034)
         + ripple(position, vec3(38.0, -21.0, -44.0), 2.27, 0.0026);
  float gust = 0.72 + 0.28 * sin(uFlap * 0.13 + position.y * 5.0 + position.x * 7.0);
  float h = slack * uFlutter * gust;
  r *= h;
  flapPosition = normal * (r.w + h * 0.011 * lee - loose * uFlutter * 0.004 * (1.0 - lee));
  objectNormal = normalize(normal - (r.xyz - normal * dot(normal, r.xyz)));
  vRest = position;
  vSlack = h;
}
#endif`;

const FRAGMENT = /* glsl */ `
uniform vec3 uAccent, uWebbing;
uniform sampler2D uPaint;
uniform float uFlap;
varying vec3 vRest;
varying float vSlack;`;

/** Flight suit: two coloured fabrics, webbing, baked folds and cloth that flaps in the wind. */
export function suitMaterial(suit: number, accent: number, wind: WindUniforms): THREE.MeshStandardMaterial {
  const { normal, paint } = pilotAsset();
  const m = new THREE.MeshStandardMaterial({ color: suit, roughness: 0.78, normalMap: normal });
  m.normalScale.setScalar(1.25);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, wind, { uPaint: { value: paint }, uAccent: { value: new THREE.Color(accent) }, uWebbing: { value: new THREE.Color(0x14161a) } });
    s.vertexShader = s.vertexShader
      .replace('#include <skinning_pars_vertex>', `#include <skinning_pars_vertex>\n${VERTEX}`)
      .replace('#include <beginnormal_vertex>', NORMAL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += flapPosition;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT}`)
      .replace('#include <map_fragment>', /* glsl */ `
        vec3 paint = texture2D(uPaint, vNormalMapUv).rgb;
        diffuseColor.rgb = mix(diffuseColor.rgb, uAccent, smoothstep(0.35, 0.65, paint.r));
        float webbing = smoothstep(0.4, 0.6, paint.g);
        diffuseColor.rgb = mix(diffuseColor.rgb, uWebbing, webbing);
        float occlusion = mix(0.35, 1.0, paint.b);
        diffuseColor.rgb *= occlusion;`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        {
          // Small fast wrinkles, too fine for the mesh.
          // Analytic slope; differencing the height itself would show the 2x2 pixel blocks.
          vec3 k1 = vec3(60.0, -95.0, 40.0), k2 = vec3(-120.0, -70.0, 90.0), k3 = vec3(17.0, 21.0, 0.0);
          float bend = dot(vRest, k3);
          vec3 slope = cos(dot(vRest, k1) - uFlap * 2.6 + 2.0 * sin(bend)) * (k1 + 2.0 * cos(bend) * k3)
                     + 0.6 * cos(dot(vRest, k2) - uFlap * 3.7) * k2;
          slope *= vSlack * 0.0021;
          vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
          vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
          float det = dot(dx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dot(slope, dFdx(vRest)) * r1 + dot(slope, dFdy(vRest)) * r2));
        }`);
  };
  return m;
}
