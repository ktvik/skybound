import * as THREE from 'three';
import { geometryOf } from '@/core/three';
import { Drape } from '@/cloth/drape';
import { ENVELOPE } from '@/cloth/sheet';
import { TAU, lerp, smoothstep } from '@/core/math';

const GORES = 24;
/** Side view of the fabric: [height from the middle, radius], mouth to crown. Close to the shape that hangs without folds. */
const PROFILE = [[-10.2, 1.75], [-9.2, 2.35], [-7.2, 4.15], [-4.6, 6.35], [-2, 7.95], [0.6, 8.65], [2.8, 8.35], [4.9, 6.95], [6.5, 4.7], [7.3, 2.5]] as const;
const VENT = 2.75, TOP = 7.62;
export const MOUTH = 10.2, RING = 1.75;

/** Points of the simulated cloth around and from mouth to crown. */
const AROUND = GORES * 2, UPWARD = 17;
const spot = new THREE.Vector3(), above = new THREE.Plane(new THREE.Vector3(0, 1, 0));

const curve = new THREE.CatmullRomCurve3(PROFILE.map(([y, r]) => new THREE.Vector3(r, y, 0)), false, 'centripetal');

/** Colours of the cloth, evaluated per pixel: a spiral over the gores with a dark crown and mouth. */
const CLOTH = /* glsl */ `
  vec3 clothColor(float gore, float h) {
    float step1 = floor((h + 10.2) / 1.32), k = mod(gore + step1, 8.);
    vec3 red = vec3(.62, .016, .022), orange = vec3(.86, .2, .012), yellow = vec3(.88, .55, .03), blue = vec3(.012, .07, .3), white = vec3(.86, .84, .78);
    vec3 c = k < 2. ? red : k < 4. ? orange : k < 6. ? yellow : white;
    if (h < -8.2 || h > 6.35) c = blue;
    return c;
  }`;

/**
 * The bag itself. While it lies on the field it is held against the ground plane and only as thick as
 * the air inside it allows; upright it is a full, faintly quilted balloon that glows when the burner is lit.
 */
export class Envelope {
  readonly object = new THREE.Group();
  private readonly cap: THREE.Mesh;
  private readonly uniforms = {
    uGlow: { value: 0 }, uHeld: { value: 1 }, uFill: { value: 1 }, uTime: { value: 0 }, uWind: { value: 0 },
    /** Ground plane in the envelope's space, and whether it matters. */
    uFloor: { value: new THREE.Vector4(0, 1, 0, 1000) },
  };

  /** The bag where it is slack: all of it while it is laid out and filled, and the skirt round the mouth ever after. */
  private readonly drape = new Drape(AROUND, UPWARD, ENVELOPE, true);
  private readonly shape: THREE.Vector3[] = [];

  constructor() {
    const { sheet } = this.drape;
    for (let i = 0; i < sheet.n; i++) {
      const p = curve.getPoint(Math.floor(i / AROUND) / (UPWARD - 1)), a = ((i % AROUND) / AROUND) * TAU;
      this.shape.push(new THREE.Vector3(Math.cos(a) * p.x, p.y, Math.sin(a) * p.x));
      this.shape[i]!.toArray(sheet.guide, i * 3);
    }
    sheet.cut();
    const rows = 56, per = 6, U = GORES * per;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], at: number[] = [];
    for (let j = 0; j <= rows; j++) {
      const p = curve.getPoint(j / rows);
      for (let i = 0; i <= U; i++) {
        const a = (i / U) * TAU, bulge = 1 + 0.02 * Math.abs(Math.sin((i / per) * Math.PI)) * Math.sin(Math.PI * Math.min(1, j / rows + 0.08));
        pos.push(Math.cos(a) * p.x * bulge, p.y, Math.sin(a) * p.x * bulge);
        uv.push(i / per, j / rows);
        at.push(...this.drape.spot(i / U, j / rows));
        if (i < U && j < rows) { const n = j * (U + 1) + i, m = n + U + 1; idx.push(n, m, n + 1, n + 1, m, m + 1); }
      }
    }
    this.object.add(this.sheet(pos, uv, idx, at));

