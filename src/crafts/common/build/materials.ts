import * as THREE from 'three';

/** Factory helpers so crafts share look and vocabulary. */
export const cloth = (color: number, roughness = 0.85): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
export const metal = (color = 0xb9bec4, roughness = 0.35): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.85 });
export const plastic = (color: number, roughness = 0.35): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.05 });
/** Gelcoat: glossy clear layer over white. */
export const gelcoat = (color = 0xf4f4f1): THREE.MeshPhysicalMaterial =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.08 });
/** See-through things must not write depth, or clouds and rain behind them would stop at the pane. */
export const glass = (): THREE.MeshPhysicalMaterial =>
  new THREE.MeshPhysicalMaterial({ color: 0x9fb6c4, roughness: 0.04, metalness: 0, transparent: true, depthWrite: false, opacity: 0.26, side: THREE.DoubleSide, envMapIntensity: 1.8 });

const Y = new THREE.Vector3(0, 1, 0);
/** Cylinder between two points; the workhorse for tubes, struts and cables. */
export function tube(a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material, segments = 8): THREE.Mesh {
  const d = b.clone().sub(a);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, d.length(), segments), material);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(Y, d.normalize());
  return m;
}
export const v3 = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
