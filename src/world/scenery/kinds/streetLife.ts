import * as THREE from 'three';
import { LAMP_HEIGHT, streetLamp } from '@/models/structures/streetLamp';
import { gravestone } from '@/models/structures/gravestone';
import { parkedCar } from '@/models/vehicles/parkedCar';
import { mulberry32 } from '@/core/random';
import { disposeTree, upright } from '@/core/three';
import type { Spot } from '@/maps/common/pack';
import type { LayerModule } from '../../layer';
import { finishMaterial } from '@/models/kit/finishMaterial';
import { lampGlow } from '../../harbour/lamps';
import { Tiles } from '../chunks';

const PAINT = [0xe8e9ea, 0xe8e9ea, 0x1c1e21, 0x1c1e21, 0x8d9296, 0x5c6166, 0x9b1f1f, 0x1f3f73, 0x2d5a4a, 0xb9b3a2];
const STONES = [0x8b8a86, 0x5a5a5c, 0x3c3c40, 0xb3b0a8];
/** Side of the squares things are sorted into, in the tenths of a metre of the map. */
const SQUARE = 4000;

/** Small things there are hundreds of: parked cars, gravestones and street lamps. */
const streetLife: LayerModule = {
  id: 'streetLife', order: 42, local: 'near', split: { park: 300, graves: 400, lamps: 300 },
  create({ field }) {
    const { map } = field, { park = [], graves = [], lamps = [] } = map?.header ?? {};
    if (!map || !(park.length + graves.length + lamps.length)) return null;
    const { frame } = map, group = new THREE.Group(), rng = mulberry32(5), held: { mesh: THREE.InstancedMesh; x: number; z: number; reach: number }[] = [], m = new THREE.Matrix4(), c = new THREE.Color();
    /** Many equal things, sorted into squares so only those nearby are drawn. */
    const scatter = (list: readonly Spot[], shape: THREE.BufferGeometry, reach: number, y: (s: Spot, x: number, z: number) => number, paint?: readonly number[], turn = 0): void => {
      const squares = new Tiles<Spot[]>(SQUARE, () => []);
      for (const s of list) squares.at(s[0], s[1]).push(s);
      for (const l of squares.values()) {
        const mesh = new THREE.InstancedMesh(shape, finishMaterial, l.length), centre = new THREE.Vector3(), v = new THREE.Vector3();
        l.forEach((s, i) => {
          const { x, z } = frame.spot(s[0], s[1]);
          centre.add(v.set(x, y(s, x, z), z));
          mesh.setMatrixAt(i, upright(m, v, s[3] / 1000 + frame.turn + turn));
          if (paint) mesh.setColorAt(i, c.setHex(paint[Math.floor(rng() * paint.length)]!));
        });
        mesh.computeBoundingSphere();
        group.add(mesh);
        held.push({ mesh, x: centre.x / l.length, z: centre.z / l.length, reach });
      }
    };
    if (park.length) scatter(park, parkedCar(), 1500, (_s, x, z) => field.height(x, z) + 0.02, PAINT, Math.PI / 2);
    if (graves.length) scatter(graves, gravestone(), 900, (_s, x, z) => field.height(x, z), STONES, Math.PI / 2);
    if (lamps.length) {
      const top = (s: Spot, x: number, z: number): number => (s[2] === -9999 ? field.features.deck(x, z) : field.height(x, z));
      scatter(lamps, streetLamp(), 1800, top);
      group.add(lampGlow(lamps.map((s) => { const { x, z } = frame.spot(s[0], s[1]); return { x, y: top(s, x, z) + LAMP_HEIGHT, z, color: 0xffc98a, period: 0, on: 1, reach: 1.6 }; })));
    }
    return {
      object: group,
      update(_dt, camera) { for (const o of held) o.mesh.visible = Math.hypot(o.x - camera.x, o.z - camera.z) < o.reach + 300; },
      dispose: () => disposeTree(group),
    };
  },
};
export default streetLife;
