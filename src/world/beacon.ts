import * as THREE from 'three';
import { ATMOSPHERE_GLSL, WORLD_OUTPUT_GLSL, atmosphereUniforms } from './shaders/atmosphere';

const HIGH = 900;

/** Pillar of light over the waypoint. It keeps a readable width from afar and fades when one is close. */
export class Beacon {
  readonly mesh: THREE.Mesh;
  constructor() {
    const g = new THREE.PlaneGeometry(2, 1, 1, 12).translate(0, 0.5, 0);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...atmosphereUniforms },
      vertexShader: /* glsl */ `
        varying vec2 vAt;
        varying vec3 vWorld;
        varying float vNear;
        void main() {
          vec3 foot = modelMatrix[3].xyz, to = cameraPosition - foot;
          float d = length(to.xz);
          vec2 side = normalize(vec2(to.z, -to.x) + 1e-4);
          float wide = max(4., d * .0045);
          vAt = vec2(position.x, position.y);
          vNear = smoothstep(60., 260., d);
          vWorld = foot + vec3(side.x * position.x * wide, position.y * ${HIGH}., side.y * position.x * wide);
          gl_Position = projectionMatrix * (viewMatrix * vec4(vWorld, 1.));
        }`,
      fragmentShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        varying vec2 vAt;
        varying vec3 vWorld;
        varying float vNear;
        void main() {
          float a = exp(-vAt.x * vAt.x * 5.) * (1. - abs(vAt.x)) * pow(1. - vAt.y, 1.4) * vNear * (.72 + .12 * sin(uTime * 2.));
          if (a < .01) discard;
          gl_FragColor = vec4(vec3(.08, .42, .95) * (.6 + dot(uSkyLight, vec3(.33))), a);
          ${WORLD_OUTPUT_GLSL}
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 7;
  }
  /** Stand at a point, or go out. */
  at(p: { x: number; y: number; z: number } | null): void {
    this.mesh.visible = !!p;
    if (p) { this.mesh.position.set(p.x, p.y, p.z); this.mesh.updateMatrixWorld(); }
  }
}
