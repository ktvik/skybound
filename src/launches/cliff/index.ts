import { BaseLaunch } from '../common/base';
import landform from './landform';
import type { LaunchContext, LaunchModule } from '../types';

/** BASE jump from the top of a vertical wall. */
class CliffLaunch extends BaseLaunch {
  constructor(ctx: LaunchContext) {
    super(ctx);
    const p = this.placeOnGround(0, -3.4);
    p.y += 0.95 - ctx.craft.gear.height;
    ctx.craft.attached = true;
    this.action = { label: 'action.jump', mode: 'press' };
    this.hint = 'hint.cliff';
  }

  override onAction(pressed: boolean): void {
    const { craft } = this.ctx;
    if (!pressed || !craft.attached) return;
    craft.attached = false;
    craft.grounded = false;
    craft.body.velocity.set(0, 2.1, -4.6);
    this.finish();
  }
}

const cliffLaunch: LaunchModule = {
  id: 'cliff',
  order: 40,
  options: [{ id: 'height', ground: true, type: 'range', label: 'option.cliffHeight', min: 500, max: 1800, step: 50, unit: 'm', default: 1100 }],
  landform,
  create: async (ctx) => new CliffLaunch(ctx),
};
export default cliffLaunch;
