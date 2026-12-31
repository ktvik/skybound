import * as THREE from 'three';
import { disposeTree } from '@/core/three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, smoothstep, TAU } from '@/core/math';
import type { Canopy } from '@/flight/canopy/canopy';
import { FLAP_ANGLE, HINGE, PIVOT, ROWS, foil, frameAt, sectionAt, type CanopyShape } from '@/flight/canopy/shape';
import { ASLEEP, seen } from '@/cloth/detail';
import { Drape } from '@/cloth/drape';
import { NYLON } from '@/cloth/sheet';
import { Strands } from '@/cloth/strands';
import { Cords } from './cords';
import { cloth, metal } from '../build/materials';

export interface CanopyStyle {
  /** Visible cells across the span. */
  cells: number;
  /** Diameter of main lines, upper lines, brake lines and their fan at the trailing edge, m. */
  gauge: readonly [main: number, upper: number, brake: number, fan: number];
  /** Colours of the lines from the front row back, and last the brakes. */
  dye: readonly [number, number, number, number];
  /** Length of the webbing from harness to lines, m. */
  riser: number;
  /** Returns a hex colour. `s` is -1..1 across, `c` 0..1 chordwise. */
  pattern(s: number, c: number, top: boolean): number;
}

const CHORD = 20;
/** Straight pieces used to draw one slack line. */
const BENDS = 6;
/** Length of each piece from riser to fork, and last from the fork to the cloth. */
const SHARES = [...Array.from({ length: BENDS }, () => 0.7 / BENDS), 0.3];
/** Points of the simulated cloth from nose to tail, and per section across. */
const NET = 9, PER_SECTION = 3;

/** A point fixed to the fabric, stored the way the graphics card skins it. */
interface FabricPoint { bones: number[]; weights: number[]; local: THREE.Vector3[]; rumple: number; u: number; c: number }

/** Height of the folds in empty fabric at a point of the design shape, before scaling. Mirrored in the shader. */
const rumple = (x: number, z: number): number => Math.sin(x * 5.1 + z * 2.3) * Math.sin(z * 4.7 - x * 1.9) + 0.6 * Math.sin(x * 11.3 - z * 3.1) * Math.sin(z * 8.3 + x * 2.7);
const RUMPLE = 0.045;

/** Brake handle: a loop of webbing with a padded grip. The grip lies along X through the origin, the line ties on at the top. */
const LOOP = 0.095;
const buildHandle = (): THREE.BufferGeometry => {
  const p = (x: number, y: number): THREE.Vector3 => new THREE.Vector3(x, y, 0);
  const loop = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p(-0.05, 0), p(-0.052, 0.018), p(-0.012, LOOP - 0.006), p(0, LOOP), p(0.012, LOOP - 0.006), p(0.052, 0.018), p(0.05, 0)], false, 'catmullrom', 0.3), 28, 0.0055, 8).scale(1, 1, 1.5);
  return mergeGeometries([loop, new THREE.CapsuleGeometry(0.0125, 0.085, 4, 12).rotateZ(Math.PI / 2)])!;
};

const m4 = new THREE.Matrix4(), hinge = new THREE.Matrix4(), back = new THREE.Matrix4();
const v = new THREE.Vector3(), q = new THREE.Quaternion(), scale = new THREE.Vector3(), inv = new THREE.Quaternion();
const a = new THREE.Vector3(), b = new THREE.Vector3(), knot = new THREE.Vector3(), down = new THREE.Vector3(), dir = new THREE.Vector3();
const stray = new THREE.Vector3(), from = new THREE.Vector3(), to = new THREE.Vector3(), world = new THREE.Matrix4();
const ONE = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0);

/**
 * Draws a simulated canopy. The fabric is skinned to the rigid sections in the engine, and
 * every line is drawn between the very points where the simulation applies its tension:
 * the riser end on the harness below and a stitched point on the skinned fabric above.
 */
