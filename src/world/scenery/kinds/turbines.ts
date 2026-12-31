import * as THREE from 'three';
import { turbineBlades, turbineTower } from '@/models/structures/windTurbine';
import { instanced, UP } from '@/core/three';
import { clamp, TAU, turnTo } from '@/core/math';
import { mulberry32 } from '@/core/random';
import { finishMaterial } from '@/models/kit/finishMaterial';
import type { LayerModule } from '../../layer';

const FRONT = new THREE.Vector3(0, 0, 1);

/** The wind farms of the map. They face the wind and turn with it, so they tell a pilot what blows up there. */
const turbines: LayerModule = {
  id: 'turbines', order: 55, local: 'far',
  create({ field, weather }) {
    const { map } = field, list = map?.header.turbines;
    if (!map || !list?.length) return null;
    const { frame } = map, rng = mulberry32(31), group = new THREE.Group(), kinds = new Map<string, typeof list>();
    for (const t of list) { const k = `${t[2]}/${t[3]}`; kinds.set(k, [...(kinds.get(k) ?? []), t]); }
    const farms = [...kinds.values()].map((k) => {
      const [, , hub, rotor] = k[0]!, foot = instanced(turbineTower(hub, rotor), finishMaterial, k.length), spin = instanced(turbineBlades(rotor), finishMaterial, k.length);
      group.add(foot, spin);
      return { hub, R: rotor / 2, front: (rotor / 130) * 5.6, foot, spin, at: k.map(([e, n]) => { const { x, z } = frame.spot(e, n); return { x, z, y: field.height(x, z), a: rng() * 6, pace: 0.94 + rng() * 0.12 }; }) };
    });
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), r = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    let yaw = Math.atan2(weather.wind.x, weather.wind.z), set = NaN, rate = 0;
    return {
      object: group,
      update(dt) {
        // It blows harder up at the hub; they stand still below some 3 m/s and hold their speed above 11.
        const w = Math.hypot(weather.wind.x, weather.wind.z) * 1.4, want = w < 3 ? 0 : clamp((w - 1) / 10, 0.35, 1);
        rate += (want - rate) * Math.min(1, dt * 0.2);
        if (w > 1) { const to = Math.atan2(weather.wind.x, weather.wind.z), d = turnTo(yaw, to); yaw += clamp(d, -0.02 * dt, 0.02 * dt); }
        q.setFromAxisAngle(UP, yaw);
        const turned = !(Math.abs(yaw - set) < 0.002);
        if (turned) set = yaw;
        for (const f of farms) {
          f.at.forEach((t, i) => {
            t.a += dt * rate * t.pace * (78 / f.R);
            if (turned) f.foot.setMatrixAt(i, m.compose(v.set(t.x, t.y, t.z), q, one));
            f.spin.setMatrixAt(i, m.compose(v.set(t.x - Math.sin(yaw) * f.front, t.y + f.hub, t.z - Math.cos(yaw) * f.front), r.setFromAxisAngle(FRONT, t.a).premultiply(q), one));
          });
          f.spin.instanceMatrix.needsUpdate = true;
          if (turned) f.foot.instanceMatrix.needsUpdate = true;
        }
      },
      hit: (p, radius) => farms.some((f) => f.at.some((t) => {
        const dx = p.x - t.x, dz = p.z - t.z, h = p.y - t.y;
        if (Math.abs(dx) > f.R + 9 || Math.abs(dz) > f.R + 9 || h > f.hub + f.R + radius) return false;
        if (h < f.hub + 3 && Math.hypot(dx, dz) < 2.4 + radius) return true;
        // In the rotor: only where a blade is just now.
        const s = Math.sin(yaw), c = Math.cos(yaw), along = dx * s + dz * c, x = dx * c - dz * s, y = h - f.hub, d = Math.hypot(x, y);
        if (Math.abs(along + f.front) > 1 + radius || d > f.R + radius) return false;
        const third = TAU / 3, a = (((Math.atan2(-x, y) - t.a) % third) + third) % third;
        return Math.min(a, third - a) * d < 1.6 + radius;
      })),
      dispose: () => farms.forEach((f) => { f.foot.geometry.dispose(); f.spin.geometry.dispose(); f.foot.dispose(); f.spin.dispose(); }),
    };
  },
};
export default turbines;
