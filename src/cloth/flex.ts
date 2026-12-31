import * as THREE from 'three';
import { clamp } from '@/core/math';
import type { AeroConfig } from '@/flight/aero';
import { seen } from './detail';

/**
 * The step between rigid and simulated: things that are stiff, but not quite. They keep their shape and are bent by the graphics card,
 * so it costs next to nothing, and only what is drawn is bent. Like the rest of `cloth` it never touches the flight.
 */

/** Something that gives way to a load and swings back, such as a wing. */
export class Bounce {
  value = 0;
  private speed = 0;
  /** @param rate its own frequency, Hz @param damping 1 stops it dead */
  constructor(private readonly rate: number, private readonly damping: number) {}
  update(dt: number, load: number): number {
    const w = this.rate * Math.PI * 2, n = Math.min(12, Math.ceil(dt / 0.01));
    // After a pause or a new start it is simply where it belongs.
    if (dt > 0.2) { this.value = load; this.speed = 0; return load; }
    for (let i = 0; i < n; i++) {
      const s = dt / n;
      this.speed += (w * w * (load - this.value) - 2 * this.damping * w * this.speed) * s;
      this.value += this.speed * s;
    }
    return this.value;
  }
}

/** Lift compared with the weight, from speed and angle of attack: 1 in steady flight, 0 standing still. */
export const liftShare = (b: { airspeed: number; alpha: number }, w: Pick<AeroConfig, 'mass' | 'area' | 'cl0' | 'clAlpha' | 'stall'>): number =>
  clamp((0.6 * b.airspeed ** 2 * w.area * (w.cl0 + w.clAlpha * clamp(b.alpha, -w.stall, w.stall))) / (w.mass * 9.81), -2, 5);

const into = new THREE.Matrix4();

/** Bends a pair of wings upwards from the root. All parts share it, whatever they hang under, so nothing comes loose. */
export class WingFlex {
  private readonly uniforms = { uInto: { value: new THREE.Matrix4() }, uRise: { value: new THREE.Vector3() }, uSpan: { value: new THREE.Vector3(1, 0, 0) } };
  private readonly swing: Bounce;
  /** Height of the tips over their place in the model, m. */
  tip = 0;

  /** @param root, end distance from the middle where the wing begins and ends, m @param aft parts behind this belong to the tail @param rise of the tips for each g, m */
  constructor(private readonly root: number, private readonly end: number, private readonly aft: number, private readonly rise: number, rate: number, damping: number) { this.swing = new Bounce(rate, damping); }

  /** Has a mesh and its shadow follow the wing. */
  attach(mesh: THREE.Mesh): void {
    const m = mesh.material as THREE.Material;
    if (!m.userData.flexes) { m.userData.flexes = true; const own = m.onBeforeCompile.bind(m); m.onBeforeCompile = (s, gl) => { own(s, gl); this.patch(s); }; m.customProgramCacheKey = () => `flex ${this.root} ${this.end}`; }
    if (mesh.castShadow) mesh.customDepthMaterial = this.shadow;
  }
  private readonly shadow = ((): THREE.MeshDepthMaterial => {
    const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    d.onBeforeCompile = (s) => this.patch(s);
    d.customProgramCacheKey = () => `flex ${this.root} ${this.end}`;
    return d;
  })();

  private patch(s: { vertexShader: string; uniforms: Record<string, unknown> }): void {
    Object.assign(s.uniforms, this.uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        uniform mat4 uInto;
        uniform vec3 uRise, uSpan;
        /** Share of the rise of the tip at a point, and its slope along the span: a beam held at one end. */
        vec2 bendAt(vec4 at) {
          vec3 c = (uInto * at).xyz;
          float s = c.z > ${this.aft.toFixed(2)} ? 0. : max(0., (abs(c.x) - ${this.root.toFixed(2)}) / ${(this.end - this.root).toFixed(2)});
          return vec2(s * s * (6. - 4. * s + s * s) / 3., sign(c.x) * s * (12. - 12. * s + 4. * s * s) / ${(3 * (this.end - this.root)).toFixed(2)});
        }`)
      .replace('#include <project_vertex>', `
        vec2 beam = vec2(0.);
        #include <project_vertex>
        beam = bendAt(modelMatrix * vec4(transformed, 1.));
        mvPosition.xyz += mat3(viewMatrix) * uRise * beam.x;
        gl_Position = projectionMatrix * mvPosition;
        #ifdef STANDARD
          #ifndef FLAT_SHADED
            vNormal = normalize(vNormal - mat3(viewMatrix) * uSpan * beam.y * dot(vNormal, mat3(viewMatrix) * uRise));
          #endif
        #endif`)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n#if defined(USE_ENVMAP) || defined(DISTANCE) || defined(USE_SHADOWMAP) || defined(USE_TRANSMISSION)\nworldPosition.xyz += uRise * beam.x;\n#endif');
  }

  /** @param load lift compared with weight; 0 standing on the ground */
  update(dt: number, craft: THREE.Object3D, load: number): void {
    const { uInto, uRise, uSpan } = this.uniforms;
    this.tip = this.swing.update(dt, load) * this.rise * seen(craft.position, this.end * 2);
    uInto.value.copy(into.compose(craft.position, craft.quaternion, craft.scale).invert());
    uRise.value.set(0, this.tip, 0).applyQuaternion(craft.quaternion);
    uSpan.value.set(1, 0, 0).applyQuaternion(craft.quaternion);
  }
}
