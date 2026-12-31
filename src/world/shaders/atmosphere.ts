import * as THREE from 'three';
import { SUN_SHADOW_GLSL, sunShadowUniforms } from './sunShadow';

/**
 * Uniforms and GLSL shared by everything drawn in the world pass, so light,
 * haze and tone mapping always agree. Materials spread `atmosphereUniforms`.
 */
export const atmosphereUniforms = {
  ...sunShadowUniforms,
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.4, 0.7, -0.5).normalize() },
  uSunColor: { value: new THREE.Color(1, 1, 1) },
  uSkyLight: { value: new THREE.Color(0.5, 0.6, 0.8) },
  uGroundLight: { value: new THREE.Color(0.2, 0.18, 0.15) },
  uHorizon: { value: new THREE.Color(0.7, 0.8, 0.9) },
  uSunGlow: { value: new THREE.Color(1, 0.95, 0.85) },
  uHaze: { value: 1 / 26000 },
  /** x, z drift of cloud shadows, z = strength. */
  /** Share of the sun heaps take on average, for land beyond the maps. */
  uCloudShadow: { value: 0 },
  /** Heaps and storms: cloud top and floor in km. Pattern of the layer. See clouds/field.ts. */
  tCloudMap: { value: null as THREE.Texture | null },
  tCloudFar: { value: null as THREE.Texture | null },
  tCloudLayer: { value: null as THREE.Texture | null },
  /** What the heaps take of the sun, looked up along the ray to it. x: share, y: share times where the shade ends, km above the plane. */
  tCloudShade: { value: null as THREE.Texture | null },
  /** Centre of that map, height of its plane, 1 / half its side. */
  uShadeAt: { value: new THREE.Vector4(0, 0, 0, 1 / 24000) },
  /** How far a shadow moves sideways per metre down. */
  uShadeLean: { value: new THREE.Vector2() },
  /** Corner of the coarse map of heaps, 1 / its side. */
  uCloudFar: { value: new THREE.Vector4() },
  /** Base, tallest cloud, thickness of the layer, 1 when there are clouds in the maps. */
  uCloudLayer: { value: new THREE.Vector4(1500, 1, 300, 0) },
  /** Corner of the map of heaps, 1 / its side, cover of the layer 0..1.45. */
  uCloudAt: { value: new THREE.Vector4() },
  /** How far the layer has drifted, 1 / side of its pattern. */
  uCloudDrift: { value: new THREE.Vector4() },
  /** Rain from the layer in mm/h, height of the freezing level, lean of falling rain per metre x, z. */
  uRain: { value: new THREE.Vector4(0, 9000, 0, 0) },
  /** Rain cores of storms: x, z, radius, mm/h. */
  uStorm: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  /** Lightning: where, and how bright just now. */
  uFlash: { value: new THREE.Vector4() },
  /** Wetness of the ground, snow line in m, light of the flash on the land, autumn colour. */
  uWeather: { value: new THREE.Vector4(0, 9000, 0, 0) },
  /** Tint of living grass and leaves for the season. */
  uGreen: { value: new THREE.Color(1, 1, 1) },
};
export type AtmosphereUniforms = typeof atmosphereUniforms;

