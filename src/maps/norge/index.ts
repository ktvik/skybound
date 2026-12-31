import { nordic } from '@/landscapes/common/palettes';
import type { MapLook } from '../types';

/** All of Norway from the coarse map. There is no survey of take-offs here: flights begin in the air. See maps/common/country.ts. */
const look: MapLook = {
  order: 90,
  palette: { ...nordic, grass: 0x5c6a3a }, trees: [0.26, 0.24, 0.2, 0.3, 0], birch: 620, bare: 1050, valley: 60, snowline: 1650, knolls: 0.25,
};
export default look;
