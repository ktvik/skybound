import type { LayerModule } from '../../layer';
import { MeshBuilder, Pattern, type Finish } from '@/models/kit/meshBuilder';
import { Chunks, Tiles } from '../chunks';

const CONCRETE: Finish = { color: 0xa5a198, rough: 0.92, pattern: Pattern.concrete }, WET: Finish = { color: 0x5d5c55, rough: 0.8, pattern: Pattern.concrete }, TYRE: Finish = { color: 0x17181a, rough: 0.95 };
const KERB: Finish = { color: 0xc9a227, rough: 0.8 }, IRON: Finish = { color: 0x24272a, rough: 0.6 };

/** Walls where a town meets the water, with tyre fenders and bollards. */
const quayWalls: LayerModule = {
  id: 'quayWalls', order: 42, local: 'near',
  create({ field }) {
    const { map } = field;
    if (!map?.header.quays?.length) return null;
    const { frame, header } = map, tiles = new Tiles(600, () => new MeshBuilder()), chunks = new Chunks();
    for (const run of header.quays!) for (const [e0, n0, e1, n1, top, le, ln] of run) {
      const { x: ax, z: az } = frame.spot(e0, n0), { x: bx, z: bz } = frame.spot(e1, n1), l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l;
      const ix = frame.x(le / 100, ln / 100) - frame.x(0, 0), iz = frame.z(le / 100, ln / 100) - frame.z(0, 0), y = top / 10 + 0.06, ry = Math.atan2(-dz, dx), b = tiles.at(ax, az);
      const at = (s: number, o: number): [number, number] => [ax + dx * s + ix * o, az + dz * s + iz * o];
      const [cx, cz] = at(l / 2, 2.1), [wx, wz] = at(l / 2, -0.62), [kx, kz] = at(l / 2, -0.5);
      // A slab over the slope behind the wall, the wall itself with its wet foot, and a kerb.
      b.box(l + 0.8, 0.5, 5.6, { x: cx, y: y - 0.25, z: cz, ry }, CONCRETE).box(l + 0.8, y - 0.3, 0.5, { x: wx, y: (y + 0.3) / 2 - 0.05, z: wz, ry }, CONCRETE).box(l + 0.7, 7, 0.46, { x: wx, y: -3.1, z: wz, ry }, WET).box(l, 0.24, 0.3, { x: kx, y: y + 0.12, z: kz, ry }, KERB);
      for (let s = 4; s < l - 2; s += 9) {
        const [fx, fz] = at(s, -0.98), [px, pz] = at(s + 3, 0.25);
        b.rod([fx - ix * 0.16, y - 0.95, fz - iz * 0.16], [fx + ix * 0.16, y - 0.95, fz + iz * 0.16], 0.52, 0.52, TYRE, 10).rod([px, y, pz], [px, y + 0.42, pz], 0.13, 0.13, IRON, 8).rod([px, y + 0.38, pz], [px, y + 0.5, pz], 0.21, 0.21, IRON, 8);
      }
    }
    chunks.addTiles(tiles, 7000);
    return { object: chunks.group, update: (_dt, camera) => chunks.update(camera), dispose: () => chunks.dispose() };
  },
};
export default quayWalls;
