import * as THREE from 'three';
import { clamp } from '@/core/math';

/** Gusts that roll over the land with the wind. Grass and trees read the same field, so one gust goes through both. */
export const gustUniforms = {
  /** Direction the wind blows, x and z; its speed, m/s; gustiness 0..1. */
  uAir: { value: new THREE.Vector4(1, 0, 0, 0) },
  /** How far the field has drifted, m; time, s. */
  uGust: { value: new THREE.Vector3() },
};

/** @param gusty 0..1 */
export function updateGusts(dt: number, wind: THREE.Vector3, gusty: number): void {
  const speed = Math.hypot(wind.x, wind.z), { uAir, uGust } = gustUniforms;
  if (speed > 0.01) uAir.value.set(wind.x / speed, wind.z / speed, speed, clamp(gusty));
  else uAir.value.set(uAir.value.x, uAir.value.y, 0, clamp(gusty));
  // Added up rather than multiplied by the time, so that a change of wind does not throw the whole field somewhere else.
  uGust.value.x += wind.x * dt;
  uGust.value.y += wind.z * dt;
  uGust.value.z += dt;
}

/** Needs `vnoise` of the atmosphere. */
export const GUST_GLSL = /* glsl */ `
uniform vec4 uAir;
uniform vec3 uGust;
/** Strength of the gust at a spot, 0..1. */
float gustAt(vec2 p) {
  vec2 q = p - uGust.xy;
  // Fronts are wider across the wind than along it.
  q = vec2(dot(q, uAir.xy), dot(q, vec2(-uAir.y, uAir.x)) * .55);
  return vnoise(q / 74.) * .68 + vnoise(q / 23. + 7.3) * .32;
}
/** Wind among the trees at a spot, m/s. */
float blowAt(float gust) { return uAir.z * (.62 + (.35 + uAir.w) * (gust - .42)); }
`;
