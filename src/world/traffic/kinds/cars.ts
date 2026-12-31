import * as THREE from 'three';
import { turnTo } from '@/core/math';
import { pick, range } from '@/core/random';
import { Fleet, Track } from '../common';
import type { Route } from '../../features/routes';
import type { LayerModule } from '../../layer';

const PAINT = [0xb8bcc0, 0x1d2024, 0xe6e6e2, 0x7a1b18, 0x24436b, 0x5a6068, 0x2f4a3a, 0xe6e6e2, 0x9aa0a6];
const LANE = 1.55;

interface Plan { route: number; track: Track; s: number; dir: number; speed: number; loop: boolean; kind: string }
interface Car extends Plan { fleet: Fleet; slot: number; heading: number }

/** Cars, vans and lorries keeping right on every road. */
const cars: LayerModule = {
  id: 'cars', order: 10,
  create({ field, models, rng }) {
    const { features } = field, squares = !!field.map?.header.tiles, most = field.map ? 320 : 170;
    if (!squares && !features.plan.routes.some((r) => r.kind !== 'rail')) return null;
    const group = new THREE.Group(), list: Car[] = [], fleets = new Map<string, Fleet>(), free = new Map<string, number[]>();
    const plan = (route: number, r: Route): Plan[] => {
      if (r.kind === 'rail') return [];
      const track = new Track(r.points), out: Plan[] = [];
      // One speed per road keeps cars from driving through each other.
      const speed = r.speed ?? (r.kind === 'road' ? range(rng, 16, 22) : 8);
      // Counted traffic, spread evenly over both directions.
      const gap = r.flow === undefined ? (r.kind === 'road' ? 420 : 1100) : r.flow > 0 ? Math.max(35, (speed * 3600) / (r.oneWay ? r.flow : r.flow / 2)) : Infinity;
      if (gap === Infinity || track.length < 150) return [];
      for (const dir of r.oneWay ? [1] : [1, -1]) for (let s = rng() * gap; s < track.length; s += gap * range(rng, 0.35, 1.7)) out.push({ route, track, s, dir, speed, loop: !!r.oneWay, kind: r.kind === 'road' ? pick(rng, ['sedan', 'sedan', 'suv', 'suv', 'van', 'lorry']) : pick(rng, ['suv', 'van']) });
      return out;
    };
    const enter = (p: Plan): void => {
      const slot = free.get(p.kind)!.pop();
      if (slot === undefined) return;
      const fleet = fleets.get(p.kind)!;
      fleet.paint(slot, pick(rng, PAINT));
      list.push({ ...p, fleet, slot, heading: NaN });
    };
    let seen = -1, share = 0;
    const driven = new Set<number>();
    /** Roads come and go with the squares of the map, and the cars on them. */
    const follow = (): void => {
      if (seen === features.version) return;
      seen = features.version;
      const { routes } = features.known();
      for (let i = list.length; i--; ) { const c = list[i]!; if (!routes.has(c.route)) { c.fleet.hide(c.slot); free.get(c.kind)!.push(c.slot); list.splice(i, 1); } }
      for (const k of driven) if (!routes.has(k)) driven.delete(k);
      let fresh = [...routes].filter(([k]) => !driven.has(k)).flatMap(([k, r]) => { driven.add(k); return plan(k, r); });
      if (!share) {
        // No more than can be kept moving; roads that turn up later get as large a part of their traffic.
        share = Math.min(1, most / Math.max(1, fresh.length));
        if (fresh.length > most) { fresh.sort(() => rng() - 0.5); fresh.length = most; }
        for (const k of ['sedan', 'suv', 'van', 'lorry'] as const) {
          const n = Math.ceil(fresh.filter((p) => p.kind === k).length * (squares ? 1.5 : 1)) + (squares ? 12 : 0);
          if (!n) continue;
          const f = new Fleet(models.get(k)!, n);
          fleets.set(k, f); free.set(k, Array.from({ length: n }, (_, i) => n - 1 - i)); group.add(f.mesh);
        }
      } else fresh = fresh.filter(() => rng() < share);
      fresh.forEach(enter);
    };
    follow();
    if (!list.length && !squares) return null;
    const v = new THREE.Vector3();
    return {
      object: group,
      update(dt, camera) {
        follow();
        for (const c of list) {
          c.s += c.dir * c.speed * dt;
          if (c.s <= 0.5 || c.s >= c.track.length - 0.5) { if (c.loop) { c.s = 1; c.heading = NaN; } else { c.dir *= -1; c.s = Math.min(Math.max(c.s, 1), c.track.length - 1); } }
          const at = c.track.sample(c.s, v);
          if (!at || at[2] || Math.hypot(v.x - camera.x, v.z - camera.z) > 3800) { c.fleet.hide(c.slot); continue; }
          const heading = c.dir > 0 ? at[0] : at[0] + Math.PI;
          c.heading = Number.isNaN(c.heading) ? heading : c.heading + turnTo(c.heading, heading) * Math.min(1, dt * 5);
          const lane = c.loop ? 0 : Math.min(LANE, c.track.line[0]!.w * 0.48);
          v.x += Math.cos(heading) * lane; v.z += Math.sin(heading) * lane; v.y += 0.06;
          c.fleet.put(c.slot, v, c.heading, at[1] * c.dir);
        }
      },
    };
  },
};
export default cars;
