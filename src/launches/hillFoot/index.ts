import { clamp } from '@/core/math';
import { BaseLaunch } from '../common/base';
import landform from './landform';
import type { LaunchContext, LaunchModule } from '../types';

/** Raise the wing, run down the slope and lift off. */
class HillFootLaunch extends BaseLaunch {
  private airborne = 0;

  constructor(ctx: LaunchContext) {
    super(ctx);
    this.placeOnGround(0, 6);
    this.action = { label: 'action.run', mode: 'hold' };
    this.hint = 'hint.run';
  }

  override step(dt: number): void {
    const { craft } = this.ctx;
    if (this.done) return;
    if (this.pressed && !craft.kites) craft.ready = clamp(craft.ready + dt * 0.62);
    craft.run = this.pressed && (craft.kites || craft.ready > 0.92) ? 1 : 0;
    this.airborne = craft.grounded ? 0 : this.airborne + dt;
    const p = craft.body.position, clear = p.y - this.ctx.world.field.height(p.x, p.z) - craft.gear.height;
    craft.launching = true;
    if (this.airborne > 1.4 && (clear > 3 || this.airborne > 5)) {
      craft.launching = false;
      craft.run = 0;
      this.finish();
    }
  }
}

const hillFoot: LaunchModule = {
  id: 'hillFoot',
  order: 10,
  options: [{ id: 'height', ground: true, type: 'range', label: 'option.hillHeight', min: 150, max: 1000, step: 50, unit: 'm', default: 450 }],
  landform,
  create: async (ctx) => new HillFootLaunch(ctx),
};
export default hillFoot;
