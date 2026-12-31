import { nordic } from '@/landscapes/common/palettes';
import type { MapLook } from '../types';

const look: MapLook = {
  order: 20,
  palette: { ...nordic, grass: 0x5a6b38 }, trees: [0.2, 0.2, 0.1, 0.5, 0], birch: 480, bare: 1250, valley: 5, snowline: 1500,
  // Garaventa, 2017: two cabins, 7 m/s, at most 173.5 m above ground, a tower that leans out from the edge and a second 23 m behind it.
  ropeways: { 'Loen Skylift': { gauge: 8.6, sag: 0.036, colours: [0xeceeed, 0x3a4046], heights: [11, 30, 20, 9], lean: { 1: 11 } } },
};
export default look;
