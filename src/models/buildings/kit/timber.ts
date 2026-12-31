import { MeshBuilder, Pattern, type Finish } from '../../kit/meshBuilder';

export const WHITE: Finish = { color: 0xe9e7e0, rough: 0.55 };
const GLASS: Finish = { color: 0x1b2730, rough: 0.08, metal: 0.1, glow: 1 };
export const STONE: Finish = { color: 0x8d8780, rough: 0.95, pattern: Pattern.stone };

/** Small-paned window with a white frame. */
export const window = (b: MeshBuilder, x: number, y: number, z: number, side: boolean, w = 0.95, h = 1.25): void => {
  const p = (dw: number, dh: number, t: number): [number, number, number] => (side ? [t, dh, dw] : [dw, dh, t]);
  b.box(...p(w + 0.22, h + 0.22, 0.09), { x, y, z }, WHITE);
  b.box(...p(w, h, 0.12), { x, y, z }, GLASS);
  b.box(...p(0.05, h, 0.15), { x, y, z }, WHITE);
  b.box(...p(w, 0.05, 0.15), { x, y: y + h * 0.17, z }, WHITE);
};

/** House body under a tiled ridge roof with white bargeboards. */
export const gable = (b: MeshBuilder, w: number, len: number, wall: number, pitch: number, wallF: Finish, roofF: Finish, over = 0.35): void => {
  const rise = (w / 2) * Math.tan(pitch);
  b.box(w, wall, len, { y: wall / 2 }, wallF);
  b.prism([[-w / 2, 0], [w / 2, 0], [0, rise]], -len / 2, len / 2, { y: wall }, wallF);
  const slope = w / 2 / Math.cos(pitch) + over;
  for (const s of [-1, 1]) {
    const cx = (s * (w / 2 + over * Math.cos(pitch))) / 2;
    const cy = wall + rise - ((w / 2 + over * Math.cos(pitch)) / 2) * Math.tan(pitch) + 0.1;
    b.box(slope, 0.14, len + over * 2, { x: cx, y: cy, rz: -s * pitch }, roofF);
    for (const e of [-1, 1]) b.box(slope, 0.2, 0.05, { x: cx, y: cy - 0.03, z: e * (len / 2 + over), rz: -s * pitch }, WHITE);
  }
};

