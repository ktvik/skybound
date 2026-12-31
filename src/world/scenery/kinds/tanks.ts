import { tank } from '@/models/structures/tank';
import type { LayerModule } from '../../layer';
import { MeshBuilder } from '@/models/kit/meshBuilder';
import { Chunks, Tiles } from '../chunks';

/** Storage tanks, silos and water towers from the map, as tall as the scan shows. */
const tanks: LayerModule = {
  id: 'tanks', order: 42, local: 'near',
  create({ field }) {
    const { map } = field;
    if (!map?.header.tanks?.length) return null;
    const { frame, header } = map, tiles = new Tiles(600, () => new MeshBuilder()), chunks = new Chunks(), solid: { x: number; z: number; r: number; top: number }[] = [];
    for (const [e, n, r, ground, height, kind] of header.tanks!) {
      const { x, z } = frame.spot(e, n), y = ground / 10, R = r / 10, H = height / 10;
      if (H > 60) continue;
      tank(tiles.at(x, z), x, y, z, R, H, kind === 1);
      solid.push({ x, z, r: R, top: y + H + 1 });
    }
    chunks.addTiles(tiles, 7000);
    return {
      object: chunks.group,
      update: (_dt, camera) => chunks.update(camera),
      hit: (p, radius) => solid.some((o) => p.y - radius < o.top && Math.hypot(p.x - o.x, p.z - o.z) < o.r + radius),
      dispose: () => chunks.dispose(),
    };
  },
};
export default tanks;
