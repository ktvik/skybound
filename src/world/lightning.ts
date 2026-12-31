import * as THREE from 'three';
import type { Storm } from '@/weather/storms';
import { atmosphereUniforms } from './shaders/atmosphere';

const SEGMENTS = 420;
/** Sound covers a kilometre in about three seconds, m/s. */
const SOUND = 340;
const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();

/** Flashes inside the storm and now and then a stroke to the ground, followed by thunder when the sound arrives. */
export class Lightning {
  readonly mesh: THREE.Mesh;
  /** Thunder that has reached the listener: distance in m, collected by the game. */
  readonly heard: number[] = [];
  private readonly from = new THREE.BufferAttribute(new Float32Array(SEGMENTS * 12), 3);
  private readonly to = new THREE.BufferAttribute(new Float32Array(SEGMENTS * 12), 3);
  private readonly width = new THREE.BufferAttribute(new Float32Array(SEGMENTS * 4), 1);
  private readonly corner = new THREE.BufferAttribute(new Float32Array(SEGMENTS * 8), 2);
  private readonly glow = { value: 0 };
  private readonly coming: { wait: number; distance: number }[] = [];
  private wait = 6;
  private age = 9;
  private strokes: number[] = [];
  private power = 0;
  private grounded = false;
  private count = 0;

  constructor() {
    const g = new THREE.BufferGeometry(), idx: number[] = [];
    for (let i = 0; i < SEGMENTS; i++) {
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
      this.corner.array.set([0, -1, 0, 1, 1, 1, 1, -1], i * 8);
    }
    g.setIndex(idx);
    g.setAttribute('position', this.from); g.setAttribute('aTo', this.to); g.setAttribute('aWidth', this.width); g.setAttribute('aCorner', this.corner);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uGlow: this.glow },
      vertexShader: /* glsl */ `
        attribute vec3 aTo; attribute float aWidth; attribute vec2 aCorner; varying float vAcross;
        void main() {
          vec3 p = mix(position, aTo, aCorner.x);
          vec3 side = normalize(cross(aTo - position, p - cameraPosition));
          float far = distance(p, cameraPosition);
          vAcross = aCorner.y;
          gl_Position = projectionMatrix * (viewMatrix * vec4(p + side * aCorner.y * aWidth * max(9., far * .0055), 1.));
        }`,
      fragmentShader: /* glsl */ `
        uniform float uGlow; varying float vAcross;
        void main() {
          // Leaves its depth, so only the rain in front of it is laid over it.
          float x = abs(vAcross);
          if (x > .3) discard;
          gl_FragColor = vec4(mix(vec3(1.), vec3(.55, .65, 1.), x / .3) * uGlow, 1.);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
  }

  private segment(p: THREE.Vector3, q: THREE.Vector3, w: number): void {
    if (this.count >= SEGMENTS) return;
    const i = this.count++ * 4;
    for (let k = 0; k < 4; k++) { this.from.setXYZ(i + k, p.x, p.y, p.z); this.to.setXYZ(i + k, q.x, q.y, q.z); this.width.setX(i + k, w); }
  }

  /**
   * The leader feels its way down in steps, each drawn towards the ground but bent by chance, and forks as it goes.
   * Branches lean away from the channel, thin out and die; only the main one arrives.
   */
  private leader(from: THREE.Vector3, down: number, w: number, lean: THREE.Vector3, steps: number): void {
    const p = from.clone(), dir = lean.clone();
    for (let i = 0; i < steps && p.y > down; i++) {
      const len = 26 + Math.random() * 38;
      d.set(Math.random() - 0.5, -0.32 - Math.random() * 0.35, Math.random() - 0.5).normalize();
      dir.lerp(d, 0.62).normalize();
      b.copy(p).addScaledVector(dir, len);
      if (b.y < down) b.y = down;
      this.segment(p, b, w);
      p.copy(b);
      if (w > 0.25 && Math.random() < 0.13) this.leader(p, down, w * 0.42, new THREE.Vector3(Math.random() - 0.5, -0.25, Math.random() - 0.5).normalize(), 5 + Math.random() * 14);
    }
  }

  private strike(s: Storm, base: number, ground: (x: number, z: number) => number, camera: THREE.Vector3): void {
    this.grounded = Math.random() < 0.5;
    // Many strokes to the ground come out of the rain-free edge, and only those can be seen: the shaft itself is opaque.
    const facing = Math.atan2(camera.z - s.z, camera.x - s.x);
    const t = this.grounded ? facing + (Math.random() - 0.5) * 2.4 : Math.random() * 6.283, r = s.radius * (this.grounded ? 0.95 + 0.25 * Math.random() : 0.75 * Math.sqrt(Math.random()));
    a.set(s.x + Math.cos(t) * r, base + (this.grounded ? 120 : s.height * s.power * (0.15 + 0.4 * Math.random())), s.z + Math.sin(t) * r);
    if (this.grounded) {
      this.count = 0;
      this.leader(a, ground(a.x, a.z), 1, new THREE.Vector3(0, -1, 0), 90);
      for (const x of [this.from, this.to, this.width]) x.needsUpdate = true;
      this.mesh.geometry.setDrawRange(0, this.count * 6);
    }
    atmosphereUniforms.uFlash.value.set(a.x, a.y, a.z, 0);
    this.age = 0;
    this.power = 0.6 + Math.random() * 0.4;
    // Several strokes follow the same channel within half a second.
    this.strokes = [0];
    for (let k = 0; k < 1 + Math.random() * 3; k++) this.strokes.push(this.strokes.at(-1)! + 0.05 + Math.random() * 0.11);
    const distance = Math.hypot(a.x - camera.x, (this.grounded ? 400 : a.y) - camera.y, a.z - camera.z);
    if (distance < 14000) this.coming.push({ wait: distance / SOUND, distance });
  }

  /** Nothing in the air: a new flight. */
  reset(): void { this.strokes = []; this.coming.length = this.heard.length = 0; this.wait = 6; this.age = 9; this.mesh.visible = false; atmosphereUniforms.uFlash.value.w = atmosphereUniforms.uWeather.value.z = 0; }

  update(dt: number, storms: readonly Storm[], base: number, camera: THREE.Vector3, ground: (x: number, z: number) => number): void {
    this.wait -= dt;
    const ripe = storms.filter((s) => s.power > 0.55);
    if (ripe.length && this.wait <= 0) {
      const s = ripe[Math.floor(Math.random() * ripe.length)]!;
      this.strike(s, base, ground, camera);
      this.wait = (4 + Math.random() * 13) / s.power;
    }
    this.age += dt;
    let light = 0;
    for (const s of this.strokes) if (this.age >= s) light = Math.max(light, Math.exp(-(this.age - s) * 17));
    light *= this.power;
    if (light < 0.01) light = 0;
    const f = atmosphereUniforms.uFlash.value;
    f.w = light;
    const far = Math.hypot(f.x - camera.x, f.y - camera.y, f.z - camera.z);
    atmosphereUniforms.uWeather.value.z = (light * 0.5) / (1 + (far / 2600) ** 2);
    this.glow.value = light * 1.6;
    this.mesh.visible = this.grounded && light > 0;
    for (let i = this.coming.length; i--;) if ((this.coming[i]!.wait -= dt) <= 0) this.heard.push(this.coming.splice(i, 1)[0]!.distance);
  }
}
