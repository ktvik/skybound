import * as THREE from 'three';
import { range } from '@/core/random';
import { ATMOSPHERE_GLSL, atmosphereUniforms } from '../../shaders/atmosphere';
import { Fleet } from '../common';
import type { LayerModule } from '../../layer';

const SPEED = 215;
const TRAIL = 15000;

/** A passenger jet high overhead now and then, drawing contrails. */
const airliner: LayerModule = {
  id: 'airliner', order: 60,
  create({ models, rng }) {
    const jet = new Fleet(models.get('airliner')!, 1);
    const g = new THREE.BufferGeometry(), pos: number[] = [], idx: number[] = [];
    // Two ribbons, unit length backwards along +Z; x picks the engine, y the ribbon side.
    for (const engine of [-1, 1]) for (let i = 0; i <= 60; i++) for (const side of [-1, 1]) {
      const n = pos.length / 3;
      pos.push(engine, side, i / 60);
      if (i < 60 && side < 0) idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const uniforms = { ...atmosphereUniforms, uHead: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector3() }, uLength: { value: 0 } };
    const trail = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms,
      vertexShader: /* glsl */ `
        uniform vec3 uHead, uDir;
        uniform float uLength;
        varying float vT, vS;
        varying vec3 vWorld;
        void main() {
          float back = position.z * uLength;
          vec3 side = normalize(vec3(-uDir.z, 0., uDir.x));
          vec3 c = uHead - uDir * (back + 26.) + side * position.x * (9. + back * .0025);
          vec3 wide = normalize(cross(uDir, cameraPosition - c));
          vWorld = c + wide * position.y * (3. + back * .0052);
          vT = back / ${TRAIL}.;
          vS = position.y;
          gl_Position = projectionMatrix * (viewMatrix * vec4(vWorld, 1.));
        }`,
      fragmentShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        varying float vT, vS;
        varying vec3 vWorld;
        void main() {
          float n = vnoise(vec2(vT * 420., vS * 1.5)) * .5 + vnoise(vec2(vT * 90., 3.)) * .5;
          float a = (1. - vS * vS) * smoothstep(0., .004, vT) * pow(1. - vT, 1.4) * (.55 + .6 * n * smoothstep(0., .3, vT) + .3);
          gl_FragColor = vec4(min(uSunColor * .32 + uSkyLight * .5, vec3(1.)), clamp(a, 0., .85));
          #include <colorspace_fragment>
        }`,
    }));
    trail.frustumCulled = false;
    trail.renderOrder = 4;
    trail.visible = false;
    const group = new THREE.Group();
    group.add(jet.mesh, trail);
    let wait = range(rng, 6, 25), flown = 0, heading = 0;
    const head = uniforms.uHead.value, dir = uniforms.uDir.value;
    return {
      object: group,
      update(dt, camera) {
        if (wait > 0) {
          wait -= dt;
          if (wait > 0) return;
          heading = rng() * 6.283;
          dir.set(Math.sin(heading), 0, -Math.cos(heading));
          const off = range(rng, -3500, 3500);
          head.set(camera.x - dir.x * 15000 - dir.z * off, Math.max(6200, camera.y + 2600) + range(rng, 0, 2200), camera.z - dir.z * 15000 + dir.x * off);
          flown = 0;
          trail.visible = true;
        }
        flown += SPEED * dt;
        head.addScaledVector(dir, SPEED * dt);
        uniforms.uLength.value = Math.min(TRAIL, flown);
        jet.put(0, head, heading, 0.03, 0, 1.25);
        if (flown > 46000) { trail.visible = false; jet.hide(0); wait = range(rng, 50, 140); }
      },
    };
  },
};
export default airliner;
