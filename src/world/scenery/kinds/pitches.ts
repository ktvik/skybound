import * as THREE from 'three';
import { pitch } from '@/models/structures/pitch';
import type { LayerModule } from '../../layer';
import { finishMaterial } from '@/models/kit/finishMaterial';
import { MeshBuilder } from '@/models/kit/meshBuilder';
import { Chunks } from '../chunks';

/** Playing fields: turf, lines and goals, or a red all-weather court. */
const pitches: LayerModule = {
  id: 'pitches', order: 42, local: 'near',
  create({ field }) {
    const { map } = field;
    if (!map?.header.pitches?.length) return null;
    const { frame, header } = map, chunks = new Chunks(), laid: THREE.Mesh[] = [];
    for (const [e, n, l, w, angle, ground, other] of header.pitches!) {
      const { x, z } = frame.spot(e, n), a = angle / 1000 + frame.turn, L = l / 10, W = w / 10, c = Math.cos(a), s = Math.sin(a), b = new MeshBuilder();
      const y = (u: number, v: number): number => Math.max(field.height(x + u * c + v * s, z - u * s + v * c), ground / 10 - 0.6) + 0.3;
      pitch(b, L, W, (u, v) => y(u, v) - y(0, 0), !other);
      const mesh = new THREE.Mesh(b.build().rotateY(a).translate(x, y(0, 0), z), finishMaterial);
      laid.push(mesh);
      chunks.add(mesh, 6000);
    }
    return { object: chunks.group, update(_dt, camera) {
        chunks.update(camera);
        // The ground is drawn more coarsely further away and would come up through the turf.
        for (const m of laid) { m.geometry.boundingSphere ?? m.geometry.computeBoundingSphere(); m.position.y = Math.min(1.5, Math.max(0, m.geometry.boundingSphere!.center.distanceTo(camera) - 80) * 0.006); m.updateMatrixWorld(); }
      }, dispose: () => chunks.dispose() };
  },
};
export default pitches;
