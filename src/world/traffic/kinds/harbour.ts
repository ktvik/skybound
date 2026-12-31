import * as THREE from 'three';
import { boatShed } from '@/models/buildings/boatShed';
import { harbourHouse } from '@/models/buildings/harbourHouse';
import { mulberry32, pick } from '@/core/random';
import { finishMaterial } from '@/models/kit/finishMaterial';
import { lampGlow } from '../../harbour/lamps';
import { harbourYaw, toWorld } from '../../harbour/plan';
import { HarbourView } from '../../harbour/view';
import type { LayerModule } from '../../layer';

const WALLS = [0xf0ede4, 0xc9a24a, 0xa33a2a, 0xe8e2d2, 0x7f93a0, 0xf0ede4], SHEDS = [0x9b2d20, 0x9b2d20, 0xc8963c, 0xe4dfd2];
let shapes: { house: THREE.BufferGeometry; shed: THREE.BufferGeometry } | null = null;

/** Quays, moles, boathouses and lamps. */
const harbour: LayerModule = {
  id: 'harbour', order: 42,
  create({ field, rng }) {
    const h = field.features.harbour;
    if (!h) return null;
    shapes ??= { house: harbourHouse(), shed: boatShed() };
    const height = (x: number, z: number): number => field.height(x, z), view = new HarbourView(h, height), yaw = harbourYaw(h);
    for (const kind of ['house', 'shed'] as const) {
      const list = h.buildings.filter((b) => b.kind === kind);
      if (!list.length) continue;
      const mesh = new THREE.InstancedMesh(shapes[kind], finishMaterial, list.length), m = new THREE.Matrix4(), c = new THREE.Color();
      list.forEach((b, i) => {
        const [x, z] = toWorld(h, b.u, b.v), r = mulberry32(b.seed);
        mesh.setMatrixAt(i, m.makeRotationY(yaw + (kind === 'shed' ? b.rot % 0.1 : b.rot)).setPosition(x, height(x, z) + 0.1, z));
        mesh.setColorAt(i, c.setHex(pick(r, kind === 'shed' ? SHEDS : WALLS)));
      });
      mesh.computeBoundingSphere();
      view.add(mesh);
    }
    const last = h.moles.length;
    view.add(lampGlow(view.lights.map((p, i) => {
      // The outermost lamps mark the entrance: red to port, green to starboard.
      const mole = h.moles[i - (view.lights.length - last)], end = mole?.points.at(-1);
      return { x: p.x, y: p.y, z: p.z, color: end ? (end[0] < 0 ? 0xff2a18 : 0x20ff70) : 0xffc888, period: end ? 3 : 0, on: 0.4 + rng() * 0.1, reach: end ? 2 : 3 };
    })));
    return { object: view, update: (_dt, camera) => { view.visible = Math.hypot(camera.x - h.x, camera.z - h.z) < 7000; } };
  },
};
export default harbour;
