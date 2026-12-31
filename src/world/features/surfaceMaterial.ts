import * as THREE from 'three';
import { SURFACES_GLSL, surfaceUniforms } from '@/models/kit/surfaces';
import { ATMOSPHERE_GLSL, WORLD_OUTPUT_GLSL, atmosphereUniforms } from '../shaders/atmosphere';

/** Pulls a vertex slightly towards the eye, so thin layers win over coarse ground. */
export const LAYER_BIAS_GLSL = /* glsl */ `
vec3 liftToEye(vec3 w) { return w + (cameraPosition - w) * clamp(distance(w, cameraPosition) * .000012, .0004, .012); }`;

/** Asphalt, gravel tracks and ballasted railway, drawn from surface coordinates. */
export const surfaceMaterial = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  uniforms: { ...atmosphereUniforms, ...surfaceUniforms },
  vertexShader: /* glsl */ `
    ${LAYER_BIAS_GLSL}
    varying vec3 vWorld, vN;
    varying vec2 vS;
    void main() {
      vS = uv;
      vN = normal;
      vWorld = position;
      gl_Position = projectionMatrix * (viewMatrix * vec4(liftToEye(position), 1.));
    }`,
  fragmentShader: /* glsl */ `
    ${ATMOSPHERE_GLSL}
    ${SURFACES_GLSL}
    varying vec3 vWorld, vN;
    varying vec2 vS;
    void main() {
      float kind = floor((vS.x + 20.) / 40.), plain = step(2.5, kind);
      kind = mod(kind, 3.);
      float x = vS.x - (kind + plain * 3.) * 40., a = abs(x), s = vS.y;
      float px = max(fwidth(vS.x), fwidth(vS.y)) * .7;
      float grit = vnoise(vWorld.xz * 9.) * .5 + vnoise(vWorld.xz * 31.) * .5;
      grit = mix(grit, .5, smoothstep(.05, .6, px));
      float wear = vnoise(vWorld.xz / 9.);
      vec3 col;
      if (kind < .5) {
        vec3 tar = texture(tWall, vec3(vWorld.xz / 2.6, 8.)).rgb * 2.;
        col = vec3(.088, .089, .093) * mix(tar, vec3(1.), smoothstep(.02, .4, px)) * (.86 + .1 * grit + .22 * wear);
        // Polished wheel tracks, white edges, yellow centre dashes.
        col *= 1. + .16 * smoothstep(.45, .1, abs(a - 1.55));
        float line = smoothstep(.07 + px, .05, abs(a - 2.85)) * .85 * (1. - plain);
        float dash = smoothstep(.07 + px, .05, a) * step(fract(s / 9.), .42) * smoothstep(1.2, .3, px) * (1. - plain);
        col = mix(col, vec3(.72), line * smoothstep(1.2, .2, px));
        col = mix(col, vec3(.74, .5, .06), dash);
        col = mix(col, vec3(.2, .19, .15), smoothstep(2.95, 3.2, a + grit * .15) * .8 * (1. - plain));
      } else if (kind < 1.5) {
        col = vec3(.27, .235, .185) * (.65 + .6 * grit) * (.85 + .3 * wear);
        // Grass between the ruts.
        col = mix(col, vec3(.10, .125, .045) * (.7 + .6 * grit), smoothstep(.42, .2, a + (grit - .5) * .3) * .8 + smoothstep(1.5, 1.9, a + (grit - .5) * .5) * .8);
      } else {
        col = vec3(.2, .185, .17) * (.55 + .85 * grit);
        float tie = smoothstep(.17 + px, .12, abs(fract(s / .65) - .5) * .65) * step(a, 1.3) * smoothstep(.5, .12, px);
        col = mix(col, vec3(.26, .245, .225) * (.8 + .3 * wear), tie);
        float rail = smoothstep(.075 + px, .035, abs(a - .75));
        float shine = pow(max(dot(reflect(normalize(vWorld - cameraPosition), vec3(0., 1., 0.)), uSunDir), 0.), 24.);
        col = mix(col, vec3(.3, .29, .28) + shine * 1.5, rail * mix(1., .4, smoothstep(.1, 1., px)));
        col = mix(col, vec3(.11, .11, .06), smoothstep(2.1, 2.6, a + grit * .3) * .7);
      }
      vec3 n = normalize(vN * sign(vN.y) + vec3(grit - .5, 0., wear - .5) * .12);
      float snow = snowCover(vWorld, 1.) * (kind < .5 ? .25 + .5 * smoothstep(1.9, 2.8, a) : .75) * (.7 + .5 * grit);
      col = mix(col * (1. - .4 * uWeather.x), vec3(.74, .78, .84), clamp(snow, 0., 1.));
      gl_FragColor = vec4(col * irradiance(n, cloudShadow(vWorld)), 1.);
      // Wet asphalt shines towards the light.
      vec3 v = normalize(cameraPosition - vWorld);
      gl_FragColor.rgb += uHorizon * uWeather.x * (1. - snow) * (kind < .5 ? .75 : .2) * (.04 + pow(1. - max(v.y, 0.), 4.)) * (.6 + .6 * wear);
      ${WORLD_OUTPUT_GLSL}
    }`,
});
