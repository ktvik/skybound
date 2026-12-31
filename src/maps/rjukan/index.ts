import { nordic } from '@/landscapes/common/palettes';
import type { MapLook } from '../types';

const look: MapLook = {
  order: 40, places: ['rjukan', 'gaustatoppen'],
  palette: { ...nordic, grass: 0x5e663a, rock: 0x8a857c }, trees: [0.34, 0.24, 0.17, 0.25, 0], birch: 950, bare: 1420, valley: 300, snowline: 1950,
  // Bleichert, 1928: the cabins Tyttebæret and Blåbæret. Closed since June 2024, so they hang still.
  ropeways: { Krossobanen: { run: 'still', body: 'old', tracks: 1, gauge: 6, sag: 0.022, colours: [0x9c2a22, 0x23406e] } },
};
export default look;
