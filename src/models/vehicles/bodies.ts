import * as THREE from 'three';
import vehiclesUrl from '@/assets/models/vehicles.glb?url';
import { loadModel } from '@/core/assets';
import { eachMesh } from '@/core/three';

let models: Promise<Map<string, THREE.BufferGeometry>> | null = null;

/** Loads the shared vehicle bodies; their main paint becomes "instance colour" white. */
export function loadBodies(): Promise<Map<string, THREE.BufferGeometry>> {
  models ??= loadModel(vehiclesUrl).then((scene) => {
    const out = new Map<string, THREE.BufferGeometry>();
    eachMesh(scene, (o) => {
      const g = o.geometry.clone(), src = g.attributes.color!, n = src.count;
      const rgb = new Float32Array(n * 3), votes = new Map<string, number>();
      const key = (i: number): string => [src.getX(i), src.getY(i), src.getZ(i)].map((v) => v.toFixed(2)).join();
      for (let i = 0; i < n; i++) {
        const c = [src.getX(i), src.getY(i), src.getZ(i)];
        rgb.set(c, i * 3);
        if (Math.max(...c) - Math.min(...c) > 0.12) votes.set(key(i), (votes.get(key(i)) ?? 0) + 1);
      }
      const paint = o.name === 'airliner' || o.name === 'tractor' ? undefined : [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];
      if (paint) for (let i = 0; i < n; i++) if (key(i) === paint) rgb.set([1, 1, 1], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
      out.set(o.name, g);
    });
    return out;
  });
  return models;
}

