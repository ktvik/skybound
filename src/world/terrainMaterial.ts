import * as THREE from 'three';
import { loadTextureArray } from '@/core/assets';
import type { Palette } from '@/landscapes';
import { FEATURE_EXTENT } from './features/surveyGrid';
import { FIELDS_GLSL } from './features/fields';
import { SURF_CLOCK_GLSL, surfUniforms } from './shaders/surf';
import { ATMOSPHERE_GLSL, WORLD_OUTPUT_GLSL, atmosphereUniforms } from './shaders/atmosphere';

/** Texture layers. Order matches tools/build_textures.py and the shader constants. */
const LAYERS = ['grass', 'forest', 'rock', 'cliff', 'snow', 'sand', 'soil'];
const urls = import.meta.glob<string>('@/assets/terrain/*.jpg', { eager: true, query: '?url', import: 'default' });
const url = (name: string): string => Object.entries(urls).find(([p]) => p.endsWith(`/${name}.jpg`))![1];

const VERTEX = /* glsl */ `
attribute vec4 aCover;  // forest, farm, sand, snowline / 4000
attribute vec2 aRegion; // weights of horizon A and B
varying vec3 vWorld, vNormal2;
varying vec4 vCover;
varying vec2 vRegion;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vWorld = w.xyz;
  vNormal2 = normal;
  vCover = aCover;
  vRegion = aRegion;
  gl_Position = projectionMatrix * (viewMatrix * w);
}`;

