import * as THREE from 'three';
import { geometryOf } from '@/core/three';
import { clamp, smoothstep, TAU } from '@/core/math';

/**
 * Full-face skydiving helmet: compact smooth shell, slim chin and a wide wrap-around
 * mirrored visor. Shape and details are our own; proportions follow real ones
 * (about 23 cm wide, 25 cm tall, 28 cm long). Origin is the centre of the head, facing -Z.
 */

/** Lower edge of the shell: high at the nape, low at the chin. */
const rim = (z: number): number => -0.118 + 0.022 * smoothstep(-0.02, 0.12, z);

function visorField(x: number, y: number, z: number): number {
  const a = Math.min(1.35, Math.abs(Math.atan2(x, -z)) / 1.5);
  const v = (y - 0.008 - 0.012 * a * a) / (0.062 - 0.02 * a * a);
  return Math.pow(a, 4) + Math.pow(Math.abs(v), 3.2);
}

let shared: THREE.BufferGeometry | null = null;
function geometry(): THREE.BufferGeometry {
  if (shared) return shared;
  const U = 112, V = 84;
  const pos: number[] = [], rest: number[] = [], index: number[] = [];
  const N = 2.35;
  for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) {
    const phi = (i / U) * TAU, theta = (j / V) * Math.PI;
    const d = [Math.sin(theta) * Math.sin(phi), Math.cos(theta), Math.sin(theta) * Math.cos(phi)] as const;
    const [ax, ay, az] = [0.114, d[1] > 0 ? 0.124 : 0.142, d[2] < 0 ? 0.142 : 0.134];
    const r = Math.pow(Math.pow(Math.abs(d[0]) / ax, N) + Math.pow(Math.abs(d[1]) / ay, N) + Math.pow(Math.abs(d[2]) / az, N), -1 / N);
    let x = d[0] * r, y = d[1] * r, z = d[2] * r;
    const front = smoothstep(0.02, -0.12, z), low = smoothstep(0, -0.1, y);
    x *= 1 - 0.17 * low * front - 0.05 * smoothstep(0.03, 0.12, y);   // slim jaw, slightly narrower crown
    z -= 0.016 * low * front;                                       // chin guard sits forward
    z += 0.008 * smoothstep(0.02, 0.12, y) * front;                     // forehead leans back
    // Below the rim the surface turns inwards and becomes the padded neck roll.
    const edge = rim(z);
    if (y < edge) {
      const t = clamp((edge - y) / 0.05), s = 1 - 0.34 * Math.sqrt(t);
      x *= s; z = z * s + 0.004 * t; y = edge - 0.008 * Math.sin(Math.PI * Math.min(1, t * 1.4));
    }
    rest.push(x, y, z);
    // The visor stands a few millimetres proud of the shell.
    const lift = 1 + 0.024 * smoothstep(1.1, 0.86, visorField(x, y, z));
    pos.push(x * lift, y, z * lift);
    if (i < U && j < V) {
      const a = j * (U + 1) + i, b = a + U + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = geometryOf({ position: [pos, 3], rest: [rest, 3] }, index);
  // Close the seam where the first and last columns meet.
  const n = g.attributes.normal as THREE.BufferAttribute;
  for (let j = 0; j <= V; j++) {
    const a = j * (U + 1), b = a + U;
    const v = new THREE.Vector3().fromBufferAttribute(n, a).add(new THREE.Vector3().fromBufferAttribute(n, b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z);
  }
  return (shared = g);
}

const PARTS = /* glsl */ `
varying vec3 vRest;
uniform vec3 uTrim;
float visorField(vec3 p) {
  float a = min(1.35, abs(atan(p.x, -p.z)) / 1.5);
  float v = (p.y - 0.008 - 0.012 * a * a) / (0.062 - 0.02 * a * a);
  return pow(a, 4.0) + pow(abs(v), 3.2);
}
float edge(float d, float width) { float w = fwidth(d) + 1e-5; return 1.0 - smoothstep(width - w, width + w, abs(d)); }
float inside(float d) { float w = fwidth(d) + 1e-5; return 1.0 - smoothstep(-w, w, d); }`;

export function buildHelmet(color: number, accent: number): THREE.Mesh {
  const material = new THREE.MeshPhysicalMaterial({ color, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.25 });
  material.onBeforeCompile = (s) => {
    s.uniforms.uTrim = { value: new THREE.Color(accent) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rest;\nvarying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${PARTS}`)
      .replace('#include <map_fragment>', /* glsl */ `
        vec3 p = vRest;
        float field = visorField(p);
        float visor = inside(field - 0.93);
        float gasket = inside(field - 1.32) * (1.0 - visor);
        float side = abs(p.x);
        // Pivot that locks the visor: a dark disc with a slotted cap.
        vec2 q = vec2(p.z - 0.012, p.y - 0.018);
        float onSide = step(0.07, side);
        float disc = inside(length(q) - 0.0185) * onSide;
        float discRing = edge(length(q) - 0.0125, 0.0011) * onSide;
        float slot = inside(max(abs(q.x + q.y) - 0.0022, abs(q.x - q.y) - 0.012)) * onSide;
        // Crown plate and the seam between shell and chin guard.
        float crown = length(vec2(p.x / 0.058, (p.z - 0.012) / 0.088)) - 1.0;
        float seam = edge(crown, 0.012) * step(0.03, p.y);
        seam = max(seam, edge(p.y + 0.052 + 0.25 * p.z, 0.0009) * step(-0.055, p.z) * step(1.32, field));
        // Chin vents.
        vec2 c = vec2(abs(p.x) - 0.021, p.y + 0.088 + abs(p.x) * 0.12);
        float vent = inside(max(abs(c.x) - 0.0135, abs(c.y) - 0.0042)) * step(p.z, -0.08);
        // Two trim stripes sweeping back from the pivot.
        float sweep = p.y - 0.004 - 0.32 * p.z;
        float trim = inside(abs(sweep - 0.028) - 0.0065) + inside(abs(sweep - 0.046) - 0.0022);
        trim *= smoothstep(0.03, 0.034, p.z) * onSideFade(p);
        float underRim = -0.118 + 0.022 * smoothstep(-0.02, 0.12, p.z);
        float neckRoll = inside(p.y - underRim - 0.004);
        float dark = max(max(max(gasket, seam), max(vent, slot)), discRing);
        diffuseColor.rgb = mix(diffuseColor.rgb, uTrim, clamp(trim, 0.0, 1.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03), disc * 0.92);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012), dark);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), neckRoll);
        // Smoked mirror, lighter towards the lower edge as on tinted lenses.
        vec3 lens = mix(vec3(0.13, 0.15, 0.18), vec3(0.28, 0.27, 0.25), smoothstep(0.05, -0.05, p.y));
        diffuseColor.rgb = mix(diffuseColor.rgb, lens, visor);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(roughness, 0.75, max(max(dark, disc * 0.6), neckRoll)), 0.05, visor);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = visor * 0.92;')
      .replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1.0 - max(max(dark, neckRoll), disc * 0.5);')
      .replace('void main() {', 'float onSideFade(vec3 p) { return smoothstep(0.05, 0.06, abs(p.x)) + smoothstep(0.06, 0.07, p.z); }\nvoid main() {');
  };
  const mesh = new THREE.Mesh(geometry(), material);
  mesh.userData.shared = true;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Lining and visor seal take this much off the opening, seen from inside, m. */
