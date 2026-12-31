import * as THREE from 'three';
import { range } from '@/core/random';
import { ATMOSPHERE_GLSL, WORLD_OUTPUT_GLSL, atmosphereUniforms } from '../../shaders/atmosphere';
import type { LayerModule } from '../../layer';

const FLOCKS = 5;
const PER_FLOCK = 7;

/** Birds circling in thermals: watch them to find lift. */
const birds: LayerModule = {
  id: 'birds', order: 50,
  create({ weather, field, rng }) {
    // Body and two-part wings; position.x drives the wing beat in the shader.
    const v = [[0, 0, -0.42], [0.09, 0, 0], [0, 0, 0.42], [-0.09, 0, 0], [0.55, 0.05, -0.12], [0.5, 0.04, 0.12], [1.05, 0, 0.1], [-0.55, 0.05, -0.12], [-0.5, 0.04, 0.12], [-1.05, 0, 0.1], [0.12, 0, 0.62], [-0.12, 0, 0.62]];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3));
    g.setIndex([0, 3, 1, 1, 3, 2, 0, 4, 1, 1, 4, 5, 4, 6, 5, 0, 3, 7, 3, 8, 7, 7, 8, 9, 2, 11, 10]);
    const mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { ...atmosphereUniforms },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vWorld;
        varying float vX;
        void main() {
          float id = float(gl_InstanceID), a = abs(position.x);
          // Mostly soaring, a few beats now and then.
          float beat = sin(uTime * 9. + id) * smoothstep(.55, .9, sin(uTime * .5 + id * 1.7)) * .5 + .14;
          vec3 p = position; p.y += a * beat;
          vX = a;
          vec4 w = instanceMatrix * vec4(p, 1.);
          vWorld = w.xyz;
          gl_Position = projectionMatrix * (viewMatrix * w);
        }`,
      fragmentShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        varying vec3 vWorld;
        varying float vX;
        void main() {
          gl_FragColor = vec4(mix(vec3(.055, .045, .038), vec3(.02), smoothstep(.7, 1., vX)) * irradiance(vec3(0., 1., 0.), 1.), 1.);
          ${WORLD_OUTPUT_GLSL}
        }`,
    }), FLOCKS * PER_FLOCK);
    mesh.frustumCulled = false;
    const list = Array.from({ length: FLOCKS * PER_FLOCK }, () => ({ r: range(rng, 14, 55), h: range(rng, -30, 30), phase: rng() * 6.283, speed: range(rng, 8, 11), size: range(rng, 0.9, 1.5) }));
    const height = Array.from({ length: FLOCKS }, () => range(rng, 120, 600));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    let time = 0;
    return {
      object: mesh,
      update(dt, camera) {
        time += dt;
        const thermals = weather.thermalsNear(camera.x, camera.z, FLOCKS);
        for (let f = 0; f < FLOCKS; f++) {
          const t = thermals[f];
          // Climb with the lift, then start again lower down.
          height[f] = height[f]! + dt * (t ? t.strength * 0.4 : 0);
          if (height[f]! > 900) height[f] = 90;
          const ground = t ? Math.max(0, field.height(t.x, t.z)) : 0, y = ground + height[f]!;
          const c = t ? weather.thermalCentre(t, y) : p;
          for (let i = 0; i < PER_FLOCK; i++) {
            const b = list[f * PER_FLOCK + i]!, a = b.phase + (time * b.speed) / b.r;
            if (!t) s.setScalar(0); else s.setScalar(b.size);
            p.set(c.x + Math.cos(a) * b.r, y + b.h, c.z + Math.sin(a) * b.r);
            // Moving clockwise seen from above, banked into the turn.
            q.setFromEuler(e.set(0, -a - Math.PI, -0.45, 'YXZ'));
            mesh.setMatrixAt(f * PER_FLOCK + i, m.compose(p, q, s));
          }
        }
        mesh.instanceMatrix.needsUpdate = true;
      },
    };
  },
};
export default birds;
