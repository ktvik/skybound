// Ported from the boat simulator.
import { Color, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, Euler, type BufferGeometry } from 'three';
import { MeshBuilder, Pattern, type Finish } from '@/models/kit/meshBuilder';
import { finishMaterial } from '@/models/kit/finishMaterial';
import { mulberry32, pick, range, type Rng } from '@/core/random';
import { BOLLARD_INSET, bollardsOf, harbourYaw, toWorld, type Harbour, type Structure } from './plan';

const CONCRETE: Finish = { color: 0x9b978e, rough: 0.92, pattern: Pattern.concrete };
const TIMBER: Finish = { color: 0x8a7a66, rough: 0.9, pattern: Pattern.timber };
const PILE: Finish = { color: 0x4f4538, rough: 0.95, pattern: Pattern.stone };
const IRON: Finish = { color: 0x23282b, rough: 0.5, metal: 0.6 };
const GALV: Finish = { color: 0x9aa1a5, rough: 0.45, metal: 0.8 };
const RUBBER: Finish = { color: 0x15171a, rough: 0.85 };

const boulderGeometry = (): BufferGeometry => {
  const g = new IcosahedronGeometry(1, 1);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.95 + 0.22 * Math.sin(x * 5.1 + y * 3.7) * Math.cos(z * 4.3 - y * 2.9);
    const c = (q: number): number => Math.max(-0.72, Math.min(0.72, q * k));
    p.setXYZ(i, c(x), c(y) * 0.8, c(z));
  }
  g.computeVertexNormals();
  return new MeshBuilder().geo(g, { color: 0x827b74, rough: 0.95, pattern: Pattern.stone, tint: 1 }).build();
};
let boulder: BufferGeometry | undefined;

const addBollards = (b: MeshBuilder, s: Structure): void => {
  for (const u of bollardsOf(s)) {
    const z = s.v + s.lv / 2 - BOLLARD_INSET;
    b.rod([u, s.top, z], [u, s.top + 0.42, z], 0.14, 0.12, IRON).sphere(0.19, { x: u, y: s.top + 0.45, z }, IRON, 1, 0.6, 1);
  }
};

const addStructure = (b: MeshBuilder, s: Structure): void => {
  const y = s.top - s.height / 2;
  if (s.kind === 'concrete') {
    b.box(s.lu, s.height, s.lv, { x: s.u, y, z: s.v }, CONCRETE);
    b.box(s.lu, 0.28, 0.35, { x: s.u, y: s.top + 0.06, z: s.v + s.lv / 2 - 0.17 }, { ...CONCRETE, color: 0xb0aca2 });
    for (let u = -s.lu / 2 + 2; u < s.lu / 2; u += 4) {
      b.rod([s.u + u, s.top - 0.2, s.v + s.lv / 2 + 0.12], [s.u + u, -0.5, s.v + s.lv / 2 + 0.12], 0.13, 0.13, RUBBER);
    }
    addBollards(b, s);
  } else if (s.kind === 'timber') {
    b.box(s.lu, 0.16, s.lv, { x: s.u, y: s.top - 0.08, z: s.v }, TIMBER);
    for (const e of [-1, 1]) b.box(s.lu, 0.24, 0.2, { x: s.u, y: s.top - 0.24, z: s.v + e * (s.lv / 2 - 0.3) }, TIMBER);
    b.box(s.lu, 0.18, 0.2, { x: s.u, y: s.top + 0.1, z: s.v + s.lv / 2 - 0.12 }, TIMBER);
    for (let u = -s.lu / 2 + 0.6; u <= s.lu / 2; u += 3) for (const e of [-0.1, 1]) b.rod([s.u + u, -6, s.v + e * (s.lv / 2 - 0.25)], [s.u + u, s.top + (e > 0 && Math.round(u * 3) % 2 ? 0.7 : -0.1), s.v + e * (s.lv / 2 - 0.25)], 0.16, 0.14, PILE);
    addBollards(b, s);
  } else {
    b.box(s.lu, 0.1, s.lv, { x: s.u, y: s.top, z: s.v }, s.lu > s.lv ? { ...GALV, rough: 0.6 } : TIMBER);
    b.box(s.lu * 0.92, s.height * 0.7, s.lv * 0.98, { x: s.u, y: s.top - s.height * 0.4, z: s.v }, { ...CONCRETE, color: 0x777a78 });
    if (s.lv > 10) {
      for (let v = -s.lv / 2 + 1; v < s.lv / 2; v += 9) b.rod([s.u, -6, s.v + v], [s.u, 2.6, s.v + v], 0.17, 0.17, GALV, 10);
      for (let v = -s.lv / 2 + 5; v < s.lv / 2; v += 13) {
        b.box(0.18, 1, 0.18, { x: s.u + 0.9, y: s.top + 0.5, z: s.v + v }, { color: 0xe8e8e4, rough: 0.4 });
        b.box(0.2, 0.1, 0.2, { x: s.u + 0.9, y: s.top + 0.95, z: s.v + v }, { color: 0xffe2b0, glow: 2 });
      }
    }
  }
};

