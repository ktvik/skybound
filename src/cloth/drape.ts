import * as THREE from 'three';
import { seen } from './detail';
import { Sheet, type Fabric } from './sheet';

const half = THREE.DataUtils.toHalfFloat;
const inverse = new THREE.Matrix4(), p = new THREE.Vector3(), flat = new THREE.Vector3(), turn = new THREE.Matrix3();

/**
 * Lays a simulated sheet over a mesh of any fineness. The mesh keeps its own rigid shape; the graphics card adds how far the
 * cloth has strayed from it, turns the normals along, and draws wrinkles where there is more cloth than room.
 */
export class Drape {
  readonly sheet: Sheet;
  private readonly moved: THREE.DataTexture;
  private readonly tilted: THREE.DataTexture;
  readonly uniforms: { tMoved: { value: THREE.Texture }; tTilted: { value: THREE.Texture }; uClothOn: { value: number } };

  constructor(w: number, h: number, fabric: Fabric, around = false) {
    this.sheet = new Sheet(w, h, fabric, around);
    const map = (): THREE.DataTexture => {
      const t = new THREE.DataTexture(new Uint16Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.HalfFloatType);
      t.minFilter = t.magFilter = THREE.LinearFilter;
      if (around) t.wrapS = THREE.RepeatWrapping;
      t.needsUpdate = true;
      return t;
    };
    this.moved = map(); this.tilted = map();
    this.uniforms = { tMoved: { value: this.moved }, tTilted: { value: this.tilted }, uClothOn: { value: 0 } };
  }

  /** Where a spot of the net (0..1 each way) is found in the pictures; what a vertex carries in `aCloth`. */
  spot(u: number, v: number): [number, number] {
    const { w, h, around } = this.sheet;
    return [around ? u + 0.5 / w : (u * (w - 1) + 0.5) / w, (v * (h - 1) + 0.5) / h];
  }

  /** @param world from the mesh's own space to the world, as `guide` was filled in with */
  update(dt: number, world: THREE.Matrix4, wind: THREE.Vector3, ground: THREE.Plane | null, across = 1, along = 1): boolean {
    const { sheet, uniforms } = this, on = sheet.update(dt, wind, ground, across, along);
    uniforms.uClothOn.value = on ? 1 : 0;
    if (!on) return false;
    inverse.copy(world).invert();
    // Normals go the other way round: by the transposed matrix.
    turn.setFromMatrix4(world).transpose();
    const a = this.moved.image.data as unknown as Uint16Array, b = this.tilted.image.data as unknown as Uint16Array, { n, at, guide, normal, rigid, crumple, gain } = sheet;
    const e = inverse.elements;
    for (let i = 0; i < n; i++) {
      const o = i * 3, q = i * 4, x = at[o]! - guide[o]!, y = at[o + 1]! - guide[o + 1]!, z = at[o + 2]! - guide[o + 2]!;
      a[q] = half(e[0]! * x + e[4]! * y + e[8]! * z);
      a[q + 1] = half(e[1]! * x + e[5]! * y + e[9]! * z);
      a[q + 2] = half(e[2]! * x + e[6]! * y + e[10]! * z);
      a[q + 3] = half(crumple[i]!);
      p.set(normal[o]!, normal[o + 1]!, normal[o + 2]!).applyMatrix3(turn).normalize();
      flat.set(rigid[o]!, rigid[o + 1]!, rigid[o + 2]!).applyMatrix3(turn).normalize();
      p.sub(flat);
      b[q] = half(p.x); b[q + 1] = half(p.y); b[q + 2] = half(p.z); b[q + 3] = half(gain[i]!);
    }
    this.moved.needsUpdate = this.tilted.needsUpdate = true;
    return true;
  }

  /** Teaches a standard material the drape. `flip` in GLSL is 1 or -1: which way the normals of the net run compared with the mesh.
   * Call last in onBeforeCompile. @param size metres of cloth from end to end each way, for the wrinkles */
  patch(s: { vertexShader: string; fragmentShader: string; uniforms: Record<string, unknown> }, flip: string, size: readonly [number, number], shadow = false): void {
    Object.assign(s.uniforms, this.uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec2 aCloth;
      uniform sampler2D tMoved, tTilted;
      uniform float uClothOn;
      varying vec4 vFold; // place in metres, wrinkling, looseness`);
    // After the bones have had their say, if there are any.
    if (!shadow) s.vertexShader = s.vertexShader.replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
      if (uClothOn > 0.) { vec4 tilt = textureLod(tTilted, aCloth, 0.); vFold.w = tilt.w; objectNormal += tilt.xyz * (${flip}); }`);
    s.vertexShader = s.vertexShader.replace(/void main\(\) \{/, 'void main() {\n vFold = vec4(aCloth * vec2(' + size.map((v) => v.toFixed(2)).join(', ') + '), 0., 0.);')
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
      if (uClothOn > 0.) { vec4 cloth = textureLod(tMoved, aCloth, 0.); transformed += cloth.xyz; vFold.z = cloth.w; }`);
    if (shadow) return;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
      varying vec4 vFold;
      /** Creases of thin cloth: long, sharp on top, and never two alike. */
      float creases(vec2 p) {
        p += .21 * sin(p.yx * vec2(2.3, 3.1) + vec2(1.3, .2)) + .06 * sin(p.yx * vec2(9.7, 7.9));
        float a = 1. - abs(sin(p.x * 7.1 + p.y * 2.6)), b = 1. - abs(sin(p.y * 8.3 - p.x * 4.4 + 1.7)), c = 1. - abs(sin(p.x * 19. - p.y * 15.));
        return a * a * .5 + b * b * .4 + c * c * .16;
      }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        vec2 fp = vFold.xy;
        float px = length(fwidth(fp)), deep = .045 * smoothstep(.02, .6, vFold.z) * smoothstep(.12, .02, px), hh = creases(fp) * deep;
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), rx = cross(sy, normal), ry = cross(normal, sx);
        float det = dot(sx, rx) * (gl_FrontFacing ? 1. : -1.);
        vec3 bump = sign(det) * (dFdx(hh) * rx + dFdy(hh) * ry);
        if (deep > 0.) normal = normalize(abs(det) * normal - bump);
      }`);
  }

  /** Fills in the gain of every point: how loose each is, 0..1, times how well the whole can be made out. */
  loosen(at: THREE.Vector3, size: number, loose: (i: number, j: number) => number): void {
    const { w, h, gain } = this.sheet, k = seen(at, size);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) gain[j * w + i] = k > 0 ? Math.min(1, Math.max(0, loose(i, j))) * k : 0;
  }

  dispose(): void { this.moved.dispose(); this.tilted.dispose(); }
}