    // Parachute valve: a round panel pressed against the inside of the crown by the hot air.
    const cp: number[] = [], cu: number[] = [], ci: number[] = [], ca: number[] = [], R = 10;
    for (let j = 0; j <= R; j++) for (let i = 0; i <= U; i++) {
      const r = (j / R) * VENT, a = (i / U) * TAU;
      cp.push(Math.cos(a) * r, TOP - 0.075 * r * r + 0.06, Math.sin(a) * r);
      cu.push(i / per, 1);
      ca.push(...this.drape.spot(i / U, 1));
      if (i < U && j < R) { const n = j * (U + 1) + i, m = n + U + 1; ci.push(n, n + 1, m, n + 1, m + 1, m); }
    }
    this.cap = this.sheet(cp, cu, ci, ca);
    this.object.add(this.cap);

    // Scoop that keeps the flame out of the wind.
    const sp: number[] = [], su: number[] = [], si: number[] = [], sa: number[] = [];
    for (let j = 0; j <= 4; j++) for (let i = 0; i <= U; i++) {
      const a = (i / U) * TAU, t = j / 4, r = RING * (1 - 0.16 * t);
      sp.push(Math.cos(a) * r, -MOUTH - 1.25 * t * (0.75 + 0.25 * Math.sin(a)), Math.sin(a) * r);
      su.push(i / per, 0);
      sa.push(...this.drape.spot(i / U, 0));
      if (i < U && j < 4) { const n = j * (U + 1) + i, m = n + U + 1; si.push(n, n + 1, m, n + 1, m + 1, m); }
    }
    this.object.add(this.sheet(sp, su, si, sa));
  }

  /** @param at place of each corner in the simulated cloth */
  private sheet(pos: number[], uv: number[], idx: number[], at: number[]): THREE.Mesh {
    const g = geometryOf({ position: [pos, 3], uv: [uv, 2], aCloth: [at, 2] }, idx);
    // Close the seam in the shading.
    const n = g.attributes.normal!, U = GORES * 6;
    for (let k = 0; k + U < n.count; k += U + 1) {
      const x = n.getX(k) + n.getX(k + U), y = n.getY(k) + n.getY(k + U), z = n.getZ(k) + n.getZ(k + U), l = Math.hypot(x, y, z) || 1;
      n.setXYZ(k, x / l, y / l, z / l);
      n.setXYZ(k + U, x / l, y / l, z / l);
    }
    const m = new THREE.MeshStandardMaterial({ roughness: 0.62, side: THREE.DoubleSide });
    m.defines = { USE_UV: '' };
    const lay = /* glsl */ `
      uniform float uFill, uTime, uWind, uHeld;
      uniform vec4 uFloor;
      varying vec3 vCloth;
      /** Presses the bag onto the ground and lets it be as thick as its air. */
      vec3 lay(vec3 p) {
        vec3 up = uFloor.xyz;
        // The mouth is propped open for the flame while the rest still lies flat.
        float slack = (1. - uFill) * mix(.3, 1., smoothstep(-9.6, -6., position.y));
        float h = dot(p, up);
        p -= up * (h * .992 + uFloor.w - .1) * slack;
        // Loose cloth lies in folds.
        float fold = sin(p.y * 1.9 + uv.x * 2.1 + uTime * .9 * uWind) * sin(uv.x * 3.7 - p.y * .8 + uTime * 1.3 * uWind);
        p += uHeld * up * (fold * .5 + .5) * .34 * slack * (.35 + 2.6 * uFill) * smoothstep(0., 2., 9. - abs(position.y));
        float d = dot(vec4(p, 1.), uFloor);
        if (d < .07) p += up * (.07 - d);
        return p;
      }`;
    const swell = /* glsl */ `
      float breathe = sin(uv.x * .785 + uTime * 1.1) * sin(position.y * .55 - uTime * .8) * .03 * (.4 + uWind) + sin(uv.x * 6.283 + position.y * 2.2 - uTime * 5.) * .006 * uWind;`;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>${lay}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vCloth = vec3(uv, position.y);
          ${swell}
          transformed = lay(transformed + normal * breathe * uFill);`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform float uGlow;\nvarying vec3 vCloth;\n${CLOTH}`)
        .replace('#include <color_fragment>', `
          float gore = floor(vCloth.x), h = vCloth.z;
          diffuseColor.rgb = clothColor(gore, h);
          // Load tapes along the gores and seams across them.
          float tape = abs(fract(vCloth.x + .5) - .5), wt = fwidth(vCloth.x), row = abs(fract((h + 10.2) / 1.32) - .5), wr = fwidth(h) / 1.32;
          diffuseColor.rgb *= 1. - .4 * smoothstep(.022 + wt, .022, tape) * smoothstep(.5, .1, wt) - .16 * smoothstep(.485 - wr, .485, row) * smoothstep(.4, .05, wr);`)
        .replace('#include <emissivemap_fragment>', `
          // Sunlight and flame shine through the thin cloth.
          float near = exp(-max(h + 9., 0.) * .13);
          totalEmissiveRadiance += diffuseColor.rgb * (.1 + uGlow * vec3(1.9, 1.05, .5) * (.16 + near));`);
      this.drape.patch(s, '1.', [TAU * 7, 22]);
    };
    // The shadow must follow the same shape.
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.defines = { USE_UV: '' };
    depth.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>${lay}`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = lay(transformed);');
      this.drape.patch(s, '1.', [1, 1], true);
    };
    const mesh = new THREE.Mesh(g, m);
    mesh.customDepthMaterial = depth;
    mesh.castShadow = mesh.receiveShadow = true;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 15);
    return mesh;
  }

  /** The same squeeze as in the shader, without its folds. */
  private press(p: THREE.Vector3): THREE.Vector3 {
    const w = this.uniforms.uFloor.value, slack = (1 - this.uniforms.uFill.value) * lerp(0.3, 1, smoothstep(-9.6, -6, p.y)), h = p.x * w.x + p.y * w.y + p.z * w.z;
    const d = h - (h * 0.992 + w.w - 0.1) * slack, up = Math.max(d + w.w, 0.07) - w.w - h;
    p.x += w.x * up; p.y += w.y * up; p.z += w.z * up;
    return p;
  }
  /** Where a point on the mouth is just now, in the envelope's space. */
  lay(p: THREE.Vector3): void {
    const u = Math.atan2(p.z, p.x) / TAU, { object } = this;
    this.press(p);
    if (this.drape.sheet.awake) object.worldToLocal(this.drape.sheet.stray(u, 0, object.localToWorld(p)));
  }

  /** @param floor ground plane in the envelope's space (normal, offset) @param wind air past it, world @param ground height of the ground */
  update(dt: number, glow: number, vent: number, fill: number, wind: number, floor: THREE.Vector4, air: THREE.Vector3, ground: number): void {
    const u = this.uniforms;
    u.uGlow.value = glow;
    u.uFill.value = fill;
    u.uTime.value = (u.uTime.value + dt) % 6283;
    u.uWind.value = Math.min(1.5, wind);
    u.uFloor.value.copy(floor);
    // Pulling the red line draws the panel down and leaves a ring for the hot air to escape through.
    this.cap.position.y = -vent * 1.5;

    const { object, drape, drape: { sheet } } = this;
    object.updateWorldMatrix(true, false);
    const slack = smoothstep(0, 0.35, 1 - fill) * lerp(1, 0.5, fill);
    drape.loosen(object.getWorldPosition(spot), 17, (_, j) => Math.max(slack, 0.4 * smoothstep(3, 0, j)));
    if (sheet.gain.some((g) => g > 0)) this.shape.forEach((p, i) => this.press(spot.copy(p)).applyMatrix4(object.matrixWorld).toArray(sheet.guide, i * 3));
    above.constant = -ground - 0.03;
    drape.update(dt, object.matrixWorld, air, above);
    u.uHeld.value = sheet.awake ? 0.2 : 1;
  }
}
