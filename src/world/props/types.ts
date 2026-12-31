import type * as THREE from 'three';
import type { Registered } from '@/core/registry';
import type { Rng } from '@/core/random';
import type { Surface } from '@/landscapes';
import type { HeightField } from '../heightField';

export interface PropCell {
  x: number;
  z: number;
  size: number;
  rng: Rng;
  field: HeightField;
  /** Settlement density of the near landscape, 0..1. */
  settlement: number;
  /** Ground cover at a point; returns height and slope. */
  probe(x: number, z: number): { h: number; slope: number; cover: Surface; clear: number };
  /** Visit points along roads in this cell. Empty outside the mapped area. */
  roadside(visit: (p: { x: number; z: number; y: number; w: number }, dx: number, dz: number, kind: string) => void): void;
  /** Add one instance. */
  emit(x: number, y: number, z: number, yaw: number, scale: number, color?: number): void;
}

/** A kind of object scattered over the world, e.g. houses. One file per kind. */
export interface PropModule extends Registered {
  cell: number;
  /** Cells per side of the visible window. */
  window: number;
  perCell: number;
  /** Half extents of the solid body (x, height, z) for collisions and shadows. */
  solid?: readonly [number, number, number];
  geometry(): THREE.BufferGeometry;
  place(cell: PropCell): void;
}
