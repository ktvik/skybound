import { gamepad } from './gamepad';

export type Device = 'touch' | 'keyboard' | 'pad';
export type DeviceChoice = 'auto' | Device;

/** What the player steers with. The controls on the screen are only there when it is the screen. */
class DeviceState {
  choice: DeviceChoice = 'auto';
  private seen: Device = 'touch';

  get now(): Device {
    if (this.choice === 'auto') return this.seen;
    // A gamepad that is gone, or never came, must not leave the player without controls.
    return this.choice === 'pad' && !gamepad.connected ? 'touch' : this.choice;
  }
  /** The player did something with this device. */
  used(d: Device): void { this.seen = d === 'touch' && gamepad.connected ? 'pad' : d; }
  padChanged(connected: boolean): void { this.seen = connected ? 'pad' : 'touch'; }
}
export const device = new DeviceState();
