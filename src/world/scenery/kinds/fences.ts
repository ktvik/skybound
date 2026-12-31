import * as THREE from 'three';
import { MeshBuilder } from '@/models/kit/meshBuilder';
import { finishMaterial } from '@/models/kit/finishMaterial';
import { fence, SPACING } from '@/models/structures/fence';
import type { LayerModule } from '../../layer';
import { Chunks } from '../chunks';

/** Fences, stone walls and hedges, following the ground. */
const fences: LayerModule = {
  id: 'fences', order: 43, local: 'near',
  create({ field }) {
    const { map } = field;
    if (!map?.header.fences?.length) return null;
    const { frame, header } = map, chunks = new Chunks();
    header.fences!.forEach(([kind, e, n], k) => {
      const line: [number, number, number][] = [], b = new MeshBuilder(), gap = SPACING[kind] ?? 3;
      e.forEach((_, i) => {
        const c = frame.spot(e[i]!, n[i]!), a = i ? frame.spot(e[i - 1]!, n[i - 1]!) : c, m = i ? Math.max(1, Math.round(Math.hypot(c.x - a.x, c.z - a.z) / gap)) : 1;
        for (let j = 1; j <= m; j++) { const x = a.x + ((c.x - a.x) * j) / m, z = a.z + ((c.z - a.z) * j) / m; line.push([x, field.height(x, z), z]); }
      });
      const [x0, y0, z0] = line[0]!;
      fence(b, kind, line.map(([x, y, z]) => [x - x0, y - y0, z - z0] as const), k + 1);
      chunks.add(new THREE.Mesh(b.build().translate(x0, y0, z0), finishMaterial), kind === 'wall' ? 2600 : 1600);
    });
    return { object: chunks.group, update: (_dt, camera) => chunks.update(camera), dispose: () => chunks.dispose() };
  },
};
export default fences;
