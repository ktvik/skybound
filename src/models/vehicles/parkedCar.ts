import * as THREE from 'three';
import { MeshBuilder, type Finish } from '../kit/meshBuilder';

const TYRE: Finish = { color: 0x17181a, rough: 0.95 };

/** A parked car, 4.4 m, nose along x. Colour comes from the instance. */
export function parkedCar(): THREE.BufferGeometry {
  const b = new MeshBuilder(), body: Finish = { color: 0xffffff, rough: 0.28, tint: 1 }, glass: Finish = { color: 0x0e1317, rough: 0.06 };
  b.rounded(4.4, 0.72, 1.8, 0.16, { y: 0.62 }, body).prism([[-1.95, 0.95], [1, 0.95], [0.35, 1.46], [-1.45, 1.46]], -0.76, 0.76, {}, glass).box(1.75, 0.06, 1.4, { x: -0.55, y: 1.47 }, body);
  for (const x of [-1.35, 1.4]) for (const z of [-0.82, 0.82]) b.rod([x, 0.33, z - 0.1], [x, 0.33, z + 0.1], 0.33, 0.33, TYRE, 10);
  for (const z of [-0.62, 0.62]) b.box(0.05, 0.14, 0.34, { x: 2.18, y: 0.72, z }, { color: 0xe9eef0, rough: 0.2 }).box(0.05, 0.14, 0.34, { x: -2.18, y: 0.76, z }, { color: 0x8f1616, rough: 0.3 });
  return b.build();
}
