import type * as THREE from 'three';
import { MeshBuilder, type Finish } from '../kit/meshBuilder';

const STEEL: Finish = { color: 0x7c8387, rough: 0.55, metal: 0.4 }, PLATE: Finish = { color: 0x8d8a82, rough: 0.95 };
/** The mast stands this far from the middle of the track, m; heights of the wire trains touch and the one that carries it, over the rails. */
export const MAST_OFF = 3.3, CONTACT = 5.5, CARRIER = 6.8;

/** Mast for overhead wires beside a railway: foot at the origin, the track on the side of -x, rails at y = 0. */
export function wireMast(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  b.rod([0, -1.6, 0], [0, 7.6, 0], 0.13, 0.1, STEEL, 8).box(0.7, 1.4, 0.7, { y: -0.9 }, PLATE);
  b.rod([0, 5.95, 0], [-MAST_OFF, CARRIER, 0], 0.035, 0.03, STEEL, 6).rod([0, 7.2, 0], [-MAST_OFF, CARRIER, 0], 0.022, 0.022, STEEL, 5).rod([-MAST_OFF * 0.45, 6.33, 0], [-MAST_OFF - 0.3, CONTACT + 0.25, 0], 0.024, 0.024, STEEL, 5);
  return b.build();
}
