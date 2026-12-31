import * as THREE from 'three';
import { buses as models, busShape, BUS_LENGTH } from '@/models/buses';
import { finishMaterial } from '@/models/kit/finishMaterial';
import { MeshBuilder } from '@/models/kit/meshBuilder';
import { turnTo } from '@/core/math';
import type { LinePoint } from '../../features/polyline';
import { smoothLine } from '../../features/polyline';
import { Fleet } from '../common';
import { onDuty, Way } from '../ways';
import type { LayerModule } from '../../layer';

const LANE = 1.6;

/** Buses in regular service, on time, along the roads of the map. */
const buses: LayerModule = {
  id: 'buses', order: 15,
  create({ field, clock }) {
    const { map } = field, table = map?.module.timetable;
    if (!map || !map.header.buses?.length || !table) return null;
    // Height and bridges come from the roads; the route itself is only a line on the map.
    const cells = new Map<string, LinePoint[]>(), C = 24;
    for (const r of field.features.plan.routes) if (r.kind !== 'rail') for (const p of r.points) { const k = `${Math.floor(p.x / C)},${Math.floor(p.z / C)}`, l = cells.get(k); if (l) l.push(p); else cells.set(k, [p]); }
    const road = (x: number, z: number): LinePoint | null => {
      let best: LinePoint | null = null, d = 30;
      const i = Math.floor(x / C), j = Math.floor(z / C);
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const p of cells.get(`${i + u},${j + v}`) ?? []) { const q = Math.hypot(p.x - x, p.z - z); if (q < d) { d = q; best = p; } }
      return best;
    };
    const ways = new Map<string, Way>();
    for (const b of map.header.buses) {
      const raw = b.p[0].map((e, i) => map.frame.spot(e, b.p[1][i]!));
      const line = smoothLine(raw, 1).map((p, i): LinePoint => { if (b.road) return { ...p, y: b.road[0][i]! / 10, w: b.road[1][i]! / 10, bed: b.road[2][i]!, left: 0, right: 0 }; const r = road(p.x, p.z); return { ...p, y: r ? r.y : field.height(p.x, p.z), w: r ? r.w : 3, bed: r ? r.bed : 1, left: 0, right: 0 }; });
      // Open ground between two points of the road is as high as the ground there.
      const way = new Way(line);
      for (const [name, at] of b.stops) way.stops.set(name, way.nearest(raw[at]!.x, raw[at]!.z).s);
      ways.set(b.id, way);
    }
    const work = onDuty(table, 'bus', (l) => ways.get(l.route ?? l.id) ?? null);
    if (!work.length) return null;
    const group = new THREE.Group(), pools = new Map<string, Fleet[]>();
    for (const id of new Set(work.map((d) => d.vehicle))) {
      const make = (): THREE.BufferGeometry => busShape(models.get(id)).build(), n = work.filter((d) => d.vehicle === id).length;
      const pair = [new Fleet(make(), n, finishMaterial), new Fleet(MeshBuilder.coarse(make), n, finishMaterial)];
      pools.set(id, pair); group.add(...pair.map((f) => f.mesh));
    }
    const slot = new Map<string, number>(), mine = work.map((d) => { const k = slot.get(d.vehicle) ?? 0; slot.set(d.vehicle, k + 1); return { duty: d, slot: k, heading: NaN }; });
    const f = new THREE.Vector3(), r = new THREE.Vector3();
    return {
      object: group,
      update(dt, camera) {
        const now = clock() % 86400;
        for (const m of mine) {
          const [near, far] = pools.get(m.duty.vehicle)! as [Fleet, Fleet], w = m.duty.at(now), half = BUS_LENGTH * 0.27;
          near.hide(m.slot); far.hide(m.slot);
          if (!w) { m.heading = NaN; continue; }
          const { path } = w.trip, s = Math.min(Math.max(w.s, half + 0.5), path.length - half - 0.5), a = path.sample(s + w.dir * half, f), b = path.sample(s - w.dir * half, r);
          if (!a || !b || a[2] && b[2]) continue;
          const want = Math.atan2(f.x - r.x, -(f.z - r.z)), pitch = Math.atan2(f.y - r.y, half * 2);
          m.heading = Number.isNaN(m.heading) ? want : m.heading + turnTo(m.heading, want) * Math.min(1, dt * 4);
          f.add(r).multiplyScalar(0.5);
          const d = f.distanceTo(camera);
          if (d > 6000) continue;
          const lane = Math.min(LANE, path.line[0]!.w * 0.5);
          f.x += Math.cos(want) * lane; f.z += Math.sin(want) * lane; f.y += 0.06;
          (d < 260 ? near : far).put(m.slot, f, m.heading, pitch);
        }
      },
    };
  },
};
export default buses;
