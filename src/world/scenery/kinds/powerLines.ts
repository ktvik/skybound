import * as THREE from 'three';
import { ARM, HEIGHT, powerMast } from '@/models/structures/powerMast';
import { tangent } from '../../features/polyline';
import { instanced, upright } from '@/core/three';
import { finishMaterial } from '@/models/kit/finishMaterial';
import type { LayerModule } from '../../layer';
import { Chunks } from '../chunks';
import { Snags, Wires, hang } from '../wires';

/** High-voltage lines from the map. The poles are typical; the map only tells where the line goes. */
const powerLines: LayerModule = {
  id: 'powerLines', order: 30, local: 'near', split: { power: 6 },
  create({ field }) {
    const { map } = field;
    if (!map || !map.header.power.length) return null;
    const { frame } = map, chunks = new Chunks(), snags = new Snags(), spots: THREE.Matrix4[] = [];
    for (const [e, n] of map.header.power) {
      const feet = e.map((v, i) => { const { x, z } = frame.spot(v, n[i]!); return field.foot(x, z); });
      let hold: THREE.Vector3[] | null = null, wires = new Wires(), k = 0;
      feet.forEach((p, i) => {
        const { x: dx, z: dz } = tangent(feet, i);
        spots.push(upright(new THREE.Matrix4(), p, Math.atan2(-dx, -dz)));
        snags.rod(p, p.clone().setY(p.y + HEIGHT), 0.5);
        const now = [-ARM, 0, ARM].map((o) => new THREE.Vector3(p.x - dz * o, p.y + HEIGHT - 1, p.z + dx * o));
        if (hold) {
          const from = hold as THREE.Vector3[], span = from[1]!.distanceTo(now[1]!);
          now.forEach((q, j) => { const line = hang(from[j]!, q, Math.min(span * 0.028, 7), 8); wires.add(line, 0.014, 0x4c5054); snags.line(line, 0.05); });
          if (++k % 5 === 0) { chunks.add(wires.build(), 4200); wires = new Wires(); }
        }
        hold = now;
      });
      if (!wires.empty) chunks.add(wires.build(), 4200);
    }
    const poles = instanced(powerMast(), finishMaterial, spots.length);
    spots.forEach((s, i) => poles.setMatrixAt(i, s));
    chunks.group.add(poles);
    return { object: chunks.group, update: (_dt, camera) => chunks.update(camera), hit: (p, r) => snags.hit(p, r), dispose: () => chunks.dispose() };
  },
};
export default powerLines;