const FRAGMENT = /* glsl */ `
precision highp sampler2DArray;
${ATMOSPHERE_GLSL}
uniform sampler2DArray tDetail, tBump;
uniform vec3 uPalette[15]; // near, horizon A, horizon B x grass, forest, rock, sand, soil
uniform vec4 uTarget;      // x, z, radius, visible
uniform vec4 uStrip;       // centre x, centre z, half width, half length
uniform vec4 uBlob;        // craft shadow: x, z, radius, strength
uniform float uTreeRange;
uniform float uHeath;      // height where grass gives way to heath and moor, m
uniform float uBare;       // height where stones take over, m
uniform vec2 uCoast;       // how high the sea keeps the shore bare, m; how readily knolls show rock
uniform float uArable;     // 0 where fields are only grass
uniform sampler2D tLines; // see features/mask.ts
uniform vec2 uLinesAt; // middle of the area it covers
varying vec3 vWorld, vNormal2;
varying vec4 vCover;
varying vec2 vRegion;

${SURF_CLOCK_GLSL}
vec3 tint(int i) {
  return uPalette[i] * (1. - vRegion.x - vRegion.y) + uPalette[i + 5] * vRegion.x + uPalette[i + 10] * vRegion.y;
}
${FIELDS_GLSL}

// Samples a layer at two scales; the coarse copy hides tiling from altitude.
vec3 detail(int layer, vec2 uv, vec2 dx, vec2 dy, float far) {
  vec3 a = textureGrad(tDetail, vec3(uv, layer), dx, dy).rgb;
  vec2 u2 = TURN * uv * .137;
  vec3 b = textureGrad(tDetail, vec3(u2, layer), TURN * dx * .137, TURN * dy * .137).rgb;
  vec2 u3 = TURN * u2 * .11;
  vec3 c = textureGrad(tDetail, vec3(u3, layer), dx * .015, dy * .015).rgb;
  vec3 near = a * (b * 2.6 + .5);
  return mix(near, b * (c * 3.2 + .45), far) * 5.4;
}

// Crops on one plot, with tractor lines, tracks and hedges. ridge is the furrow profile.
vec3 fields(Plot o, vec3 grass, vec3 soil, float px, out float ridge) {
  float k = o.k * mix(.28, 1., uArable), k2 = o.tone;
  vec3 col = k < .28 ? grass * vec3(.92, 1.08, .8) : k < .46 ? vec3(.42, .33, .13) : k < .60 ? vec3(.15, .2, .07)
           : k < .74 ? soil * 1.15 : k < .86 ? vec3(.27, .27, .12) : k < .92 ? vec3(.5, .42, .08) : grass * vec3(.75, .85, .7);
  col *= .82 + .36 * k2;
  // Lines fade out before they can alias.
  float crop = step(.28, k) * step(k, .92);
  ridge = cos(o.row * 8.4) * smoothstep(.34, .06, px) * crop;
  float swath = sin(o.row * 2.1) * smoothstep(1.4, .3, px) * .1 + smoothstep(.93, 1., cos(o.row * .3)) * -.2 * smoothstep(5., 1.5, px);
  col *= 1. + swath * crop + ridge * .16;
  return mix(col, k2 > .35 ? tint(1) * .55 : vec3(.3, .27, .2), smoothstep(3.4 + px, 2.2, o.edge) * smoothstep(60., 6., px) * uArable);
}

void main() {
  vec3 N = normalize(vNormal2);
  float dist = distance(vWorld, cameraPosition);
  float steep = 1. - N.y;
  vec2 uv = vWorld.xz / 5.;
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  float px = max(length(dx), length(dy)) * 5.;
  float far = smoothstep(40., 420., dist);

  float macro = vnoise(vWorld.xz / 310.) * .6 + vnoise(vWorld.xz / 97.) * .4;
  float macro2 = vnoise(vWorld.xz / 1350. + 20.);
  float n = textureGrad(tDetail, vec3(uv * .053, 2), dx * .053, dy * .053).g * 2.2 - .5;

  float forest = vCover.x, farm = vCover.y;
  vec2 muv = (vWorld.xz - uLinesAt) / (2. * ${FEATURE_EXTENT}.) + .5;
  bool mapped = all(greaterThan(muv, vec2(.001))) && all(lessThan(muv, vec2(.999)));
  vec4 plan = texture2D(tLines, muv);
  vec3 lines = mapped ? (plan.rgb - .5) * 64. : vec3(32.);
  vec3 toEye = normalize(cameraPosition - vWorld);
  float beach = smoothstep(uCoast.x, uCoast.x * .39, vWorld.y + (macro - .5) * uCoast.x * .65);
  // Bare rock worn smooth by the sea wherever the landscape has not laid out a beach.
  float slab = beach * smoothstep(.5, .2, vCover.z) * smoothstep(.5, 0., farm);
  float sand = max(vCover.z, beach * smoothstep(.45, .2, steep)) * (1. - slab);
  float rock = smoothstep(.2, .34, steep + (n - .5) * .16);
  // Block fields: frost has broken the high ground into stones.
  rock = max(rock, smoothstep(uBare - 180., uBare + 220., vWorld.y + (macro - .5) * 340. + (n - .5) * 420. - 500. * (1. - macro2) * .3) * .92);
  // Knolls scraped bare by the ice: rock looks out wherever open ground tilts.
  rock = max(rock, uCoast.y * smoothstep(.035, .13, steep + (n - .5) * .09 + (macro - .5) * .07) * smoothstep(.18, .04, farm) * smoothstep(.6, .25, forest));
  // Close to the open sea spray and wind keep more of it bare, and flat ground has its patches too.
  rock = max(rock, uCoast.y * smoothstep(.66, .84, vnoise(vWorld.xz / 46.) * .62 + vnoise(vWorld.xz / 13.) * .3 + n * .12 + .16 * smoothstep(22., 3., vWorld.y)) * smoothstep(.15, .03, farm) * smoothstep(.5, .2, forest));
  float cliff = smoothstep(.4, .62, steep + (n - .5) * .1);
  float snowline = min(vCover.w * 4000., uWeather.y);
  // Snow lies thinly on woods: the crowns let the dark through.
  float woods = smoothstep(.25, .75, forest) * smoothstep(uTreeRange * .72, uTreeRange, dist);
  float snow = (1. - .62 * woods) * smoothstep(-70., 90., vWorld.y - snowline + (n - .5) * 260. + (macro - .5) * 160.)
             * smoothstep(.62, .36, steep + (n - .5) * .2);

  vec3 grassT = tint(0) * uGreen * mix(vec3(.80, .86, .72), vec3(1.22, 1.12, .98), macro) * mix(vec3(.88, .97, .86), vec3(1.13, 1.03, .92), macro2);
  float heath = smoothstep(uHeath * .45, uHeath * 1.15, vWorld.y + (macro - .5) * 260.) * smoothstep(.5, .1, farm);
  // Unfarmed ground on such a coast is heather, moor grass and juniper rather than meadow.
  heath = max(heath, uCoast.y * (.55 + .45 * smoothstep(.35, .7, vnoise(vWorld.xz / 24.) * .6 + macro * .4)) * smoothstep(.24, .06, farm));
  grassT *= mix(vec3(1.), mix(vec3(.8, .62, .62), vec3(.62, .55, .6), macro2), heath);
  vec3 col = grassT * detail(0, uv, dx, dy, far);
  float ridge = 0., furrow = 0.;
  vec2 ridgeDir = vec2(0.);

  float worked = 0.;
  if (farm > .02) {
    Plot plot = plotAt(vWorld.xz);
    // The map leaves out hills, woods and the scraps cut off by rivers and roads.
    float ok = mapped ? smoothstep(.44, .56, plan.a) * smoothstep(.05, .15, farm) : smoothstep(.35, .55, farm);
    worked = ok * smoothstep(.09, .05, steep);
    vec3 f = fields(plot, grassT, tint(4), px, ridge) * mix(detail(6, uv, dx, dy, far), vec3(1.), .35);
    ridge *= worked;
    // Slope of the furrow profile, for lighting.
    furrow = -sin(plot.row * 8.4) * smoothstep(.34, .06, px) * worked * (uArable < .5 ? 0. : plot.k > .60 && plot.k < .74 ? 1.1 : plot.k > .28 && plot.k < .92 ? .55 : 0.);
    ridgeDir = plot.across;
    col = mix(col, f, worked);
  }
  if (forest > .02) {
    // Beyond the real trees, a canopy pattern carries the forest to the horizon.
    float canopy = vnoise(vWorld.xz / 7.) * .55 + vnoise(vWorld.xz / 17.) * .45;
    canopy = mix(canopy, .5, smoothstep(3., 16., px));
    float beyond = smoothstep(uTreeRange * .72, uTreeRange, dist);
    vec3 f = tint(1) * mix(uGreen, vec3(1.), .45) * detail(1, uv, dx, dy, far) * mix(.72, .5 + .62 * canopy, beyond);
    col = mix(col, f, smoothstep(.12, .45, forest + (macro - .5) * .3));
  }
  if (sand > .02) {
    vec3 s = tint(3) * detail(5, uv, dx, dy, far) * mix(.55, 1., smoothstep(.3, 1.7, vWorld.y));
    col = mix(col, s, sand);
  }
  if (slab > .02) {
    vec3 r = detail(2, uv * .45, dx * .45, dy * .45, far) * mix(tint(2), vec3(.33, .29, .27), .6) * .6;
    float seam = vnoise(vec2(dot(vWorld.xz, vec2(.8, .6)) / 2.3, dot(vWorld.xz, vec2(-.6, .8)) / 19.));
    r = mix(vec3(dot(r, vec3(.33))), r, .7) * (.85 + .3 * macro + .3 * smoothstep(.35, .7, seam) * smoothstep(3., .4, px));
    // Dark, wet and overgrown where the waves reach.
    r *= mix(vec3(.3, .29, .24), vec3(1.), smoothstep(.25, 1.7, vWorld.y + (n - .5) * .7));
    col = mix(col, r, slab);
  }
  if (rock > .02) {
    vec3 r = detail(2, uv * .8, dx * .8, dy * .8, far) * (1. - .3 * uCoast.y);
    if (cliff > .02) {
      // Project from the sides on steep faces so rock does not stretch.
      vec2 cu = (abs(N.x) > abs(N.z) ? vWorld.zy : vWorld.xy) / 14.;
      vec2 cx = dFdx(cu), cy = dFdy(cu);
      r = mix(r, detail(3, cu, cx, cy, far * .8), cliff);
    }
    // Sediment bands, strongest on bare walls.
    float strata = vnoise(vec2(vWorld.y / 16. + macro * 3., macro2 * 5.)) * .6 + vnoise(vec2(vWorld.y / 3.7 + macro * 5., macro2 * 9.)) * .4;
    col = mix(col, tint(2) * r * mix(.78 + .4 * strata, .55 + .85 * strata, cliff) * (.8 + .4 * macro), rock);
  }
  if (snow > .02) {
    vec3 s = vec3(.86, .89, .94) * mix(detail(4, uv * .6, dx * .6, dy * .6, far), vec3(1.), .55);
    col = mix(col, s, snow);
  }

  // Damp banks, and dirt thrown up beside roads.
  col = mix(col, tint(3) * .55 * detail(5, uv, dx, dy, far), smoothstep(3.4, .6, lines.x + (n - .5) * 2.) * .75);
  col = mix(col, tint(4) * .9 * detail(6, uv, dx, dy, far), smoothstep(2.4, .4, min(lines.y, lines.z) + (n - .5) * 1.5) * .8);

  // Mown grass runway with white edge markers.
  vec2 q = abs(vWorld.xz - uStrip.xy);
  if (uStrip.z > 0. && q.x < uStrip.z + 6. && q.y < uStrip.w + 6.) {
    float inside = smoothstep(.6, -.6, max(q.x - uStrip.z, q.y - uStrip.w));
    float mow = step(.5, fract((vWorld.x - uStrip.x) / 9.));
    col = mix(col, tint(0) * vec3(.92, 1.08, .85) * (.86 + .16 * mow) * detail(0, uv, dx, dy, far), inside * .9 * (1. - .7 * snow));
    float mark = step(abs(q.x - uStrip.z), .45) * step(.72, fract(vWorld.z / 32.)) * step(q.y, uStrip.w);
    col = mix(col, vec3(.85), mark);
  }
  // Landing target: concentric rings.
  float td = distance(vWorld.xz, uTarget.xy);
  if (uTarget.w > 0. && td < uTarget.z + 2.) {
    float aa = max(px, .05);
    float r1 = smoothstep(aa, -aa, abs(td - uTarget.z) - 1.1);
    float r2 = smoothstep(aa, -aa, abs(td - uTarget.z * .55) - .9);
    float r3 = smoothstep(aa, -aa, td - uTarget.z * .16);
    col = mix(col, vec3(.8), max(r1, r2) * .9);
    col = mix(col, vec3(.85, .2, .03), r3 * .95);
  }

  // Detail normals only matter close up.
  if (dist < 900.) {
    int layer = snow > .5 ? 4 : cliff > .5 ? 3 : rock > .5 ? 2 : sand > .5 ? 5 : forest > .5 ? 1 : worked > .5 ? 6 : 0;
    float fade = smoothstep(900., 60., dist);
    // Strong relief in the last few metres, where flat ground would look painted.
    float close = smoothstep(70., 6., dist);
    vec3 fineTex = textureGrad(tDetail, vec3(uv * 4.3, layer), dx * 4.3, dy * 4.3).rgb;
    col *= mix(1., .45 + fineTex.g * 3.1, close * .8);
    if (ridge != 0.) N = normalize(N - vec3(ridgeDir.x, 0., ridgeDir.y) * furrow * smoothstep(140., 20., dist));
    if (layer == 3) {
      bool sideX = abs(N.x) > abs(N.z);
      vec3 b = texture(tBump, vec3((sideX ? vWorld.zy : vWorld.xy) / 14., 3)).xyz * 2. - 1.;
      N = normalize(N + (sideX ? vec3(0., b.y, b.x) : vec3(b.x, b.y, 0.)) * .7 * fade);
    } else {
      vec3 b = textureGrad(tBump, vec3(uv, layer), dx, dy).xyz * 2. - 1.;
      N = normalize(N + vec3(b.x, 0., -b.y) * mix(.75, 1.5, close) * fade);
    }
  }

  float shade = cloudShadow(vWorld);
  float bd = distance(vWorld.xz, uBlob.xy) / uBlob.z;
  shade *= 1. - uBlob.w * smoothstep(1., .25, bd);
  vec3 light = irradiance(N, shade);
  // Roads and water painted from the map where the real meshes get too fine to see.
  float far2 = smoothstep(280., 700., dist);
  float road = smoothstep(px * .6 + .3, -.3 - px * .1, lines.y) * max(far2, 1. - uArable);
  float rail = smoothstep(px * .6 + .3, -.3 - px * .1, lines.z) * far2;
  col = mix(col, vec3(.15, .148, .145), road * .9);
  col = mix(col, vec3(.17, .155, .14), rail * .9);
  // Rain darkens the ground and leaves a film of water that mirrors the sky at low angles.
  float damp = uWeather.x * (1. - snow);
  col *= 1. - .38 * damp;
  gl_FragColor = vec4(col * light, 1.);
  gl_FragColor.rgb += uHorizon * damp * (.05 + .3 * max(road, worked * .35)) * pow(1. - max(dot(toEye, N), 0.), 4.);
  float wet = smoothstep(px * .6 + .4, -.4, lines.x) * far2;
  if (wet > 0.) {
    float f = .03 + .97 * pow(1. - max(toEye.y, 0.), 5.);
    vec3 mirror = mix(uSkyLight * .55, uHorizon, pow(1. - max(toEye.y, 0.), 2.));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(vec3(.03, .05, .04) * light, mirror, f), wet);
  }
  // The wave that broke offshore runs up the land as a thin sheet with foam in front, then drains back.
  vec4 shoreInfo;
  if (vWorld.y < 3.2 && dist < 6000. && shoreAt(vWorld.xz, shoreInfo)) {
    vec2 p = vWorld.xz;
    // It starts as the foam gets here, a little ahead of the crest.
    float clock = surfClock(p) + .18, id = floor(clock), arrive = clock - id;
    float push = uSea * mix(.3, 1., shoreInfo.b) * (.35 + .9 * surfAlong(p)) * mix(.45, 1., surfPiece(p, id));
    float lace = foamLace(p + uSwell * arrive * 3., px);
    // Quick up, slow down. Steep rock is climbed higher than sand.
    float swash = smoothstep(0., .2, arrive) * (1. - smoothstep(.24, .95, arrive));
    float top = .12 + push * mix(.75, 1.5, smoothstep(.12, .5, steep)) * swash + (lace - .5) * .3;
    float below = top - vWorld.y;
    float highest = .2 + uSea * mix(.75, 1.5, smoothstep(.12, .5, steep));
    // Everything the last waves reached stays dark and wet.
    gl_FragColor.rgb *= mix(1., .58, smoothstep(.25, -.15, vWorld.y - highest * .85 + (n - .5) * .4));
    float sheet = smoothstep(-.02, .06, below);
    vec3 film = mix(gl_FragColor.rgb * vec3(.6, .72, .75), uSkyLight * .5, .12 + .5 * pow(1. - max(toEye.y, 0.), 3.));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, film, sheet * .85);
    // Foam rides on the front edge and is left behind in patches as the water runs out.
    float front = smoothstep(-.04, .03, below) * smoothstep(.34 + .3 * push, .02, below);
    float rising = 1. - smoothstep(.2, .55, arrive);
    float foam = max(front * (.35 + .65 * rising) * smoothstep(.75, .35, lace - .35 * smoothstep(.25, .0, below)), sheet * smoothstep(.62, .4, lace + .35 * arrive) * .8);
    foam *= smoothstep(.02, .12, swash + .06);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(.78, .82, .84) * (uSunColor * .3 * shade + uSkyLight * .75), clamp(foam, 0., 1.) * .9 * smoothstep(6000., 2500., dist));
  }
  ${WORLD_OUTPUT_GLSL}
}`;

