import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '@/core/math';
import type { Body, Space } from '@/physics/space';
import { airDensity } from '../aero';
import { PIVOT, ROWS, chordAt, foil, frameAt, sectionAt, type CanopyShape } from './shape';

/** Aerodynamics and materials of a ram-air wing. Coefficients are per unit of section area. */
export interface CanopySpec extends CanopyShape {
  /** Fabric and lines, kg. */
  fabric: number;
  /** Air enclosed by and moving with the wing, kg: inert but weightless. */
  airMass: number;
  cl0: number;
  clAlpha: number;
  stall: number;
  cd0: number;
  /** Induced drag factor of the whole wing. */
  k: number;
  cm0: number;
  /** Stabiliser panel hanging from each tip, m2. */
  fin: number;
  brakeCl: number;
  brakeCd: number;
  /** Loss of stall angle with full brake, rad. */
  brakeStall: number;
  /** Axial stiffness of one simulated line bundle, N. */
  stiffness: number;
  /** Total length times diameter of the real lines, m2. */
  lineArea: number;
  /** Fore and aft position of the wing over the carabiners in its own frame, m; sets the trim speed. */
  rig: number;
  /** Shortening of A, B and C with full speed bar or front risers, m. */
  accelerate: readonly [number, number, number];
}


/** Usual height of the riser clips over the pilot's origin, m; wings are drawn up from there. */
const CLIP = 0.4;

interface Section {
  body: Body;
  side: 0 | 1;
  s: number;
  width: number;
  chord: number;
  /** Line attachments in the section frame, per row, at full size. */
  hooks: THREE.Vector3[];
  edge: [THREE.Vector3, THREE.Vector3];
  /** 0 flat fabric, 1 fully pressurised. */
  pressure: number;
  /** Brake deflection 0..1. */
  flap: number;
  alpha: number;
  /** kg of cloth, kg of air when full, and inertia when full. */
  fabric: number;
  air: number;
  inertia: [number, number, number];
  /** Pressure the mass was last worked out for. */
  weighed: number;
}

export interface Line {
  section: number;
  row: number;
  side: 0 | 1;
  design: number;
  rest: number;
  /** Newtons; never negative, a line can only pull. */
  tension: number;
  /** Distance between its ends, m. */
  length: number;
}

const P = new THREE.Vector3(), Q = new THREE.Vector3(), D = new THREE.Vector3(), F = new THREE.Vector3();
const vp = new THREE.Vector3(), vq = new THREE.Vector3(), air = new THREE.Vector3(), local = new THREE.Vector3();
const up = new THREE.Vector3(), q0 = new THREE.Quaternion(), scaled = new THREE.Vector3();

/** How far the A lines are pulled for big ears (m), from the outermost section inwards. */
const EAR_PULL = [0.95, 0.3];

/**
 * Ram-air wing as a chain of rigid sections in Rapier. Neighbours share ball joints
 * plus elastic cloth at the leading and trailing edge; each section carries its own
 * airflow, lift, drag, cell pressure and three suspension lines. Nothing holds the
 * wing above the pilot except the pull in those lines.
 */
