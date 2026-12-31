import * as THREE from 'three';
import { channelMark } from '@/models/structures/channelMark';
import { lighthouse } from '@/models/structures/lighthouse';
import { finishMaterial } from '@/models/kit/finishMaterial';
import { lampGlow, type Lamp } from '../../harbour/lamps';
import { toWorld } from '../../harbour/plan';
import type { LayerModule } from '../../layer';

let shapes: { light: THREE.BufferGeometry; port: THREE.BufferGeometry; starboard: THREE.BufferGeometry } | null = null;

/** A lighthouse on an outer point, and buoys that lead to the harbour. */
const seamarks: LayerModule = {
  id: 'seamarks', order: 43,
  create({ field, rng, sea }) {
    const at = (x: number, z: number): number => field.height(x, z), { harbour } = field.features;
    let best: { x: number; z: number; y: number } | null = null, most = 0;
    for (let i = 0; i < 2600; i++) {
      const x = (rng() - 0.5) * 9000, z = (rng() - 0.5) * 9000, y = at(x, z);
      if (y < 2.5 || y > 26 || field.clearing(x, z) > 0 || Math.hypot(x, z) < 700) continue;
      let open = 0;
      for (let k = 0; k < 10; k++) for (const r of [90, 420]) if (at(x + Math.cos(k * 0.628) * r, z + Math.sin(k * 0.628) * r) < -1) open++;
      const level = Math.abs(at(x + 6, z) - y) + Math.abs(at(x, z + 6) - y) + Math.abs(at(x + 10, z) - y);
      const score = open - level * 1.5 - Math.hypot(x, z) / 1500;
      if (open >= 9 && score > most) { most = score; best = { x, z, y }; }
    }
    if (!best && !harbour) return null;
    shapes ??= { light: lighthouse(), port: channelMark(true, true), starboard: channelMark(false, true) };
    const group = new THREE.Group(), lamps: Lamp[] = [];
    if (best) {
      const m = new THREE.Mesh(shapes.light, finishMaterial);
      m.position.set(best.x, best.y + 0.4, best.z);
      m.rotation.y = rng() * 6.28;
      group.add(m);
      lamps.push({ x: best.x, y: best.y + 18.5, z: best.z, color: 0xffedc2, period: 10, on: 0.09, reach: 14 });
    }
    const buoys: { x: number; z: number; mesh: THREE.Mesh }[] = [];
    if (harbour) for (const [i, v] of [1.35, 1.9, 2.7, 3.9].entries()) for (const side of [-1, 1]) {
      const [x, z] = toWorld(harbour, side * (24 + i * 7), harbour.reach * v);
      if (at(x, z) > -3) continue;
      // Coming in from the sea, red is to port.
      const mesh = new THREE.Mesh(side > 0 ? shapes.port : shapes.starboard, finishMaterial);
      group.add(mesh); buoys.push({ x, z, mesh });
      mesh.position.set(x, 0, z);
      lamps.push({ x, y: 5.1, z, color: side > 0 ? 0xff2a18 : 0x20ff70, period: 3 + i, on: 0.25, reach: 2 });
    }
    if (lamps.length) group.add(lampGlow(lamps));
    return {
      object: group,
      update(_dt, camera) {
        for (const b of buoys) {
          if (Math.abs(b.x - camera.x) + Math.abs(b.z - camera.z) > 1500) continue;
          const s = sea.at(b.x, b.z);
          b.mesh.position.y = s.height * 0.85;
          b.mesh.rotation.set(s.nz * 0.8, 0, -s.nx * 0.8);
        }
      },
    };
  },
};
export default seamarks;