export class CanopyMesh {
  /** Add to the craft's root object: everything here is in its local space. */
  readonly object = new THREE.Group();
  private readonly bones: THREE.Bone[] = [];
  private readonly rest: THREE.Matrix4[] = [];
  private readonly uniforms: { uLimp: { value: number }; uClock: { value: number }; uFlap: { value: number }; uRumple: { value: number }; uDrift: { value: number }; uUnrest: { value: Float32Array } };
  /** Angle of attack of each section one frame ago. */
  private readonly before: Float32Array;
  private readonly lines: Cords;
  private readonly rows: [FabricPoint, FabricPoint][];
  private readonly trailing: [FabricPoint, FabricPoint][];
  private readonly risers: THREE.InstancedMesh;
  private readonly links: THREE.InstancedMesh;
  private readonly handles: THREE.InstancedMesh;
  /** Upper ends of the risers per side and row; free-flying once the canopy is cut away. */
  private readonly ends: THREE.Vector3[] = [];
  private readonly freeRiser = [new THREE.Vector3(), new THREE.Vector3()];
  private freed = false;
  /** The ground in craft space. */
  private readonly grass = new THREE.Plane();
  private readonly round = new THREE.Sphere();
  /** The cloth where it is slack; see `cloth/detail.ts`. */
  private readonly drape: Drape;
  private readonly net: FabricPoint[] = [];
  private readonly strands: Strands;
  private readonly path = Array.from({ length: BENDS + 2 }, () => new THREE.Vector3());
  private craft: THREE.Object3D | null = null;
  private dt = 0;

