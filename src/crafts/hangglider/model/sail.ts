import * as THREE from 'three';
import { seen } from '@/cloth/detail';
import { Drape } from '@/cloth/drape';
import { Bounce } from '@/cloth/flex';
import { DACRON } from '@/cloth/sheet';
import { geometryOf } from '@/core/three';
import { Cords } from '../../common/canopy/cords';
import { clamp, lerp, smoothstep } from '@/core/math';
import { metal, tube, v3 } from '../../common/build/materials';

const SAIL = { halfSpan: 5.05, nose: -1.55, sweep: 0.52, rootChord: 2.35, tipChord: 0.75 };
const SPAN = 44;
const CHORD = 12;
const BATTENS = 11;

/** Cloth colours, evaluated per pixel so stripes and battens stay sharp. */
const SAIL_PATTERN = /* glsl */ `
  {
    vec3 white = uCloth[0], teal = uCloth[1], dark = uCloth[2];
    float a = abs(vUv.x), q = vUv.y, w = fwidth(a) + fwidth(q);
    if (q < 1.5) {
      float band = q + a * .35;
      float stripe = smoothstep(.40, .40 + w, band) * smoothstep(.50 + w, .50, band);
      diffuseColor.rgb = mix(white, teal, max(stripe, smoothstep(.80, .80 + w, a)));
      diffuseColor.rgb = mix(diffuseColor.rgb, dark, smoothstep(.10 + w, .10, q));
    } else diffuseColor.rgb = mix(teal, dark, smoothstep(.45, .45 + w, a));
    // Batten pockets every half metre.
    float batten = abs(fract(a * ${BATTENS}.) - .5) * 2.;
    diffuseColor.rgb *= 1. - .28 * smoothstep(.93, .97, batten);
  }`;

/** Linear colours: main cloth, accent, leading edge. */
export type SailColors = readonly [THREE.Color, THREE.Color, THREE.Color];
const TEAL: SailColors = [new THREE.Color().setRGB(0.9, 0.88, 0.8), new THREE.Color().setRGB(0.009, 0.352, 0.381), new THREE.Color().setRGB(0.007, 0.01, 0.016)];

export interface Sail {
  object: THREE.Group;
  /** 0 slack VG cord .. 1 pulled tight. */
  tension: { value: number };
  /** Lets the sail luff when it carries nothing. @param load share of the lift of steady flight @param wind air at the wing, world */
  update(dt: number, load: number, wind: THREE.Vector3, airspeed: number): void;
}
/** Points of the simulated sail, two for each batten pocket, and from nose to trailing edge. */
const ACROSS = BATTENS * 4 + 1, BACK = 7;

