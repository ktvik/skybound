import * as THREE from 'three';
import { harrow } from '@/models/vehicles/harrow';
import { turnTo } from '@/core/math';
import { range } from '@/core/random';
import { PLOT_DEPTH, PLOT_U, PLOT_V, plotAt } from '../../features/fields';
import { Fleet } from '../common';
import type { LayerModule } from '../../layer';

const IMPLEMENT = 6;

/** Tractors working their way up and down the rows, implement in tow. */
const tractors: LayerModule = {
  id: 'tractors', order: 30,
  create({ field, models, rng }) {
    const jobs: { cx: number; cz: number; long: { x: number; z: number }; across: { x: number; z: number }; half: number; lanes: number; s: number; speed: number; heading: number }[] = [];
    for (let i = 0; i < 900 && jobs.length < 22; i++) {
      const x = range(rng, -4600, 4600), z = range(rng, -4600, 4600), p = plotAt(x, z);
      if (p.crop === 'pasture' || p.crop === 'meadow' || p.crop === 'rape') continue;
      if (field.features.fields.at(p.cx, p.cz) < 1 || field.features.roadDistance(p.cx, p.cz) < 90 || field.features.waterDistance(p.cx, p.cz) < 110) continue;
      if (jobs.some((j) => Math.hypot(j.cx - p.cx, j.cz - p.cz) < 700)) continue;
      const long = p.alongY ? PLOT_U : PLOT_V, across = p.alongY ? PLOT_V : PLOT_U;
      const length = p.alongY ? p.width : PLOT_DEPTH, width = p.alongY ? PLOT_DEPTH : p.width;
      jobs.push({ cx: p.cx, cz: p.cz, long, across, half: length / 2 - 16, lanes: Math.floor((width - 24) / IMPLEMENT), s: rng() * 4000, speed: range(rng, 2.6, 3.8), heading: NaN });
    }
    if (!jobs.length) return null;
    const body = new Fleet(models.get('tractor')!, jobs.length);
    const tool = new Fleet(harrow(), jobs.length);
    const group = new THREE.Group();
    group.add(body.mesh, tool.mesh);
    const v = new THREE.Vector3();
    return {
      object: group,
      update(dt, camera) {
        jobs.forEach((j, i) => {
          j.s += j.speed * dt;
          if (Math.hypot(j.cx - camera.x, j.cz - camera.z) > 2600) { body.hide(i); tool.hide(i); return; }
          // Lanes joined by half-circle turns on the headland, back again when done.
          const turn = (Math.PI * IMPLEMENT) / 2, leg = j.half * 2 + turn, total = leg * j.lanes * 2;
          let s = j.s % total;
          const homeward = s >= total / 2;
          if (homeward) s -= total / 2;
          let lane = Math.floor(s / leg);
          const r = s - lane * leg, up = lane % 2 === 0 ? 1 : -1;
          if (homeward) lane = j.lanes - 1 - lane;
          const step = homeward ? -1 : 1;
          let along: number, off = (lane - (j.lanes - 1) / 2) * IMPLEMENT, dl = up, da = 0;
          if (r < j.half * 2) along = up * (r - j.half);
          else {
            const a = ((r - j.half * 2) / turn) * Math.PI;
            along = up * (j.half + Math.sin(a) * IMPLEMENT * 0.5);
            off += step * (1 - Math.cos(a)) * IMPLEMENT * 0.5;
            dl = up * Math.cos(a); da = step * Math.sin(a);
          }
          const x = j.cx + j.long.x * along + j.across.x * off, z = j.cz + j.long.z * along + j.across.z * off;
          const dx = j.long.x * dl + j.across.x * da, dz = j.long.z * dl + j.across.z * da;
          const want = Math.atan2(dx, -dz);
          j.heading = Number.isNaN(j.heading) ? want : j.heading + turnTo(j.heading, want) * Math.min(1, dt * 2.5);
          const hx = Math.sin(j.heading), hz = -Math.cos(j.heading), y = field.height(x, z);
          const pitch = Math.atan2(field.height(x + hx * 3, z + hz * 3) - field.height(x - hx * 3, z - hz * 3), 6);
          body.put(i, v.set(x, y, z), j.heading, pitch);
          tool.put(i, v.set(x - hx * 5, field.height(x - hx * 5, z - hz * 5), z - hz * 5), j.heading, pitch);
        });
      },
    };
  },
};
export default tractors;
