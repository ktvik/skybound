/** Small Three.js helpers shared by craft and world. */
import * as THREE from 'three';

export const UP = new THREE.Vector3(0, 1, 0);
/** Matrix of an instance that is not there. */
export const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

const turned = new THREE.Quaternion(), size = new THREE.Vector3();
/** Matrix of something upright at a point, turned `yaw` about the vertical. */
export const upright = (out: THREE.Matrix4, at: THREE.Vector3, yaw: number, scale = 1): THREE.Matrix4 => out.compose(at, turned.setFromAxisAngle(UP, yaw), size.setScalar(scale));

const isMesh = (o: THREE.Object3D): o is THREE.Mesh => (o as THREE.Mesh).isMesh;

/** Runs through the meshes of a tree. */
export function eachMesh(root: THREE.Object3D, run: (m: THREE.Mesh) => void): void { root.traverse((o) => { if (isMesh(o)) run(o); }); }

/** Frees the geometry of a tree, apart from what is marked `userData.shared`. */
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => { if (!o.userData.shared) (o as THREE.Mesh).geometry?.dispose(); });
}

/** Lets everything in a tree cast shadows, and receive them if asked to. */
export function castShadows<T extends THREE.Object3D>(root: T, receive = false): T {
  root.traverse((o) => { o.castShadow = true; if (receive) o.receiveShadow = true; });
  return root;
}

/** Many copies of one shape that are moved about, so they are never culled as a whole. */
export function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, count: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  return mesh;
}

/** Geometry from plain lists: [values, numbers per vertex] by attribute name. Normals are worked out unless told not to. */
export function geometryOf(attributes: Record<string, readonly [values: number[], size: number]>, index?: number[], normals = true): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const [name, [values, size]] of Object.entries(attributes)) g.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
  if (index) g.setIndex(index);
  if (normals) g.computeVertexNormals();
  return g;
}

/** One triangle that covers the picture, for passes that work on every pixel. Positions are already in clip space. */
export function screenTriangle<M extends THREE.Material>(material: M): THREE.Mesh<THREE.BufferGeometry, M> {
  const mesh = new THREE.Mesh(geometryOf({ position: [[-1, -1, 0, 3, -1, 0, -1, 3, 0], 3] }, undefined, false), material);
  mesh.frustumCulled = false;
  return mesh;
}
