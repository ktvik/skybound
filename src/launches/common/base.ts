import type * as THREE from 'three';
import type { Launch, LaunchAction, LaunchContext } from '../types';

/** Default no-op behaviour so each launch only states what is special about it. */
export abstract class BaseLaunch implements Launch {
  action: LaunchAction | null = null;
  hint: string | null = null;
  done = false;
  ceiling?: number;
  protected pressed = false;

  constructor(protected readonly ctx: LaunchContext) {}

  onAction(pressed: boolean): void { this.pressed = pressed; }
  step(_dt: number): void { /* optional */ }
  animate(_dt: number): void { /* optional */ }
  dispose(): void { /* optional */ }

  /** Put the craft on the ground at (x, z), facing -Z and at rest. */
  protected placeOnGround(x: number, z: number): THREE.Vector3 {
    const { craft, world } = this.ctx;
    craft.body.position.set(x, world.field.height(x, z) + craft.gear.height, z);
    craft.body.velocity.set(0, 0, 0);
    craft.body.quaternion.identity();
    craft.grounded = true;
    return craft.body.position;
  }

  protected finish(): void {
    this.done = true;
    this.action = null;
    this.hint = null;
  }
}
