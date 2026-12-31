import * as THREE from 'three';
import { UP } from '@/core/three';
import { mulberry32, type Rng } from '@/core/random';
import { drawMoored, vessels } from '@/models/boats';
import { Flotilla } from '../../boats/fleet';
import { MeshBuilder, Pattern, type Finish } from '@/models/kit/meshBuilder';
import type { LayerModule } from '../../layer';
import { Chunks, Tiles } from '../chunks';

const TIMBER: Finish = { color: 0x8a7a66, rough: 0.9, pattern: Pattern.timber }, PILE: Finish = { color: 0x4f4538, rough: 0.95, pattern: Pattern.stone };
const CONCRETE: Finish = { color: 0x9b978e, rough: 0.92, pattern: Pattern.concrete }, STONE: Finish = { color: 0x7d776f, rough: 0.95, pattern: Pattern.stone }, STEEL: Finish = { color: 0x9aa1a5, rough: 0.45, metal: 0.8 };

type P = readonly [number, number];

/** Quays, jetties, floating piers and breakwaters from the map, a jetty for each boathouse, and the boats that lie there. */
const quays: LayerModule = {
  id: 'quays', order: 40, local: 'near',
  create({ field, sea }) {
    const { map } = field;
    if (!map || (!map.header.piers.length && !map.header.moor.length)) return null;
    const { frame, header, module } = map, tiles = new Tiles(700, () => new MeshBuilder()), boats: { kind: string; x: number; z: number; yaw: number; level: number }[] = [];
    const level = (x: number, z: number): number => field.waterLevel(x, z, field.height(x, z));
    const depth = (x: number, z: number): number => { const h = field.height(x, z); return field.waterLevel(x, z, h) - h; };
    const lay = (kind: string, x: number, z: number, yaw: number, y: number): void => {
      const c = Math.cos(yaw), s = Math.sin(yaw), l = vessels.get(kind).length * 0.45;
      if ([-l, 0, l].some((o) => !(depth(x - s * o, z - c * o) > 0.35))) return;
      if (boats.some((b) => Math.hypot(b.x - x, b.z - z) < 2.6)) return;
      boats.push({ kind, x, z, yaw, level: y });
    };
    const small = (rng: Rng, salt: boolean): string => drawMoored(rng, salt ? 'quay' : 'lake').id;
    /** A straight walkway from a to b, `w` wide, with its top `free` above the water. */
    const walk = (a: P, b: P, w: number, y: number, free: number, make: 'timber' | 'float' | 'concrete'): void => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 0.5) return;
      const m = tiles.at(a[0], a[1]), ry = Math.atan2(b[0] - a[0], b[1] - a[1]), x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
      if (make === 'concrete') { m.box(w, free + 4, l + w * 0.5, { x, y: y + free - (free + 4) / 2, z, ry }, CONCRETE); return; }
      m.box(w, 0.14, l, { x, y: y + free, z, ry }, TIMBER);
      if (make === 'float') { m.box(w * 0.94, 0.5, l * 0.98, { x, y: y + free - 0.3, z, ry }, { ...CONCRETE, color: 0x777a78 }); for (let s = 3; s < l; s += 12) m.rod([a[0] + dx * s - dz * w * 0.55, y - 4, a[1] + dz * s + dx * w * 0.55], [a[0] + dx * s - dz * w * 0.55, y + 2.1, a[1] + dz * s + dx * w * 0.55], 0.12, 0.12, STEEL, 8); return; }
      for (let s = 0.4; s < l; s += 2.8) for (const o of [-1, 1]) m.rod([a[0] + dx * s - dz * o * w * 0.44, y - 3.5, a[1] + dz * s + dx * o * w * 0.44], [a[0] + dx * s - dz * o * w * 0.44, y + free + (o > 0 ? 0.55 : -0.05), a[1] + dz * s + dx * o * w * 0.44], 0.11, 0.09, PILE, 6);
    };

    /** Floating pier of a marina: a gangway from the shore, fingers on both sides and a boat in most berths. */
    const pontoon = (p: P[], rng: Rng, y: number): void => {
      if (depth(...p[0]!) > depth(...p.at(-1)!)) p.reverse();
      for (let k = 1; k < p.length; k++) {
        const a = p[k - 1]!, b = p[k]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, on = (s: number, o: number): P => [a[0] + dx * s - dz * o, a[1] + dz * s + dx * o];
        let s0 = 0;
        while (s0 < l - 6 && !(depth(...on(s0, 0)) > 0.9)) s0 += 1;
        const lane = Math.min(l, s0 + 9);
        if (k === 1) walk(on(-1, 0), on(lane, 0), 1.6, y, 0.95, 'timber');
        walk(on(k === 1 ? lane : 0, 0), on(l, 0), 2.6, y, 0.45, 'float');
        for (let s = (k === 1 ? lane : 0) + 2.4; s < l - 1; ) {
          const wide = rng() < 0.3 ? 4.4 : 3.5;
          for (const side of [-1, 1]) {
            const { id: kind, length: long, beam } = drawMoored(rng, wide > 4 ? 'wide' : 'pontoon');
            walk(on(s - wide / 2, side * 1.3), on(s - wide / 2, side * (wide > 4 ? 9 : 6.6)), 0.55, y, 0.38, 'float');
            if (rng() < 0.84 && beam < wide - 0.4) lay(kind, ...on(s, side * (1.7 + long / 2)), Math.atan2(-dx, -dz) + side * Math.PI / 2 + (rng() < 0.7 ? 0 : Math.PI), y);
          }
          s += wide;
        }
      }
    };

    header.moor.forEach(([e, n, course, lvl, kind, length], i) => {
      const { x, z } = frame.spot(e, n), a = course / 1000 - frame.turn, dx = Math.sin(a), dz = -Math.cos(a), y = lvl / 10, rng = mulberry32(i * 7 + 3), salt = y < 0.5;
      const at = (s: number, o: number): P => [x + dx * s - dz * o, z + dz * s + dx * o];
      if (kind === 0) {
        const l = length * (0.8 + rng() * 0.6);
        walk(at(-4, 0), at(l, 0), 1.7, y, salt ? 1.1 : 0.65, 'timber');
        const boat = small(rng, false), h = vessels.get(boat), side = rng() < 0.5 ? 1 : -1;
        if (rng() < 0.8) lay(boat, ...at(l - vessels.get(boat).length * 0.45, side * (0.95 + h.beam / 2)), -a + (rng() < 0.5 ? 0 : Math.PI), y);
        return;
      }
      // Small marina: a gangway, a floating pier and boats nose in on both sides.
      walk(at(-5, 0), at(7, 0), 1.6, y, 0.6, 'timber');
      walk(at(7, 0), at(7 + length, 0), 2.4, y, 0.42, 'float');
      for (let s = 10; s < 5 + length; s += 3.4) for (const side of [-1, 1]) {
        walk(at(s - 1.7, side * 1.2), at(s - 1.7, side * 6.4), 0.5, y, 0.36, 'float');
        if (rng() < 0.22) continue;
        const boat = small(rng, salt), long = vessels.get(boat).length;
        if (vessels.get(boat).beam < 2.7) lay(boat, ...at(s, side * (1.6 + long / 2)), -a + side * Math.PI / 2 + (rng() < 0.75 ? 0 : Math.PI), y);
      }
    });

    header.piers.forEach((pier, i) => {
      const p: P[] = [], rng = mulberry32(i * 13 + 5);
      for (let k = 0; k < pier.p.length; k += 2) { const { x, z } = frame.spot(pier.p[k]!, pier.p[k + 1]!); p.push([x, z]); }
      let y = -Infinity;
      for (const q of p) for (const [ox, oz] of [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]] as const) y = Math.max(y, level(q[0] + ox, q[1] + oz));
      if (y === -Infinity) return;
      const salt = y < 0.5, floats = pier.float, free = floats ? 0.45 : salt ? 1.6 : 0.8;
      if (pier.kind === 'breakwater') {
        for (let k = 1; k < p.length; k++) {
          const a = p[k - 1]!, b = p[k]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          for (let s = 0; s < l; s += 2.2) for (const o of [-3.2, -1.1, 1.1, 3.2]) {
            const t = s / l, r = 1 + rng() * 0.8, w = o + rng() - 0.5;
            tiles.at(a[0], a[1]).sphere(r, { x: a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / l) * w, y: y + 2 - Math.abs(o) * 0.75 + rng() * 0.5, z: a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / l) * w, ry: rng() * 6, rx: rng() * 6 }, STONE, 1.2, 0.8, 1);
          }
        }
        return;
      }
      if (pier.area) {
        const shape = p.slice(0, -1).map(([x, z]) => new THREE.Vector2(x, -z));
        if (THREE.ShapeUtils.area(shape) < 0) shape.reverse();
        const deep = floats ? 0.8 : 5, g = new THREE.ExtrudeGeometry(new THREE.Shape(shape), { depth: deep, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y + free - deep, 0);
        tiles.at(...p[0]!).geo(g, pier.kind === 'quay' ? CONCRETE : TIMBER);
      } else if (salt && pier.kind !== 'quay' && p.length > 1 && Math.hypot(p[0]![0] - p.at(-1)![0], p[0]![1] - p.at(-1)![1]) > 34) { pontoon(p, rng, y); return; }
      else for (let k = 1; k < p.length; k++) walk(p[k - 1]!, p[k]!, pier.kind === 'quay' ? 4 : 2.3, y, free, floats ? 'float' : pier.kind === 'quay' ? 'concrete' : 'timber');
      // Boats lie alongside, wherever it is deep enough.
      const busy = pier.bare ? 0 : (module.boats ?? 0.5);
      for (let k = 1; k < p.length; k++) {
        const a = p[k - 1]!, b = p[k]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
        for (let s = 3; s < l - 1; ) {
          const kind = small(rng, salt), long = vessels.get(kind).length, beam = vessels.get(kind).beam, off = (pier.area ? 0.35 : pier.kind === 'quay' ? 2.4 : 1.4) + beam / 2;
          if (rng() < busy) for (const side of pier.area ? [-1, 1] : rng() < 0.5 ? [-1, 1] : [1]) lay(kind, a[0] + dx * (s + long / 2) - dz * side * off, a[1] + dz * (s + long / 2) + dx * side * off, Math.atan2(-dx, -dz) + (rng() < 0.5 ? 0 : Math.PI), y);
          s += long + 1.5;
        }
      }
    });

    const chunks = new Chunks(), fleet = new Flotilla(boats.map((b) => b.kind));
    chunks.addTiles(tiles, 5000);
    chunks.group.add(fleet);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), tilt = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), axis = new THREE.Vector3(0, 0, 1);
    let time = 0;
    return {
      object: chunks.group,
      update(dt, camera) {
        time += dt;
        chunks.update(camera);
        fleet.begin();
        for (const b of boats) {
          const d = Math.hypot(b.x - camera.x, b.z - camera.z, camera.y - b.level);
          if (d > 5000) continue;
          const k = Math.min(1, 6 / vessels.get(b.kind).length), rock = Math.sin(time * 1.5 + b.x) * 0.025 * k;
          v.set(b.x, b.level > 0.5 ? b.level + rock * 0.8 : d < 1500 ? sea.at(b.x, b.z).height * 0.5 : 0, b.z);
          fleet.place(b.kind, m.compose(v, q.setFromAxisAngle(UP, b.yaw).multiply(tilt.setFromAxisAngle(axis, rock)), one), d);
        }
        fleet.end();
      },
      dispose: () => chunks.dispose(),
    };
  },
};
export default quays;
