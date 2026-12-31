import * as THREE from 'three';
import { box, merge } from '../kit/simple';
import { bogies, DARK } from './kit/rail';

/** Tank wagon. The barrel takes the instance colour. */
export const tankWagon = (): THREE.BufferGeometry => {
  const t = new THREE.CylinderGeometry(1.35, 1.35, 14.5, 14).rotateX(Math.PI / 2).translate(0, 2.55, 0).toNonIndexed();
  const c = new Float32Array(t.attributes.position!.count * 3).fill(1);
  t.setAttribute('color', new THREE.BufferAttribute(c, 3));
  t.deleteAttribute('uv');
  return merge([...bogies(17), box(2.6, 0.35, 17, 0, 1, 0, DARK), t]);
};
