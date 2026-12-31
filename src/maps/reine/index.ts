import { nordic } from '@/landscapes/common/palettes';
import type { MapLook } from '../types';

const look: MapLook = {
  order: 30,
  palette: { ...nordic, grass: 0x596437, rock: 0x6f6c68 }, trees: [0, 0, 0, 1, 0], birch: 0, bare: 640, valley: 5, snowline: 1300,
  // Fishing boats at every quay, and red cabins on stilts along the shore.
  boats: 0.72, houses: 'rorbu',
};
export default look;
