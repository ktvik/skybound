import * as THREE from 'three';
import { DEG } from '@/core/math';
import { MeshBuilder } from '@/models/kit/meshBuilder';
import { finishMaterial } from '@/models/kit/finishMaterial';
import { lampGlow, type Lamp } from '../../harbour/lamps';
import type { LayerModule } from '../../layer';
import { Chunks } from '../chunks';
import { Blocks } from '../solids';
import { steam, steamWind, type Stack } from '../steam';

/** Churches, towers, factories and bridges that the place has modelled itself; see `landmarks.ts` in its folder. */
const landmarks: LayerModule = {
  id: 'landmarks', order: 44, local: 'far', split: { landmarks: 1 },
  create({ field, weather }) {
    const { map } = field, list = map?.module.landmarks;
    if (!map || !list?.length) return null;
    const { frame } = map, chunks = new Chunks(), lamps: Lamp[] = [], stacks: Stack[] = [], solid = new Blocks();
    for (const l of list) {
      const { x, z } = frame.point(l), y = l.y ?? field.height(x, z), a = (l.rot ?? 0) * DEG + frame.turn, c = Math.cos(a), s = Math.sin(a), b = new MeshBuilder();
      const at = (p: readonly [number, number, number, ...unknown[]]): { x: number; y: number; z: number } => ({ x: x + p[0] * c + p[2] * s, y: y + p[1], z: z - p[0] * s + p[2] * c });
      l.build(b);
      const mesh = new THREE.Mesh(b.build().rotateY(a).translate(x, y, z), finishMaterial);
      chunks.add(mesh, l.reach ?? 12000);
      for (const p of l.lamps ?? []) lamps.push({ ...at([p[0], p[1], p[2]]), color: p[3], reach: p[4], period: p[5] ?? 0, on: 0.12 });
      for (const p of l.steam ?? []) stacks.push({ ...at([p[0], p[1], p[2]]), size: p[3] });
      for (const [px, pz, w, d, h] of l.solid ?? []) { const q = at([px, 0, pz]); solid.add({ x: q.x, z: q.z, w: w / 2, d: d / 2, cos: c, sin: s, top: y + h, bottom: y - 5 }); }
    }
    if (lamps.length) chunks.group.add(lampGlow(lamps));
    if (stacks.length) chunks.group.add(steam(stacks));
    return {
      object: chunks.group,
      update(_dt, camera) { chunks.update(camera); steamWind.value.set(weather.wind.x, weather.wind.z); },
      hit: (p, r) => solid.hit(p, r),
      dispose: () => chunks.dispose(),
    };
  },
};
export default landmarks;
