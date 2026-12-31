import * as THREE from 'three';
import { paint } from '../kit/worldMaterial';
import { box, gabled, merge, windows } from '../kit/simple';

/** Village church with a pointed spire. */
export const villageChurch = (): THREE.BufferGeometry => merge([
  ...gabled(9, 6, 19, 5, 0xece8de, 0x35383c), ...windows(9, 17, 3.3, 4),
  box(5, 17, 5, 0, 7.5, -11, 0xece8de),
  paint(new THREE.ConeGeometry(4, 13, 4).rotateY(Math.PI / 4).translate(0, 22.4, -11).toNonIndexed(), 0x35383c),
]);
