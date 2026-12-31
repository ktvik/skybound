import { clamp } from '@/core/math';
import { t } from '@/i18n';
import type { World } from '@/world/world';
import type { FlightAudio } from './audio';

/** Tells the pilot when the weather turns, and plays the rain and the thunder that has arrived. */
export class WeatherReport {
  private raining = false;
  private thundered = false;
  private settled = 0;
  constructor(private readonly world: World, private readonly audio: FlightAudio, private readonly say: (text: string, seconds: number) => void) {}

  /** @param aloft time in the air, s; null when nobody is flying */
  update(dt: number, aloft: number | null): void {
    const { world, audio } = this, near = world.lightning.heard.splice(0), flying = aloft !== null;
    audio.weather(flying ? clamp(world.rain / 14) * (1 - world.snow) : 0);
    if (flying) for (const d of near) {
      audio.thunder(d);
      if (!this.thundered) this.say(t('weather.thunder', { km: Math.max(1, Math.round(d / 1000)) }), 5);
      this.thundered = true;
    }
    const wet = world.rain > (this.raining ? 0.1 : 0.4);
    this.settled += dt;
    if (wet === this.raining || this.settled <= 5) return;
    this.raining = wet;
    this.settled = 0;
    if (flying && aloft > 3) this.say(t(wet ? (world.snow > 0.5 ? 'weather.snow' : 'weather.rain') : 'weather.dry'), 4);
  }
}