export const ATMOSPHERE_GLSL = /* glsl */ `
uniform float uTime, uHaze;
uniform vec3 uSunDir, uSunColor, uSkyLight, uGroundLight, uHorizon, uSunGlow;
uniform float uCloudShadow;
uniform highp sampler2D tCloudMap, tCloudFar, tCloudLayer, tCloudShade;
uniform vec4 uCloudFar, uShadeAt;
uniform vec2 uShadeLean;
uniform vec4 uCloudLayer, uCloudAt, uCloudDrift, uRain, uStorm[2], uFlash, uWeather;
uniform vec3 uGreen;
${SUN_SHADOW_GLSL}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * .1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
}
/** Thickness of the cloud layer over a spot, m. */
float layerTop(vec2 xz) {
  if (uCloudAt.w < .01) return 0.;
  float m = textureLod(tCloudLayer, (xz - uCloudDrift.xy) * uCloudDrift.z, 0.).r;
  return pow(clamp((m - 1. + uCloudAt.w) / .45, 0., 1.), .7) * (.55 + .45 * m) * uCloudLayer.z;
}
/** Heaps over a spot: height of the cloud and of the clear air under an anvil, m. Fine nearby, coarse to the horizon. */
vec2 heapsAt(vec2 xz) {
  vec2 uv = (xz - uCloudAt.xy) * uCloudAt.z, edge = abs(uv - .5);
  float fine = smoothstep(.48, .4, max(edge.x, edge.y));
  vec2 h = fine > 0. ? textureLod(tCloudMap, uv, 0.).rg : vec2(0.);
  return (fine < 1. ? mix(textureLod(tCloudFar, (xz - uCloudFar.xy) * uCloudFar.z, 0.).rg, h, fine) : h) * 1000.;
}
/** Direct sun left at a point: what clouds, mountains and buildings between it and the sun let through. */
float cloudShadow(vec3 p) {
  vec2 d = (p.xz + uShadeLean * (uShadeAt.z - p.y) - uShadeAt.xy) * uShadeAt.w;
  // The map is finest in the middle.
  vec2 t = textureLod(tCloudShade, .5 + 2. * d / (1. + 3. * abs(d)), 0.).rg;
  float ends = uShadeAt.z + 1000. * t.y / max(t.x, 1e-3), near = 1. - t.x * clamp((ends - p.y) / 110., 0., 1.);
  float sun = mix(1. - uCloudShadow, near, smoothstep(.98, .86, max(abs(d.x), abs(d.y))));
  float above = max(p.y - uCloudLayer.x, 0.);
  return sun * sunlit(p) * (1. - .93 * clamp((layerTop(p.xz + uShadeLean * max(uCloudLayer.x - p.y, 0.)) - above) / 110., 0., 1.));
}
/** Precipitation under a spot of cloud, mm/h. */
float rainAt(vec2 xz) {
  float r = uRain.x > .01 ? uRain.x * smoothstep(.25, .62, layerTop(xz) / uCloudLayer.z) : 0.;
  for (int i = 0; i < 2; i++) { vec2 d = (xz - uStorm[i].xy) / max(uStorm[i].z, 1.); r += uStorm[i].w * exp(-dot(d, d)); }
  return r;
}
/** Snow lying at a point, 0..1, for a surface facing up. */
float snowCover(vec3 p, float up) { return smoothstep(-60., 60., p.y - uWeather.y) * smoothstep(.35, .7, up); }
/** Light arriving at a surface with normal n. */
vec3 irradiance(vec3 n, float shadow) {
  float up = n.y * .5 + .5;
  // A deck does not only take the sun away, it spreads it over the whole sky.
  float spread = .15 * min(uCloudAt.w, 1.) * (1. - shadow);
  return uSunColor * (max(dot(n, uSunDir), 0.) * shadow + spread * up) + mix(uGroundLight, uSkyLight, up) + uWeather.z * vec3(.75, .85, 1.) * up;
}
vec3 filmic(vec3 x) {
  x *= .84;
  return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.);
}
vec3 skyGlow(vec3 v) {
  float s = max(dot(v, uSunDir), 0.);
  return mix(uHorizon, uSunGlow, .45 * pow(s, 6.) + .3 * pow(s, 40.));
}
/** Height-dependent haze: distant land turns blue, then dissolves into the horizon. */
vec3 aerial(vec3 col, vec3 world) {
  vec3 d = world - cameraPosition;
  float dist = length(d);
  float s = d.y / 2400.;
  float k = abs(s) < 1e-3 ? 1. : (1. - exp(-s)) / s;
  float od = uHaze * dist * exp(-max(cameraPosition.y, 0.) / 2400.) * k;
  vec3 ext = exp(-od * vec3(.72, 1., 1.38));
  return col * ext + skyGlow(d / dist) * (1. - ext);
}
`;

/** Ends a world fragment shader: tone map the lit colour, add haze, encode. */
export const WORLD_OUTPUT_GLSL = /* glsl */ `
  gl_FragColor.rgb = aerial(filmic(gl_FragColor.rgb), vWorld);
  #include <colorspace_fragment>
`;
