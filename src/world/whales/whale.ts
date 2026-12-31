import * as THREE from 'three';
import { clamp, lerp, smoothstep, turnTo } from '@/core/math';
import { range, type Rng } from '@/core/random';
import { ATMOSPHERE_GLSL, WORLD_OUTPUT_GLSL, atmosphereUniforms } from '../shaders/atmosphere';
import { SURF_CLOCK_GLSL } from '../shaders/surf';
import { WAVES_GLSL, seaUniforms } from '../sea/waves.glsl';

/** Points along the spine that the body is bent around. */
const JOINTS = 14;
/** All paths are worked out for a whale this long, m. */
const ADULT = 14;
const DEEP = -16, CRUISE = 1.75;

const SPINE_GLSL = /* glsl */ `
  attribute float aFin;
  uniform vec3 uJoint[${JOINTS}]; // way along the heading, height, roll
  uniform vec4 uPlace;            // x, z, heading, length
  uniform float uFlipper;
  vec3 joint(float s) {
    float f = clamp(s, 0., 1.) * ${JOINTS - 1}.; int i = min(int(f), ${JOINTS - 2}); float t = f - float(i);
    vec3 a = uJoint[max(i - 1, 0)], b = uJoint[i], c = uJoint[i + 1], d = uJoint[min(i + 2, ${JOINTS - 1})];
    return .5 * (2. * b + (c - a) * t + (2. * a - 5. * b + 4. * c - d) * t * t + (3. * b - a - 3. * c + d) * t * t * t);
  }
  /** Bends a corner of the resting whale into place; turns its normal along. */
  vec3 pose(vec3 p, inout vec3 n) {
    float len = uPlace.w, u = abs(aFin);
    // Flippers sweep down and back from the shoulder.
    float bend = uFlipper * u;
    p.y += sin(bend) * u * .27; p.x *= 1. - (1. - cos(bend)) * .5;
    vec3 a = joint(p.z - .02), b = joint(p.z + .02), at = joint(p.z);
    vec2 t = normalize(a.xy - b.xy + vec2(1e-5, 0.)); // forward and up
    float c = cos(at.z), s = sin(at.z);
    vec2 q = mat2(c, s, -s, c) * p.xy * len, m = mat2(c, s, -s, c) * n.xy;
    vec3 fwd = vec3(sin(uPlace.z), 0., -cos(uPlace.z)), right = vec3(cos(uPlace.z), 0., sin(uPlace.z)), up = vec3(0., 1., 0.);
    vec3 along = fwd * t.x + up * t.y, over = up * t.x - fwd * t.y;
    n = normalize(right * m.x + over * m.y - along * n.z);
    return vec3(uPlace.x, 0., uPlace.y) + fwd * at.x + up * at.y + right * q.x + over * q.y;
  }`;

/** What a whale does with its surroundings. */
export interface WhaleEvents {
  /** A blow: position of the blowholes. */
  blow(x: number, y: number, z: number, size: number): void;
  splash(x: number, z: number, size: number): void;
  /** The smooth ring a tail leaves on the water. */
  print(x: number, z: number, size: number): void;
}

/** One humpback: breathes a few times, arches its back, lifts its flukes and dives. Now and then it leaps. */
export class Whale {
  readonly object = new THREE.Group();
  x = 0; z = 0; heading = 0;
  /** Where it would like to go. */
  want = 0;
  /** Way swum in this round, m of an adult; the head is at this point of the path. */
  private way = 0;
  private breaths = 3;
  private leap = -1;
  private next = 2;
  private rounds = 0;
  private struck = false;
  private readonly joints = Array.from({ length: JOINTS }, () => new THREE.Vector3(0, DEEP, 0));
  private readonly place = new THREE.Vector4();
  private readonly flipper = { value: -0.5 };
  private readonly scale: number;
  private time = 0;

