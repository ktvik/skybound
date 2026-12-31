import * as THREE from 'three';
import metaJson from '@/assets/pilot/pilot.json';
import binUrl from '@/assets/pilot/pilot.bin?url';
import normalUrl from '@/assets/pilot/suit_n.jpg?url';
import paintUrl from '@/assets/pilot/suit_p.jpg?url';
import { loadTexture } from '@/core/assets';
import { bytes } from '@/core/bytes';

type Slice = [offset: number, length: number];
interface MeshMeta { count: number; position: Slice; normal: Slice; uv: Slice; skinIndex: Slice; skinWeight: Slice; loose: Slice; index: Slice }
export type PilotPart = 'suit' | 'gloves' | 'boots' | 'neck';
export type Joint = keyof typeof metaJson.joints;

/** Joint position in the modelled A-pose. Origin at the pelvis, facing -Z, metres. */
export const joint = (name: Joint): THREE.Vector3 => new THREE.Vector3().fromArray(metaJson.joints[name]);

export interface PilotAsset {
  geometry: Record<PilotPart, THREE.BufferGeometry>;
  /** Folds, webbing and seams baked from the simulated high detail suit. */
  normal: THREE.Texture;
  /** R accent panels, G webbing, B ambient occlusion. */
  paint: THREE.Texture;
}

let asset: PilotAsset | null = null;
let pending: Promise<void> | null = null;

/** Must resolve before the first `new Pilot()`. */
export function preloadPilot(): Promise<void> {
  return pending ??= (async () => {
    const [bin, normal, paint] = await Promise.all([bytes(binUrl), loadTexture(normalUrl, false), loadTexture(paintUrl, false)]);
    normal.anisotropy = paint.anisotropy = 4;
    const read = (m: MeshMeta): THREE.BufferGeometry => {
      const g = new THREE.BufferGeometry();
      // Quantised to 1/8000 m on disk; floats at run time so skinning needs no extra scale.
      const position = Float32Array.from(new Int16Array(bin, ...m.position), (v) => v / 8000);
      g.setAttribute('position', new THREE.BufferAttribute(position, 3));
      const byteNormals = new Int8Array(bin, ...m.normal), normals = new Int8Array(m.count * 4);
      for (let i = 0; i < m.count; i++) for (let k = 0; k < 3; k++) normals[i * 4 + k] = byteNormals[i * 3 + k]!;
      // Four bytes per vertex keeps the attribute aligned; the fourth is unused.
      g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(normals, 4), 3, 0, true));
      g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(bin, ...m.uv), 2, true));
      g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(bin, ...m.skinIndex), 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(bin, ...m.skinWeight), 4, true));
      g.setAttribute('loose', new THREE.BufferAttribute(Float32Array.from(new Uint8Array(bin, ...m.loose), (v) => v / 255), 1));
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, ...m.index), 1));
      return g;
    };
    const meta = metaJson.meshes as unknown as Record<PilotPart, MeshMeta>;
    asset = { geometry: { suit: read(meta.suit), gloves: read(meta.gloves), boots: read(meta.boots), neck: read(meta.neck) }, normal, paint };
  })();
}

export function pilotAsset(): PilotAsset {
  if (!asset) throw new Error('preloadPilot() has not finished');
  return asset;
}
