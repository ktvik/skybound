import * as THREE from 'three';
import { SURFACES_GLSL, surfaceUniforms } from './surfaces';
import { ATMOSPHERE_GLSL, WORLD_OUTPUT_GLSL, atmosphereUniforms } from '@/world/shaders/atmosphere';

/** Paint, wood, steel, glass and stone for everything made with MeshBuilder. Works with and without instances. */
export const finishMaterial = new THREE.ShaderMaterial({
  side: THREE.DoubleSide, vertexColors: true, uniforms: { ...atmosphereUniforms, ...surfaceUniforms },
  vertexShader: /* glsl */ `
    attribute vec4 aMat; // roughness, metal, glow, pattern
    attribute float aTint;
    varying vec3 vWorld, vN, vCol;
    varying vec4 vMat;
    varying vec2 vPat;
    void main() {
      vec4 p = vec4(position, 1.);
      vec3 n = normal;
      vCol = color; vMat = aMat; vPat = uv;
      #ifdef USE_INSTANCING
        p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
      #endif
      #ifdef USE_INSTANCING_COLOR
        vCol *= mix(vec3(1.), instanceColor, aTint);
      #endif
      vec4 w = modelMatrix * p;
      vWorld = w.xyz;
      vN = mat3(modelMatrix) * n;
      gl_Position = projectionMatrix * (viewMatrix * w);
    }`,
  fragmentShader: /* glsl */ `
    ${ATMOSPHERE_GLSL}
    ${SURFACES_GLSL}
    varying vec3 vWorld, vN, vCol;
    varying vec4 vMat;
    varying vec2 vPat;
    float groove(float x, float w) { float a = fwidth(x); return smoothstep(.5 - w - a, .5 - w * .3, abs(fract(x) - .5)) * clamp(1.2 - a * 1.6, 0., 1.); }
    void main() {
      vec3 toEye = normalize(cameraPosition - vWorld), n = normalize(vN);
      if (dot(n, toEye) < 0.) n = -n;
      int pat = int(vMat.w + .5);
      vec2 q = vPat;
      float cut = 0., coarse = vnoise(q * 1.6), tone = .94 + (coarse - .5) * .14;
      if (pat == 1) { cut = groove(q.y / .17, .05); tone *= .93 + .14 * hash12(vec2(floor(q.y / .17), 3.)); }
      else if (pat == 2) { cut = groove(q.y / .055, .07) * 1.4; tone = .72 + .5 * vnoise(vec2(q.x * 3., q.y * 60.)); }
      else if (pat == 3) tone = .72 + .3 * coarse + .16 * vnoise(q * 9.);
      else if (pat == 4) { float f = fract(q.y); cut = smoothstep(.86, 1., f); tone *= mix(.8, 1.06, f); }
      else if (pat == 5) { cut = groove(q.x / .24, .1) * .7 + groove(q.y / .34, .07); tone *= .86 + .28 * vnoise(q * 5.); }
      else if (pat == 6) { cut = groove(q.x / .15, .05); tone = .66 + .5 * vnoise(vec2(floor(q.x / .15) * 1.7 + q.x * 6., q.y * 1.2)); }
      else if (pat == 8) tone = .55 + .45 * coarse + .3 * vnoise(q * 7.);
      vec3 col = vCol * tone * (1. - cut * .55);
      // Scanned boards, concrete and tiles on whatever is built ashore.
      int layer = pat == 1 ? 0 : pat == 3 ? 6 : pat == 5 ? 3 : pat == 6 ? 1 : -1;
      float grit = .8;
      if (layer >= 0) col = vCol * (.86 + .26 * coarse) * mix(surfaceAt(layer, q, vWorld, n, grit), vec3(1.), .15);
      bool porous = pat == 3 || pat == 5 || pat == 6 || pat == 8;
      col *= 1. - uWeather.x * (porous ? .38 : .08);
      if (porous) col = mix(col, vec3(.8, .84, .9), snowCover(vWorld, n.y));
      float shade = cloudShadow(vWorld), rough = clamp(vMat.x, .05, 1.), metal = vMat.y;
      vec3 lit = col * irradiance(n, shade) * (1. - .75 * metal);
      // Gloss: the sun, and the sky mirrored in paint, glass and steel.
      vec3 f0 = mix(vec3(.04), col, metal), h = normalize(toEye + uSunDir), r = reflect(-toEye, n);
      vec3 f = f0 + (1. - f0) * pow(1. - max(dot(n, toEye), 0.), 5.) * (1. - rough);
      float a = rough * rough + .002, nh = max(dot(n, h), 0.), d = nh * nh * (a * a - 1.) + 1.;
      vec3 sky = mix(uGroundLight * .8, mix(skyGlow(r), uSkyLight, smoothstep(0., .8, r.y)), smoothstep(-.25, .15, r.y));
      lit += f * (sky * (1. - .8 * rough) + uSunColor * shade * max(dot(n, uSunDir), 0.) * min(a * a / (3.14 * d * d) * .25, 8.));
      // Lanterns and windows come on as the light goes.
      float dark = smoothstep(.3, .04, dot(uSkyLight, vec3(.333)));
      lit += (vMat.z > 1.5 ? vCol : vec3(1., .62, .28)) * min(vMat.z, 3.) * dark * .55;
      gl_FragColor = vec4(lit, 1.);
      ${WORLD_OUTPUT_GLSL}
    }`,
});