export function buildSail(colors = TEAL): Sail {
  const drape = new Drape(ACROSS, BACK, DACRON), at: number[] = [], shape: THREE.Vector3[] = [];
  const object = new THREE.Group();
  const tension = { value: 0 };
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const top of [true, false]) {
    const base = pos.length / 3;
    const reach = top ? 1 : 0.72;
    for (let i = 0; i <= SPAN; i++) {
      const s = (i / SPAN) * 2 - 1, a = Math.abs(s);
      const chord = lerp(SAIL.rootChord, SAIL.tipChord, Math.pow(a, 0.85)) * (1 - 0.55 * smoothstep(0.93, 1, a));
      const le = SAIL.nose + a * SAIL.halfSpan * SAIL.sweep;
      const twist = 0.17 * a * a; // tips fly at a lower angle
      const cell = Math.abs(((a * BATTENS) % 1) - 0.5) * 2;
      for (let j = 0; j <= CHORD; j++) {
        const q = Math.pow(j / CHORD, 1.5) * reach;
        const camber = 0.36 * (Math.sqrt(q) * 0.9 - q * 0.78) * (1 - 0.35 * a);
        const under = top ? 0 : -0.16 * Math.sin(Math.PI * Math.min(1, q / 0.72)) * (1 - 0.6 * a) - 0.0;
        const billow = top ? 0.018 * (1 - cell * cell) * Math.sin(Math.PI * q) : 0;
        const y = (camber + under + billow) * chord * 0.62 + a * 0.1 + twist * q * chord;
        pos.push(s * SAIL.halfSpan, y, le + q * chord);
        uv.push(s, top ? q : q + 2);
        // The lower surface ends sooner; each spot of it goes along with the cloth right above.
        at.push(...drape.spot(i / SPAN, Math.pow(q, 1 / 1.5)));
        if (i < SPAN && j < CHORD) {
          const n = base + i * (CHORD + 1) + j, m = n + CHORD + 1;
          idx.push(n, n + 1, m, n + 1, m + 1, m);
        }
      }
    }
  }
  // uv.x: -1..1 across the span; uv.y: chord fraction, plus 2 on the lower surface.
  const g = geometryOf({ position: [pos, 3], uv: [uv, 2], aCloth: [at, 2] }, idx);
  for (let j = 0; j < BACK; j++) for (let i = 0; i < ACROSS; i++) shape.push(new THREE.Vector3().fromArray(pos, (Math.round((i / (ACROSS - 1)) * SPAN) * (CHORD + 1) + j * (CHORD / (BACK - 1))) * 3));
  shape.forEach((p, i) => p.toArray(drape.sheet.guide, i * 3));
  drape.sheet.cut();
  const m = new THREE.MeshStandardMaterial({ roughness: 0.5, side: THREE.DoubleSide }), taut = { value: new THREE.Vector4(0, 0, 0, 1) };
  m.defines = { USE_UV: '' };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTension = tension;
    sh.uniforms.uTaut = taut;
    sh.uniforms.uCloth = { value: colors };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTension;
        uniform vec4 uTaut; // load, trembling, its phase, 1 where it can be seen
        /** How a tight sail still gives, m: it bulges between the battens with the load, its tips let go a little, and the hem hums. */
        float give(vec2 p) {
          float a = abs(p.x), q = p.y > 1.5 ? p.y - 2. : p.y, pocket = fract(a * ${BATTENS}.) * 2. - 1.;
          float bulge = (1. - pocket * pocket) * sin(3.1416 * min(q, 1.)) * .016 * uTaut.x;
          float tips = .16 * (uTaut.x - 1.) * a * a * a * q;
          float hem = smoothstep(.45, 1., q) * (1. - .75 * pocket * pocket) * (sin(uTaut.z * 1.7 + a * 23. - q * 5.) * .6 + sin(uTaut.z * 2.9 - a * 41. - q * 8.) * .4);
          return (bulge + tips + hem * uTaut.y) * uTaut.w;
        }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        {
          float g0 = give(uv);
          objectNormal -= sign(objectNormal.y) * vec3((give(uv + vec2(.004, 0.)) - g0) / .0202, 0., (give(uv + vec2(0., .02)) - g0) / .035);
        }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        // Tightening the VG cord flattens the sail and removes washout.
        transformed.y *= 1. - .3 * uTension * smoothstep(.6, 5., abs(position.x));
        transformed.y += give(uv);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uCloth[3];').replace('#include <color_fragment>', SAIL_PATTERN).replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * .13;\n#include <opaque_fragment>');
    drape.patch(sh, 'uv.y < 1.5 ? 1. : -1.', [SAIL.halfSpan * 2, SAIL.rootChord]);
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.castShadow = mesh.receiveShadow = true;
  object.add(mesh);

  const alu = metal(0xaeb4ba), black = metal(0x25292e, 0.5);
  const nose = v3(0, 0.0, SAIL.nose + 0.05), tail = v3(0, 0.06, 1.65);
  object.add(tube(nose, tail, 0.022, alu));
  for (const s of [-1, 1]) {
    const tip = v3(s * SAIL.halfSpan * 0.97, 0.1, SAIL.nose + SAIL.halfSpan * 0.97 * SAIL.sweep + 0.06);
    object.add(tube(nose, tip, 0.028, black), tube(v3(0, 0.02, -0.35), v3(s * 2.9, 0.06, SAIL.nose + 2.9 * SAIL.sweep + 0.05), 0.022, alu));
  }
  const p = new THREE.Vector3(), swing = new Bounce(3.4, 0.35);
  const update = (dt: number, load: number, wind: THREE.Vector3, airspeed: number): void => {
    // Faster air makes the hem hum higher and harder; a tight VG cord calms it.
    const t = taut.value;
    t.x = clamp(swing.update(dt, load), -0.6, 3);
    t.y = 0.011 * clamp((airspeed / 14) ** 2, 0, 1.6) * (1 - 0.5 * tension.value);
    t.z = (t.z + dt * (4 + airspeed * 2.6)) % 6283.185;
    t.w = seen(object.getWorldPosition(p), 5);
    const slack = 1 - smoothstep(0.2, 0.75, load);
    if (slack <= 0 && !drape.sheet.awake) return;
    mesh.updateWorldMatrix(true, false);
    // Sewn to the tubes in front and stiffened by the battens; the cloth between them, and the edge behind, is what luffs.
    drape.loosen(mesh.getWorldPosition(p), 5, (i, j) => slack * smoothstep(0.1, 0.9, j / (BACK - 1)) * (i % 2 ? 1 : 0.35) * clamp(Math.abs(i / (ACROSS - 1) - 0.5) * 12));
    shape.forEach((q, i) => p.copy(q).setY(q.y * (1 - 0.3 * tension.value * smoothstep(0.6, 5, Math.abs(q.x)))).applyMatrix4(mesh.matrixWorld).toArray(drape.sheet.guide, i * 3));
    drape.update(dt, mesh.matrixWorld, wind, null);
  };
  return { object, tension, update };
}

