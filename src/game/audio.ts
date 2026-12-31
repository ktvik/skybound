import { clamp } from '@/core/math';

/** Synthesised sound: wind rush, engine and variometer. Starts on first touch. */
export class FlightAudio {
  volume = 0.7;
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private wind!: { gain: GainNode; filter: BiquadFilterNode };
  private engine!: { gain: GainNode; osc: OscillatorNode; sub: OscillatorNode };
  private burner!: GainNode;
  private vario!: { gain: GainNode; osc: OscillatorNode };
  private beep = 0;
  private rain!: GainNode;
  private rumble!: AudioBuffer;

  /** Must be called from a user gesture. */
  unlock(): void {
    if (this.ctx) { void this.ctx.resume().catch(() => undefined); return; }
    try {
      const ctx = (this.ctx = new AudioContext());
      this.master = ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(ctx.destination);
      const len = ctx.sampleRate * 3;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) d[i] = last = last * 0.96 + (Math.random() * 2 - 1) * 0.22;
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 0.6;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      noise.connect(filter).connect(gain).connect(this.master);
      noise.start();
      this.wind = { gain, filter };
      // Rain is the bright end of it.
      const hiss = ctx.createBiquadFilter();
      hiss.type = 'highpass';
      hiss.frequency.value = 2600;
      this.rain = ctx.createGain();
      this.rain.gain.value = 0;
      noise.connect(hiss).connect(this.rain).connect(this.master);
      this.rumble = buffer;
      // The same noise, darker and louder, for a gas burner.
      const low = ctx.createBiquadFilter();
      low.type = 'lowpass';
      low.frequency.value = 520;
      this.burner = ctx.createGain();
      this.burner.gain.value = 0;
      noise.connect(low).connect(this.burner).connect(this.master);

      const eg = ctx.createGain();
      eg.gain.value = 0;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      const osc = ctx.createOscillator(), sub = ctx.createOscillator();
      osc.type = 'sawtooth'; sub.type = 'square';
      osc.connect(lp); sub.connect(lp); lp.connect(eg).connect(this.master);
      osc.start(); sub.start();
      this.engine = { gain: eg, osc, sub };

      const vg = ctx.createGain();
      vg.gain.value = 0;
      const vo = ctx.createOscillator();
      vo.type = 'triangle';
      vo.connect(vg).connect(this.master);
      vo.start();
      this.vario = { gain: vg, osc: vo };
    } catch { this.ctx = null; }
  }

  update(dt: number, active: boolean, airspeed: number, engine: number, climb: number, variometer: boolean, roar = 0): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(active ? this.volume : 0, t, 0.15);
    const s = clamp(airspeed / 55);
    this.wind.gain.gain.setTargetAtTime(0.04 + s * s * 1.5 + s * 0.3, t, 0.12);
    this.wind.filter.frequency.setTargetAtTime(260 + s * 1500, t, 0.12);
    this.engine.gain.gain.setTargetAtTime(engine * 0.1, t, 0.1);
    this.engine.osc.frequency.setTargetAtTime(38 + engine * 95, t, 0.1);
    this.engine.sub.frequency.setTargetAtTime(19 + engine * 47.5, t, 0.1);
    this.burner.gain.setTargetAtTime(roar * 1.5, t, roar > 0.5 ? 0.04 : 0.12);
    // Vario: pulsed rising tones in lift, low drone in strong sink.
    let g = 0;
    if (variometer && climb > 0.2) {
      this.beep += dt * (1.6 + Math.min(climb, 8) * 0.9);
      g = this.beep % 1 < 0.5 ? 0.05 : 0;
      this.vario.osc.frequency.setTargetAtTime(480 + climb * 110, t, 0.01);
    } else if (variometer && climb < -3.5) {
      g = 0.022;
      this.vario.osc.frequency.setTargetAtTime(210 + climb * 6, t, 0.05);
    }
    this.vario.gain.gain.setTargetAtTime(g, t, 0.012);
  }

  /** @param rain 0..1 */
  weather(rain: number): void { if (this.ctx) this.rain.gain.setTargetAtTime(rain * 2.6, this.ctx.currentTime, 0.4); }

  /** A clap close by; from afar only the deep rolling is left, drawn out by echoes and the length of the channel. */
  thunder(distance: number): void {
    const { ctx } = this;
    if (!ctx) return;
    const t = ctx.currentTime, near = clamp(1 - distance / 9000), source = ctx.createBufferSource(), low = ctx.createBiquadFilter(), gain = ctx.createGain();
    source.buffer = this.rumble;
    source.loop = true;
    source.playbackRate.value = 0.5;
    low.type = 'lowpass';
    low.frequency.setValueAtTime(140 + 1900 * near ** 3, t);
    low.frequency.exponentialRampToValueAtTime(70 + 60 * near, t + 2.5);
    const loud = 0.5 + 5.5 * near ** 2, last = 5 + 4 * (1 - near);
    gain.gain.setValueAtTime(0, t);
    let at = t + 0.02 + 0.5 * (1 - near);
    for (let i = 0; i < 7; i++) {
      gain.gain.linearRampToValueAtTime(loud * (i ? 0.25 + 0.65 * Math.random() : 1) * (1 - i / 8), at);
      at += 0.25 + Math.random() * 0.5;
      gain.gain.linearRampToValueAtTime(loud * 0.15 * (1 - i / 8), at);
      at += 0.15;
    }
    gain.gain.linearRampToValueAtTime(0, Math.max(at + 0.5, t + last));
    source.connect(low).connect(gain).connect(this.master);
    source.start(t);
    source.stop(Math.max(at + 0.6, t + last + 0.1));
  }

  /** Resume after the page was hidden, without creating anything new. */
  unlockIfStarted(): void { void this.ctx?.resume().catch(() => undefined); }
  suspend(): void { void this.ctx?.suspend().catch(() => undefined); }
}
