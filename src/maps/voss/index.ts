import { nordic } from '@/landscapes/common/palettes';
import type { MapLook } from '../types';

const look: MapLook = {
  order: 10,
  palette: { ...nordic, grass: 0x5c6a3a }, trees: [0.28, 0.24, 0.13, 0.35, 0], birch: 560, bare: 1150, valley: 55, snowline: 1650,
  // Leitner 3S from 2019: 2020 m in 8 min 48 s, nine cabins for 34, three towers.
  ropeways: { 'Voss Gondol': { cabins: 9, speed: 3.9, gauge: 8.4, tracks: 2, sag: 0.03, colours: [0x2f3439], heights: [9, null, null, null, null, null, 9] } },
};
export default look;