const lampPost = (b: MeshBuilder, u: number, y: number, v: number): void => {
  b.rod([u, y, v], [u, y + 5.2, v], 0.07, 0.05, IRON);
  b.rod([u, y + 5.1, v], [u, y + 5.35, v + 1], 0.04, 0.04, IRON);
  b.sphere(0.2, { x: u, y: y + 5.22, z: v + 1 }, { color: 0xffd9a0, glow: 3, rough: 0.3 }, 1, 0.5, 1);
};


/** Quays, pontoons, moles of blasted rock and what stands on them. */
export class HarbourView extends Group {
  /** Lamps, for the glow around them at night. */
  readonly lights: Vector3[] = [];
  constructor(readonly harbour: Harbour, height: (x: number, z: number) => number) {
    super();
    const h = harbour;
    const b = new MeshBuilder();
    const rng = mulberry32(Math.abs(Math.round(h.x * 7 + h.z * 13)) + 1);
    for (const s of h.structures) addStructure(b, s);
    const quay = h.structures[0];
    if (quay) {
      for (let u = -quay.lu / 2 + 8; u < quay.lu / 2; u += 22) {
        lampPost(b, u, quay.top, quay.v - 2.5);
        const [x, z] = toWorld(h, u, quay.v - 1.5);
        this.lights.push(new Vector3(x, quay.top + 5.2, z));
      }
      for (let i = 0; i < quay.lu / 9; i++) {
        const u = range(rng, -quay.lu / 2 + 3, quay.lu / 2 - 3), v = quay.v - range(rng, 1.2, 3.2);
        const t = rng();
        if (t < 0.4) b.box(0.8, 0.34, 0.55, { x: u, y: quay.top + 0.17, z: v, ry: range(rng, -0.4, 0.4) }, { color: pick(rng, [0x2d6fa3, 0xb8452a, 0xd8d4c8]), rough: 0.6 });
        else if (t < 0.7) b.rod([u, quay.top, v], [u, quay.top + 0.9, v], 0.29, 0.29, { color: pick(rng, [0x2f5f8a, 0x8c3a24, 0x3c4a42]), rough: 0.5 }, 14);
        else b.geo(new IcosahedronGeometry(0.42, 1).scale(1.3, 0.45, 1.1).translate(u, quay.top + 0.15, v), { color: 0x2f6b52, rough: 0.98, pattern: Pattern.stone });
      }
      if (h.kind === 'town' || h.kind === 'marina') {
        b.rod([-6, quay.top, quay.v - 3], [-6, quay.top + 9, quay.v - 3], 0.07, 0.03, { color: 0xf2f2ee, rough: 0.4 });
        for (const u of [-24, 22]) {
          b.box(0.1, 1.5, 0.1, { x: u, y: quay.top + 0.75, z: quay.v - 2.2 }, { color: 0xb42318 });
          b.tube(Array.from({ length: 10 }, (_, i) => [u + Math.sin(i * 0.628) * 0.32, quay.top + 1.15 + Math.cos(i * 0.628) * 0.32, quay.v - 2.1] as const), 0.06, { color: 0xe2571f, rough: 0.5 }, 6, true);
        }
      }
    }
    this.addMoles(b, height, rng);
    const mesh = new Mesh(b.build(), finishMaterial);
    mesh.position.set(h.x, 0, h.z);
    mesh.rotation.y = harbourYaw(h);
        this.add(mesh);
  }

