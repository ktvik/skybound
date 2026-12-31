import * as THREE from 'three';
import { clamp } from '@/core/math';
import type { Body, Space } from '@/physics/space';
import { GRAVITY, airDensity } from './aero';

const CP = 1005;
/** Outside air, K. */
const airTemperature = (altitude: number): number => 288 - 0.0065 * altitude;

export interface EnvelopeSpec {
  volume: number;
  radius: number;
  /** Fabric and load tapes, kg. */
  fabric: number;
  /** Burner output that reaches the air, W. */
  burner: number;
  /** Heat lost per second and kelvin, W/K. */
  loss: number;
  /** Height of the middle of the envelope above the point where the wires meet it, m. */
  mouth: number;
}

const f = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), va = new THREE.Vector3(), vb = new THREE.Vector3(), rel = new THREE.Vector3();

/** One flying wire, given in each body's own frame. Pulls, never pushes. */
interface Wire { low: THREE.Vector3; high: THREE.Vector3; length: number }

/**
 * Hot air under fabric. Heat makes the air inside lighter; the difference in weight is the lift.
 * The envelope is its own rigid body with the inertia of thousands of kilos of air, and the basket
 * hangs under it in four wires, so it swings, lags and goes slack at touchdown by itself.
 */
export class HotAir {
  /** Temperature of the air inside, K. */
  temperature = 288;
  readonly body: Body;
  lift = 0;
  private readonly wires: Wire[];

  constructor(readonly spec: EnvelopeSpec, private readonly space: Space, private readonly basket: Body, corners: readonly THREE.Vector3[], ring: number) {
    const inside = 1.2 * spec.volume, mass = spec.fabric + inside * 1.4, r2 = spec.radius ** 2;
    // Weight is worked out from the temperature below, so the engine must not add its own.
    this.body = space.body({ mass, inertia: [0.45 * mass * r2, 0.3 * mass * r2, 0.45 * mass * r2], weight: 0 });
    this.wires = corners.map((c) => {
      const high = new THREE.Vector3(Math.sign(c.x) * ring * 0.707, -spec.mouth, Math.sign(c.z) * ring * 0.707);
      return { low: c.clone(), high, length: 0 };
    });
  }

  /** Put the envelope straight above the basket. `gap` is the height from basket corners to mouth. */
  place(gap: number): void {
    const { body, basket, spec } = this;
    body.quaternion.copy(basket.quaternion);
    const top = this.wires[0]!.low.y + gap;
    basket.point(f.set(0, top + spec.mouth, 0), body.position);
    body.velocity.copy(basket.velocity);
    body.spin.set(0, 0, 0);
    for (const w of this.wires) w.length = Math.hypot(w.high.x - w.low.x, gap, w.high.z - w.low.z) * 0.998;
    this.space.write(body);
  }

  /** Air mass inside, kg. */
  private get air(): number { return airDensity(this.body.position.y) * this.spec.volume * (airTemperature(this.body.position.y) / this.temperature); }

  /**
   * Heating, cooling and venting.
   * @param burn 0..1 burner, @param vent 0..1 opening at the top, @param fill 0..1 how full of air
   */
  heat(dt: number, burn: number, vent: number, fill = 1): void {
    const { spec, body } = this, out = airTemperature(body.position.y), c = Math.max(this.air * fill, 200) * CP;
    const over = this.temperature - out;
    this.temperature += ((spec.burner * burn - spec.loss * over * Math.max(fill, 0.4)) / c - over * (0.075 * vent)) * dt;
    this.temperature = clamp(this.temperature, out - 2, 400);
    const rho = airDensity(body.position.y);
    this.lift = rho * spec.volume * fill * GRAVITY * (1 - out / this.temperature);
  }

  /** Let `share` of a full envelope of outside air in; it mixes with what is there. */
  mix(fill: number, share: number): void {
    const out = airTemperature(this.body.position.y);
    if (share > 0) this.temperature = (this.temperature * fill + out * share) / (fill + share);
  }

  /** Forces for one substep. `wind` is the air at the envelope, `spin` a torque from the turning vents. */
  load(wind: THREE.Vector3, spin: number): void {
    const { body, basket, spec } = this;
    // Lift minus the weight of the fabric.
    body.push(f.set(0, this.lift - spec.fabric * GRAVITY, 0));
    rel.copy(body.velocity).sub(wind);
    const v = rel.length(), area = Math.PI * spec.radius ** 2;
    body.push(f.copy(rel).multiplyScalar(-0.5 * airDensity(body.position.y) * area * 0.5 * v));
    // Air resists turning and tumbling as well.
    body.torque.addScaledVector(body.spin, -body.def.inertia[0] * (0.35 + body.spin.length()));
    body.torque.y += spin;
    // The hot air collects at the top, so the envelope rights itself.
    a.set(0, 1, 0).applyQuaternion(body.quaternion);
    b.set(0, this.lift * 1.2, 0);
    body.torque.add(f.crossVectors(a, b).multiplyScalar(spec.radius * 0.18));
    const k = 52000, d = 5200, most = 16000;
    for (const w of this.wires) {
      basket.point(w.low, a);
      body.point(w.high, b);
      f.copy(b).sub(a);
      const len = f.length(), stretch = len - w.length;
      if (stretch <= 0) continue;
      f.divideScalar(len);
      const rate = body.velocityAt(b, vb).sub(basket.velocityAt(a, va)).dot(f);
      f.multiplyScalar(Math.min(most, Math.max(0, k * stretch + d * rate)));
      basket.push(f, a);
      body.push(f, b, -1);
    }
  }

  /** Ends of wire `i` in the basket's frame, for drawing. */
  wire(i: number, low: THREE.Vector3, high: THREE.Vector3): void {
    const w = this.wires[i]!;
    low.copy(w.low);
    this.basket.toLocal(this.body.point(w.high, high).sub(this.basket.position));
  }
}
