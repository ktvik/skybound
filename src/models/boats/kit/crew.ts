import { type Finish, MeshBuilder } from '../../kit/meshBuilder';
import type { CrewSpec } from './types';

/** Someone aboard, simple but dressed. */
export function figure(b: MeshBuilder, c: CrewSpec): void {
  const [x, y, z] = c.at, seated = c.pose === 'sit' || c.pose === 'row' || c.pose === 'tiller' || c.pose === 'hike', yaw = c.yaw ?? 0, s = Math.sin(yaw), k = Math.cos(yaw);
  const coat: Finish = { color: c.jacket ?? 0x2d4560, rough: 0.85 }, dark: Finish = { color: 0x23272d, rough: 0.9 }, skin: Finish = { color: 0xc69a7c, rough: 0.7 };
  const hip = seated ? y + 0.12 : y + 0.88, at = (dx: number, dy: number, dz: number): readonly [number, number, number] => [x + dx * k + dz * s, hip + dy, z - dx * s + dz * k];
  for (const m of [-0.1, 0.1]) {
    const knee = seated ? at(m, 0.03, -0.42) : at(m, -0.44, -0.02);
    b.rod(at(m, 0, 0), knee, 0.085, 0.065, dark, 7).rod(knee, seated ? at(m, -0.36, -0.46) : at(m, -0.86, 0.02), 0.062, 0.05, dark, 7);
  }
  b.rod(at(0, -0.04, 0), at(0, 0.52, 0), 0.15, 0.19, coat, 10).sphere(0.17, { x: at(0, 0.5, 0)[0], y: hip + 0.5, z: at(0, 0.5, 0)[2] }, coat, 1.1, 0.6, 0.9);
  for (const m of [-1, 1]) b.rod(at(m * 0.21, 0.48, 0), at(m * 0.25, 0.22, -0.12), 0.055, 0.05, coat, 6).rod(at(m * 0.25, 0.22, -0.12), at(m * 0.16, 0.2, -0.38), 0.045, 0.04, coat, 6);
  const [hx, hy, hz] = at(0, 0.72, -0.02);
  b.sphere(0.105, { x: hx, y: hy, z: hz }, skin, 0.9, 1.15, 1).sphere(0.112, { x: hx, y: hy + 0.035, z: hz + 0.01 }, { color: 0x3a2f28, rough: 0.95 }, 0.95, 1, 1);
}
