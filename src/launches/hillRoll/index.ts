import { BaseLaunch } from '../common/base';
import { WingRunner } from '../common/wingRunner';
import landform from './landform';
import type { LaunchContext, LaunchModule } from '../types';

/** Let the glider roll down a steep hill until it flies. */
class HillRollLaunch extends BaseLaunch {
  private airborne = 0;
  private readonly crew: WingRunner;

  constructor(ctx: LaunchContext) {
    super(ctx);
    this.placeOnGround(0, 2);
    ctx.craft.attached = true;
    this.crew = new WingRunner(ctx.craft, ctx.world.field, ctx.scene);
    this.action = { label: 'action.releaseBrake', mode: 'press' };
    this.hint = 'hint.roll';
  }

  override onAction(pressed: boolean): void {
    if (!pressed || !this.ctx.craft.attached) return;
    this.crew.raise();
    this.action = null;
    this.hint = 'hint.rolling';
  }

  override step(dt: number): void {
    const { craft } = this.ctx;
    this.crew.step(dt);
    if (craft.attached) {
      if (!this.crew.level) return;
      craft.attached = false;
    }
    // The runner leans on the wing to get it going.
    if (craft.wingtip?.held && craft.body.velocity.length() < 3.2) craft.input.force.copy(craft.body.forward).multiplyScalar(craft.aero.mass * 1.6);
    if (this.done) return;
    this.airborne = craft.grounded ? 0 : this.airborne + dt;
    if (this.airborne > 1.5) this.finish();
  }

  override animate(dt: number): void { this.crew.animate(dt); }
  override dispose(): void { this.crew.dispose(); }
}

const hillRoll: LaunchModule = {
  id: 'hillRoll',
  order: 20,
  options: [{ id: 'height', ground: true, type: 'range', label: 'option.hillHeight', min: 250, max: 1000, step: 50, unit: 'm', default: 500 }],
  landform,
  create: async (ctx) => new HillRollLaunch(ctx),
};
export default hillRoll;