export class Canopy {
  readonly sections: Section[] = [];
  readonly lines: Line[] = [];
  /** The ground under the wing, world space. */
  readonly ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6);
  /** False once cut away: the lines hang free. */
  attached = true;
  /** 0 in the bag, 1 spread to full span. */
  spread = 1;
  /** Share of the line length pulled out of the bag. */
  pay = 1;
  /** Seconds since the canopy left the bag or was cut away. */
  age = 0;
  // Controls, written by the craft. Index 0 = left.
  readonly brake: [number, number] = [0, 0];
  /** Shortening of whole rows, m, per side: [A, B, C]. */
  readonly pull: [[number, number, number], [number, number, number]] = [[0, 0, 0], [0, 0, 0]];
  /** Change of drag coefficient from things on the lines. */
  trimDrag = 0;
  /** Rain in the cloth, 0..1: drops on the upper surface trip the flow, so the wing stalls sooner and drags more. */
  soak = 0;
  /** Outer A lines pulled in, 0..1. */
  ears = 0;
  /** A lines of the outer half pulled in, 0..1, left and right: that side folds under. */
  readonly tuck: [number, number] = [0, 0];
  /** B lines pulled down, 0..1: the profile breaks, the flow lets go, and the wing comes straight down. */
  parachutal = 0;
  /** Riser ends in the pilot's frame. */
  readonly anchors: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(-0.2, 0.35, 0), new THREE.Vector3(0.2, 0.35, 0)];
  // Telemetry.
  readonly centre = new THREE.Vector3();
  alpha = 0;
  stalled = 0;
  pressure = 0;
  /** Mean airspeed of the wing, m/s. */
  speed = 0;
  /** Air at the middle of the wing, m/s; for what is drawn. */
  readonly breeze = new THREE.Vector3();
  /** Sum of line tension, N. */
  load = 0;
  private readonly joints: RAPIER.ImpulseJoint[] = [];
  private jointSpread = 1;

  constructor(readonly spec: CanopySpec, private readonly space: Space) {
    const n = spec.sections, width = spec.span / n;
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), pj = new THREE.Vector3();
    let area = 0;
    for (let i = 0; i < n; i++) area += width * chordAt(spec, sectionAt(spec, i));
    for (let i = 0; i < n; i++) {
      const s = sectionAt(spec, i), chord = chordAt(spec, s), share = (width * chord) / area;
      const fabric = spec.fabric * share, mass = fabric + spec.airMass * share;
      const inertia: [number, number, number] = [mass * chord * chord / 12, mass * (chord * chord + width * width) / 12, mass * width * width / 12 + mass * 0.02];
      const body = space.body({
        mass, weight: fabric / mass, com: new THREE.Vector3(0, 0, 0.12 * chord),
        inertia,
      }, { half: new THREE.Vector3(width * 0.45, 0.04, chord * 0.47), at: new THREE.Vector3(0, 0.05, (0.5 - PIVOT) * chord) });
      frameAt(spec, s, p, q);
      const joint = (e: number): THREE.Vector3 => {
        frameAt(spec, e, pj, q0);
        return pj.clone().sub(p).applyQuaternion(q.clone().invert());
      };
      const side = s < 0 ? 0 : 1;
      this.sections.push({
        body, side, s, width, chord, pressure: 1, flap: 0, alpha: 0, fabric, air: spec.airMass * share, inertia, weighed: 1,
        hooks: ROWS.map((c) => foil(spec, s, c, -1, 0, new THREE.Vector3())),
        edge: [joint(s - 1 / n), joint(s + 1 / n)],
      });
      ROWS.forEach((_, row) => this.lines.push({ section: i, row, side, design: 0, rest: 0, tension: 0, length: 0 }));
    }
    for (let i = 0; i + 1 < n; i++) this.joints.push(space.ball(this.sections[i]!.body, this.sections[i + 1]!.body, this.sections[i]!.edge[1], this.sections[i + 1]!.edge[0]));
  }

  /** Line lengths that hold the design shape above the given riser ends. */
  measure(): void {
    const p = new THREE.Vector3(), q = new THREE.Quaternion();
    const mid = (this.anchors[1].x - this.anchors[0].x) / 2, y = (this.anchors[0].y + this.anchors[1].y) / 2, z = (this.anchors[0].z + this.anchors[1].z) / 2;
    for (const l of this.lines) {
      const s = this.sections[l.section]!;
      frameAt(this.spec, s.s, p, q);
      P.copy(s.hooks[l.row]!).applyQuaternion(q).add(p);
      P.y += y - CLIP;
      P.z += z + this.spec.rig;
      l.design = l.rest = P.distanceTo(Q.set(l.side ? mid : -mid, y, z));
    }
  }

  /**
   * Put the wing in its design shape around the pilot.
   * @param tilt rad; 0 overhead, positive leans it back towards the ground behind
   */
  place(pilot: Body, tilt: number, pressure: number, frame: THREE.Quaternion): void {
    this.measure();
    const pivot = new THREE.Vector3().addVectors(this.anchors[0], this.anchors[1]).multiplyScalar(0.5);
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tilt);
    const base = pivot.clone().applyQuaternion(pilot.quaternion).add(pilot.position);
    const top = new THREE.Vector3(0, this.spec.height, 0);
    this.sections.forEach((s) => {
      const b = s.body;
      frameAt(this.spec, s.s, b.position, b.quaternion);
      // A packed wing is the same shape, only narrower and closer.
      b.position.sub(top).multiplyScalar(this.spread).add(P.set(0, this.spec.height - CLIP, 0).multiplyScalar(this.pay)).setZ(b.position.z * this.spread + this.spec.rig * this.pay);
      b.position.applyQuaternion(turn).applyQuaternion(frame).add(base);
      b.quaternion.premultiply(turn).premultiply(frame);
      b.velocity.copy(pilot.velocity);
      b.spin.set(0, 0, 0);
      s.pressure = pressure;
      this.space.write(b);
    });
    this.fit();
  }

  /**
   * Spread the empty wing on the ground behind the pilot, the way it is laid out for a forward launch:
   * on its back, nose furthest away, in a gentle arc so that the middle comes up first.
   */
  layOut(pilot: Body, ground: { height(x: number, z: number): number; normal(x: number, z: number, out: THREE.Vector3): THREE.Vector3 }): void {
    this.measure();
    const { sections } = this, half = sections.length / 2;
    const fwd = F.set(0, 0, -1).applyQuaternion(pilot.quaternion).setY(0).normalize().clone();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const mid = this.lines.find((l) => l.section === half && l.row === 0)!;
    const drop = CLIP + 1, reach = Math.sqrt(Math.max(1, (mid.design * 0.95) ** 2 - drop * drop)) - (PIVOT - ROWS[0]) * sections[half]!.chord;
    const n = new THREE.Vector3(), aft = new THREE.Vector3(), side = new THREE.Vector3(), basis = new THREE.Matrix4();
    const turn = (i: number): number => sections[i]!.s * 0.8 * (this.spec.span / 2) / reach;
    const orient = (i: number, at: THREE.Vector3): void => {
      const { quaternion } = sections[i]!.body, a = turn(i);
      ground.normal(at.x, at.z, n);
      // Trailing edge towards the pilot, top surface down.
      aft.copy(fwd).multiplyScalar(Math.cos(a)).addScaledVector(right, -Math.sin(a));
      aft.addScaledVector(n, -aft.dot(n)).normalize();
      side.crossVectors(n.negate(), aft);
      quaternion.setFromRotationMatrix(basis.makeBasis(side, n, aft));
    };
    const start = pilot.position.clone().addScaledVector(fwd, -reach);
    const lay = (i: number, from: number): void => {
      const b = sections[i]!.body;
      if (from < 0) { orient(i, start); b.position.copy(start).addScaledVector(side, sections[i]!.width / 2); }
      else {
        const prev = sections[from]!, out = i > from ? 1 : 0;
        prev.body.point(prev.edge[out as 0 | 1], P);
        orient(i, P);
        b.position.copy(P).sub(Q.copy(sections[i]!.edge[(1 - out) as 0 | 1]).applyQuaternion(b.quaternion));
      }
      b.position.y = ground.height(b.position.x, b.position.z) + 0.1;
    };
    lay(half, -1);
    for (let i = half + 1; i < sections.length; i++) lay(i, i - 1);
    for (let i = half - 1; i >= 0; i--) lay(i, i + 1);
    for (const s of sections) {
      s.body.velocity.set(0, 0, 0);
      s.body.spin.set(0, 0, 0);
      s.pressure = 0;
      this.space.write(s.body);
    }
    this.weigh(true);
  }

  /** An empty wing carries hardly any air along; a full one several kilos. */
  private weigh(force = false): void {
    for (const s of this.sections) {
      if (!force && Math.abs(s.pressure - s.weighed) < 0.06) continue;
      s.weighed = s.pressure;
      const k = s.fabric + s.air * (0.35 + 0.65 * s.pressure), f = k / (s.fabric + s.air);
      s.body.setMass({ mass: k, weight: s.fabric / k, com: s.body.com.clone(), inertia: s.inertia.map((x) => x * f) as [number, number, number] });
    }
  }

  /** Size of a section's fabric at the moment, relative to the design. */
  scale(s: Section, out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.spread, 0.22 + 0.78 * s.pressure, lerp(0.45, 1, smoothstep(0, 0.6, this.spread)));
  }

  private fit(): void {
    if (Math.abs(this.spread - this.jointSpread) < 1e-4) return;
    this.jointSpread = this.spread;
    this.joints.forEach((j, i) => {
      j.setAnchor1(P.copy(this.sections[i]!.edge[1]).multiplyScalar(this.spread));
      j.setAnchor2(P.copy(this.sections[i + 1]!.edge[0]).multiplyScalar(this.spread));
    });
  }

  /** Slow state, once per control step: cell pressure, brake travel and line lengths. */
  update(dt: number, slow: number): void {
    this.age += dt;
    if (this.pay < 1) this.pay = Math.min(1, this.pay + dt * 1.2);
    // The slider holds the lines together, so the span grows gradually as the cells fill.
    else if (this.spread < 1) this.spread = Math.min(1, this.spread + dt * (0.12 + 0.6 * this.pressure) * clamp(this.speed / 24, 0.5, 1.1));
    let sum = 0;
    for (const s of this.sections) {
      const target = this.brake[s.side];
      // Brake fans pull the outer trailing edge first, the middle follows.
      const share = clamp(target * (0.45 + 0.75 * Math.abs(s.s)) + 0.45 * Math.max(0, target - 0.5));
      s.flap += (share - s.flap) * (1 - Math.exp(-dt * 12));
      sum += s.pressure;
    }
    this.pressure = sum / this.sections.length;
    // Half brakes and a bunched nose hold the canopy at a high angle until it is fully spread.
    const nose = 1 - smoothstep(0.55, 1, this.spread), tail = [-0.04, 0, 0.05];
    for (const l of this.lines) {
      const s = this.sections[l.section]!;
      // Big ears: the pilot pulls the outermost A lines down and holds them, so those stay loaded
      // while the B, C and brake lines of the folded tip hang loose.
      const edge = Math.min(l.section, this.sections.length - 1 - l.section);
      const ear = l.row === 0 ? Math.max(this.ears * (EAR_PULL[edge] ?? 0), this.tuck[l.side] * 0.9 * smoothstep(0.2, 0.5, Math.abs(s.s))) : 0;
      const goal = l.design * this.pay - this.pull[l.side][l.row]! - ear - tail[l.row]! * nose * s.chord;
      // Hands and pulleys move the lines at a finite rate.
      l.rest = Math.abs(goal - l.rest) > slow * dt ? l.rest + Math.sign(goal - l.rest) * slow * dt : goal;
    }
    this.fit();
    this.weigh();
  }

  /** Forces of one substep. `wind` holds the air velocity at the left tip, centre and right tip. */
  forces(pilot: Body, wind: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3], h: number): void {
    const { spec, sections } = this;
    const rho = airDensity(this.sections[0]!.body.position.y);
    let alpha = 0, stall = 0, mean = 0;
    this.centre.set(0, 0, 0);
    this.breeze.copy(wind[1]);
    const opening = this.spread < 1, bagged = this.pay < 1;
    for (const [i, s] of sections.entries()) {
      const b = s.body;
      this.centre.addScaledVector(b.position, 1 / sections.length);
      this.scale(s, scaled);
      // Quarter chord.
      local.set(0, 0, (0.25 - PIVOT) * s.chord * scaled.z);
      b.point(local, P);
      b.velocityAt(P, vp);
      const t = s.s;
      air.copy(wind[1]).multiplyScalar(1 - Math.abs(t)).addScaledVector(t < 0 ? wind[0] : wind[2], Math.abs(t));
      vp.sub(air);
      b.toLocal(vp);
      const speed = Math.hypot(vp.y, vp.z), sv = Math.max(speed, 0.05);
      const a = Math.atan2(-vp.y, -vp.z);
      s.alpha = a;
      const q = 0.5 * rho * speed * speed;
      // Cells fill through the nose when air meets it, and fold when it blows on the top surface.
      const out = Math.abs(t), tucked = Math.max(this.ears * smoothstep(0.66, 0.8, out), this.tuck[s.side] * smoothstep(0.2, 0.45, out));
      const feed = (1 - tucked) * (1 - 0.5 * this.parachutal) * smoothstep(-0.12, 0.02, a) * smoothstep(1.9, 1.2, a) * clamp(q / 9);
      const collapse = smoothstep(-0.05, -0.28, a) * smoothstep(-2.6, -1.8, a) * clamp(q / 20) + tucked * 0.6;
      // Holes in the ribs let air move between cells, so neighbours help each other fill.
      const beside = ((sections[i - 1] ?? s).pressure + (sections[i + 1] ?? s).pressure) / 2;
      const rate = bagged ? 0 : opening ? 0.9 : feed * (0.5 + speed / (2.2 * s.chord));
      s.pressure = clamp(s.pressure + h * (rate * (1 - s.pressure) + (beside - s.pressure) * 2.5 * clamp(q / 20)
        - (opening ? 0 : collapse) * 4 * s.pressure - (q < 4 ? 0.35 : 0) * s.pressure));
      const full = s.pressure, flap = s.flap * full;
      const edge = spec.stall - 0.035 * this.soak - spec.brakeStall * flap * flap;
      const st = Math.max(this.parachutal, smoothstep(edge, edge + 0.14, Math.abs(a)));
      const sa = Math.sin(a);
      const cl = full * lerp(spec.cl0 + spec.clAlpha * a + spec.brakeCl * flap, 0.9 * Math.sin(2 * a), st);
      const cd = spec.cd0 + this.trimDrag + 0.006 * this.soak + spec.brakeCd * flap * flap + 0.012 * flap + (1 - full) * 0.1 + lerp(spec.k * cl * cl, 1.25 * sa * sa, st);
      const area = s.width * s.chord * scaled.x * scaled.z;
      const qS = q * area;
      // Lift square to the flow in the section's own plane, drag along it, friction along the span.
      F.set(-0.02 * vp.x / sv * qS, (-vp.z * cl - vp.y * cd) / sv * qS, (vp.y * cl - vp.z * cd) / sv * qS);
      // After the stall the pressure centre moves back to mid chord.
      const cm = full * (spec.cm0 - 0.05 * flap) * (1 - st) - 0.25 * st * Math.sign(sa) * (Math.abs(cl * Math.cos(a)) + cd * Math.abs(sa));
      const chord = s.chord * scaled.z;
      const spinX = D.copy(b.spin).applyQuaternion(q0.copy(b.quaternion).invert()).x;
      const m = qS * chord * cm - 0.5 * rho * sv * area * chord * chord * 0.35 * spinX;
      b.push(F.applyQuaternion(b.quaternion), P);
      b.torque.add(D.set(m, 0, 0).applyQuaternion(b.quaternion));
      // Folded fabric rubs against itself.
      if (opening) b.torque.addScaledVector(b.spin, -b.def.inertia[0] * 22 * (1 - this.spread));
      if (spec.fin > 0 && (i === 0 || i === sections.length - 1)) {
        // Tip stabilisers act like a weathervane behind the centre of mass.
        const slip = clamp(-vp.x / sv, -0.5, 0.5);
        F.set(slip * 2.4 * q * spec.fin * full, 0, 0).applyQuaternion(b.quaternion);
        b.push(F, b.point(local.set(0, 0, (0.7 - PIVOT) * chord), P));
      }
      alpha += a / sections.length;
      mean += speed / sections.length;
      stall += st / sections.length;
    }
    this.alpha = alpha;
    this.speed = mean;
    this.stalled = stall;
    this.cloth();
    this.peel();
    this.suspend(pilot, wind[1], rho);
  }

  /** Fabric between sections: resists twisting and folding as long as the cells are inflated. */
  private cloth(): void {
    const n = this.sections.length;
    for (let i = 0; i + 1 < n; i++) {
      const a = this.sections[i]!, b = this.sections[i + 1]!;
      // A canopy still packed together moves as one bundle.
      const stiff = Math.max(0.12 + 0.88 * Math.min(a.pressure, b.pressure), 2.2 * (1 - this.spread));
      for (const c of [-PIVOT, 0.68]) {
        a.body.point(P.copy(a.edge[1]).multiplyScalar(this.spread).setZ(a.edge[1].z * this.spread + c * a.chord), P);
        b.body.point(Q.copy(b.edge[0]).multiplyScalar(this.spread).setZ(b.edge[0].z * this.spread + c * b.chord), Q);
        a.body.velocityAt(P, vp);
        b.body.velocityAt(Q, vq);
        // Chords differ along an elliptic wing, so compare across the seam only.
        F.copy(Q).sub(P).multiplyScalar(900 * stiff).addScaledVector(vq.sub(vp), 14);
        up.set(0, 0, 1).applyQuaternion(a.body.quaternion);
        F.addScaledVector(up, -F.dot(up));
        a.body.push(F, P);
        b.body.push(F, Q, -1);
      }
      // Inflated cells are stiff beams that want to keep the arc.
      up.set(0, 1, 0).applyQuaternion(a.body.quaternion);
      D.set(0, 1, 0).applyQuaternion(b.body.quaternion);
      const axis = P.set(0, 0, 1).applyQuaternion(a.body.quaternion);
      const bend = Math.atan2(Q.crossVectors(up, D).dot(axis), up.dot(D)) + (2 * this.spec.arc) / n;
      const rate = vq.copy(b.body.spin).sub(a.body.spin).dot(axis);
      const torque = clamp(bend * 45 * stiff + rate * 5, -60, 60);
      a.body.torque.addScaledVector(axis, torque);
      b.body.torque.addScaledVector(axis, -torque);
    }
  }

  /**
   * Empty fabric on the ground is limp: a pull in the A lines peels it up from the nose while the rest
   * still lies there and is carried by the ground. A rigid section would have to be tipped up in one
   * piece, so give back the share of its weight that the ground would be holding.
   */
  private peel(): void {
    this.sections.forEach((s, i) => {
      const limp = 1 - s.pressure, pull = this.lines[i * ROWS.length]!.tension;
      if (limp < 0.05 || pull <= 0) return;
      up.set(0, 0, 1).applyQuaternion(s.body.quaternion);
      const tail = this.ground.distanceToPoint(P.copy(up).multiplyScalar(0.7 * s.chord).add(s.body.position));
      const touch = smoothstep(0.7, 0.25, tail), slope = up.dot(this.ground.normal);
      if (touch <= 0) return;
      const weight = s.fabric * 9.81 * 0.58 * s.chord * Math.sqrt(Math.max(0, 1 - slope * slope));
      s.body.torque.addScaledVector(D.set(1, 0, 0).applyQuaternion(s.body.quaternion), -0.85 * weight * limp * touch * clamp(pull / 6));
    });
  }

  /** Suspension lines: Hooke's law with a little damping, and only when stretched. */
  private suspend(pilot: Body, wind: THREE.Vector3, rho: number): void {
    this.load = 0;
    const drag = this.spec.lineArea / this.lines.length;
    for (const l of this.lines) {
      const s = this.sections[l.section]!;
      s.body.point(P.copy(s.hooks[l.row]!).multiply(this.scale(s, scaled)), P);
      if (!this.attached) { l.tension = 0; continue; }
      pilot.point(this.anchors[l.side], Q);
      D.copy(P).sub(Q);
      l.length = D.length();
      D.multiplyScalar(1 / Math.max(l.length, 0.01));
      s.body.velocityAt(P, vp);
      pilot.velocityAt(Q, vq);
      const stretch = l.length - l.rest;
      l.tension = stretch > 0 ? Math.max(0, (this.spec.stiffness / Math.max(l.rest, 1)) * stretch + 26 * F.copy(vp).sub(vq).dot(D)) : 0;
      this.load += l.tension;
      F.copy(D).multiplyScalar(l.tension);
      pilot.push(F, Q);
      s.body.push(F, P, -1);
      // Air drag of the lines, shared by both ends.
      air.copy(vp).add(vq).multiplyScalar(0.5).sub(wind);
      air.addScaledVector(D, -air.dot(D));
      F.copy(air).multiplyScalar(-0.25 * rho * drag * 1.05 * air.length() * this.pay);
      pilot.push(F, Q);
      s.body.push(F, P);
    }
  }

  dispose(): void { this.space.remove(this.sections.map((s) => s.body)); }
}
