import * as THREE from 'three';
import { clamp, smoothstep } from '@/core/math';

export interface Storm { x: number; z: number; radius: number; height: number; age: number; life: number; power: number; seed: number }

/** Strongest downdraft and the depth of the cold air that spreads out under it. */
const DOWN = 4.2, POOL = 150;

/**
 * Thunderstorms as single cells that grow, rain out and collapse. They are born upwind and well to one
 * side, so they pass within sight rather than overhead unless the pilot goes looking for them.
 */
export class Storms {
  readonly cells: Storm[] = [];
  private wait = 0;

  clear(): void { this.cells.length = 0; this.wait = 0; }

  /** @param amount tendency 0..1; @param base cloud base */
  update(dt: number, amount: number, focus: THREE.Vector3, wind: THREE.Vector3): void {
    const speed = Math.max(Math.hypot(wind.x, wind.z), 0.5), ux = wind.x / speed, uz = wind.z / speed, pace = Math.max(4, speed * 1.2);
    this.wait -= dt;
    if (amount > 0.2 && this.cells.length < (amount > 0.65 ? 2 : 1) && this.wait <= 0) {
      const side = this.cells.length ? -Math.sign((this.cells[0]!.x - focus.x) * uz - (this.cells[0]!.z - focus.z) * ux) || 1 : Math.random() < 0.5 ? -1 : 1;
      // The first one is already well under way when the flight begins.
      const early = this.cells.length === 0, back = early ? 1500 : 4300, out = side * (3400 + Math.random() * 1500);
      this.cells.push({ x: focus.x - ux * back + uz * out, z: focus.z - uz * back - ux * out, radius: 1050 + 450 * amount, height: 3000 + 2200 * amount, age: early ? 130 : 0, life: 900, power: 0, seed: (Math.random() * 1e9) | 0 });
      this.wait = 260;
    }
    for (const c of this.cells) {
      // Without support from the weather a cell dies early.
      c.age += dt * (amount < 0.15 ? 4 : 1);
      c.x += ux * pace * dt;
      c.z += uz * pace * dt;
      c.power = smoothstep(0, 190, c.age) * smoothstep(c.life, c.life - 260, c.age);
    }
    for (let i = this.cells.length; i--;) if (this.cells[i]!.age > this.cells[i]!.life) this.cells.splice(i, 1);
  }

  /** Rain under the cells, mm/h. */
  rain(x: number, z: number): number {
    let r = 0;
    for (const c of this.cells) r += 34 * smoothstep(0.25, 0.9, c.power) * Math.exp(-(((x - c.x) ** 2 + (z - c.z) ** 2) / (0.62 * c.radius) ** 2));
    return r;
  }

  /**
   * Adds the storm's own wind: air drawn up into a growing cell, and the downburst with its outflow under a
   * mature one. The outflow follows from the downdraft by conservation of mass, as in NASA's simple microburst models.
   */
  air(p: THREE.Vector3, agl: number, base: number, out: THREE.Vector3): number {
    let rough = 0;
    for (const c of this.cells) {
      const dx = p.x - c.x, dz = p.z - c.z, r2 = dx * dx + dz * dz, R = 0.62 * c.radius;
      if (r2 > (4 * R) ** 2) continue;
      const near = Math.exp(-r2 / (R * R)), r = Math.sqrt(r2) + 1, falling = c.power * smoothstep(0.35, 0.7, c.age / c.life + 0.2 * c.power), low = Math.exp(-agl / POOL);
      const under = smoothstep(base + 500, base, p.y);
      out.y -= DOWN * falling * near * (1 - low) * under;
      const push = ((DOWN * falling * R * R) / (2 * r * POOL)) * (1 - near) * low;
      out.x += (dx / r) * push;
      out.z += (dz / r) * push;
      const ring = Math.exp(-(((r - 1.25 * R) / (0.55 * R)) ** 2)), up = c.power * (1 - 0.6 * falling);
      out.y += 4.5 * up * ring * smoothstep(80, 500, agl) * smoothstep(c.height + base, base, p.y);
      rough += 1.6 * c.power * Math.exp(-r2 / (1.8 * R) ** 2);
    }
    return clamp(rough, 0, 2);
  }
}
