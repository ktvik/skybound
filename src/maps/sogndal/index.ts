import { nordic } from '@/landscapes/common/palettes';
import type { MapLook } from '../types';

/** Inner Sogn: orchards by the fjord, pine and birch above, and wide fells on top. */
const look: MapLook = {
  order: 60, places: ['sogndal', 'hodlekve', 'kaupanger', 'lustrafjorden'],
  palette: { ...nordic, grass: 0x5c6c38, rock: 0x8b867e }, trees: [0.18, 0.16, 0.24, 0.42, 0], birch: 820, bare: 1200, valley: 5, snowline: 1600, boats: 0.4,
};
export default look;
