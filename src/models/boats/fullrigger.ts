import { Vector3 } from 'three';
import { lerp } from '@/core/math';
import { type Finish, MeshBuilder, type P3, Pattern } from '../kit/meshBuilder';
import { defineBoat } from './kit/defineBoat';
import { halfBeam, hullPoint, sheerY } from './kit/hull';
import { type BoatModel, boomPart, coil, deck, F, foilPart, gunwale, type MovingPart, navLights, paint, shell, shipWheel } from './kit/parts';
import { gaff, jib, squareMast } from './kit/sails';
import type { BoatSpec, SailSpec } from './kit/types';

const model = (spec: BoatSpec): BoatModel => {
  const { hull: h } = spec;
  const b = new MeshBuilder();
  shell(b, h, { side: paint(0xe8e6de, 0.3, Pattern.cladding), bottom: { color: 0x6d2519, rough: 0.8 }, stripe: paint(0x1f2a33), stripeAt: 0.35 });
  for (const m of [-1, 1]) b.surface(50, 1, (u, v) => { const t = 0.02 + u * 0.95; const [x, y, z] = hullPoint(h, t, 0.86 + v * 0.035); return [m * (x + 0.02), y, z]; }, { color: 0x1f2a33, rough: 0.4 }, [57, 0.5]);
  deck(b, h, 0, 0.999, F.teak, { drop: 0.95, camber: 0.03 });
  for (const m of [-1, 1]) b.surface(50, 3, (u, v) => { const [x, y, z] = hullPoint(h, u * 0.996, 1); return [m * (x - 0.16), y - 1 + v, z]; }, { color: 0xdcd8cc, rough: 0.5, pattern: Pattern.cladding }, [57, 1]);
  gunwale(b, h, 0.11, F.varnish, { out: -0.05 });
  const raised = (t0: number, t1: number, y: number): void => {
    for (const m of [-1, 1]) b.surface(16, 3, (u, v) => { const t = lerp(t0, t1, u); return [m * v * (halfBeam(h, t) - 0.15), y, hullPoint(h, t, 1)[2]]; }, F.teak, [(t1 - t0) * 57, 4]);
    const front = t0 < 0.3 ? t1 : t0, w = halfBeam(h, front) - 0.15;
    b.box(w * 2, 1.35, 0.1, { y: y - 0.68, z: hullPoint(h, front, 1)[2] }, { color: 0xb07a40, rough: 0.35, pattern: Pattern.timber });
  };
  raised(0.0, 0.17, 3.7);
  raised(0.84, 0.995, 3.9);
  const house: Finish = { color: 0xb07a40, rough: 0.3, pattern: Pattern.timber };
  const deckhouse = (z: number, w: number, len: number, y: number, hgt = 2.1): void => {
    b.box(w, hgt, len, { y: y + hgt / 2, z }, house).rounded(w + 0.4, 0.14, len + 0.4, 0.06, { y: y + hgt + 0.06, z }, F.gelMatte);
    for (const m of [-1, 1]) for (let i = 0; i < Math.floor(len / 1.4); i++) b.rod([m * (w / 2 - 0.01), y + hgt * 0.62, z - len / 2 + 0.9 + i * 1.4], [m * (w / 2 + 0.05), y + hgt * 0.62, z - len / 2 + 0.9 + i * 1.4], 0.2, 0.2, F.bronze, 14).rod([m * (w / 2), y + hgt * 0.62, z - len / 2 + 0.9 + i * 1.4], [m * (w / 2 + 0.07), y + hgt * 0.62, z - len / 2 + 0.9 + i * 1.4], 0.16, 0.16, { ...F.glass, glow: 1 }, 14);
  };
  deckhouse(-8, 3.4, 5.2, 1.85); deckhouse(7, 3.2, 6, 1.85); deckhouse(18.4, 2.2, 1.8, 3.7, 0.9);
  for (const m of [-1, 1]) for (const z of [4.6, 9.4]) {
    b.sphere(1, { x: m * 3.1, y: 4.3, z }, paint(0xf0eee6, 0.4), 0.85, 0.62, 2.4).sphere(0.98, { x: m * 3.1, y: 4.45, z }, { color: 0xd35a22, rough: 0.8 }, 0.82, 0.55, 2.3);
    for (const e of [-1.6, 1.6]) b.tube([[m * 4.1, 1.9, z + e], [m * 4.2, 4.6, z + e], [m * 3.4, 5.5, z + e]], 0.07, F.steel, 6);
  }
  for (const [t0, t1, y] of [[0.0, 0.16, 3.7], [0.85, 0.985, 3.9]] as const) for (const m of [-1, 1]) {
    const pts = Array.from({ length: 8 }, (_, i): P3 => { const t = lerp(t0, t1, i / 7); return [m * (halfBeam(h, t) - 0.25), y + 1, hullPoint(h, t, 1)[2]]; });
    b.tube(pts, 0.04, F.varnish); b.tube(pts.map(([x, yy, z]) => [x, yy - 0.45, z] as const), 0.015, F.steel, 4);
    for (const p of pts) b.rod([p[0], y, p[2]], p, 0.025, 0.02, F.steel, 6);
  }
  for (const m of [-1, 1]) b.rod([m * 3.4, 2.6, -24.5], [m * 3.5, 0.9, -24.3], 0.09, 0.09, F.black).box(0.9, 0.14, 0.2, { x: m * 3.5, y: 0.8, z: -24.3 }, F.black);
  b.rod([-0.9, 4.4, -23], [0.9, 4.4, -23], 0.3, 0.3, F.black, 14);
  b.rod([0, 4.1, -25], [0, 7.4, -41], 0.36, 0.16, F.spar, 12).rod([0, 7, -39.5], [0, 0.9, -29.4], 0.03, 0.03, F.black, 5);
  const masts: [number, number, number][] = [[-15.5, 34.4, 0.94], [-0.5, 36.4, 1], [14, 31, 0.84]];
  const parts: MovingPart[] = [];
  let sailIndex = 0;
  masts.forEach(([z, top, k], mi) => {
    b.rod([0, 1.7, z], [0, 14.5 * k, z], 0.36 * k, 0.32 * k, { color: 0xe6e2d6, rough: 0.35 }, 14).rod([0, 13.5 * k, z - 0.12], [0, 26 * k, z - 0.12], 0.26 * k, 0.2 * k, F.spar, 12).rod([0, 25 * k, z - 0.2], [0, top, z - 0.2], 0.17 * k, 0.07, F.spar, 10);
    b.box(2.6 * k, 0.12, 1.9 * k, { y: 13.7 * k, z }, F.oak).box(1.5 * k, 0.09, 0.9 * k, { y: 25.2 * k, z }, F.oak).sphere(0.14, { y: top + 0.1, z: z - 0.2 }, { color: 0xc9a245, metal: 1, rough: 0.25 });
    for (const m of [-1, 1]) {
      const w = halfBeam(h, 0.5 - z / 57) - 0.05, y0 = sheerY(h, 0.5 - z / 57);
      const shroud = (i: number, s: number): P3 => [m * lerp(w, 0.35, s), lerp(y0, 13.5 * k, s), z + lerp(0.2 + i * 0.75, 0.15 + i * 0.08, s)];
      for (let i = 0; i < 5; i++) b.rod(shroud(i, 0), shroud(i, 1), 0.024, 0.02, F.tar, 4);
      for (let r = 1; r < 24; r++) b.rod(shroud(0, r / 25), shroud(4, r / 25), 0.012, 0.012, F.tar, 3);
      const top2 = (i: number, s: number): P3 => [m * lerp(1.25 * k, 0.2, s), lerp(13.8 * k, 25 * k, s), z + lerp(0.1 + i * 0.35, 0.05, s)];
      for (let i = 0; i < 3; i++) b.rod(top2(i, 0), top2(i, 1), 0.016, 0.014, F.tar, 3);
      for (let r = 1; r < 14; r++) b.rod(top2(0, r / 15), top2(2, r / 15), 0.009, 0.009, F.tar, 3);
      b.rod([m * (w - 0.1), y0, z + 4.6], [0, 25 * k, z], 0.02, 0.02, F.tar, 4).rod([m * (w - 0.1), y0, z + 5.4], [0, top - 1, z], 0.018, 0.018, F.tar, 4);
    }
    const next = masts[mi - 1];
    if (next) for (const f of [0.38, 0.68, 0.96]) b.rod([0, top * f, z], [0, lerp(3, next[1], f - 0.3), next[0] + 0.4], 0.02, 0.02, F.tar, 4);
    else { b.rod([0, 7.3, -40.5], [0, 30, z], 0.024, 0.024, F.tar, 4); b.rod([0, 6.3, -35.5], [0, 26.5, z], 0.024, 0.024, F.tar, 4); b.rod([0, 5.4, -31], [0, 22.5, z], 0.024, 0.024, F.tar, 4); }
    for (let i = 0; i < 4; i++) {
      const s: SailSpec = spec.sails[sailIndex]!;
      const wTop = s.corners[3][0] * 2 + 0.7, y = s.corners[2][1] + 0.12, r = 0.17 * k * (1 - i * 0.14);
      const g = new MeshBuilder();
      g.rod([0, 0, -0.5], [wTop / 2, 0, -0.5], r, r * 0.5, F.spar, 9).rod([0, 0, -0.5], [-wTop / 2, 0, -0.5], r, r * 0.5, F.spar, 9).box(0.3, 0.3, 0.55, { z: -0.2 }, F.black);
      g.tube([[-wTop / 2, -0.05, -0.35], [-wTop / 4, -0.75, -0.3], [0, -0.55, -0.3], [wTop / 4, -0.75, -0.3], [wTop / 2, -0.05, -0.35]], 0.014, F.tar, 4);
      parts.push({ name: `yard${sailIndex}`, mesh: g, pivot: new Vector3(0, y, z) });
      sailIndex++;
    }
  });
  b.box(1.1, 1.1, 0.6, { y: 4.25, z: 21.8 }, F.varnish).box(0.5, 1.1, 0.5, { y: 4.25, z: 20.9 }, F.varnish).sphere(0.22, { y: 4.9, z: 20.9 }, F.bronze);
  for (const m of [-1, 1]) coil(b, m * 2.6, 1.8, -3, 0.35);
  b.rod([0, 4.4, 28], [0, 8.8, 29.6], 0.05, 0.035, F.varnish);
  navLights(b, 4.4, 4.7, -13, [0, 4.6, 28.4]);
  const sp = spec.sails.findIndex((s) => s.kind === 'gaff');
  parts.push(boomPart(sp, [0, 5.5, 15], 8.4, 0.16, F.spar));
  const g = new MeshBuilder();
  g.rod([0, -0.1, 0], [0, 5.5 * 0.72, 5.5 * 0.66], 0.13, 0.08, F.spar);
  parts.push({ name: `gaff${sp}`, mesh: g, pivot: new Vector3(0, 12.7, 15) });
  parts.push(shipWheel(0.62, [0, 4.55, 22.1]));
  parts.push(foilPart('rudder', [[0, 1], [0.5, 1], [1.9, -1], [1.9, -4.2], [-0.2, -4.2]], 0.3, [0, 0, 26], { color: 0x6d2519, rough: 0.8 }));
  return { body: b, parts };
};

