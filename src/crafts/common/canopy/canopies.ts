import type { CanopySpec } from '@/flight/canopy/canopy';

/** Intermediate paraglider: 25 m2 flat, trim near 37 km/h, best glide about 9. */
export const PARAGLIDER: CanopySpec = {
  span: 11.2, rootChord: 2.75, tipChord: 0.85, arc: 0.98, height: 7.2, thickness: 0.165, sweep: 0.42, ellipse: 2.3, sections: 12,
  fabric: 5.2, airMass: 9, cl0: 0.28, clAlpha: 4.3, stall: 0.25, cd0: 0.017, k: 0.058, cm0: -0.01, fin: 0.25, brakeCl: 0.62, brakeCd: 0.2, brakeStall: 0.1,
  stiffness: 45_000, lineArea: 0.24, rig: -0.12, accelerate: [0.115, 0.075, 0],
};

/** Square nine-cell sport parachute, 210 sq ft: steeper glide, strong flare. */
export const SPORT_MAIN: CanopySpec = {
  span: 7.4, rootChord: 2.95, tipChord: 2.7, arc: 0.72, height: 4.8, thickness: 0.17, sweep: 0.05, ellipse: 8, sections: 8,
  fabric: 3.4, airMass: 7, cl0: 0.2, clAlpha: 3.1, stall: 0.3, cd0: 0.085, k: 0.11, cm0: -0.01, fin: 2, brakeCl: 0.45, brakeCd: 0.38, brakeStall: 0.02,
  stiffness: 30_000, lineArea: 0.3, rig: 0.43, accelerate: [0.16, 0.08, 0],
};
/** Docile seven-cell reserve. */
export const SPORT_RESERVE: CanopySpec = { ...SPORT_MAIN, span: 7.7, cd0: 0.1 };
