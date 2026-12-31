import { nordic } from '@/landscapes/common/palettes';
import type { MapLook } from '../types';

/** Dalane: bald knolls of pale anorthosite by the sea, deep lakes and heather moors inland. */
const look: MapLook = {
  order: 50, places: ['egersund', 'helleland', 'koldal', 'bjerkreim', 'orsdalsvatnet', 'stavtjorn'],
  palette: { ...nordic, grass: 0x5a5f38, rock: 0x716d68 }, trees: [0.2, 0.12, 0.2, 0.44, 0.04], birch: 430, bare: 560, valley: 60, snowline: 2600, boats: 0.75, knolls: 0.8,
  paint: {
    wall: { house: [0xf0eee8, 0xebe9e2, 0xf0eee8, 0xe4dfd0, 0xd8b45e, 0x8e3a2a, 0xc9cbc8, 0xf0eee8, 0x6f7a78, 0xe9e2c9], cabin: [0x6a5138, 0x8f3a2c, 0xe6e2d8, 0x4d4a46, 0x7c7468], barn: [0x8f2e22, 0xe6e2d8, 0x9a3a2b, 0xd9d5c9] },
    roof: { house: [0x85888a, 0x4a4b4e, 0xa84a2c, 0x5b5d60, 0x94979a, 0x6e3a2c, 0x3c3d40] },
  },
};
export default look;
