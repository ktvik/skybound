import * as THREE from 'three';
import type { Weather } from '@/flight/weather';
import type { HeightField } from './heightField';
import { atmosphereUniforms } from './shaders/atmosphere';

const SPACING = 85;
const SIDE = 13;
/** Metres above ground, then two layers around the craft's own altitude. */
const LAYERS = ['ground', 'low', 'level'] as const;
const COUNT = SIDE * SIDE * LAYERS.length;
const PER_FRAME = 70;

/**
 * Arrows that show how the air moves: direction and length follow the wind, colour
 * its vertical part (green rising, red sinking). They stream along the flow.
 */
export class Airflow {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly flow: THREE.InstancedBufferAttribute;
  private next = 0;
  private readonly p = new THREE.Vector3();
  private readonly v = new THREE.Vector3();

  constructor() {
    // Flat double arrow (two crossed blades) along +Z, length 1.
    const outline = [[-0.028, 0], [0.028, 0], [0.028, 0.68], [0.1, 0.68], [0, 1], [-0.1, 0.68], [-0.028, 0.68]] as const;
    const pos: number[] = [], idx: number[] = [];
    for (const turn of [0, 1]) {
      const n = pos.length / 3;
      for (const [x, z] of outline) pos.push(turn ? 0 : x, turn ? x : 0, z);
      idx.push(n, n + 1, n + 2, n, n + 2, n + 6, n + 5, n + 3, n + 4);
    }
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.geometry.setIndex(idx);
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4);
    this.flow = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 3), 3);
    this.geometry.setAttribute('aAt', this.at);
    this.geometry.setAttribute('aFlowDir', this.flow);
    this.geometry.instanceCount = COUNT;
    this.mesh = new THREE.Mesh(this.geometry, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { ...atmosphereUniforms },
      vertexShader: /* glsl */ `
        attribute vec4 aAt;      // position, phase
        attribute vec3 aFlowDir; // air velocity, m/s
        uniform float uTime;
        varying float vRise, vAlpha;
        void main() {
          float speed = length(aFlowDir);
          if (speed < .15) { gl_Position = vec4(2., 2., 2., 1.); return; }
          // Exaggerate the vertical part so gentle lift is readable.
          vec3 dir = normalize(aFlowDir * vec3(1., 1.8, 1.));
          vec3 side = normalize(cross(dir, abs(dir.y) > .95 ? vec3(1., 0., 0.) : vec3(0., 1., 0.)));
          vec3 up = cross(side, dir);
          float len = 13. + 4.2 * min(speed, 14.);
          float t = fract(uTime * (.10 + speed * .022) + aAt.w);
          float dist = distance(aAt.xyz, cameraPosition);
          float thick = len * .62 * clamp(dist / 240., .5, 2.);
          vec3 w = aAt.xyz + dir * ((t - .5) * 55. + (position.z - .5) * len) + side * position.x * thick * 2.2 + up * position.y * thick * 2.2;
          vRise = aFlowDir.y;
          vAlpha = sin(t * 3.14159) * smoothstep(12., 45., dist) * smoothstep(660., 480., dist);
          gl_Position = projectionMatrix * (viewMatrix * vec4(w, 1.));
        }`,
      fragmentShader: /* glsl */ `
        varying float vRise, vAlpha;
        void main() {
          vec3 c = mix(vec3(.72, .93, 1.), vRise > 0. ? vec3(.12, .85, .25) : vec3(1., .16, .10), smoothstep(.15, 1.6, abs(vRise)));
          gl_FragColor = vec4(c, vAlpha * .92);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.visible = false;
  }

  setVisible(on: boolean): void { this.mesh.visible = on; }

  /** Refreshes a slice of the arrows each frame; `all` refreshes every one. */
  update(centre: THREE.Vector3, weather: Weather, field: HeightField, all = false): void {
    if (!this.mesh.visible) return;
    const cx = Math.round(centre.x / SPACING), cz = Math.round(centre.z / SPACING);
    const level = Math.round(centre.y / 40) * 40;
    for (let n = 0; n < (all ? COUNT : PER_FRAME); n++) {
      const k = (this.next = (this.next + 1) % COUNT);
      const layer = LAYERS[Math.floor(k / (SIDE * SIDE))]!, c = k % (SIDE * SIDE);
      const i = c % SIDE, j = Math.floor(c / SIDE);
      // Wrap around the craft so arrows stay put while it passes them.
      const gx = cx + wrap(i - cx), gz = cz + wrap(j - cz);
      const x = (gx + (gz & 1 ? 0.5 : 0)) * SPACING, z = gz * SPACING;
      const ground = field.top(x, z);
      const y = layer === 'ground' ? ground + 22 : layer === 'low' ? level - 55 : level + 5;
      const agl = y - ground;
      if (layer !== 'ground' && agl < 45) { this.flow.setXYZ(k, 0, 0, 0); continue; }
      weather.probe(this.p.set(x, y, z), agl, this.v);
      this.at.setXYZW(k, x, y, z, ((i * 7 + j * 13) % 17) / 17);
      this.flow.setXYZ(k, this.v.x, this.v.y, this.v.z);
    }
    this.at.needsUpdate = this.flow.needsUpdate = true;
  }
}

/** Offset in -SIDE/2..SIDE/2 with the same remainder. */
function wrap(v: number): number {
  const m = ((v % SIDE) + SIDE) % SIDE;
  return m > SIDE / 2 ? m - SIDE : m;
}
