import type { Season } from '../types';

const winter: Season = {
  id: 'winter',
  order: 4,
  days: [
    { kind: 'fair', warm: -8, spread: 7, wind: 1.2, gusts: 0.1, thermals: 0.3, cover: 0, depth: 200, rain: 0, storm: 0, high: 0.15, sight: 40 },
    { kind: 'stratus', warm: -6, spread: 2, wind: 0.8, gusts: 0.05, thermals: 0, cover: 0.96, depth: 180, rain: 0, storm: 0, high: 0.05, sight: 13 },
    { kind: 'cumulus', warm: -3, spread: 7, wind: 3.5, gusts: 0.3, thermals: 0.6, cover: 0.1, depth: 300, rain: 0, storm: 0, high: 0.2, sight: 36 },
    { kind: 'overcast', warm: -2, spread: 4, wind: 4.5, gusts: 0.3, thermals: 0.1, cover: 0.92, depth: 560, rain: 0.2, storm: 0, high: 0.7, sight: 18 },
    { kind: 'rain', warm: -2, spread: 2, wind: 6, gusts: 0.45, thermals: 0, cover: 1, depth: 1500, rain: 2.5, storm: 0, high: 0.8, sight: 8 },
    { kind: 'showers', warm: -1, spread: 4, wind: 7, gusts: 0.6, thermals: 0.4, cover: 0.42, depth: 800, rain: 3, storm: 0.4, high: 0.3, sight: 22 },
    { kind: 'thunder', warm: 1, spread: 4.2, wind: 7.5, gusts: 0.65, thermals: 0.4, cover: 0.38, depth: 900, rain: 3, storm: 0.75, high: 0.3, sight: 18 },
    { kind: 'fair', warm: -6, spread: 8, wind: 4, gusts: 0.35, thermals: 0.4, cover: 0.03, depth: 250, rain: 0, storm: 0, high: 0.25, sight: 40 },
  ],
};
export default winter;
