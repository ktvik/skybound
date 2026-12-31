import * as THREE from 'three';
import { lerp } from '@/core/math';

/** Design shape of a ram-air wing. Used both by the simulation and by the mesh, so they cannot disagree. */
export interface CanopyShape {
  /** Flat span, m. */
  span: number;
  rootChord: number;
  tipChord: number;
  /** Half arc angle, rad: larger bends the tips further down. */
  arc: number;
  /** Pilot origin to centre cell, m. */
  height: number;
  thickness: number;
  /** Tips swept back, m. */
  sweep: number;
  /** 1 = square planform (parachute), 2+ = elliptical (paraglider). */
  ellipse: number;
  /** Rigid sections across the span; even, so each belongs to one riser. */
  sections: number;
}

/** Chord fraction where the origin of every section sits. */
export const PIVOT = 0.3;
/** Trailing edge flaps hinge here when a brake is pulled. */
export const HINGE = 0.72;
export const FLAP_ANGLE = 0.62;
/** Chordwise line rows: A, B, C. */
export const ROWS = [0.09, 0.34, 0.6] as const;

export const chordAt = (w: CanopyShape, s: number): number =>
  lerp(w.tipChord, w.rootChord, Math.pow(Math.max(0, 1 - Math.pow(Math.abs(s), w.ellipse)), 0.55));

/** Mid-span position of section i, -1..1. */
export const sectionAt = (w: CanopyShape, i: number): number => ((i + 0.5) / w.sections) * 2 - 1;

/** Frame of the wing at `s`: x along the span, y out of the top surface, z towards the trailing edge. */
export function frameAt(w: CanopyShape, s: number, position: THREE.Vector3, quaternion: THREE.Quaternion): void {
  const th = s * w.arc, R = w.span / (2 * w.arc);
  position.set(R * Math.sin(th), w.height - R * (1 - Math.cos(th)), w.sweep * s * s);
  quaternion.set(0, 0, Math.sin(-th / 2), Math.cos(-th / 2));
}

/** Aerofoil ordinates in the local frame. `side` 1 top, -1 bottom. */
export function foil(w: CanopyShape, s: number, c: number, side: number, billow: number, out: THREE.Vector3): THREE.Vector3 {
  const chord = chordAt(w, s);
  // Classic four-digit thickness curve with a reflexed camber line.
  const t = 5 * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4);
  const camber = 0.035 * Math.sin(Math.PI * Math.pow(c, 0.75));
  const tip = 1 - 0.55 * Math.pow(Math.abs(s), 5);
  return out.set(0, (camber + side * t * w.thickness * 0.5 * tip * (0.86 + billow)) * chord, (c - PIVOT) * chord);
}
