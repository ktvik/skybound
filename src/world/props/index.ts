import * as THREE from 'three';
import { Crowd } from '@/core/crowd';
import { createRegistry } from '@/core/registry';
import { hash2, mulberry32 } from '@/core/random';
import { HIDDEN } from '@/core/three';
import type { Surface } from '@/landscapes';
import type { HeightField } from '../heightField';
import { TorusGrid } from '../torusGrid';
import { ATMOSPHERE_GLSL, atmosphereUniforms } from '../shaders/atmosphere';
import { worldMaterial } from '@/models/kit/worldMaterial';
import type { PropModule } from './types';

const propModules = createRegistry<PropModule>(
  'prop',
  import.meta.glob<{ default: PropModule }>('./kinds/*.ts', { eager: true }),
);

/** Flat shadow of the same geometry, pressed onto the ground along the sun. */
const propShadowMaterial = new THREE.ShaderMaterial({
  transparent: true,
  // Each pixel darkens once, however many faces cover it.
  depthFunc: THREE.LessDepth,
  side: THREE.DoubleSide,
  uniforms: { ...atmosphereUniforms },
  vertexShader: /* glsl */ `
    ${ATMOSPHERE_GLSL}
    varying float vA;
    void main() {
      vec4 w = instanceMatrix * vec4(position, 1.);
      float base = instanceMatrix[3][1] + .16, dist = distance(w.xyz, cameraPosition);
      float up = max(w.y - base, 0.);
      w.xz -= uSunDir.xz / max(uSunDir.y, .22) * up;
      w.y = base + dist * .002;
      // One answer for the whole house, or it would be drawn out into a streak.
      vA = smoothstep(1100., 700., distance(instanceMatrix[3].xyz, cameraPosition)) * clamp(uSunColor.r * .24, 0., .52) * cloudShadow(instanceMatrix[3].xyz);
      gl_Position = vA > 0. ? projectionMatrix * (viewMatrix * vec4(w.xyz, 1.)) : vec4(2., 2., 2., 1.);
    }`,
  fragmentShader: 'varying float vA; void main() { gl_FragColor = vec4(.012, .018, .022, vA); }',
});

/** Scatters every registered prop kind around the camera. */
export class Props {
  readonly group = new THREE.Group();
  private readonly fields: { grid: TorusGrid; mesh: Crowd; shadow: THREE.InstancedMesh | null; kind: PropModule }[] = [];
  private readonly cover: Surface = { forest: 0, farm: 0, sand: 0, snowline: 0 };

  constructor(private field: HeightField, private settlement: number) {
    propModules.list.forEach((kind, salt) => {
      const count = kind.window * kind.window * kind.perCell;
      const mesh = new Crowd(kind.geometry(), worldMaterial, count);
      let shadow: THREE.InstancedMesh | null = null;
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
      const up = new THREE.Vector3(0, 1, 0), color = new THREE.Color();
      const grid = new TorusGrid(kind.cell, kind.window, (slot, i, j) => {
        let n = slot * kind.perCell;
        const end = n + kind.perCell;
        kind.place({
          x: i * kind.cell, z: j * kind.cell, size: kind.cell,
          rng: mulberry32(hash2(i, j, 900 + salt)),
          field: this.field,
          settlement: this.settlement,
          probe: (x, z) => this.probe(x, z),
          roadside: (visit) => this.field.features.roadside(i * kind.cell, j * kind.cell, kind.cell, visit),
          emit: (x, y, z, yaw, scale, hex = 0xffffff) => {
            if (n >= end) return;
            mesh.setColorAt(n, color.setHex(hex));
            mesh.setMatrixAt(n++, m.compose(p.set(x, y, z), q.setFromAxisAngle(up, yaw), s.setScalar(scale)));
          },
        });
        while (n < end) mesh.setMatrixAt(n++, HIDDEN);
        mesh.instanceMatrix.needsUpdate = true;
      });
      this.group.add(mesh);
      if (kind.solid) {
        shadow = new THREE.InstancedMesh(mesh.geometry, propShadowMaterial, count);
        shadow.instanceMatrix = mesh.instanceMatrix;
        shadow.frustumCulled = false;
        shadow.renderOrder = 1;
        this.group.add(shadow);
      }
      this.fields.push({ grid, mesh, shadow, kind });
    });
  }

  private probe(x: number, z: number): { h: number; slope: number; cover: Surface; clear: number } {
    const h = this.field.height(x, z);
    const a = (this.field.height(x + 8, z) - h) / 8, b = (this.field.height(x, z + 8) - h) / 8;
    const slope = 1 - 1 / Math.sqrt(1 + a * a + b * b);
    this.field.surface(x, z, h, slope, this.cover);
    return { h, slope, cover: this.cover, clear: this.field.clearing(x, z) };
  }

  /** True when a sphere touches a building or rock. */
  hit(q: THREE.Vector3, radius: number): boolean {
    for (const { mesh, kind } of this.fields) {
      if (!kind.solid) continue;
      const m = mesh.instanceMatrix.array, [hx, hy, hz] = kind.solid;
      for (let o = 0; o < mesh.count * 16; o += 16) {
        const dx = q.x - m[o + 12]!, dz = q.z - m[o + 14]!;
        if (dx * dx + dz * dz > 900) continue;
        const s = m[o + 5]!;
        // Into the building's own axes (columns are scaled by s).
        const lx = (dx * m[o]! + dz * m[o + 2]!) / s, lz = (dx * m[o + 8]! + dz * m[o + 10]!) / s;
        if (Math.abs(lx) < hx * s + radius && Math.abs(lz) < hz * s + radius && q.y - m[o + 13]! < hy * s + radius) return true;
      }
    }
    return false;
  }

  reset(field: HeightField, settlement: number): void {
    this.field = field;
    this.settlement = settlement;
    this.fields.forEach((f) => f.grid.invalidate());
  }

  update(camera: THREE.Vector3, budgetMs: number): void {
    for (const f of this.fields) {
      f.grid.update(camera, budgetMs / this.fields.length);
      if (f.shadow) f.shadow.count = f.mesh.count;
    }
  }
}
