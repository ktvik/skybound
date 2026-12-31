import * as THREE from 'three';
import { instanced, upright } from '@/core/three';
import { finishMaterial } from '@/models/kit/finishMaterial';
import { CARRIER, CONTACT, MAST_OFF, wireMast } from '@/models/structures/wireMast';
import { railway } from '../../traffic/ways';
import type { LayerModule } from '../../layer';
import { Chunks } from '../chunks';
import { hang, Snags, Wires } from '../wires';

/** Between masts on the straight, m; closer in bends. */
const SPAN = 56;

/** Wires that feed the trains, with a mast at each span, wherever the railway is above ground. */
const overheadLine: LayerModule = {
  id: 'overheadLine', order: 32,
  create({ field }) {
    const way = railway(field.features.plan.routes, field.map);
    if (!way) return null;
    const chunks = new Chunks(), snags = new Snags(), masts: THREE.Matrix4[] = [], v = new THREE.Vector3(), q = new THREE.Vector3();
    let wires = new Wires(), hold: [THREE.Vector3, THREE.Vector3] | null = null, n = 0;
    for (let s = 20; s < way.length - 20; ) {
      const at = way.sample(s, v), ahead = way.sample(Math.min(s + 60, way.length - 1), q), bend = at && ahead ? Math.abs(Math.atan2(Math.sin(ahead[0] - at[0]), Math.cos(ahead[0] - at[0]))) : 0;
      if (!at || at[2]) { hold = null; s += 12; continue; }
      const zig = n++ % 2 ? 0.2 : -0.2, cx = Math.cos(at[0]), cz = Math.sin(at[0]);
      masts.push(upright(new THREE.Matrix4(), q.set(v.x + cx * MAST_OFF, v.y, v.z + cz * MAST_OFF), -at[0]));
      snags.rod(q.clone(), q.clone().setY(v.y + 7.6), 0.2);
      const now: [THREE.Vector3, THREE.Vector3] = [CONTACT, CARRIER].map((h) => new THREE.Vector3(v.x + cx * zig, v.y + h + 0.12, v.z + cz * zig)) as [THREE.Vector3, THREE.Vector3];
      if (hold) {
        const low = [hold[0], now[0]], high = hang(hold[1], now[1], 0.75, 6);
        wires.add(low, 0.007, 0x4a3b30).add(high, 0.007, 0x4a3b30);
        for (const k of [1, 3, 5]) wires.add([high[k]!, hold[0].clone().lerp(now[0], k / 6)], 0.004, 0x4a3b30);
        snags.line(low, 0.05); snags.line(high, 0.05);
        if (n % 12 === 0) { chunks.add(wires.build(), 1800); wires = new Wires(); }
      }
      hold = now;
      s += bend > 0.12 ? SPAN * 0.62 : SPAN;
    }
    if (!wires.empty) chunks.add(wires.build(), 1800);
    const poles = instanced(wireMast(), finishMaterial, masts.length);
    masts.forEach((m, i) => poles.setMatrixAt(i, m));
    chunks.group.add(poles);
    return { object: chunks.group, update: (_dt, camera) => chunks.update(camera), hit: (p, r) => snags.hit(p, r), dispose: () => chunks.dispose() };
  },
};
export default overheadLine;