  constructor(readonly canopy: Canopy, private readonly style: CanopyStyle) {
    const w = canopy.spec, n = w.sections;
    this.before = new Float32Array(n);
    this.uniforms = { uLimp: { value: 0 }, uClock: { value: 0 }, uFlap: { value: 0 }, uRumple: { value: 0 }, uDrift: { value: 0 }, uUnrest: { value: new Float32Array(n) } };
    for (let i = 0; i < n; i++) {
      frameAt(w, sectionAt(w, i), v, q);
      const frame = new THREE.Matrix4().compose(v, q, ONE);
      this.rest.push(frame.clone().invert());
      for (let k = 0; k < 2; k++) {
        const bone = new THREE.Bone();
        bone.matrixAutoUpdate = false;
        bone.matrix.copy(frame);
        this.object.add(bone);
        this.bones.push(bone);
      }
    }
    const W = n * PER_SECTION + 1, { guide } = (this.drape = new Drape(W, NET, NYLON)).sheet;
    for (let j = 0; j < NET; j++) for (let i = 0; i < W; i++) {
      const p = this.stitch((i / (W - 1)) * 2 - 1, j / (NET - 1), 0);
      this.net.push(p);
      frameAt(w, (i / (W - 1)) * 2 - 1, v, q);
      foil(w, (i / (W - 1)) * 2 - 1, j / (NET - 1), 0, 0, new THREE.Vector3()).applyQuaternion(q).add(v).toArray(guide, (j * W + i) * 3);
    }
    this.drape.sheet.cut();
    // Thin line of a gram a metre: the wind takes it as readily as it takes a straw.
    this.strands = new Strands(canopy.lines.length + n, BENDS + 1, 0.8);
    this.object.add(this.surface());
    const half = 0.5 / n;
    const pair = (i: number, c: number): [FabricPoint, FabricPoint] => [this.stitch(sectionAt(w, i) - half, c), this.stitch(sectionAt(w, i) + half, c)];
    this.rows = canopy.lines.map((l) => pair(l.section, ROWS[l.row]!));
    this.trailing = canopy.sections.map((_, i) => pair(i, 1));
    const pieces = canopy.lines.length * (BENDS + 2) + n * (BENDS + 2) + 4;
    this.lines = new Cords(pieces, style.dye[0], style.gauge[0]);
    this.object.add(this.lines.mesh);
    this.risers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.024, 1, 0.004), cloth(0x16181c, 0.8), 6);
    this.links = new THREE.InstancedMesh(new THREE.TorusGeometry(0.022, 0.0055, 8, 16).scale(1, 1.5, 1), metal(), 2);
    this.handles = new THREE.InstancedMesh(buildHandle(), cloth(0xd8401c, 0.75), 2);
    for (const o of [this.risers, this.links, this.handles]) { o.frustumCulled = false; o.castShadow = true; this.object.add(o); }
    for (let i = 0; i < 6; i++) this.ends.push(new THREE.Vector3());
  }

  /** Bones and weights for a point of the design shape. */
  private stitch(s: number, c: number, side = -1, billow = 0): FabricPoint {
    const w = this.canopy.spec, n = w.sections;
    frameAt(w, s, v, q);
    const p = foil(w, s, c, side, billow, new THREE.Vector3()).applyQuaternion(q).add(v);
    const f = clamp(((s + 1) / 2) * n - 0.5, 0, n - 1), i = Math.min(Math.floor(f), n - 2), t = f - i;
    const flap = smoothstep(HINGE - 0.06, HINGE + 0.12, c);
    const bones = [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 3];
    return {
      bones, weights: [(1 - t) * (1 - flap), (1 - t) * flap, t * (1 - flap), t * flap],
      local: bones.map((k) => p.clone().applyMatrix4(this.rest[k >> 1]!)),
      rumple: rumple(p.x, p.z), u: (s + 1) / 2, c,
    };
  }

  /** Same arithmetic as the vertex shader. */
  private at(p: FabricPoint, out: THREE.Vector3): THREE.Vector3 {
    if (this.drape.sheet.awake) return this.firm(p, out).add(this.drape.sheet.stray(p.u, p.c, stray.set(0, 0, 0)).applyQuaternion(inv));
    return this.firm(p, out);
  }
  /** Without what the slack cloth does. */
  private firm(p: FabricPoint, out: THREE.Vector3): THREE.Vector3 {
    out.set(0, 0, 0);
    for (let k = 0; k < 4; k++) if (p.weights[k]! > 0) out.addScaledVector(v.copy(p.local[k]!).setY(p.local[k]!.y + p.rumple * this.uniforms.uRumple.value).applyMatrix4(this.bones[p.bones[k]!]!.matrix), p.weights[k]!);
    return out;
  }

  private surface(): THREE.SkinnedMesh {
    const w: CanopyShape = this.canopy.spec, { cells, pattern } = this.style;
    // Enough points along the span to carry ripples, whatever the cell size.
    const PER_CELL = Math.max(4, 2 * Math.round(66 / cells)), n = w.sections;
    const U = cells * PER_CELL, V = CHORD * 2;
    const pos: number[] = [], col: number[] = [], free: number[] = [], spots: number[] = [], skin: number[] = [], weight: number[] = [], idx: number[] = [];
    const p = new THREE.Vector3(), color = new THREE.Color();
    for (let i = 0; i <= U; i++) {
      const s = (i / U) * 2 - 1, inCell = (i % PER_CELL) / PER_CELL, seam = i % PER_CELL === 0;
      const billow = 0.2 * Math.sqrt(Math.sin(Math.PI * inCell));
      for (let j = 0; j <= V; j++) {
        // Runs from the trailing edge over the top, around the nose and back below.
        const top = j <= CHORD, t = Math.abs(j - CHORD) / CHORD, c = t * t * 0.75 + t * 0.25;
        frameAt(w, s, v, q);
        foil(w, s, c, top ? 1 : -1, billow, p).applyQuaternion(q).add(v);
        pos.push(p.x, p.y, p.z);
        const intake = !top && c > 0.004 && c < 0.085 && Math.abs(s) < 0.9;
        color.setHex(intake ? 0x15171b : pattern(s, c, top)).multiplyScalar(seam ? 0.72 : 1);
        col.push(color.r, color.g, color.b);
        // Lines are sewn to the lower surface and the edges, so only the upper fabric flutters.
        // The rest is held where the lines are sewn on, at evenly spaced stations along the span.
        const held = Math.sin(Math.PI * (n * (s + 1) - 0.5)) ** 2;
        spots.push(...this.drape.spot((s + 1) / 2, c));
        free.push(top ? Math.sin(Math.PI * Math.min(1, c)) : 0, held, c, top ? 1 : -1);
        const f = this.stitch(s, c);
        skin.push(...f.bones);
        weight.push(...f.weights);
      }
    }
    const row = V + 1;
    for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) {
      const k = i * row + j;
      idx.push(k, k + 1, k + row, k + 1, k + row + 1, k + row);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aFree', new THREE.Float32BufferAttribute(free, 4));
    g.setAttribute('aCloth', new THREE.Float32BufferAttribute(spots, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skin, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 aFree; // free to move, between the lines, chord position, 1 top or -1 bottom
          uniform float uLimp, uClock, uFlap, uRumple, uDrift, uUnrest[${n}];
          /** Height of the ripples running back over the fabric, m. uDrift is metres of air gone by. */
          float ripple(vec2 q) {
            float skin = aFree.w > 0. ? aFree.x : .45 * aFree.y * sin(3.1416 * aFree.z);
            // Slow swells from the air inside, fast ripples from the air outside, and a fluttering hem.
            float swell = sin(q.y * 3.3 - uDrift * .85 + q.x * 1.7) * sin(q.x * 2.6 + uDrift * .31) * .016;
            float fast = sin(q.y * 15. - uDrift * 5.2 + q.x * 2.3) * (.55 + .45 * sin(q.x * 7.1 - uDrift * 1.9)) * .009 * (.35 + aFree.z);
            float hem = sin(uDrift * 4.1 + q.x * 5.3) * (.6 + .4 * sin(uDrift * 1.37 + q.x * 1.9)) * .036 * aFree.y * smoothstep(.72, 1., aFree.z);
            return ((swell + fast) * skin + hem) * uFlap * uUnrest[int(skinIndex.x) / 2];
          }`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          {
            vec2 q = position.xz;
            float r = ripple(q);
            objectNormal = normalize(objectNormal - aFree.w * 2.2 * vec3(ripple(q + vec2(.03, 0.)) - r, 0., ripple(q + vec2(0., .03)) - r) / .03);
          }`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float wave = sin(uClock * 19. + position.x * 5. + position.z * 2.) * sin(uClock * 13. + position.z * 4.);
          transformed += normal * (aFree.w * ripple(position.xz) + wave * aFree.x * uFlap * .11 * uLimp);
          float folds = sin(position.x * 5.1 + position.z * 2.3) * sin(position.z * 4.7 - position.x * 1.9)
            + .6 * sin(position.x * 11.3 - position.z * 3.1) * sin(position.z * 8.3 + position.x * 2.7);
          transformed.y += folds * uRumple;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
          // Thin nylon glows when lit from behind.
          outgoingLight += diffuseColor.rgb * .16;
          #include <opaque_fragment>`);
      this.drape.patch(sh, 'aFree.w', [w.span, w.rootChord]);
    };
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (sh) => this.drape.patch(sh, '1.', [1, 1], true);
    const mesh = new THREE.SkinnedMesh(g, m);
    mesh.customDepthMaterial = depth;
    mesh.bindMode = THREE.DetachedBindMode;
    // Bones hang directly under this object, so their own matrices are already local.
    const skeleton = new DirectSkeleton(this.bones, this.bones.map((_, i) => this.rest[i >> 1]!));
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.castShadow = mesh.receiveShadow = true;
    // The wing moves about in the mesh's space, so the ball round it is moved along in `update`.
    mesh.boundingSphere = this.round;
    return mesh;
  }

  /** Slack lines rest on the grass instead of sinking into it. */
  private lift(p: THREE.Vector3): THREE.Vector3 {
    const under = 0.03 - this.grass.distanceToPoint(p);
    return under > 0 ? p.addScaledVector(this.grass.normal, under) : p;
  }

  /** @param row 0 to 2 from the front, 3 for the brakes; @param upper above the fork */
  private segment(p: THREE.Vector3, r: THREE.Vector3, row: number, upper = false): void {
    this.lines.add(p, r, this.style.gauge[(row === 3 ? 2 : 0) + (upper ? 1 : 0)]!, this.style.dye[row]!);
  }

  /** One line from its riser up to the fork and on to the cloth. Leaves the fork in `knot`; craft space. */
  private strand(i: number, end: THREE.Vector3, top: THREE.Vector3, slack: number, row: number): void {
    const { craft, path } = this, { position, quaternion } = craft!, { normal, constant } = this.canopy.ground;
    from.copy(end).applyQuaternion(quaternion).add(position);
    to.copy(top).applyQuaternion(quaternion).add(position);
    this.strands.pull(i, this.dt, from, to, from.distanceTo(to) + slack, this.canopy.breeze, (x, z) => -(normal.x * x + normal.z * z + constant) / Math.max(normal.y, 0.2), path, SHARES);
    for (const p of path) this.lift(p.sub(position).applyQuaternion(inv));
    for (let k = 0; k < BENDS; k++) this.segment(path[k]!, path[k + 1]!, row);
    knot.copy(path[BENDS]!);
  }

  /** The cloth itself: left alone where the cells are empty, held where they are full or a line pulls. */
  private hang(craft: THREE.Object3D, dt: number): void {
    const { canopy, drape, net } = this, { sheet } = drape, { sections, spec } = canopy, n = sections.length;
    // Cut away it has nothing to pull against, and crumples whatever air is left in it.
    const bunched = Math.max(smoothstep(0.02, 0.4, 1 - canopy.spread), canopy.attached ? 0 : 0.8 * smoothstep(0.1, 1.4, canopy.age)), slack = sections.map((s) => Math.max(bunched, smoothstep(0.12, 0.6, 1 - s.pressure)));
    const taut = canopy.lines.map((l) => (canopy.attached ? smoothstep(2, 25, l.tension) : 0));
    drape.loosen(canopy.centre, spec.span * 0.6, (i, j) => {
      const f = i / PER_SECTION - 0.5, k = clamp(Math.floor(f), 0, n - 1), c = j / (NET - 1);
      let loose = lerp(slack[k]!, slack[Math.min(n - 1, k + 1)]!, clamp(f - k)) * lerp(0.75, 1, c);
      if (loose <= 0) return 0;
      const own = clamp(Math.floor(i / PER_SECTION), 0, n - 1);
      for (let r = 0; r < 3; r++) loose *= 1 - 0.8 * taut[own * 3 + r]! * clamp(1 - Math.abs(c - ROWS[r]!) / 0.14);
      return loose;
    });
    const { gain, guide, w } = sheet, any = gain.some((g) => g >= ASLEEP);
    if (any) net.forEach((p, i) => { this.firm(p, a).applyQuaternion(craft.quaternion).add(craft.position).toArray(guide, i * 3); });
    void w;
    drape.update(dt, world.compose(craft.position, craft.quaternion, ONE), canopy.breeze, canopy.ground, Math.min(1, canopy.spread * 1.35 + 0.06), Math.min(1, canopy.spread * 0.9 + 0.5));
    // What the cloth does on its own takes over from the painted folds.
    if (sheet.awake) this.uniforms.uRumple.value *= 1 - 0.7 * seen(canopy.centre, spec.span * 0.6);
  }

  /**
   * @param craft the object this mesh hangs under, already moved to its place for this frame
   * @param hands the fists in craft space, or null when nobody holds the brake handles
   * @param grasps direction of the hole through each fist
   */
  update(craft: THREE.Object3D, hands: readonly [THREE.Vector3, THREE.Vector3] | null, grasps: readonly [THREE.Vector3, THREE.Vector3], clock: number, dt: number): void {
    const { canopy } = this, { spec, sections } = canopy;
    inv.copy(craft.quaternion).invert();
    down.set(0, -1, 0).applyQuaternion(inv);
    sections.forEach((s, i) => {
      canopy.scale(s, scale);
      v.copy(s.body.position).sub(craft.position).applyQuaternion(inv);
      q.copy(inv).multiply(s.body.quaternion);
      const wing = this.bones[i * 2]!.matrix.compose(v, q, scale);
      const z = (HINGE - PIVOT) * s.chord;
      hinge.makeRotationX(s.flap * FLAP_ANGLE).setPosition(0, 0, z);
      this.bones[i * 2 + 1]!.matrix.copy(wing).multiply(hinge).multiply(back.makeTranslation(0, 0, -z));
    });
    const limp = clamp(1 - canopy.pressure);
    this.uniforms.uLimp.value = limp;
    this.uniforms.uFlap.value = clamp((canopy.speed - 2) / 7);
    this.uniforms.uRumple.value = RUMPLE * limp;
    this.uniforms.uDrift.value = (this.uniforms.uDrift.value + dt * Math.min(canopy.speed, 14)) % 6283;
    // Each part flutters with what the air does to it: gusts, brakes, and low pressure near the tips.
    sections.forEach((s, i) => {
      const jolt = dt > 1e-4 ? Math.abs(s.alpha - this.before[i]!) / dt : 0, u = this.uniforms.uUnrest.value;
      this.before[i] = s.alpha;
      const goal = clamp(0.95 + jolt * 1.6 + s.flap * 0.7 + 1.4 * (1 - s.pressure) + 0.5 * smoothstep(0.7, 1, Math.abs(s.s)), 0, 2.6);
      u[i] = goal > u[i]! ? lerp(u[i]!, goal, 1 - Math.exp(-dt * 9)) : lerp(u[i]!, goal, 1 - Math.exp(-dt * 1.5));
    });
    this.grass.copy(canopy.ground);
    this.grass.constant += this.grass.normal.dot(craft.position);
    this.grass.normal.applyQuaternion(inv);
    this.uniforms.uClock.value = clock;
    this.round.center.copy(canopy.centre).sub(craft.position).applyQuaternion(inv);
    this.round.radius = spec.span * 0.62 + 1.5;
    this.craft = craft;
    this.dt = dt;
    this.strands.tick(dt);
    this.hang(craft, dt);

    // Where each line leaves its riser: along the mean pull of its row.
    const length = Math.min(this.style.riser, canopy.pay * spec.height * 0.25);
    if (canopy.attached) for (const side of [0, 1] as const) for (let r = 0; r < 3; r++) {
      dir.set(0, 0, 0);
      canopy.lines.forEach((l, i) => { if (l.side === side && l.row === r) { this.middle(this.rows[i]!, knot); dir.add(knot.sub(canopy.anchors[side]).normalize()); } });
      const e = this.ends[side * 3 + r]!.copy(canopy.anchors[side]).addScaledVector(dir.normalize(), length);
      const strap = m4.compose(v.copy(canopy.anchors[side]).lerp(e, 0.5), q.setFromUnitVectors(Y, dir), scale.set(1, length, 1));
      this.risers.setMatrixAt(side * 3 + r, strap);
      if (r === 0) this.links.setMatrixAt(side, m4.compose(canopy.anchors[side], q, ONE));
    } else this.trail(craft, dt);
    this.risers.instanceMatrix.needsUpdate = this.links.instanceMatrix.needsUpdate = true;

    this.lines.clear();
    canopy.lines.forEach((l, i) => {
      const [p, r] = this.rows[i]!, end = this.ends[l.side * 3 + l.row]!;
      this.middle(this.rows[i]!, dir);
      this.strand(i, end, dir, canopy.attached ? l.rest - l.length : 0.35, l.row);
      this.segment(knot, this.at(p, b), l.row, true);
      this.segment(knot, this.at(r, b), l.row, true);
    });
    // Brake lines run from the hand through a pulley on the rear riser and fan out to the trailing edge.
    sections.forEach((s, i) => {
      const end = this.ends[s.side * 3 + 2]!;
      this.middle(this.trailing[i]!, dir);
      // Until the hand takes them up they are a little too long, and bow back in the wind.
      this.strand(canopy.lines.length + i, end, dir, canopy.attached ? 0.09 * (1 - clamp(s.flap * 6)) : 0.35, 3);
      this.segment(knot, this.at(this.trailing[i]![0], b), 3, true);
      this.segment(knot, this.at(this.trailing[i]![1], b), 3, true);
    });
    for (const side of [0, 1] as const) {
      const end = this.ends[side * 3 + 2]!, held = hands && canopy.attached ? hands[side] : null;
      this.pulley(side, knot);
      // The loop points at its pulley; let go, it hangs from the magnet on the riser.
      const at = held ?? a.copy(knot).addScaledVector(down, LOOP);
      if (held) dir.copy(grasps[side]); else dir.crossVectors(down, v.copy(end).setY(0).normalize()).normalize();
      b.copy(knot).sub(at).normalize();
      dir.addScaledVector(b, -dir.dot(b)).normalize();
      m4.makeBasis(dir, b, v.crossVectors(dir, b)).setPosition(at);
      this.handles.setMatrixAt(side, m4);
      this.segment(v.copy(at).addScaledVector(b, LOOP), knot, 3);
      this.segment(knot, end, 3);
    }
    this.handles.instanceMatrix.needsUpdate = true;
    this.lines.done();
  }

  /** Where the brake line comes down to the hand: a pulley near the top of the rear riser. Craft space. */
  pulley(side: 0 | 1, out = new THREE.Vector3()): THREE.Vector3 {
    const { anchors, attached } = this.canopy, end = this.ends[side * 3 + 2]!;
    if (!attached) return out.copy(end);
    // Before the first drawing the risers have no ends yet.
    return end.lengthSq() ? out.copy(anchors[side]).lerp(end, 0.92) : out.copy(anchors[side]).setY(anchors[side].y + this.style.riser * 0.92);
  }
  /** Top of a riser in craft space, row 0 to 2 from the front. */
  riserEnd(side: 0 | 1, row: number): THREE.Vector3 { return this.ends[side * 3 + row]!; }

  private middle(p: [FabricPoint, FabricPoint], out: THREE.Vector3): THREE.Vector3 {
    this.at(p[0], out);
    return out.add(this.at(p[1], b)).multiplyScalar(0.5);
  }

  /** After a cutaway the empty risers trail behind the wing. */
  private trail(craft: THREE.Object3D, dt: number): void {
    const { canopy } = this;
    if (!this.freed) {
      this.freed = true;
      this.links.visible = false;
      canopy.anchors.forEach((p, i) => craft.localToWorld(this.freeRiser[i]!.copy(p)));
    }
    this.freeRiser.forEach((p, side) => {
      dir.copy(p).sub(canopy.centre);
      const l = canopy.spec.height * 0.95;
      // Falls until the lines stop it.
      p.y -= 7 * dt;
      if (p.distanceTo(canopy.centre) > l) p.copy(canopy.centre).addScaledVector(dir.copy(p).sub(canopy.centre).normalize(), l);
      const base = v.copy(p).sub(craft.position).applyQuaternion(inv);
      for (let r = 0; r < 3; r++) {
        const e = this.ends[side * 3 + r]!.copy(base).addScaledVector(down, -this.style.riser * (0.9 + 0.05 * r));
        this.risers.setMatrixAt(side * 3 + r, m4.compose(knot.copy(base).lerp(e, 0.5), q.setFromUnitVectors(Y, dir.copy(down).negate()), scale.set(1, this.style.riser, 1)));
      }
    });
  }

  /** Largest distance between a drawn upper line end and its simulated hook, m. For tests. */
  mismatch(craft: THREE.Object3D): number {
    let worst = 0;
    this.canopy.lines.forEach((l, i) => {
      const s = this.canopy.sections[l.section]!;
      s.body.point(a.copy(s.hooks[l.row]!).multiply(this.canopy.scale(s, scale)), a).sub(craft.position).applyQuaternion(inv.copy(craft.quaternion).invert());
      worst = Math.max(worst, this.middle(this.rows[i]!, dir).distanceTo(a));
    });
    return worst;
  }

  dispose(): void {
    this.drape.dispose();
    this.object.removeFromParent();
    disposeTree(this.object);
  }
}

