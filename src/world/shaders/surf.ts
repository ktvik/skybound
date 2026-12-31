import * as THREE from 'three';
import { FEATURE_EXTENT } from '../features/surveyGrid';
import { SHORE_REACH } from '../shoreMap';

/** The state of the sea along the shores, shared by water, beaches and spray so they all move to one clock. */
export const surfUniforms = {
  /** See shoreMap.ts. */
  tShore: { value: null as THREE.Texture | null },
  /** Depth and shelter. See sea/seaMap.ts. */
  tSea: { value: null as THREE.Texture | null },
  /** Middle of the area both of them cover. */
  uChart: { value: new THREE.Vector2() },
  /** Clock of the breakers, rad. */
  uShorePhase: { value: 0 },
  /** Phase of the breakers for each step on their way in; see `surfPath`. */
  uSurf: { value: 1 },
  /** The way the sea runs, unit vector. */
  uSwell: { value: new THREE.Vector2(0, 1) },
  /** Wave size, 0 = no sea here. */
  uSea: { value: 0 },
};

/** Needs vnoise and hash12 from the atmosphere chunk. */
export const SURF_CLOCK_GLSL = /* glsl */ `
uniform sampler2D tShore;
uniform vec2 uSwell, uChart;
uniform float uSea, uShorePhase, uSurf;
const float REACH = ${SHORE_REACH}., PERIOD = 6.45;
/** Phase of the breakers at a distance from the waterline; a crest at a quarter turn. The shallower, the closer they come. Twin of WaveModel. */
float shorePhaseAt(vec2 p, float d) { return uSurf * (d > 0. ? sqrt(d + 12.) - 3.464102 : d * .144338) + uShorePhase + sin(p.x * .021 + p.y * .013) * 1.7 + sin(p.y * .047 - p.x * .031) * .8; }
/** Waves counted at the waterline; every whole number is one arriving. */
float surfClock(vec2 p) { return shorePhaseAt(p, 0.) / 6.2831853 - .25; }
/** Uneven strength along the shore. */
float surfAlong(vec2 p) { return vnoise(p / 38. + 3.) * .65 + vnoise(p / 90. - uTime * .02) * .7; }
/** Whether wave number id breaks at this spot, 0..1. */
float surfPiece(vec2 p, float id) { return smoothstep(.3, .6, vnoise(p / 27. + id * 7.3) * .7 + vnoise(p / 9. + id * 3.1) * .3); }
bool shoreAt(vec2 p, out vec4 m) {
  vec2 uv = (p - uChart) / ${FEATURE_EXTENT * 2}. + .5;
  if (uSea <= 0. || uv != clamp(uv, .001, .999)) return false;
  m = texture2D(tShore, uv);
  return true;
}
float foamLace(vec2 p, float px) {
  float n = vnoise(p / 4.3) * .3 + vnoise(p / 1.6 + 4.) * .4 + vnoise(p / .62 + 8.) * .3;
  return mix(n, .5, smoothstep(.3, 1.8, px));
}`;