const SEAL = 0.009;

/**
 * What the opening leaves of the view: for `count` directions around straight ahead (0 = right,
 * counter-clockwise), the angle from the axis to the edge, rad. Traced from the eye to the same
 * shell and visor outline that is drawn from outside, so the two always agree.
 * @param eye in the helmet's own space
 */
export function sightLimits(eye: THREE.Vector3, count: number): Float32Array {
  const out = new Float32Array(count), N = 2.35;
  const shell = (x: number, y: number, z: number): number =>
    Math.pow(Math.abs(x) / 0.114, N) + Math.pow(Math.abs(y) / (y > 0 ? 0.124 : 0.142), N) + Math.pow(Math.abs(z) / (z < 0 ? 0.142 : 0.134), N);
  const open = (dx: number, dy: number, dz: number): boolean => {
    let near = 0, far = 0.4;
    for (let i = 0; i < 22; i++) {
      const t = (near + far) / 2;
      if (shell(eye.x + dx * t, eye.y + dy * t, eye.z + dz * t) < 1) near = t; else far = t;
    }
    const x = eye.x + dx * near, y = eye.y + dy * near, z = eye.z + dz * near;
    // Judge a point slightly further from the middle, which narrows the opening by the seal.
    const middle = 0.008;
    return visorField(x * (1 + SEAL / 0.114), y + Math.sign(y - middle) * SEAL, z) < 0.93;
  };
  for (let k = 0; k < count; k++) {
    const turn = (k / count) * TAU, c = Math.cos(turn), s = Math.sin(turn);
    let near = 0, far = 2.4;
    for (let i = 0; i < 14; i++) {
      const a = (near + far) / 2;
      if (open(Math.sin(a) * c, Math.sin(a) * s, -Math.cos(a))) near = a; else far = a;
    }
    out[k] = near;
  }
  return out;
}
