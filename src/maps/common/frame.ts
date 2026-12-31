import { DEG } from '@/core/math';
import type { EN, Site, Survey } from '../types';

/** Turns the map so that a take-off faces -Z from the origin, as every launch expects. */
export class Frame {
  private readonly c: number;
  private readonly s: number;
  constructor(readonly site: Site, survey: Survey) {
    const turn = (site.heading + survey.north) * DEG;
    this.c = Math.cos(turn);
    this.s = Math.sin(turn);
  }
  east(x: number, z: number): number { return this.site.e + x * this.c - z * this.s; }
  north(x: number, z: number): number { return this.site.n - x * this.s - z * this.c; }
  x(e: number, n: number): number { return (e - this.site.e) * this.c - (n - this.site.n) * this.s; }
  z(e: number, n: number): number { return -(e - this.site.e) * this.s - (n - this.site.n) * this.c; }
  point(p: EN): { x: number; z: number } { return { x: this.x(p.e, p.n), z: this.z(p.e, p.n) }; }
  /** Position given in the map packs' tenths of a metre. */
  spot(e: number, n: number): { x: number; z: number } { return { x: this.x(e / 10, n / 10), z: this.z(e / 10, n / 10) }; }
  /** Heading on the grid (clockwise from grid north, rad) as seen from here. */
  get turn(): number { return Math.atan2(this.s, this.c); }
}