/** Bones whose own matrix already is in the mesh's local space. */
class DirectSkeleton extends THREE.Skeleton {
  private readonly offset = new THREE.Matrix4();
  override update(): void {
    this.bones.forEach((bone, i) => this.offset.multiplyMatrices(bone.matrix, this.boneInverses[i]!).toArray(this.boneMatrices as unknown as number[], i * 16));
    if (this.boneTexture) this.boneTexture.needsUpdate = true;
  }
}

const GORES = 18, DOME = 2.9, SKIRT = 1.25;
/** Round emergency parachute with lines meeting in one point at the origin. */
export class RoundMesh {
  readonly object = new THREE.Group();
  private static readonly RIM = 5.2;
  private readonly drape = new Drape(GORES * 2, 10, NYLON, true);
  private readonly cords = new Cords(GORES, 0xe4e1d6, 0.0025);
  /** Points of the net in the design shape. */
  private readonly shape: THREE.Vector3[] = [];

  constructor() {
    const H = RoundMesh.RIM, { sheet } = this.drape, rows = 14, round = GORES * 3;
    const dome = new THREE.SphereGeometry(DOME, round, rows, 0, TAU, 0, SKIRT).scale(1, 0.75, 1);
    const p = dome.attributes.position!, spots: number[] = [];
    const rimY = DOME * 0.75 * Math.cos(SKIRT);
    for (let i = 0; i < p.count; i++) {
      // Fabric bulges between the lines; the seams stay where the lines are sewn on.
      const angle = Math.atan2(p.getZ(i), p.getX(i)), low = clamp(1 - (p.getY(i) - rimY) / (DOME * 0.75));
      const k = 1 + 0.05 * low * Math.abs(Math.sin((angle * GORES) / 2));
      p.setXYZ(i, p.getX(i) * k, p.getY(i) + H - rimY, p.getZ(i) * k);
      spots.push(...this.drape.spot((i % (round + 1)) / round, Math.floor(i / (round + 1)) / rows));
    }
    dome.setAttribute('aCloth', new THREE.Float32BufferAttribute(spots, 2));
    dome.computeVertexNormals();
    for (let i = 0; i < sheet.n; i++) {
      const u = ((i % sheet.w) / sheet.w) * TAU, th = (Math.floor(i / sheet.w) / (sheet.h - 1)) * SKIRT;
      this.shape.push(new THREE.Vector3(-Math.cos(u) * Math.sin(th) * DOME, DOME * 0.75 * Math.cos(th) + H - rimY, Math.sin(u) * Math.sin(th) * DOME));
      this.shape[i]!.toArray(sheet.guide, i * 3);
    }
    sheet.cut();
    const m = new THREE.MeshStandardMaterial({ color: 0xf4f2ea, side: THREE.DoubleSide, roughness: 0.8 });
    m.onBeforeCompile = (sh) => this.drape.patch(sh, '1.', [DOME * TAU, DOME * SKIRT]);
    const mesh = new THREE.Mesh(dome, m), depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (sh) => this.drape.patch(sh, '1.', [1, 1], true);
    mesh.customDepthMaterial = depth;
    mesh.castShadow = true;
    this.object.add(mesh, this.cords.mesh);
    dome.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, H, 0), 5);
  }

  /** Lines start exactly at `anchor` and the canopy sits where the simulated body is. */
  update(dt: number, craft: THREE.Object3D, anchor: THREE.Vector3, body: THREE.Vector3, open: number, wind: THREE.Vector3): void {
    const { object, drape, drape: { sheet } } = this;
    inv.copy(craft.quaternion).invert();
    dir.copy(body).sub(craft.position).applyQuaternion(inv).sub(anchor);
    const l = Math.max(dir.length(), 0.2), k = lerp(0.07, 1, open);
    object.position.copy(anchor);
    object.quaternion.setFromUnitVectors(Y, dir.multiplyScalar(1 / l));
    object.scale.set(k, l / (RoundMesh.RIM + 0.9), k);
    object.updateMatrix();
    world.compose(craft.position, craft.quaternion, ONE).multiply(object.matrix);
    // Hardly ever quite still: the skirt breathes even when it is full.
    const slack = smoothstep(0.03, 0.5, 1 - open);
    drape.loosen(body, DOME * 2, (_, j) => Math.max(slack * lerp(0.4, 1, j / (sheet.h - 1)), 0.42 * smoothstep(0.55, 1, j / (sheet.h - 1))));
    this.shape.forEach((p, i) => a.copy(p).applyMatrix4(world).toArray(sheet.guide, i * 3));
    drape.update(dt, world, wind, null, Math.min(1, open * 1.15 + 0.12), 1);
    m4.copy(world).invert();
    this.cords.clear();
    for (let i = 0; i < GORES; i++) {
      const at = this.shape[(sheet.h - 1) * sheet.w + i * 2]!;
      sheet.stray(i / GORES, 1, stray.copy(at).applyMatrix4(world)).applyMatrix4(m4);
      this.cords.add(v.set(0, 0, 0), stray);
    }
    this.cords.done();
  }
}
