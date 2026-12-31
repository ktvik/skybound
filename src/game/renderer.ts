import * as THREE from 'three';
import { clamp, TAU } from '@/core/math';
import { FAR_ONLY, type Sky } from '@/world/sky';
import { atmosphereUniforms } from '@/world/shaders/atmosphere';
import { EYE_IN_HELMET } from '@/crafts/common/pilot/pilot';
import { HelmetView } from './helmetView';
import { CloudVolume, type CloudQuality } from '@/world/clouds/volume';
import { CloudShade } from '@/world/clouds/shade';
import { bakeCloudNoise } from '@/world/clouds/tileNoise';
import type { SunShadow } from '@/world/sunShadow';
import { perf } from './perf';
import type { QualityLevel } from './settings';
import { Balance } from './sharpness';

const DPR: Record<QualityLevel, number> = { low: 1, medium: 1.6, high: 2.2 };

const CLOUDS: Record<QualityLevel, CloudQuality> = { low: { scale: 0.5, block: 4, steps: 36 }, medium: { scale: 0.66, block: 3, steps: 48 }, high: { scale: 0.85, block: 3, steps: 64 } };

/** Nearest distance drawn, and where the near and far halves of the view meet, m. */
const OUTSIDE = [0.12, 420] as const, CLOSE_UP = [0.035, 200] as const;

