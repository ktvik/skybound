import * as THREE from 'three';
import { box, chimney, flat, pitched, spire } from '@/models/buildings/mapped/shapes';
import { KINDS, ROOF, WALL } from '@/models/buildings/mapped/palette';
import { Faces } from '@/models/buildings/mapped/faces';
import { hash12 } from '../../features/fields';
import type { LayerModule } from '../../layer';
import { Chunks, Tiles } from '../chunks';
import { Blocks } from '../solids';
import { houseMaterial, houseShadowMaterial } from '@/models/buildings/mapped/material';
import type { PackedBuilding } from '@/maps/common/pack';

const TILE = 1024;
/** Every house on the map, with the size, height and ridge direction the laser scan shows. */
const houses: LayerModule = {
  id: 'houses', order: 10, local: 'far', split: { buildings: 200 },
  create({ field, far }) {
    const { map } = field;
    if (!map) return null;
    const { module } = map, wallOf = { ...WALL, ...module.paint?.wall }, roofOf = { ...ROOF, ...module.paint?.roof };
    const { frame, header } = map, tiles = new Tiles(map.header.tiles ? 1e6 : TILE, () => new Faces()), solid = new Blocks();
    const add = (b: PackedBuilding): void => {
      const { x, z } = frame.spot(b[0], b[1]), w = b[2] / 10, d = b[3] / 10, low = module.houses === 'rorbu' && b[5] < 55 && b[9] !== 3 && b[9] !== 4, kind = low && hash12(b[0] * 0.11, b[1] * 0.19) < 0.72 ? 'rorbu' : KINDS[b[9]]!;
      if (field.clearing(x, z) > 0.6 && !field.landform.strip) return;
      const seed = hash12(b[0] * 0.37, b[1] * 0.71), eaves = b[7] / 10, ridge = b[8] / 10, deep = Math.min(b[6] / 10, 8), ground = b[5] / 10;
      // Angle of the short side on the grid, then of the long axis in the game's frame.
      const a = b[4] / 1000 + frame.turn, cos = Math.cos(a), sin = Math.sin(a);
      const f = tiles.at(x, z);
      f.begin(x, z, cos, sin, ground, seed);
      const wall = wallOf[kind], roof = roofOf[kind], colour = b[11] ?? wall[Math.floor(hash12(b[1] * 0.13, b[0] * 0.17) * wall.length)]!, cap = b[12] ?? roof[Math.floor(hash12(b[0] * 0.29, b[1] * 0.31) * roof.length)]!;
      if (far && w * d < 30) return;
      const front = kind === 'hall' ? 5 : 3;
      if ((kind === 'block' || kind === 'hall') && ridge - eaves < 0.5) {
        const o = b[10];
        const p = o ? o.reduce<[number, number][]>((out, v, i) => { if (i % 2 === 0) { const c = frame.spot(v, o[i + 1]!), px = c.x - x, pz = c.z - z; out.push([px * cos - pz * sin, px * sin + pz * cos]); } return out; }, []) : box(w, d);
        flat(f, p, deep, ridge, colour, cap, front);
      } else {
        const k = b[10] ? 0.88 : 1;
        pitched(f, w * k, d * k, deep, eaves, ridge, colour, cap, kind === 'block' || kind === 'hall' ? front : kind === 'barn' || kind === 'shed' || kind === 'church' ? 2 : 1);
        // Brick chimneys on the ridge, and now and then a gable that lets light into the attic.
        if ((kind === 'house' || kind === 'town') && seed < 0.75 && !far) chimney(f, (seed - 0.38) * d * 0.7, ridge);
        if (kind === 'town' && !far && seed > 0.35 && seed < 0.8 && ridge - eaves > 2 && d > 8) {
          const side = hash12(b[0], b[1]) < 0.5 ? -1 : 1, off = side * w * k * 0.25;
          f.begin(x + off * cos, z - off * sin, -sin * side, cos * side, ground, seed);
          pitched(f, Math.min(3.4, d * 0.3), w * k * 0.5, 0, eaves + (ridge - eaves) * 0.42, eaves + (ridge - eaves) * 0.92, colour, cap, 2);
        }
        if (kind === 'church') spire(f, w, d, ridge, colour, cap);
      }
      if (!far) solid.add({ x, z, cos, sin, w: w / 2, d: d / 2, bottom: ground - deep, top: ground + (eaves + ridge) / 2 });
    };
    header.buildings.forEach(add);
    const chunks = new Chunks();
    for (const f of tiles.values()) {
      const g = f.build();
      chunks.add(new THREE.Mesh(g, houseMaterial), map.header.tiles ? 20000 : 11000);
      if (far) continue;
      const shadow = new THREE.Mesh(g, houseShadowMaterial);
      shadow.renderOrder = 1;
      chunks.add(shadow, 1300);
    }
    return {
      object: chunks.group,
      update: (_dt, camera) => chunks.update(camera),
      hit: (p, r) => solid.hit(p, r),
      dispose: () => chunks.dispose(),
    };
  },
};
export default houses;