export type TerrainMaterial = THREE.ShaderMaterial & {
  uniforms: {
    uTarget: { value: THREE.Vector4 };
    uStrip: { value: THREE.Vector4 };
    uBlob: { value: THREE.Vector4 };
    uTreeRange: { value: number };
    uArable: { value: number };
    uHeath: { value: number };
    uBare: { value: number };
    uCoast: { value: THREE.Vector2 };
    tLines: { value: THREE.Texture | null };
    uLinesAt: { value: THREE.Vector2 };
    uPalette: { value: THREE.Color[] };
  };
};

export async function createTerrainMaterial(anisotropy: number): Promise<TerrainMaterial> {
  const [detail, bump] = await Promise.all([
    loadTextureArray(LAYERS.map((l) => url(`${l}_d`)), 512, true, anisotropy),
    loadTextureArray(LAYERS.map((l) => url(`${l}_n`)), 512, false, 2),
  ]);
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      ...atmosphereUniforms,
      ...surfUniforms,
      tDetail: { value: detail },
      tBump: { value: bump },
      uPalette: { value: Array.from({ length: 15 }, () => new THREE.Color()) },
      uTarget: { value: new THREE.Vector4(0, 0, 40, 0) },
      uStrip: { value: new THREE.Vector4(0, 0, 0, 0) },
      uBlob: { value: new THREE.Vector4(0, 0, 1, 0) },
      uTreeRange: { value: 1500 },
      uArable: { value: 1 },
      uHeath: { value: 1e5 },
      uBare: { value: 1e5 },
      uCoast: { value: new THREE.Vector2(4.6, 0) },
      tLines: { value: null },
      uLinesAt: { value: new THREE.Vector2() },
    },
  }) as TerrainMaterial;
}

export function setPalettes(material: TerrainMaterial, palettes: readonly [Palette, Palette, Palette]): void {
  palettes.forEach((p, i) => {
    const target = material.uniforms.uPalette.value;
    [p.grass, p.forest, p.rock, p.sand, p.soil].forEach((hex, j) => target[i * 5 + j]!.setHex(hex));
  });
}