/** Triangular control frame with base bar and rigging wires. Origin is the hang point. */
export interface ControlFrame {
  object: THREE.Group;
  /** Point on an upright, `t` from the top (0) to the base bar (1). */
  upright(side: 1 | -1, t: number): THREE.Vector3;
  /** Where a hand rests on the base bar. */
  barGrip(side: 1 | -1): THREE.Vector3;
}

/** `reach` is how far ahead of the hang point the base bar sits, m. */
export function buildFrame(reach = 0.3): ControlFrame {
  const object = new THREE.Group();
  const alu = metal(0xc2c7cc, 0.25), black = metal(0x1d2125, 0.5);
  const apex = [v3(-0.046, -0.025, -0.12), v3(0.046, -0.025, -0.12)] as const;
  const L = v3(-0.78, -1.55, -reach), R = v3(0.78, -1.55, -reach);
  object.add(tube(apex[0], L, 0.017, alu), tube(apex[1], R, 0.017, alu), tube(L, R, 0.015, black));
  // The uprights are bolted to the ears of a saddle around the keel.
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.052, 0.09), black);
  saddle.position.set(0, 0.026, -0.12);
  object.add(saddle, tube(v3(-0.066, -0.03, -0.12), v3(0.066, -0.03, -0.12), 0.008, alu));
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.09, 0.05), alu);
    ear.position.set(s * 0.028, -0.004, -0.12);
    object.add(ear, tube(v3(s * 0.064, -0.03, -0.12), v3(s * 0.072, -0.03, -0.12), 0.014, alu, 6));
  }
  const wires = new Cords(6, 0x9aa0a6, 0.0024);
  object.add(wires.mesh);
  for (const p of [L, R]) {
    const s = Math.sign(p.x);
    wires.add(p, v3(0, 0, SAIL.nose + 0.1)).add(p, v3(0, 0.05, 1.5)).add(p, v3(s * 2.9, 0.05, SAIL.nose + 2.9 * SAIL.sweep));
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.022, 8, 20).rotateY(Math.PI / 2), black);
    wheel.position.copy(p).x += s * 0.04;
    object.add(wheel);
  }
  wires.done();
  const point = new THREE.Vector3();
  return {
    object,
    upright: (side, t) => point.lerpVectors(apex[side > 0 ? 1 : 0], side > 0 ? R : L, t),
    barGrip: (side) => point.lerpVectors(L, R, 0.5 + side * 0.2),
  };
}
