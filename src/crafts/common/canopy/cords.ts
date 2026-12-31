import * as THREE from 'three';
import { ATMOSPHERE_GLSL, WORLD_OUTPUT_GLSL, atmosphereUniforms } from '@/world/shaders/atmosphere';

/** Height of the picture being drawn, pixels; shared by every cord. */
const uHeight = { value: 800 };
const size = new THREE.Vector2(), tint = new THREE.Color(), low = new THREE.Vector3(), high = new THREE.Vector3(), at = new THREE.Vector3();

/**
 * Lines, ropes and wires with a real diameter. Each piece is a strip turned towards the eye and shaded as a round
 * cord, so it grows as it comes closer. Below a pixel or so it stays that wide and turns see-through instead, a little
 * less than it should by rights, since the eye makes out a taut line far better than a coarse screen does.
 */
export class Cords {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly from: THREE.InstancedBufferAttribute;
  private readonly to: THREE.InstancedBufferAttribute;
  private readonly look: THREE.InstancedBufferAttribute;
  private count = 0;

  /** @param diameter m, used where a piece does not give its own */
  constructor(private readonly capacity: number, private readonly color: number, private readonly diameter: number) {
    const g = new THREE.InstancedBufferGeometry(), dyn = (n: number): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    g.setAttribute('aFrom', (this.from = dyn(3)));
    g.setAttribute('aTo', (this.to = dyn(3)));
    g.setAttribute('aLook', (this.look = dyn(4)));
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...atmosphereUniforms, uHeight },
      vertexShader: /* glsl */ `
        uniform float uHeight;
        attribute vec3 aFrom, aTo;
        attribute vec4 aLook; // colour, diameter
        varying vec3 vWorld, vSide, vOut, vCol;
        varying float vX, vAlpha;
        void main() {
          vec3 a = (modelViewMatrix * vec4(aFrom, 1.)).xyz, b = (modelViewMatrix * vec4(aTo, 1.)).xyz;
          // Cut off what is behind the eye, or it would come out in front of it.
          const float NEAR = -.02;
          if (a.z > NEAR && b.z < NEAR) a = mix(a, b, (a.z - NEAR) / (a.z - b.z));
          else if (b.z > NEAR && a.z < NEAR) b = mix(b, a, (b.z - NEAR) / (b.z - a.z));
          vec3 p = mix(a, b, position.y), along = b - a;
          vec3 side = cross(along, p);
          float l = length(side);
          side = l > 1e-9 ? side / l : vec3(1., 0., 0.);
          float pixel = -p.z * 2. / (projectionMatrix[1][1] * uHeight), least = pixel * 1.7;
          float wide = max(aLook.w, least);
          vAlpha = pow(min(1., aLook.w / wide), .22);
          vX = position.x;
          p += side * position.x * wide * .5;
          mat3 toWorld = transpose(mat3(viewMatrix));
          vSide = toWorld * side;
          vOut = toWorld * normalize(-p);
          vWorld = cameraPosition + toWorld * p;
          vCol = aLook.rgb;
          gl_Position = projectionMatrix * vec4(p, 1.);
        }`,
      fragmentShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        varying vec3 vWorld, vSide, vOut, vCol;
        varying float vX, vAlpha;
        void main() {
          vec3 n = normalize(vSide * vX + vOut * sqrt(max(0., 1. - vX * vX)));
          gl_FragColor = vec4(vCol * irradiance(n, cloudShadow(vWorld)), vAlpha);
          ${WORLD_OUTPUT_GLSL}
        }`,
    }));
    g.boundingSphere = new THREE.Sphere();
    this.mesh.onBeforeRender = (gl) => {
      const t = gl.getRenderTarget();
      uHeight.value = t ? t.height : gl.getDrawingBufferSize(size).y;
      this.mesh.material.uniformsNeedUpdate = true;
    };
  }

  clear(): this { this.count = 0; return this; }
  add(a: THREE.Vector3, b: THREE.Vector3, diameter = this.diameter, color = this.color): this {
    if (this.count >= this.capacity) return this;
    const i = this.count++;
    this.from.setXYZ(i, a.x, a.y, a.z);
    this.to.setXYZ(i, b.x, b.y, b.z);
    tint.set(color);
    this.look.setXYZW(i, tint.r, tint.g, tint.b, diameter);
    return this;
  }
  /** A rope through all the points. */
  through(points: readonly THREE.Vector3[]): this {
    for (let i = 1; i < points.length; i++) this.add(points[i - 1]!, points[i]!);
    return this;
  }
  /** Hand the pieces added since `clear` to the graphics card. */
  done(): this {
    const g = this.mesh.geometry, { count } = this;
    g.instanceCount = count;
    // All of them, so lines out of view are left out.
    low.setScalar(Infinity); high.setScalar(-Infinity);
    for (const { array: p } of [this.from, this.to]) for (let i = 0; i < count * 3; i += 3) { low.min(at.set(p[i]!, p[i + 1]!, p[i + 2]!)); high.max(at); }
    if (count) { g.boundingSphere!.center.copy(low).add(high).multiplyScalar(0.5); g.boundingSphere!.radius = low.distanceTo(high) / 2 + 0.05; }
    for (const a of [this.from, this.to, this.look]) a.needsUpdate = true;
    return this;
  }
}
