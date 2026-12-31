import { BaseLaunch } from '../common/base';
import landform from './landform';
import type { LaunchContext, LaunchModule } from '../types';

/** Take off from a grass strip under own power. The craft says what must be done before it may roll. */
class RunwayLaunch extends BaseLaunch {
  private stage = 0;
  private airborne = 0;

  constructor(ctx: LaunchContext) {
    super(ctx);
    this.placeOnGround(0, 90);
    ctx.craft.attached = true;
    this.show();
  }

  private get steps(): NonNullable<LaunchContext['craft']['startSteps']> { return this.ctx.craft.startSteps ?? []; }

  private show(): void {
    const s = this.steps[this.stage];
    this.action = s?.label ? { label: s.label, mode: s.mode ?? 'press' } : null;
    this.hint = s?.hint ?? 'hint.takeoff';
    if (!s) this.ctx.craft.attached = false;
  }

  override onAction(pressed: boolean): void { this.steps[this.stage]?.press?.(pressed); }

  override step(dt: number): void {
    if (this.done) return;
    const { craft } = this.ctx, s = this.steps[this.stage];
    if (s) {
      if (!s.done()) return;
      this.stage++;
      this.show();
      return;
    }
    this.airborne = craft.grounded ? 0 : this.airborne + dt;
    if (this.airborne > 2.5) this.finish();
  }
}

const runway: LaunchModule = {
  id: 'runway',
  order: 12,
  options: [],
  landform,
  create: async (ctx) => new RunwayLaunch(ctx),
};
export default runway;
