import * as THREE from 'three';
import { mulberry32 } from '@/core/random';
import { TAU } from '@/core/math';
import type { Sky } from './sky';
import { LAYER_BIAS_GLSL } from './features/surfaceMaterial';
import { ATMOSPHERE_GLSL, atmosphereUniforms } from './shaders/atmosphere';

/** Seamless normal map summed from waves that fit the tile a whole number of times. */
function waveNormals(size: number): THREE.DataTexture {
  const rng = mulberry32(7);
  const waves = Array.from({ length: 46 }, () => {
    const k = 2 + Math.floor(rng() * rng() * 22);
    const a = rng() * TAU;
    const kx = Math.round(Math.cos(a) * k);
    const ky = Math.round(Math.sin(a) * k);
    return { kx, ky, phase: rng() * TAU, amp: 1 / (3 + Math.hypot(kx, ky)) };
  });
  // Half floats: 8-bit slopes would show as contour lines on calm water.
  const data = new Uint16Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let dx = 0, dy = 0;
    for (const w of waves) {
      const c = Math.cos(((w.kx * x + w.ky * y) / size) * TAU + w.phase) * w.amp;
      dx += c * w.kx; dy += c * w.ky;
    }
    const i = (y * size + x) * 4;
    data[i] = THREE.DataUtils.toHalfFloat(0.5 + dx * 0.059);
    data[i + 1] = THREE.DataUtils.toHalfFloat(0.5 + dy * 0.059);
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.HalfFloatType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

let shared: THREE.ShaderMaterial | null = null;

/** Ponds and rivers. `aFlow` = across, along (nearness of the sea on ponds), rapids, type (2 = river, 0 = pond). The sea is in `sea/`. */
export function waterMaterial(): THREE.ShaderMaterial {
  shared ??= new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        ...atmosphereUniforms,
        tWaves: { value: waveNormals(256) },
        tSky: { value: null },
        uDeep: { value: new THREE.Color(0x0c3340) },
        uWind: { value: 1 },
      },
      vertexShader: /* glsl */ `
        ${LAYER_BIAS_GLSL}
        attribute vec4 aFlow;
        varying vec3 vWorld;
        varying vec4 vFlow;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.);
          vWorld = w.xyz;
          vFlow = aFlow;
          w.xyz = liftToEye(w.xyz);
          gl_Position = projectionMatrix * (viewMatrix * w);
        }`,
      fragmentShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        uniform sampler2D tWaves, tSky;
        uniform float uWind;
        uniform vec3 uDeep;
        varying vec3 vWorld;
        varying vec4 vFlow;
        void main() {
          vec2 p = vWorld.xz;
          bool river = vFlow.w > 1.5;
          float dist = distance(vWorld, cameraPosition);
          // Brooks are too narrow to be seen from afar.
          if (vFlow.w > 2.2 && dist > 1800.) discard;
          vec2 q = river ? vec2(vFlow.x, vFlow.y - uTime * (1.3 + vFlow.z * 3.)) * 2.2 : p;
          vec2 a = texture2D(tWaves, q / 31. + (river ? vec2(0.) : uTime * vec2(.021, .034))).xy - .5;
          vec2 b = texture2D(tWaves, p.yx / 113. - uTime * vec2(.012, .008)).xy - .5;
          vec2 c = texture2D(tWaves, p / 640. + uTime * vec2(.002, .003)).xy - .5;
          // Ripples smaller than a pixel would only shimmer.
          if (!river) { a *= smoothstep(700., 120., dist); b *= smoothstep(3600., 500., dist); }
          vec2 s = (a * .5 + b * .6 + c * .55) * (.35 + .55 * uWind);
          s *= river ? .55 + vFlow.z : .45;
          s *= mix(1., .4, smoothstep(800., 12000., dist));
          vec3 n = normalize(vec3(s.x, 1., s.y));
          vec3 v = normalize(vWorld - cameraPosition);
          vec3 r = reflect(v, n);
          r.y = abs(r.y);
          float el = asin(clamp(r.y, 0., 1.)) / 1.5707963;
          vec2 uv = vec2(atan(r.x, -r.z) / 6.2831853 + .5, clamp(el, .02, .99));
          vec3 sky = mix(skyGlow(r), textureLod(tSky, uv, 2.5).rgb, smoothstep(0., .12, el));
          // Under a closed layer the water mirrors grey cloud.
          sky = mix(sky, uHorizon * .85, smoothstep(.8, 1.35, uCloudAt.w) * smoothstep(uCloudLayer.x + 200., uCloudLayer.x, cameraPosition.y));
          float f = .02 + .98 * pow(1. - max(dot(-v, n), 0.), 5.);
          float shade = cloudShadow(vWorld);
          vec3 deep = mix(uDeep, vec3(.03, .05, .032), .7);
          vec3 body = deep * (uSunColor * .22 * shade + uSkyLight * .55) * (.85 + .3 * vnoise(p / 900.));
          vec3 col = mix(filmic(body), sky, clamp(f, 0., .92));
          float glint = pow(max(dot(r, uSunDir), 0.), mix(420., 90., smoothstep(100., 8000., dist)));
          col += uSunGlow * glint * .9 * shade * min(1., uSunColor.r * .5);
          if (river) {
            float froth = texture2D(tWaves, q / 9.).x * texture2D(tWaves, q.yx / 5.3).y * 2.4;
            col = mix(col, vec3(.8, .85, .87), smoothstep(.75, 1.15, froth + vFlow.z * .6) * clamp(vFlow.z * 1.6, 0., .85));
          }
          // At its mouth a river gives way to the sea.
          float mouth = river ? 0. : vFlow.y;
          gl_FragColor = vec4(aerial(col, vWorld), mouth > 0. ? 1. - smoothstep(.05, .9, mouth + (texture2D(tWaves, p / 97.).x - .5) * .5 * mouth) : 1.);
          #include <colorspace_fragment>
        }`,
  });
  return shared;
}

export function updateInlandWater(sky: Sky, windSpeed: number): void {
  const u = waterMaterial().uniforms;
  u.tSky!.value = sky.texture;
  u.uWind!.value = 0.4 + windSpeed * 0.12;
}
