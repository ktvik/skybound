import type { Season } from '../types';

const spring: Season = {
  id: 'spring',
  order: 1,
  days: [
    { kind: 'fair', warm: 2, spread: 13, wind: 2, gusts: 0.25, thermals: 0.75, cover: 0, depth: 300, rain: 0, storm: 0, high: 0.15, sight: 36 },
    { kind: 'cumulus', warm: 1, spread: 11, wind: 3.5, gusts: 0.35, thermals: 1, cover: 0.05, depth: 350, rain: 0, storm: 0, high: 0.2, sight: 36 },
    { kind: 'stratus', warm: -2, spread: 3, wind: 1, gusts: 0.05, thermals: 0.1, cover: 0.95, depth: 190, rain: 0, storm: 0, high: 0.1, sight: 16 },
    { kind: 'overcast', warm: -1, spread: 6, wind: 5, gusts: 0.35, thermals: 0.3, cover: 0.9, depth: 480, rain: 0.1, storm: 0, high: 0.6, sight: 22 },
    { kind: 'rain', warm: -2, spread: 2.8, wind: 7, gusts: 0.45, thermals: 0.1, cover: 1, depth: 1300, rain: 4, storm: 0, high: 0.8, sight: 11 },
    { kind: 'showers', warm: -3, spread: 5.5, wind: 5.5, gusts: 0.5, thermals: 0.6, cover: 0.42, depth: 650, rain: 2.5, storm: 0.35, high: 0.3, sight: 26 },
    { kind: 'thunder', warm: 2, spread: 8, wind: 4, gusts: 0.45, thermals: 0.9, cover: 0.3, depth: 600, rain: 1.5, storm: 0.8, high: 0.4, sight: 22 },
    { kind: 'cumulus', warm: 0, spread: 10, wind: 6, gusts: 0.5, thermals: 0.8, cover: 0.18, depth: 380, rain: 0, storm: 0, high: 0.1, sight: 36 },
  ],
};
export default spring;