  constructor(geometry: THREE.BufferGeometry, readonly length: number, private readonly rng: Rng, private readonly events: WhaleEvents, private readonly leaps = true) {
    this.scale = length / ADULT;
    const uniforms = { ...atmosphereUniforms, uJoint: { value: this.joints }, uPlace: { value: this.place }, uFlipper: this.flipper };
    const body = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      vertexColors: true, side: THREE.DoubleSide, uniforms,
      vertexShader: /* glsl */ `
        ${SPINE_GLSL}
        varying vec3 vWorld, vN, vCol, vRest;
        void main() { vN = normal; vCol = color; vRest = position; vWorld = pose(position, vN); gl_Position = projectionMatrix * (viewMatrix * vec4(vWorld, 1.)); }`,
      fragmentShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        varying vec3 vWorld, vN, vCol, vRest;
        void main() {
          vec3 toEye = normalize(cameraPosition - vWorld), n = normalize(vN);
          if (dot(n, toEye) < 0.) n = -n;
          float shade = cloudShadow(vWorld), speck = vnoise(vRest.xz * 150. + vRest.y * 90.);
          // Pleats from chin to navel.
          float under = smoothstep(.02, .06, -vRest.y) * smoothstep(.56, .45, vRest.z) * smoothstep(.0, .04, vRest.z) * step(abs(vRest.x), .115);
          float fold = under * smoothstep(.55, .95, .5 + .5 * cos(atan(vRest.x, -vRest.y - .012) * 26.));
          // Barnacles and old scars, then the shine of wet skin.
          vec3 col = vCol * (.8 + .4 * vnoise(vRest.xz * 26. + vRest.y * 31.)) + vec3(.16) * smoothstep(.86, .95, speck) * smoothstep(.3, .05, vRest.z);
          col *= 1. - .72 * fold;
          vec3 lit = col * irradiance(n, shade), h = normalize(toEye + uSunDir), r = reflect(-toEye, n);
          float f = .03 + .97 * pow(1. - max(dot(n, toEye), 0.), 5.);
          lit += f * mix(uGroundLight * .5, mix(uHorizon, uSkyLight, smoothstep(0., .8, r.y)), smoothstep(-.2, .2, r.y)) * .8 + uSunColor * shade * pow(max(dot(n, h), 0.), 90.) * .55;
          gl_FragColor = vec4(lit, 1.);
          ${WORLD_OUTPUT_GLSL}
        }`,
    }));
    // The sea is opaque, so what is below it is drawn as seen through the surface: greener and fainter with depth.
    const below = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      vertexColors: true, transparent: true, depthWrite: false, side: THREE.FrontSide, uniforms: { ...uniforms, ...seaUniforms },
      vertexShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        ${SURF_CLOCK_GLSL}
        ${WAVES_GLSL}
        ${SPINE_GLSL}
        varying vec3 vWorld, vCol;
        varying float vDepth;
        void main() {
          vec3 n = normal, w = pose(position, n);
          float jac; vec4 site;
          vec3 s = onSea(w.xz, 1.5, jac, site);
          vDepth = s.y - w.y; vCol = color * (.55 + .45 * n.y);
          // Refraction makes it look shallower than it is.
          vec3 in3 = normalize(cameraPosition - vec3(w.x, s.y, w.z));
          vec2 slide = in3.xz * max(vDepth, 0.) * .6;
          vWorld = vec3(w.x + slide.x, s.y, w.z + slide.y);
          float d = distance(vWorld, cameraPosition);
          gl_Position = projectionMatrix * (viewMatrix * vec4(vWorld + in3 * min(.2 + d * .015, d * .5), 1.));
        }`,
      fragmentShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        varying vec3 vWorld, vCol;
        varying float vDepth;
        void main() {
          if (vDepth < .02) discard;
          vec3 through = exp(-vec3(.42, .085, .1) * vDepth * 1.5), light = uSkyLight * .5 + uSunColor * cloudShadow(vWorld) * max(uSunDir.y, 0.) * .5;
          vec3 toEye = normalize(cameraPosition - vWorld);
          float a = .85 * exp(-vDepth * .13) * smoothstep(.06, .55, toEye.y);
          gl_FragColor = vec4(aerial(filmic(vCol * through * light + vec3(.004, .016, .02) * light), vWorld), a);
          #include <colorspace_fragment>
        }`,
    }));
    below.renderOrder = 4;
    body.frustumCulled = below.frustumCulled = false;
    this.object.add(body, below);
    this.breaths = 2 + Math.floor(rng() * 3);
  }

  /** Way at the last breath, where the back arches for the dive. */
  private get last(): number { return 40 + this.breaths * 25; }

  /** Height of the spine at a point of the path, m for an adult. */
  private height(u: number): number {
    let y = lerp(DEEP, -2.7, smoothstep(0, 32, u));
    for (let i = 0; i < this.breaths; i++) y += 2.15 * Math.exp(-(((u - 40 - i * 25) / 6.5) ** 2));
    const c = this.last;
    y += 3 * Math.exp(-(((u - c) / 7.5) ** 2));
    return Math.max(DEEP, y - 3 * 1.15 * Math.log(1 + Math.exp((u - c - 6) / 3)));
  }

  start(x: number, z: number, heading: number, way = this.rng() * 150): void { this.x = x; this.z = z; this.heading = this.want = heading; this.way = way; }

  /** @param surface height of the sea here. */
  update(dt: number, surface: number, sway: number): void {
    this.time += dt;
    const { scale, joints, length } = this, step = length / (JOINTS - 1);
    this.heading += clamp(turnTo(this.heading, this.want), -0.06 * dt, 0.06 * dt);
    if (this.leap >= 0) this.jump(dt, surface);
    else {
      const before = this.way, c = this.last;
      this.way += (CRUISE / scale) * dt * (this.way > c + 20 ? 1.5 : 1);
      this.advance(CRUISE * dt);
      // Bent along the path the head has swum.
      let u = this.way, along = 0;
      for (let i = 0; i < JOINTS; i++) {
        const y = this.height(u), slope = (this.height(u + 0.5) - this.height(u - 0.5)) / 1, k = 1 / Math.hypot(1, slope), s = i / (JOINTS - 1);
        // The tail beats, and rises clear of the water as the whale goes down.
        const beat = 0.05 * s * s * length * Math.sin(this.time * 1.5 / Math.sqrt(scale) - s * 2.6) * (1 - 0.8 * smoothstep(c - 4, c + 4, u));
        const lift = 3.7 * smoothstep(0.6, 1, s) * smoothstep(c - 3, c + 4, u) * smoothstep(c + 19, c + 8, u);
        joints[i]!.set(along, surface * smoothstep(-6, 0, y) + (y + lift) * scale + beat, sway * Math.sin(this.time * 0.4) * (1 - s));
        along -= step * k; u -= (step / scale) * k;
      }
      const spot = 0.2 * ADULT;
      for (let i = 0; i <= this.breaths; i++) {
        const at = 40 + i * 25 + spot - 1.5;
        if (before < at && this.way >= at) { const j = joints[2]!; this.events.blow(this.x + Math.sin(this.heading) * j.x, Math.max(j.y + 0.6 * scale, surface), this.z - Math.cos(this.heading) * j.x, scale); }
      }
      if (before < c + ADULT + 8 && this.way >= c + ADULT + 8) this.events.print(this.x - Math.sin(this.heading) * length, this.z + Math.cos(this.heading) * length, scale);
      this.flipper.value = -0.55 + 0.25 * Math.sin(this.time * 0.7);
      if (this.way > c + 95) {
        this.way = 0; this.rounds++;
        this.breaths = 2 + Math.floor(this.rng() * 3);
        if (this.leaps && this.rounds >= this.next) { this.leap = 0; this.struck = false; this.next = this.rounds + 1 + Math.floor(range(this.rng, 1, 4)); }
      }
    }
    this.place.set(this.x, this.z, this.heading, length);
  }

  private advance(d: number): void { this.x += Math.sin(this.heading) * d; this.z -= Math.cos(this.heading) * d; }

  /** A breach: up at speed, most of the body out, a turn in the air, down on the side. */
  private jump(dt: number, surface: number): void {
    const { joints, length, scale } = this, before = this.leap, t = (this.leap += dt), out = t - 2.4, fall = 2 * (10.4 / 9.81);
    this.advance(3.2 * dt);
    let y: number;
    if (out < 0) y = DEEP + 13 * (t / 2.4) ** 2;
    else if (out < fall) y = -3 + 10.4 * out - 4.905 * out * out;
    else y = -3 - 9 * (1 - Math.exp(-(out - fall) * 1.1)) - 4 * smoothstep(1, 5, out - fall);
    const pitch = out < fall * 0.45 ? lerp(0.3, 1.12, smoothstep(0, 2.2, t)) : lerp(1.12, -0.12, smoothstep(fall * 0.45, fall * 1.05, out)), roll = 2.3 * smoothstep(0.1, fall, out) * (1 - smoothstep(fall + 1, fall + 4, out));
    for (let i = 0; i < JOINTS; i++) {
      const s = i / (JOINTS - 1), a = pitch - (s - 0.35) * 0.5 * Math.cos(roll);
      if (i === 0) { joints[0]!.set(Math.cos(pitch) * length * 0.42, surface + y * scale + Math.sin(pitch) * length * 0.42, roll); continue; }
      const p = joints[i - 1]!;
      joints[i]!.set(p.x - Math.cos(a) * length / (JOINTS - 1), p.y - Math.sin(a) * length / (JOINTS - 1), roll * (1 - 0.35 * s));
    }
    this.flipper.value = lerp(-0.4, 0.9, smoothstep(0, 0.9, out)) - 1.3 * smoothstep(fall, fall + 1, out);
    if (before < 2.1 && t >= 2.1) this.events.splash(this.x + Math.sin(this.heading) * 3 * scale, this.z - Math.cos(this.heading) * 3 * scale, 0.45 * scale);
    if (!this.struck && out > fall * 0.86) { this.struck = true; this.events.splash(this.x + Math.sin(this.heading) * 4 * scale, this.z - Math.cos(this.heading) * 4 * scale, scale); }
    if (out > fall + 6) { this.leap = -1; this.way = 0; }
  }

  /** For tests and cameras: 1 while leaping. */
  breach(): void { this.leap = 0; this.struck = false; }
  /** Moves on to just before breath number i; the last one shows the flukes. */
  skip(i: number): void { this.leap = -1; this.way = 40 + Math.min(i, this.breaths) * 25 - 6; }
}
