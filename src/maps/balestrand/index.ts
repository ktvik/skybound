import { nordic } from '@/landscapes/common/palettes';
import type { MapLook } from '../types';

/** The wide middle of the Sognefjord, with Balestrand, Vik and Leikanger on its shores. */
const look: MapLook = {
  order: 64, places: ['balestrand', 'leikanger', 'vik'],
  palette: { ...nordic, grass: 0x5c6c38, rock: 0x8b867e }, trees: [0.18, 0.16, 0.24, 0.42, 0], birch: 820, bare: 1200, valley: 5, snowline: 1600, boats: 0.4,
};
export default look;
