import * as THREE from 'three';
import { createRegistry } from '@/core/registry';
import { hash2, hashText, mulberry32 } from '@/core/random';
import type { LayerContext, Layer, LayerModule } from '../layer';

const modules = createRegistry<LayerModule>('traffic', import.meta.glob<{ default: LayerModule }>('./kinds/*.ts', { eager: true }));

/** Cars, trains, boats, birds and aeroplanes that bring the landscape to life. */
export class Traffic {
  readonly group = new THREE.Group();
  private layers: Layer[] = [];
  constructor(private readonly kinds = modules) {}

  get local(): LayerModule[] { return this.kinds.list.filter((m) => m.local); }

  async populate(ctx: Omit<LayerContext, 'rng'>, seed: number): Promise<void> {
    for (const l of this.layers) l.dispose?.();
    this.group.clear();
    // Each kind draws from its own numbers, so a new module leaves the others as they were.
    this.layers = this.kinds.list.flatMap((m) => {
      // Made square by square; see squares.ts.
      if (m.local && ctx.field.map?.header.tiles) return [];
      const layer = m.create({ ...ctx, rng: mulberry32(hash2(seed, hashText(m.id), 501)) });
      if (layer) layer.object.name = m.id;
      return layer ?? [];
    });
    this.layers.forEach((l) => this.group.add(l.object));
  }

  /** Whether a sphere touches anything solid here. */
  hit(p: THREE.Vector3, radius: number): boolean { return this.layers.some((l) => l.hit?.(p, radius)); }

  update(dt: number, camera: THREE.Vector3): void { for (const l of this.layers) l.update(dt, camera); }
}
