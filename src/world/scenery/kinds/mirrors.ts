import * as THREE from 'three';
import { sunMirror } from '@/models/structures/sunMirror';
import { MeshBuilder } from '@/models/kit/meshBuilder';
import { finishMaterial } from '@/models/kit/finishMaterial';
import type { LayerModule } from '../../layer';

/** The sun mirrors above Rjukan: three of 17 square metres that follow the sun and light the square in winter. */
const mirrors: LayerModule = {
  id: 'mirrors', order: 70, local: 'near',
  create({ field }) {
    const { map } = field;
    if (!map || !map.header.mirrors.length) return null;
    const b = new MeshBuilder(), { frame } = map;
    for (const [e, n] of map.header.mirrors) for (const k of [-1, 0, 1]) {
      const x = frame.x(e / 10 + k * 7.5, n / 10), z = frame.z(e / 10 + k * 7.5, n / 10), y = field.height(x, z), ry = frame.turn + Math.PI;
      sunMirror(b, x, y, z, ry);
    }
    return { object: new THREE.Mesh(b.build(), finishMaterial), update: () => undefined };
  },
};
export default mirrors;
