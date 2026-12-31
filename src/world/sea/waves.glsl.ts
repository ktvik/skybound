import { FEATURE_EXTENT } from '../features/surveyGrid';
import { surfUniforms } from '../shaders/surf';
import { SHORE_DEPTH, SHORE_REACH, SHORE_SLOPE } from '../shoreMap';
import { SEA_MAP } from './seaMap';
import { BEND_N, BEND_NEAR, BEND_SEAM } from './refraction';
import { bendUniforms } from './bendField';
import { FEELERS, SWELL_COUNT, WAVE_COUNT } from './components';
import { SURF } from './waveModel';

/** Everything a shader needs to know about the waves. */
export const seaUniforms = {
  ...surfUniforms, ...bendUniforms,
  uWaveA: { value: new Float32Array(WAVE_COUNT * 4) },
  uWaveB: { value: new Float32Array(WAVE_COUNT * 4) },
  uHs: { value: [0, 0] as [number, number] },
};

/** Twin of `WaveModel`: change one and the other must follow. Needs SURF_CLOCK_GLSL. */
export const WAVES_GLSL = /* glsl */ `
#define WAVES ${WAVE_COUNT}
#define SWELLS ${SWELL_COUNT}
#define FEELERS ${FEELERS}
uniform vec4 uWaveA[WAVES], uWaveB[WAVES];
uniform float uHs[2]; // wind sea, swell
uniform sampler2D tSea;

/** Bed, openness to swell, fetch, distance from land. */
vec4 seaSite(vec2 p) {
  vec4 t = textureLod(tSea, clamp((p - uChart) / ${SEA_MAP.extent}. + .5, .002, .998), 0.);
  vec4 s = vec4(-t.r * t.r * ${SEA_MAP.deepest}., t.g, t.b, 200.);
  vec2 uv = (p - uChart) / ${FEATURE_EXTENT * 2}. + .5;
  if (all(lessThan(abs(uv - .5), vec2(.499)))) {
    vec4 m = textureLod(tShore, uv, 0.);
    float near = (m.g - .5) * ${SHORE_DEPTH * 2}.;
    s.x = mix(s.x, near, clamp(m.g / .1, 0., 1.));
    // The distances are blurred; the last metres go by the depth, so that nought is where land and water really meet.
    s.w = near > 0. ? -near * 4. : m.r > .97 ? 200. : min(m.r * ${SHORE_REACH}., -near * ${SHORE_SLOPE}.);
  }
  return s;
}
/** Share of a sea that still stands at this depth; the rest has broken. */
float seaLimit(vec4 s, float depth) { return min(1., .6 * depth / max(.05, length(vec2(s.y * uHs[1], s.z * uHs[0])))); }
float shoaling(float x) { return x > 3.4 ? 1. : .707 * pow(max(x, .04), -.25) * (1. + .27 * x); }
/** Share of the wave of double the frequency; x is wave number times depth. */
float peaking(int i, float x, float steep) { return i < FEELERS && x < 5. ? min(.28, .25 * steep / max(.02, x * x * x)) : 0.; }
float waveWeight(int i, vec4 s, float depth, float limit) {
  float need = uWaveB[i].z, x = depth * uWaveA[i].z;
  return limit * (need < 0. ? s.y * shoaling(x) : smoothstep(need - .28, need + .16, s.z) * (i < FEELERS ? shoaling(x) : clamp(x * 1.1 + .06, 0., 1.)));
}
float breakerHeight(vec4 s) { return min(7., 1.35 * pow(max(s.y * uHs[1], 0.), .8) + s.z * s.z * uHs[0] * .75); }
// It flattens at the waterline; the sheet that runs up the beach belongs to the terrain.
float shoreWave(vec2 p, vec4 s) {
  if (s.w > ${SURF}.) return 0.;
  float c = .5 + .5 * sin(shorePhaseAt(p, s.w)), high = breakerHeight(s);
  return (c * c * c * 1.25 - .22) * high * (s.w > 0. ? (1. - smoothstep(16., min(${SURF}., 70. + high * 12.), s.w)) * mix(.25, 1., smoothstep(0., 5., s.w)) : .25 * exp(s.w));
}
uniform sampler2D tBend, tBendWas, tBendFar;
uniform vec3 uBend, uBendWas, uBendFar;
uniform vec2 uBendOn;
uniform vec4 uBendTurns[2];
/** Phases of the long waves, four in each half of the picture. */
void bendRead(sampler2D t, vec2 uv, out vec4 a, out vec4 b) {
  uv = clamp(uv, ${(0.5 / BEND_N).toFixed(6)}, ${(1 - 0.5 / BEND_N).toFixed(6)});
  a = textureLod(t, vec2(uv.x * .5, uv.y), 0.); b = textureLod(t, vec2(uv.x * .5 + .5, uv.y), 0.);
}
/** One fine map with the coarse one round it. */
void bendMap(sampler2D t, vec3 rect, vec4 turnA, vec4 turnB, vec2 p, out vec4 a, out vec4 b) {
  a = b = vec4(0.);
  vec2 q = p - rect.xy, m = min(q, 1. / rect.z - q);
  float k = clamp((min(m.x, m.y) - ${BEND_NEAR}.) / ${BEND_SEAM}., 0., 1.);
  if (k > 0.) { bendRead(t, q * rect.z, a, b); a = (a + turnA) * k; b = (b + turnB) * k; }
  if (k < 1.) { vec4 c, d; bendRead(tBendFar, (p - uBendFar.xy) * uBendFar.z, c, d); a += c * (1. - k); b += d * (1. - k); }
}
/** How far the phase of each long wave is from that in deep water. Twin of BendField. */
void bendAt(vec2 p, out vec4 a, out vec4 b) {
  a = b = vec4(0.);
  if (uBendOn.y <= 0.) return;
  bendMap(tBend, uBend, vec4(0.), vec4(0.), p, a, b);
  if (uBendOn.x >= 1.) return;
  vec4 c = vec4(0.), d = vec4(0.);
  if (uBendOn.y > .75) bendMap(tBendWas, uBendWas, uBendTurns[0], uBendTurns[1], p, c, d);
  a = mix(c, a, uBendOn.x); b = mix(d, b, uBendOn.x);
}
float bendOf(int i, vec4 a, vec4 b) { return i < 4 ? a[i] : i < FEELERS ? b[i - 4] : 0.; }
const float BEND_STEP = ${BEND_NEAR}.;
/** Phases used by the last onSea. */
vec4 bendA, bendB;
/** Where a point of the calm sea has moved to. \`cell\` is the spacing of the mesh there, m. */
vec3 onSea(vec2 p, float cell, out float jac, out vec4 site) {
  vec4 s = seaSite(p);
  float depth = max(0., -s.x), limit = seaLimit(s, depth);
  vec3 o = vec3(0.);
  jac = 0.;
  bendAt(p, bendA, bendB);
  for (int i = 0; i < WAVES; i++) {
    vec4 A = uWaveA[i], B = uWaveB[i];
    float keep = 1. - smoothstep(.7, 1.7, A.z * cell);
    if (keep <= 0.) continue;
    float am = B.x * waveWeight(i, s, depth, limit), th = A.z * dot(A.xy, p) + B.y + bendOf(i, bendA, bendB), c = cos(th), pk = peaking(i, depth * A.z, am * A.z);
    am *= keep;
    o.xz -= A.w * am * A.xy * sin(th); o.y += am * (c + pk * (2. * c * c - 1.)); jac += A.w * am * A.z * c;
  }
  site = seaSite(p + o.xz);
  o.y += shoreWave(p + o.xz, site) * (1. - smoothstep(4., 12., cell));
  return vec3(p.x + o.x, o.y, p.y + o.z);
}
`;
