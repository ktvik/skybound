import type { Season } from '../types';

const summer: Season = {
  id: 'summer',
  order: 2,
  days: [
    { kind: 'fair', warm: 3, spread: 12.5, wind: 1.5, gusts: 0.15, thermals: 0.7, cover: 0, depth: 300, rain: 0, storm: 0, high: 0.1, sight: 34 },
    { kind: 'cumulus', warm: 2, spread: 10.5, wind: 3, gusts: 0.3, thermals: 1, cover: 0.04, depth: 350, rain: 0, storm: 0, high: 0.15, sight: 34 },
    { kind: 'thunder', warm: 5, spread: 8.5, wind: 2.5, gusts: 0.4, thermals: 1, cover: 0.22, depth: 650, rain: 2, storm: 1, high: 0.35, sight: 20 },
    { kind: 'stratus', warm: -3, spread: 2.8, wind: 1, gusts: 0.05, thermals: 0.1, cover: 0.95, depth: 200, rain: 0, storm: 0, high: 0.05, sight: 15 },
    { kind: 'overcast', warm: -2, spread: 5.5, wind: 4, gusts: 0.3, thermals: 0.3, cover: 0.88, depth: 520, rain: 0.1, storm: 0, high: 0.6, sight: 22 },
    { kind: 'rain', warm: -4, spread: 2.6, wind: 5.5, gusts: 0.4, thermals: 0.1, cover: 1, depth: 1500, rain: 5, storm: 0.0, high: 0.8, sight: 10 },
    { kind: 'showers', warm: -2, spread: 5.5, wind: 5, gusts: 0.45, thermals: 0.6, cover: 0.4, depth: 750, rain: 3.5, storm: 0.55, high: 0.3, sight: 24 },
    { kind: 'cumulus', warm: 0, spread: 9, wind: 5, gusts: 0.45, thermals: 0.85, cover: 0.15, depth: 400, rain: 0, storm: 0, high: 0.1, sight: 38 },
  ],
};
export default summer;