const spec: BoatSpec = {
  hull: { length: 57, beam: 9.2, draft: 4.3, freeboard: 2.7, sheerBow: 1.7, sheerStern: 1, transom: 0.42, rake: 2.6, fullness: 3, section: 3.2, chine: 0, rocker: 0.55 },
  hulls: [0], thruster: { force: 85000, t: 0.9, radius: 0.6 },
  sails: [...squareMast(-15.5, 0.94), ...squareMast(-0.5, 1), ...squareMast(14, 0.84), gaff(15, 5.6, 7, 8.4, 5.5), jib([0, 5.6, -31], [0, 22, -16.6], 9, 1.4), jib([0, 6.4, -35.5], [0, 26, -16.7], 10, 1.6), jib([0, 7.2, -40], [0, 29, -16.8], 10, 1.8)].map((s) => ({ ...s, color: s.color ?? 0xe6dfcd })),
  crew: [{ pose: 'helm', at: [0, 3.72, 22.6] }, { pose: 'stand', at: [2.1, 3.72, 20.2], yaw: 0.3 }, { pose: 'rail', at: [3.7, 1.86, 3], yaw: -Math.PI / 2 }, { pose: 'stand', at: [-2.6, 1.86, -4], yaw: 0.9 }, { pose: 'rail', at: [-3.6, 1.86, -11.5], yaw: Math.PI / 2, jacket: 0x274b73 }, { pose: 'stand', at: [1.2, 3.9, -21.5], jacket: 0x274b73 }, { pose: 'stand', at: [-2.4, 1.86, 12], yaw: 2.4, jacket: 0x274b73 }], flag: [0, 6.6, 28.6],
};

export default defineBoat({ id: 'fullrigger', order: 70, spec, model, cruise: { speed: 4, depth: 14, share: 0.25, sail: true } });
