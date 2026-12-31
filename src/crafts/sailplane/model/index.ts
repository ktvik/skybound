import * as THREE from 'three';
import { eachMesh } from '@/core/three';
import modelUrl from '@/assets/models/sailplane.glb?url';
import { loadModel } from '@/core/assets';
import { WingFlex } from '@/cloth/flex';
import { cloth, gelcoat, glass, metal, plastic } from '../../common/build/materials';

/** Moves the CG (a third of the way back on the wing) to the origin. */
const CG_Z = 1.05;

/** A control surface that turns around its true hinge line. */
class Hinge {
  readonly pivot = new THREE.Group();
  constructor(mesh: THREE.Mesh, private readonly axis: THREE.Vector3, origin: THREE.Vector3) {
    mesh.geometry = mesh.geometry.clone().translate(-origin.x, -origin.y, -origin.z);
    mesh.position.set(0, 0, 0);
    this.pivot.position.copy(origin);
    this.pivot.add(mesh);
  }
  set(angle: number): void { this.pivot.quaternion.setFromAxisAngle(this.axis, angle); }
}

/** Finds the hinge along a wing surface from its own front edge. */
function wingHinge(mesh: THREE.Mesh): Hinge {
  const p = mesh.geometry.attributes.position as THREE.BufferAttribute;
  mesh.geometry.computeBoundingBox();
  const b = mesh.geometry.boundingBox!;
  const end = (x: number): THREE.Vector3 => {
    let z = -Infinity, y = 0, n = 0;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i) - x) < 0.02) z = Math.max(z, p.getZ(i));
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i) - x) < 0.02 && p.getZ(i) > z - 0.01) { y += p.getY(i); n++; }
    return new THREE.Vector3(x, y / Math.max(n, 1), z);
  };
  const a = end(b.min.x), c = end(b.max.x);
  return new Hinge(mesh, c.clone().sub(a).normalize(), a);
}

export class SailplaneModel {
  readonly object = new THREE.Group();
  private readonly person = { uTurn: { value: 0 }, uHeadless: { value: 0 } };
  private readonly glass = glass();
  private readonly wheel: THREE.Mesh;
  private readonly brakes: THREE.Object3D[] = [];
  /** Glass fibre gives: the tips rise some 40 cm in steady flight, and swing two or three times a second in rough air. */
  readonly flex = new WingFlex(0.4, 7.5, 1.8, 0.42, 2.6, 0.22);

