import * as THREE from 'three';

/**
 * Bone matrices relative to a nearby object instead of the world: float precision is a
 * few millimetres at 20 km from the origin, which would make skinned meshes shiver.
 * Bind the mesh detached, with an identity bind matrix.
 */
export class LocalSkeleton extends THREE.Skeleton {
  private readonly inverse = new THREE.Matrix4();
  private readonly offset = new THREE.Matrix4();
  constructor(bones: THREE.Bone[], private readonly root: THREE.Object3D, private readonly onUpdate?: (inverse: THREE.Matrix4) => void) {
    root.updateMatrixWorld(true);
    super(bones);
  }
  override update(): void {
    this.inverse.copy(this.root.matrixWorld).invert();
    this.bones.forEach((bone, i) => {
      this.offset.multiplyMatrices(this.inverse, bone.matrixWorld).multiply(this.boneInverses[i]!);
      this.offset.toArray(this.boneMatrices as unknown as number[], i * 16);
    });
    if (this.boneTexture) this.boneTexture.needsUpdate = true;
    this.onUpdate?.(this.inverse);
  }
}