  private addMoles(b: MeshBuilder, height: (x: number, z: number) => number, rng: Rng): void {
    const h = this.harbour;
    const mats: Matrix4[] = [];
    for (const m of h.moles) {
      for (let i = 1; i < m.points.length; i++) {
        const [u0, v0] = m.points[i - 1]!, [u1, v1] = m.points[i]!;
        const len = Math.hypot(u1 - u0, v1 - v0);
        const ry = Math.atan2(u1 - u0, v1 - v0);
        if (m.concrete) {
          b.box(4.4, 3.4, len + 2, { x: (u0 + u1) / 2, y: m.crest - 1.7, z: (v0 + v1) / 2, ry }, CONCRETE);
          b.box(0.5, 1.1, len + 2, { x: (u0 + u1) / 2 - Math.cos(ry) * 1.9 * Math.sign(u0 || 1) * -1, y: m.crest + 0.5, z: (v0 + v1) / 2 + Math.sin(ry) * 1.9 * Math.sign(u0 || 1) * -1, ry }, CONCRETE);
        }
        for (let d = 0; d < len; d += 1.5) for (let k = 0; k < 4; k++) {
          const off = range(rng, -6.4, 6.4);
          if (m.concrete && Math.abs(off) < 2.8) continue;
          const u = u0 + ((u1 - u0) * d) / len + Math.cos(ry) * off, v = v0 + ((v1 - v0) * d) / len - Math.sin(ry) * off;
          const [x, z] = toWorld(h, u, v);
          const y = height(x, z);
          if (y < -2.6) continue;
          const s = range(rng, 0.55, 1.15);
          mats.push(new Matrix4().compose(new Vector3(x, y + s * 0.12, z), new Quaternion().setFromEuler(new Euler(rng() * 6, rng() * 6, rng() * 6)), new Vector3(s * range(rng, 0.8, 1.35), s, s)));
        }
      }
      const [u, v] = m.points[m.points.length - 1]!;
      const port = u < 0;
      const col = port ? 0xb81f1a : 0x1c7a45;
      b.rod([u, m.crest - 0.6, v], [u, m.crest + 3.4, v], 0.5, 0.34, { color: col, rough: 0.4 }, 14);
      b.rod([u, m.crest + 3.4, v], [u, m.crest + 3.55, v], 0.6, 0.6, { color: 0xe8e8e8, rough: 0.4 }, 14);
      b.rod([u, m.crest + 3.55, v], [u, m.crest + 4.1, v], 0.2, 0.2, { color: port ? 0xff3322 : 0x22ff77, glow: 3, rough: 0.2 }, 10);
      const [x, z] = toWorld(h, u, v);
      this.lights.push(new Vector3(x, m.crest + 3.85, z));
    }
    if (!mats.length) return;
    const inst = new InstancedMesh((boulder ??= boulderGeometry()), finishMaterial, mats.length);
    const c = new Color();
    mats.forEach((mm, i) => {
      inst.setMatrixAt(i, mm);
      inst.setColorAt(i, c.setScalar(0.7 + (i * 0.618 % 1) * 0.5));
    });
    inst.computeBoundingSphere();
    this.add(inst);
  }
}