  private constructor(
    private readonly aileronL: Hinge, private readonly aileronR: Hinge,
    private readonly flapL: Hinge, private readonly flapR: Hinge,
    private readonly elevator: Hinge, private readonly rudder: Hinge,
    scene: THREE.Group,
  ) {
    // The source model points towards +Z.
    scene.rotation.y = Math.PI;
    scene.position.z = CG_Z;
    this.object.add(scene);
    for (const h of [aileronL, aileronR, flapL, flapR, elevator, rudder]) scene.add(h.pivot);
    const white = gelcoat(), red = gelcoat(0xc22a1c), dark = plastic(0x1b1e22, 0.7);
    const mesh = (n: string): THREE.Mesh => scene.getObjectByName(n) as THREE.Mesh;
    eachMesh(scene, (m) => {
      m.material = white;
      m.castShadow = m.receiveShadow = true;
    });
    mesh('rudder').material = red;
    paintTips(mesh('body'), white);
    mesh('GLASS').material = this.glass;
    mesh('GLASS').castShadow = false;
    mesh('FRAME').material = white;
    mesh('PILOT').material = this.dress();
    mesh('SEAT').material = dark;
    this.wheel = splitMainWheel(mesh('GEAR'), dark);
    scene.add(this.wheel);

    const plate = metal(0xdfe2e4, 0.4);
    for (const side of [-1, 1]) for (const face of [1, -1]) {
      const g = new THREE.Group();
      for (let k = 0; k < 2; k++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.075, 0.008), plate);
        blade.position.y = -0.04 - k * 0.08;
        blade.castShadow = true;
        g.add(blade);
      }
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.27, 0.008, 0.05), white);
      g.add(cap);
      g.position.set(side * 3.05, face > 0 ? 0.262 : 0.2, 0.06);
      g.rotation.z = side * 0.05;
      g.userData = { face, y: g.position.y };
      if (face < 0) g.scale.y = -1;
      this.brakes.push(g);
      this.object.add(g);
    }
    for (const n of ['body', 'FRAME', 'aileron_A', 'aileron_B', 'flap_A', 'flap_B']) this.flex.attach(mesh(n));
    for (const g of this.brakes) eachMesh(g, (b) => this.flex.attach(b));
  }

  static async load(): Promise<SailplaneModel> {
    const scene = await loadModel(modelUrl);
    const m = (n: string): THREE.Mesh => scene.getObjectByName(n) as THREE.Mesh;
    const X = new THREE.Vector3(1, 0, 0);
    return new SailplaneModel(
      wingHinge(m('aileron_A')), wingHinge(m('aileron_B')), wingHinge(m('flap_A')), wingHinge(m('flap_B')),
      new Hinge(m('elevator'), X, new THREE.Vector3(0, 1.065, -2.5)),
      new Hinge(m('rudder'), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -2.72)),
      scene,
    );
  }

  /** All angles in radians; positive aileron = roll right, elevator = nose up, rudder = nose right. */
  pose(aileron: number, elevator: number, rudder: number, flap: number, airbrake: number, gear: number): void {
    this.aileronL.set(-aileron * (aileron > 0 ? 0.6 : 1) - flap * 0.6);
    this.aileronR.set(aileron * (aileron > 0 ? 1 : 0.6) - flap * 0.6);
    this.flapL.set(-flap - aileron * 0.2);
    this.flapR.set(-flap + aileron * 0.2);
    this.elevator.set(elevator);
    this.rudder.set(rudder);
    for (const b of this.brakes) {
      b.position.y = (b.userData.y as number) + (b.userData.face as number) * airbrake * 0.17;
      b.visible = airbrake > 0.01;
    }
    this.wheel.position.y = (1 - gear) * 0.3;
    this.wheel.visible = gear > 0.03;
  }

  /** Seen from the seat: no head in the way, and glass one looks through rather than at. */
  inside(on: boolean): void {
    this.person.uHeadless.value = on ? 1 : 0;
    this.glass.opacity = on ? 0.05 : 0.26;
  }
  /** Turn the pilot's shoulders, rad, positive to the left. */
  turn(angle: number): void { this.person.uTurn.value = angle; }

  /** The pilot is one solid mesh, so the upper body is bent in the shader while the hands stay on the controls. */
  private dress(): THREE.Material {
    const m = cloth(0x2f4a63);
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.person);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uTurn;
          varying vec3 vSeat;
          mat2 bend(vec3 p) {
            float a = uTurn * smoothstep(-.17, .06, p.y) * smoothstep(1.98, 1.68, p.z);
            return mat2(cos(a), -sin(a), sin(a), cos(a));
          }`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal.xz = bend(position) * objectNormal.xz;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeat = position;\ntransformed.z -= 1.52; transformed.xz = bend(position) * transformed.xz; transformed.z += 1.52;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uHeadless;\nvarying vec3 vSeat;')
        .replace('void main() {', 'void main() {\nif (uHeadless > .5 && vSeat.y > .075 && vSeat.z > 1.3) discard;');
    };
    return m;
  }
}

/** High-visibility red winglets, painted by position. */
function paintTips(body: THREE.Mesh, base: THREE.MeshPhysicalMaterial): void {
  const g = body.geometry = body.geometry.clone();
  const p = g.attributes.position!;
  const col = new Float32Array(p.count * 3);
  const white = new THREE.Color(0xf4f4f1), red = new THREE.Color(0xc22a1c);
  for (let i = 0; i < p.count; i++) {
    const c = Math.abs(p.getX(i)) > 7.33 ? red : white;
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = base.clone();
  m.color.set(0xffffff);
  m.vertexColors = true;
  body.material = m;
}

/** Separates the main wheel from the merged gear mesh so it can retract. */
function splitMainWheel(gear: THREE.Mesh, material: THREE.Material): THREE.Mesh {
  gear.material = material;
  const g = gear.geometry.clone();
  const p = g.attributes.position!, index = g.index!;
  const main: number[] = [], rest: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    const isMain = Math.abs(p.getX(a)) < 0.2 && p.getZ(a) > 0.5;
    (isMain ? main : rest).push(a, index.getX(i + 1), index.getX(i + 2));
  }
  const wheelG = g.clone();
  wheelG.setIndex(main);
  g.setIndex(rest);
  gear.geometry = g;
  const wheel = new THREE.Mesh(wheelG, material);
  wheel.castShadow = true;
  return wheel;
}
