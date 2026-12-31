import * as THREE from 'three';
import { clamp, damp } from '@/core/math';
import type { Shore } from '../shoreMap';
import type { Sky } from '../sky';
import { surfUniforms } from '../shaders/surf';
import { BendField, type BendSolver } from './bendField';
import { Ocean } from './ocean';
import { SeaMap } from './seaMap';
import { WaveModel, type SeaSample, type SeaSite } from './waveModel';
import { seaUniforms } from './waves.glsl';

/** Height the long waves can be made out from, m. */
const BENT_BELOW = 1600;

/** Reads as deep open water far from any shore. */
function noShore(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([255, 0, 255, 0]), 1, 1);
  t.needsUpdate = true;
  return t;
}

/** The sea: waves, how sheltered it is from place to place, and its surface. */
export class Sea {
  private readonly ocean = new Ocean();
  readonly mesh = this.ocean.mesh;
  set murk(v: number) { this.ocean.murk = v; }
  private map: SeaMap | null = null;
  private readonly waves = new WaveModel((x, z, out: SeaSite) => {
    if (this.map) this.map.sample(x, z, out);
    else { out.bed = -50; out.swell = out.fetch = 1; out.shore = 200; }
  }, (x, z, out) => this.bends.sample(x, z, out));
  private readonly bends: BendField;
  /** @param solve works out how the long waves bend towards land; without it they go straight on */
  constructor(solve: BendSolver) { this.bends = new BendField(solve); }
  private readonly empty = noShore();
  private windTo = 0;
  private swell = -1;
  private readonly spot: SeaSample = { height: 0, nx: 0, ny: 1, nz: 0 };

  /**
   * Takes a new chart of depths and shelter into use.
   * @param fresh another sea altogether, not the same one seen from further along
   */
  chart(map: SeaMap, shore: Shore | null, windTo: number, fresh: boolean): void {
    if (surfUniforms.tShore.value !== this.empty) surfUniforms.tShore.value?.dispose();
    surfUniforms.tShore.value = shore?.map ?? this.empty;
    surfUniforms.uChart.value.set(map.x, map.z);
    this.map?.texture.dispose();
    this.map = map;
    surfUniforms.tSea.value = map.texture;
    surfUniforms.uSwell.value.set(Math.sin(map.swellTo), Math.cos(map.swellTo));
    this.mesh.visible = map.any;
    this.windTo = windTo;
    if (fresh) { this.swell = -1; this.bends.reset(); }
  }

  setDetail(spokes: number): void { this.ocean.setDetail(spokes); }
  /** Leaves out the parts this camera does not see. */
  cull(camera: THREE.Camera): void { this.ocean.cull(camera); }
  /** Set to draw all of it, to compare. */
  set whole(v: boolean) { this.ocean.whole = v; }

  /** @param storm 0..1 */
  update(dt: number, camera: THREE.Vector3, sky: Sky, wind: THREE.Vector3, storm: number): void {
    if (!this.mesh.visible) return;
    const speed = Math.hypot(wind.x, wind.z), goal = clamp(0.35 + speed * 0.085 + storm * 0.8, 0.3, 2.9);
    // There is always some swell left from yesterday, and it is slow to follow the wind.
    this.swell = this.swell < 0 ? goal : damp(this.swell, goal, 0.05, dt);
    this.waves.update(dt, speed, this.windTo, this.swell, this.map!.swellTo, camera.x, camera.z);
    // From high up nobody can tell.
    if (camera.y < BENT_BELOW) this.bends.update(dt, camera.x, camera.z, this.map!.swellTo, this.windTo);
    seaUniforms.uWaveA.value = this.waves.a;
    seaUniforms.uWaveB.value = this.waves.b;
    seaUniforms.uHs.value = [this.waves.windHs, this.waves.swellHs];
    surfUniforms.uShorePhase.value = this.waves.shorePhase;
    surfUniforms.uSurf.value = this.waves.surf;
    surfUniforms.uSea.value = Math.min(1.2, 0.5 + speed * 0.07);
    this.ocean.update(camera, sky.texture, wind);
  }

  /** Surface height and slope over a spot. The result is reused. */
  at(x: number, z: number): SeaSample { return this.waves.at(x, z, this.spot); }
}
