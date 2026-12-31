import type { Season } from '../types';

const autumn: Season = {
  id: 'autumn',
  order: 3,
  days: [
    { kind: 'fair', warm: 1, spread: 9, wind: 1.5, gusts: 0.15, thermals: 0.6, cover: 0, depth: 250, rain: 0, storm: 0, high: 0.2, sight: 34 },
    { kind: 'stratus', warm: -3, spread: 2.2, wind: 0.8, gusts: 0.05, thermals: 0.05, cover: 0.97, depth: 190, rain: 0, storm: 0, high: 0.05, sight: 13 },
    { kind: 'cumulus', warm: 0, spread: 8, wind: 4, gusts: 0.35, thermals: 0.8, cover: 0.08, depth: 330, rain: 0, storm: 0, high: 0.2, sight: 34 },
    { kind: 'overcast', warm: 1, spread: 4.5, wind: 6, gusts: 0.4, thermals: 0.2, cover: 0.92, depth: 600, rain: 0.2, storm: 0, high: 0.7, sight: 19 },
    { kind: 'rain', warm: 2, spread: 2.2, wind: 8, gusts: 0.55, thermals: 0.05, cover: 1, depth: 1800, rain: 7, storm: 0, high: 0.8, sight: 9 },
    { kind: 'showers', warm: -2, spread: 4.5, wind: 7, gusts: 0.6, thermals: 0.5, cover: 0.42, depth: 800, rain: 4.5, storm: 0.5, high: 0.3, sight: 24 },
    { kind: 'thunder', warm: 0, spread: 5, wind: 6.5, gusts: 0.6, thermals: 0.6, cover: 0.35, depth: 900, rain: 3, storm: 0.8, high: 0.3, sight: 20 },
    { kind: 'fair', warm: -3, spread: 8, wind: 3.5, gusts: 0.3, thermals: 0.6, cover: 0.05, depth: 300, rain: 0, storm: 0, high: 0.15, sight: 38 },
  ],
};
export default autumn;
