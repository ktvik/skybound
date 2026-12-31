import { MeshBuilder, Pattern, type Finish } from '../kit/meshBuilder';
import { defineBoat } from './kit/defineBoat';
import { hullPoint, sheerY } from './kit/hull';
import { type BoatModel, deck, F, gunwale, navLights, paint, propeller, shell } from './kit/parts';
import type { BoatSpec } from './kit/types';

const GREEN = 0x1f6b3a, white = paint(0xeeece4, 0.4), buff = paint(0xd9c184, 0.5), red = paint(0x7c1f1c, 0.5), black: Finish = { color: 0x17181a, rough: 0.7 }, floor: Finish = { color: 0x7d4a3c, rough: 0.85, pattern: Pattern.concrete };

/** M/K Ørsdølen from 1964, after photographs: green hull, white whaleback with the mast on it, high wheelhouse, and a saloon aft with rafts, vents and a buff funnel on the roof. */
const model = ({ hull: h }: BoatSpec): BoatModel => {
  const b = new MeshBuilder();
  shell(b, h, { side: paint(GREEN, 0.35), bottom: { color: 0x6d2f22, rough: 0.8 }, stripe: { color: 0x6d2f22, rough: 0.8 }, stripeAt: 0.12 });
  deck(b, h, 0, 0.72, floor, { drop: 0.35, camber: 0.02 });
  gunwale(b, h, 0.08, black, { out: 0.03 });
  for (const m of [-1, 1]) for (const s of [0.52, 0.66]) b.surface(20, 1, (u, v) => { const [x, y, z] = hullPoint(h, 0.02 + u * 0.4, s + v * 0.03); return [m * (x + 0.05), y, z]; }, paint(GREEN, 0.3));

  // The whaleback: a white turtle deck that rises from the waist to the stem.
  const T0 = 0.62, up = (t: number): number => 0.85 * Math.min(1, (t - T0) / 0.1);
  for (const m of [-1, 1]) b.surface(20, 4, (u, v) => { const t = T0 + u * (0.998 - T0), [x, y, z] = hullPoint(h, t, 1); return [m * x * (1 - 0.1 * v * v), y + up(t) * v, z]; }, white, [6, 1]);
  b.surface(20, 6, (u, v) => { const t = T0 + 0.07 + u * (0.997 - T0 - 0.07), [x, y, z] = hullPoint(h, t, 1), k = v * 2 - 1; return [x * 0.9 * k, y + up(t) + 0.1 * (1 - k * k), z]; }, { color: 0x8c4a3f, rough: 0.8 }, [6, 4]);
  const edge = hullPoint(h, T0 + 0.07, 1), top = (t: number): number => sheerY(h, t) + up(t) + 0.08;
  b.box(edge[0] * 1.75, 0.95, 0.06, { y: edge[1] + 0.35, z: edge[2] }, black);
  const rail = (p: readonly (readonly [number, number, number])[], high = 0.85): void => p.forEach((a, i) => {
    b.rod([...a], [a[0], a[1] + high, a[2]], 0.022, 0.022, white, 5);
    const c = p[i + 1];
    if (c) for (const y of [high * 0.36, high * 0.68, high]) b.rod([a[0], a[1] + y, a[2]], [c[0], c[1] + y, c[2]], 0.017, 0.017, white, 5);
  });
  for (const m of [-1, 1]) rail(Array.from({ length: 8 }, (_, i) => { const t = 0.7 + i * 0.042, [x, , z] = hullPoint(h, t, 1); return [m * x * 0.87, top(t) - 0.05, z] as const; }));
  b.rod([-0.5, top(0.9), -6], [0.5, top(0.9), -6], 0.26, 0.26, { color: 0x6b2a24, rough: 0.6 }, 14).box(1.3, 0.3, 0.5, { y: top(0.9) - 0.1, z: -6 }, black).rod([0, sheerY(h, 0.99) + 0.75, -7.75], [0, sheerY(h, 0.99) + 1, -8], 0.12, 0.12, black, 8);

  // Mast with its two legs, and the derrick swung out over the side.
  const foot = top(0.8) - 0.05, zm = -4.6;
  b.rod([0, foot, zm], [0, foot + 5.6, zm], 0.12, 0.07, buff, 10).rod([-0.85, foot, zm + 1.3], [0, foot + 3.9, zm], 0.06, 0.05, buff, 6).rod([0.85, foot, zm + 1.3], [0, foot + 3.9, zm], 0.06, 0.05, buff, 6).box(1.15, 0.07, 0.4, { y: foot + 2.5, z: zm + 0.35 }, buff);
  b.rod([0, foot + 0.7, zm + 0.2], [1.5, foot + 3.9, zm + 3.4], 0.085, 0.06, buff, 8).rod([1.5, foot + 3.9, zm + 3.4], [0, foot + 5.2, zm], 0.012, 0.012, F.wire).rod([0, foot + 5.4, zm], [0, 4.9, 0.2], 0.01, 0.01, F.wire).rod([0, foot + 5.6, zm], [0, foot + 6.2, zm], 0.02, 0.015, white, 5);

  // The wheelhouse.
  const z0 = -0.7, z1 = 1.7, zc = (z0 + z1) / 2, w = 1.2, roof = 4.75;
  b.box(w * 2, roof - 0.7, z1 - z0, { y: (roof + 0.7) / 2, z: zc }, white).rounded(w * 2 + 0.3, 0.14, z1 - z0 + 0.35, 0.05, { y: roof, z: zc }, white);
  for (const x of [-0.75, 0, 0.75]) b.rounded(0.52, 0.72, 0.06, 0.02, { x, y: 4.05, z: z0 - 0.01 }, F.glass);
  for (const m of [-1, 1]) { b.rounded(0.06, 0.72, 0.5, 0.02, { x: m * (w + 0.01), y: 4.05, z: z0 + 0.45 }, F.glass).box(0.05, 1.9, 0.7, { x: m * (w + 0.01), y: 3.5, z: z1 - 0.6 }, red).box(0.07, 0.6, 0.42, { x: m * (w + 0.01), y: 4, z: z1 - 0.6 }, F.glass); b.rounded(0.32, 0.26, 0.24, 0.04, { x: m * 0.95, y: roof + 0.2, z: z0 + 0.1 }, F.gel).rounded(0.26, 0.2, 0.05, 0.02, { x: m * 0.95, y: roof + 0.2, z: z0 - 0.04 }, { color: 0xffe9c4, glow: 1.4, rough: 0.3 }); b.tube(Array.from({ length: 14 }, (_, i) => [m * (w + 0.08), 2.95 + Math.cos(i * 0.449) * 0.3, z0 + 0.55 + Math.sin(i * 0.449) * 0.3] as const), 0.075, { color: 0xd8431f, rough: 0.6 }, 6, true); }
  b.rod([0, roof, zc], [0, roof + 0.3, zc], 0.42, 0.4, buff, 16).rod([0.7, roof, z1 - 0.2], [0.7, roof + 3.2, z1 - 0.2], 0.02, 0.01, black, 5);

  // The saloon aft, as wide as the hull, with a rounded stern.
  const zs = z1 + 0.05, sill = sheerY(h, 0.2) - 0.05, ceil = 3.05, side = (u: number, y: number): [number, number, number] => { const t = ((h.length / 2 - zs) / h.length) * (1 - u) + 0.02 * u, [x, , z] = hullPoint(h, t, 1); return [(x - 0.12) * (1 - 0.03 * (y - sill)), y, z]; };
  for (const m of [-1, 1]) {
    b.surface(16, 1, (u, v) => { const [x, y, z] = side(u, sill + (ceil - sill) * v); return [m * x, y, z]; }, white, [6, 1.8]);
    for (let i = 0; i < 4; i++) b.surface(1, 1, (u, v) => { const [x, y, z] = side(0.42 + i * 0.135 + u * 0.095, sill + 0.72 + v * 0.72); return [m * (x + 0.03), y, z]; }, { ...F.glass, color: 0x1a1512 });
    b.box(0.06, 1.75, 0.75, { x: m * (side(0.12, 2)[0] + 0.01), y: sill + 0.9, z: side(0.12, 2)[2] }, red);
  }
  const [xe, , ze] = side(1, 2);
  b.box(xe * 2, ceil - sill, 0.1, { y: (ceil + sill) / 2, z: ze - 0.05 }, white).box(2 * side(0, 2)[0], ceil - sill, 0.1, { y: (ceil + sill) / 2, z: zs + 0.02 }, white);
  for (const x of [-1.05, -0.35, 0.35, 1.05]) b.box(0.55, 0.7, 0.05, { x, y: sill + 1.08, z: ze + 0.02 }, F.glass);
  b.surface(16, 2, (u, v) => { const [x, y, z] = side(u, ceil); return [(x + 0.1) * (v * 2 - 1), y + 0.05, z + (u > 0.99 ? 0.12 : 0)]; }, { color: 0x8c4a3f, rough: 0.8 }, [6, 4]);
  for (const m of [-1, 1]) { b.surface(16, 1, (u, v) => { const [x, y, z] = side(u, ceil); return [m * (x + 0.1), y - 0.1 + v * 0.17, z]; }, white); rail(Array.from({ length: 7 }, (_, i) => { const [x, , z] = side(i / 6, ceil); return [m * (x - 0.02), ceil + 0.05, z] as const; }), 0.95); }
  rail([[-xe + 0.05, ceil + 0.05, ze], [0, ceil + 0.05, ze], [xe - 0.05, ceil + 0.05, ze]], 0.95);
  // Funnel with its black pipe, cowl vents red inside, rafts in their drums and an orange dinghy.
  b.rod([0, ceil, 2.9], [0, ceil + 1.75, 2.9], 0.52, 0.44, buff, 18).rod([0, ceil + 1.75, 2.9], [0, ceil + 1.8, 2.9], 0.5, 0.5, black, 18).rod([0, ceil + 1.7, 2.9], [0, ceil + 2.7, 2.98], 0.15, 0.15, black, 12);
  for (const m of [-1, 1]) {
    b.rod([m * 0.95, ceil, 2.4], [m * 0.95, ceil + 1.2, 2.4], 0.15, 0.15, buff, 12).sphere(0.25, { x: m * 0.95, y: ceil + 1.32, z: 2.38 }, buff).rod([m * 0.95, ceil + 1.35, 2.2], [m * 0.95, ceil + 1.36, 2.12], 0.21, 0.23, { color: 0xb3261e, rough: 0.6 }, 14);
    b.rod([m * 1.35, ceil + 0.5, 3.6], [m * 1.35, ceil + 0.5, 4.9], 0.34, 0.34, F.gel, 16).sphere(0.34, { x: m * 1.35, y: ceil + 0.5, z: 3.6 }, F.gel, 1, 1, 0.4).sphere(0.34, { x: m * 1.35, y: ceil + 0.5, z: 4.9 }, F.gel, 1, 1, 0.4).box(0.7, 0.14, 1, { x: m * 1.35, y: ceil + 0.12, z: 4.25 }, white);
  }
  b.sphere(0.75, { y: ceil + 0.42, z: 6 }, { color: 0xc4532a, rough: 0.6 }, 1.5, 0.42, 0.7);
  for (const m of [-1, 1]) for (const t of [0.24, 0.42, 0.58]) { const [x, , z] = hullPoint(h, t, 0.8); b.rod([m * x, 0.75, z], [m * (x + 0.2), 0.75, z], 0.32, 0.32, { ...F.rubber, color: 0x24272a }, 14); }
  b.rod([0, sill, ze + 0.12], [0, sill + 2.1, ze + 0.5], 0.025, 0.02, F.varnish).box(0.025, 0.5, 0.75, { y: sill + 1.8, z: ze + 0.85 }, { color: 0xba0c2f, rough: 0.8 }).box(0.03, 0.12, 0.76, { y: sill + 1.8, z: ze + 0.85 }, white).box(0.035, 0.06, 0.77, { y: sill + 1.8, z: ze + 0.85 }, { color: 0x00205b, rough: 0.8 });
  navLights(b, 1.3, 4.3, z0 + 0.1, [0, foot + 4.6, zm]);
  return { body: b, parts: [propeller([0, -0.95, 7.1], 0.42, 4)] };
};

const spec: BoatSpec = {
  hull: { length: 16, beam: 4.7, draft: 1.3, freeboard: 1.25, sheerBow: 1.25, sheerStern: 0.12, transom: 0.72, rake: 1.1, fullness: 2.7, section: 2.8, chine: 0, rocker: 0.3 },
  hulls: [0], thruster: { force: 4000, t: 0.86, radius: 0.2 }, sails: [], crew: [],
  flag: [0, 3, 7.6],
};

export default defineBoat({ id: 'lakeboat', order: 230, spec, model });
