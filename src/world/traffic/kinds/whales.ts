import * as THREE from 'three';
import { range } from '@/core/random';
import { WhaleEffects } from '../../whales/effects';
import { humpback } from '@/models/animals/humpback';
import { Whale } from '../../whales/whale';
import type { LayerModule } from '../../layer';

/** Water a grown whale needs below it, m. */
const DEPTH = 24;
let shape: THREE.BufferGeometry | null = null;

/** Humpbacks off the coast: alone, or a mother with her calf at her side. */
const whales: LayerModule = {
  id: 'whales', order: 45,
  create({ field, rng, sea }) {
    if (!field.whales) return null;
    const deep = (x: number, z: number): boolean => field.height(x, z) < -DEPTH, spots: { x: number; z: number }[] = [], home = field.target;
    for (let i = 0; i < 4000 && spots.length < field.whales; i++) {
      // The nearest water that will do, off the way from take-off to landing.
      const r = 700 + i * 0.9, a = range(rng, -1.35, 1.35), x = home.x * 0.5 + Math.sin(a) * r, z = home.z * 0.5 - Math.cos(a) * r;
      let room = deep(x, z);
      for (let k = 0; room && k < 8; k++) room = deep(x + Math.cos(k * 0.785) * 260, z + Math.sin(k * 0.785) * 260);
      if (room && spots.every((s) => Math.hypot(s.x - x, s.z - z) > 350)) spots.push({ x, z });
    }
    if (!spots.length) return null;
    shape ??= humpback(5);
    const effects = new WhaleEffects(), group = new THREE.Group(), list: { whale: Whale; mother?: Whale; home: { x: number; z: number }; think: number }[] = [];
    group.add(effects.object);
    spots.forEach((s, i) => {
      const whale = new Whale(shape!, range(rng, 12.5, 15), rng, effects), heading = rng() * 6.283, way = rng() * 60;
      whale.start(s.x, s.z, heading, way);
      list.push({ whale, home: s, think: 0 });
      if (i === 1) {
        const calf = new Whale(shape!, 5.6, rng, effects, false);
        calf.start(s.x, s.z, heading, way);
        list.push({ whale: calf, mother: whale, home: s, think: 0 });
      }
    });
    list.forEach((w) => group.add(w.whale.object));
    group.userData.whales = list.map((w) => w.whale);
    return {
      object: group,
      update(dt, camera) {
        effects.setHeight(window.innerHeight * Math.min(window.devicePixelRatio || 1, 2));
        for (const w of list) {
          const { whale } = w;
          if (w.mother) {
            // The calf keeps close behind her flipper.
            const h = w.mother.heading, tx = w.mother.x + Math.cos(h) * 4.5 - Math.sin(h) * 4, tz = w.mother.z + Math.sin(h) * 4.5 + Math.cos(h) * 4, k = 1 - Math.exp(-dt * 0.5);
            whale.x += (tx - whale.x) * k; whale.z += (tz - whale.z) * k; whale.want = h; whale.heading = h;
          } else if ((w.think -= dt) <= 0) {
            w.think = 3;
            const ahead = (a: number, d: number): boolean => deep(whale.x + Math.sin(a) * d, whale.z - Math.cos(a) * d);
            const away = Math.hypot(whale.x - w.home.x, whale.z - w.home.z);
            if (!ahead(whale.want, 170) || !ahead(whale.want, 80)) whale.want += 0.9;
            else if (away > 700) whale.want = Math.atan2(w.home.x - whale.x, whale.z - w.home.z);
            else whale.want += range(Math.random, -0.12, 0.12);
          }
          const d = Math.hypot(whale.x - camera.x, whale.z - camera.z);
          whale.object.visible = d < 6000;
          whale.update(dt, d < 2500 ? sea.at(whale.x, whale.z).height * 0.8 : 0, 0.06);
        }
      },
    };
  },
};
export default whales;