/** Owns the WebGL context, lights for the craft, and the order things are drawn in. */
export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(60, 1, 1, 95000);
  /** Craft, tow plane and anything else close to the pilot. */
  readonly craftScene = new THREE.Scene();
  /** Seconds, and airspeed, for rain on the visor; 0..1 how hard it rains on it. */
  visor = { rain: 0, time: 0, speed: 0 };
  craftSize = 1;
  private skyVersion = -1;

  private readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  private readonly fill = new THREE.HemisphereLight(0xffffff, 0x8a8c80, 0.9);
  private readonly pmrem: THREE.PMREMGenerator;
  private env: THREE.WebGLRenderTarget | null = null;
  private quality: QualityLevel = 'medium';
  private readonly ahead = new THREE.Vector3();
  /** Lowered when frames run long. */
  private readonly balance = new Balance();
  /** How much of the sharpness is kept, 0..1: a measure of the time there is. */
  get spare(): number { return Math.min(1, Math.max(0, (this.balance.now.picture - 0.6) / 0.4)); }
  /** What a trial leaves out just now, '' for nothing; see `trials.ts`. */
  private without = '';
  leave(name: string): void { this.without = name; this.resize(); }
  /** Seen through the pilot's eyes: hands, straps and glass come within centimetres. */
  closeUp = false;
  /** Clouds to march through this frame, and the direct sun that reaches the craft, 0..1. */
  clouds = false;
  daylight = 1;
  private readonly noise = bakeCloudNoise();
  private readonly volume = new CloudVolume(this.noise);
  private readonly shade = new CloudShade(this.noise);
  /** Changes when all clouds do. */
  cloudEpoch = 0;
  private brightness = 1;
  /** Those eyes look out of a helmet. */
  helmet = false;
  private readonly helmetView = new HelmetView(EYE_IN_HELMET);

  constructor(canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.autoClear = false;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping; // only affects lit craft materials
    this.gl.toneMappingExposure = 0.82;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.pmrem = new THREE.PMREMGenerator(this.gl);
    const s = this.sun;
    s.castShadow = true;
    s.shadow.mapSize.set(1024, 1024);
    s.shadow.camera.left = s.shadow.camera.bottom = -10;
    s.shadow.camera.right = s.shadow.camera.top = 10;
    s.shadow.camera.near = 1;
    s.shadow.camera.far = 60;
    s.shadow.bias = -0.0015;
    s.shadow.normalBias = 0.03;
    this.craftScene.add(s, s.target, this.fill);
    window.addEventListener('resize', () => this.resize());
    perf.notes.set('px', () => `${this.gl.domElement.width}x${this.gl.domElement.height}  x${this.balance.now.picture.toFixed(2)}  sky x${this.balance.now.clouds.toFixed(2)}`);
    this.resize();
  }

  get anisotropy(): number { return Math.min(4, this.gl.capabilities.getMaxAnisotropy()); }

  setQuality(q: QualityLevel): void {
    this.quality = q;
    this.volume.setQuality(CLOUDS[q]);
    this.balance.reset();
    this.gl.shadowMap.enabled = q !== 'low';
    this.sun.castShadow = q !== 'low';
    this.resize();
  }

  resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR[this.quality]) * (this.without === 'halfpx' ? 0.5 : 1) * (this.without === 'fullpx' ? 1 : this.balance.now.picture));
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / Math.max(h, 1);
    this.camera.updateProjectionMatrix();
  }

  /** Reflections and light colour for the craft come from the same sky as the world. */
  private applySky(sky: Sky): void {
    const scene = new THREE.Scene();
    const dome = sky.mesh.clone();
    dome.layers.set(0);
    scene.add(dome);
    const ground = new THREE.Mesh(new THREE.SphereGeometry(0.98, 16, 8, 0, TAU, Math.PI * 0.52, Math.PI * 0.48),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4a5636).multiplyScalar(0.02 + 0.98 * sky.day), side: THREE.BackSide }));
    scene.add(ground);
    this.env?.dispose();
    const tm = this.gl.toneMapping;
    this.gl.toneMapping = THREE.NoToneMapping;
    this.env = this.pmrem.fromScene(scene, 0, 0.1, 10);
    this.gl.toneMapping = tm;
    this.craftScene.environment = this.env.texture;
    this.craftScene.environmentIntensity = 0.95;
  }

  /** Fit the shadow map around a craft of this radius. */
  cover(radius: number): void {
    const s = this.sun.shadow, c = s.camera;
    if (c.right === radius) return;
    c.left = c.bottom = -radius;
    c.right = c.top = radius;
    c.far = 45 + radius * 1.5;
    s.normalBias = 0.003 * radius;
    c.updateProjectionMatrix();
  }

  /**
   * The view is split in depth. Each half draws the world and the craft into the same
   * depth buffer, so hills, trees and craft hide each other correctly, while both
   * halves keep enough precision for their own distances.
   */
  render(sky: Sky, world: THREE.Scene, focus: THREE.Vector3, shadow?: { map: SunShadow; ground: number }): void {
    if (this.without === 'drawing') return;
    if (this.without === 'shadow') shadow = undefined;
    const { gl, camera, craftScene } = this, [near, split] = this.closeUp ? CLOSE_UP : OUTSIDE;
    // One scene: every draw into the off-screen picture ends in a copy, so fewer passes are cheaper.
    if (world.parent !== craftScene) craftScene.add(world);
    sky.bake(gl);
    this.shade.bake(gl, camera.position, this.cloudEpoch);
    if (shadow) {
      shadow.map.on = this.quality !== 'low';
      shadow.map.bake(gl, world, camera.position, shadow.ground, camera.getWorldDirection(this.ahead), sky.sun, true);
    }
    if (this.skyVersion !== sky.version) { this.skyVersion = sky.version; this.applySky(sky); }
    const c = atmosphereUniforms.uSunColor.value, peak = Math.max(c.r, c.g, c.b, 1e-4), light = atmosphereUniforms.uSkyLight.value, flash = atmosphereUniforms.uWeather.value.z;
    this.sun.color.copy(c).multiplyScalar(1 / peak);
    this.brightness = peak * 1.5;
    this.fill.intensity = 0.95 * Math.min(1, (light.r + light.g + light.b) / 1.35) + flash * 3;
    this.sun.position.copy(focus).addScaledVector(sky.sun, 30);
    this.sun.target.position.copy(focus);
    this.sun.intensity = this.brightness * this.daylight;
    craftScene.environmentIntensity = 0.95 * (0.72 + 0.28 * this.daylight);
    const volume = this.clouds && this.without !== 'clouds' ? this.volume : null;
    if (volume) {
      volume.craft.value.set(focus.x, focus.y, focus.z, this.craftSize);
      const wet = this.closeUp && this.helmet ? this.visor.rain : 0;
      volume.drops.value.set(wet, this.visor.time, this.visor.speed, camera.aspect);
    }
    volume?.begin(gl);
    // One shadow map serves both halves.
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    gl.clear();
    camera.layers.enable(FAR_ONLY);
    this.range(split, 95000);
    gl.render(craftScene, camera);
    if (volume) volume.measure(gl, camera, false); else gl.clearDepth();
    camera.layers.disable(FAR_ONLY);
    this.range(near, split * 1.002);
    gl.render(craftScene, camera);
    volume?.measure(gl, camera, true);
    volume?.finish(gl, camera);
    this.range(1, 95000);
    if (this.closeUp && this.helmet) this.helmetView.render(gl, camera, clamp(this.sun.intensity / 3, 0.25 * sky.day, 1.2));
  }

  /** Change the depth range without disturbing a shifted projection. */
  private range(near: number, far: number): void {
    const { camera } = this;
    camera.near = near;
    camera.far = far;
    const e = camera.projectionMatrix.elements;
    e[10] = -(far + near) / (far - near);
    e[14] = (-2 * far * near) / (far - near);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  /** Trade sharpness for smoothness on slow devices, and back again. */
  adapt(dt: number): void {
    if (perf.trials?.running) return;
    const { clouds, picture } = this.balance.now;
    if (!this.balance.frame(dt, this.clouds)) return;
    const { now } = this.balance, q = CLOUDS[this.quality];
    if (now.clouds !== clouds) this.volume.setQuality({ ...q, scale: q.scale * now.clouds, steps: Math.round(q.steps * Math.sqrt(now.clouds)) });
    if (now.picture !== picture) this.resize();
  }
}
