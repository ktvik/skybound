import * as THREE from 'three';
import { UP } from '@/core/three';
import { turnTo } from '@/core/math';
import { mulberry32, range } from '@/core/random';
import { drawMoored, drawVessel, vessels } from '@/models/boats';
import { Flotilla } from '../../boats/fleet';
import { harbourYaw, toWorld } from '../../harbour/plan';
import { Wakes } from '../../boats/wake';
import type { LayerModule } from '../../layer';

const big = (id: string): boolean => vessels.get(id).length > 40;

interface Boat { kind: string; x: number; z: number; /** Level of the water it floats on, m. */ level: number; heading: number; want: number; think: number; tack: number }

/** Pleasure craft, sails, fishing boats and ships at sea, and boats at their berths. */
const boats: LayerModule = {
  id: 'boats', order: 40,
  create({ field, rng, sea, weather }) {
    const { harbour } = field.features, list: Boat[] = [];
    const below = (x: number, z: number): number => { const h = field.height(x, z); return field.waterLevel(x, z, h) - h; };
    const free = (x: number, z: number, depth: number): boolean => below(x, z) > depth;
    for (let i = 0; i < (field.map ? 4000 : 1600) && list.length < 30; i++) {
      let kind = drawVessel(rng, (v) => v.cruise?.share).id;
      const huge = big(kind), near = harbour && !huge && (kind === 'rowboat' || rng() < 0.5);
      const c = near ? { x: harbour.x + harbour.nx * 800, z: harbour.z + harbour.nz * 800, r: kind === 'rowboat' ? 650 : 1500 } : { x: 0, z: 0, r: huge ? 11000 : field.map ? 7500 : 6000 };
      const x = c.x + range(rng, -1, 1) * c.r, z = c.z + range(rng, -1, 1) * c.r;
      const level = field.waterLevel(x, z, field.height(x, z));
      if (level > 0.5) { kind = drawVessel(rng, (v) => v.cruise?.lake).id; if (list.filter((b) => b.level === level).length > 15) continue; }
      if (level === -Infinity || !free(x, z, vessels.get(kind).cruise!.depth) || (huge && (Math.hypot(x, z) < 2500 || list.filter((b) => big(b.kind)).length > 3))) continue;
      const heading = rng() * 6.283;
      list.push({ kind, x, z, level: Math.max(0, level), heading, want: heading, think: 0, tack: 1 });
    }
    // Berths along pontoons and quays.
    const berths: { kind: string; x: number; z: number; yaw: number }[] = [];
    if (harbour) {
      const yaw = harbourYaw(harbour);
      for (const b of harbour.boats) {
        const h = drawMoored(mulberry32(b.seed), harbour.kind === 'fishing' ? 'fishing' : 'quay'), kind = h.id, [x, z] = toWorld(harbour, b.u, b.v);
        if (field.height(x, z) > -h.draft - 0.5 || h.length > 11 && harbour.kind !== 'fishing') continue;
        berths.push({ kind, x, z, yaw: yaw + (((b.u % 2) + 2) % 2 > 1 ? Math.PI / 2 : -Math.PI / 2) });
      }
      // Working boats lie alongside the quay.
      const quay = harbour.structures[0]!;
      for (let u = -quay.lu / 2 + 9; u < quay.lu / 2 - 6; u += 15) {
        if (rng() < 0.35) continue;
        const h = drawMoored(rng, harbour.kind === 'marina' ? 'pontoon' : 'fishing'), kind = h.id, [x, z] = toWorld(harbour, u, h.beam / 2 + 0.45);
        if (field.height(x, z) < -h.draft - 0.4 && berths.every((b) => Math.hypot(b.x - x, b.z - z) > 12)) berths.push({ kind, x, z, yaw: yaw + (rng() < 0.5 ? 1 : -1) * Math.PI / 2 });
      }
    }
    if (!list.length && !berths.length) return null;

    const group = new THREE.Group(), moving = new Flotilla(list.map((b) => b.kind), true), resting = new Flotilla(berths.map((b) => b.kind)), wakes = new Wakes(list.length);
    group.add(moving, resting, wakes.mesh);
    const v = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), tilt = new THREE.Quaternion(), n = new THREE.Vector3(), size = new THREE.Vector3();
    /** Floats a hull on the sea and hands it to its fleet. Long hulls span the waves and move less. */
    const float = (f: Flotilla, b: { kind: string; x: number; z: number; level?: number }, yaw: number, heel: number, camera: THREE.Vector3, calm: number, mirror = 1): void => {
      const d = Math.hypot(b.x - camera.x, camera.y - (b.level ?? 0), b.z - camera.z), k = Math.min(1, 6 / vessels.get(b.kind).length) * calm;
      v.set(b.x, b.level ?? 0, b.z); q.setFromAxisAngle(UP, yaw);
      if (b.level) {
        // Lakes only rock them a little.
        const t = time * 1.6 + b.x;
        v.y += Math.sin(t) * 0.03 * k;
        q.multiply(tilt.setFromAxisAngle(n.set(0, 0, 1), Math.sin(t * 0.83) * 0.03 * k));
      } else if (d < 2500) {
        const s = sea.at(b.x, b.z);
        v.y = s.height * Math.min(1, k * 1.6);
        q.premultiply(tilt.setFromUnitVectors(UP, n.set(s.nx * 0.6 * k, 1, s.nz * 0.6 * k).normalize()));
      }
      if (heel) q.multiply(tilt.setFromAxisAngle(n.set(0, 0, 1), heel));
      f.place(b.kind, m.compose(v, q, size.set(mirror, 1, 1)), d);
    };
    let time = 0;
    return {
      object: group,
      update(dt, camera) {
        time += dt;
        moving.begin(); resting.begin();
        const wind = weather.wind, breeze = Math.hypot(wind.x, wind.z), windTo = Math.atan2(wind.x, -wind.z);
        list.forEach((b, i) => {
          const { cruise, length: long } = vessels.get(b.kind), c = cruise!;
          b.think -= dt;
          if (b.think <= 0) {
            b.think = 1.5 + (i % 7) * 0.2;
            // Look ahead and steer for the deepest water when land comes near.
            const look = 60 + long * 3 + c.speed * 12;
            if (!free(b.x + Math.sin(b.want) * look, b.z - Math.cos(b.want) * look, c.depth)) {
              let best = b.want, low = Infinity;
              for (let k = -7; k <= 8; k++) {
                const a = b.heading + k * 0.393, h = -Math.min(30, below(b.x + Math.sin(a) * look, b.z - Math.cos(a) * look)) + Math.abs(k) * 0.4;
                if (h < low) { low = h; best = a; }
              }
              b.want = best;
            } else if (i % 3 === 0) b.want += Math.sin(time * 0.1 + i) * 0.05;
            // No boat sails straight into the wind.
            const off = turnTo(windTo + Math.PI, b.want);
            if (c.sail && breeze > 1 && Math.abs(off) < 0.75) b.want = windTo + Math.PI + 0.8 * (Math.sign(off) || 1);
          }
          const turn = turnTo(b.heading, b.want), pace = c.sail ? c.speed * Math.min(1.35, 0.25 + breeze * 0.16) : c.speed;
          b.heading += Math.sign(turn) * Math.min(Math.abs(turn), (0.35 / (1 + long / 25)) * dt);
          b.x += Math.sin(b.heading) * pace * dt;
          b.z -= Math.cos(b.heading) * pace * dt;
          const far = Math.hypot(b.x - camera.x, b.z - camera.z);
          if (far > 15000) { wakes.hide(i); return; }
          // Sails go out to leeward; the model carries them to starboard.
          const lee = Math.sin(turnTo(b.heading, windTo)), side = c.sail && lee < 0 ? -1 : 1;
          if (Math.abs(lee) > 0.12) b.tack = side;
          float(moving, b, -b.heading, c.sail ? -b.tack * Math.min(0.3, breeze * 0.022) * Math.abs(lee) / (1 + long / 30) : 0, camera, 1, c.sail ? b.tack : 1);
          wakes.put(i, b.x, b.level, b.z, b.heading, long, long * 2 + pace * 5);
        });
        for (const b of berths) if (Math.hypot(b.x - camera.x, b.z - camera.z) < 6000) float(resting, b, b.yaw, 0, camera, 0.45);
        moving.end(); resting.end();
      },
    };
  },
};
export default boats;
