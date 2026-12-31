import * as THREE from 'three';
import { clamp, TAU } from '@/core/math';
import { cloth, metal, plastic, tube, v3 } from '../../common/build/materials';

/** Half the distance between the two burners, and the height of the jets above the frame, m. */
const APART = 0.15, JETS = 0.13;
/** Length of the main flame with the valve wide open, m. Double burners throw five metres and more. */
const LENGTH = 5.2;
/** Handle: where it turns, how long it is, and its angle below level when closed and wide open. */
const PIVOT = v3(0, -0.055, 0.02), LEVER = 0.17, CLOSED = 0.12, OPEN = 1.0;

/**
 * Burning gas in a box, gathered along each ray, so it looks right from below and inside as well as from the side.
 * Blue and thin where the gas jets out, yellow where soot glows, ragged and orange at the end.
 */
const FLAME = {
  vertexShader: /* glsl */ `
    varying vec3 vAt, vEye;
    void main() {
      vAt = position;
      vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz;
      gl_Position = projectionMatrix * (modelViewMatrix * vec4(position, 1.));
    }`,
  fragmentShader: /* glsl */ `
    uniform float uOn, uTime, uLength, uWide, uApart;
    uniform vec3 uBox;
    uniform mat4 projectionMatrix, modelViewMatrix;
    varying vec3 vAt, vEye;
    float hash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
    float noise(vec3 p) {
      vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      vec2 e = vec2(0., 1.);
      return mix(mix(mix(hash(i), hash(i + e.yxx), f.x), mix(hash(i + e.xyx), hash(i + e.yyx), f.x), f.y),
                 mix(mix(hash(i + e.xxy), hash(i + e.yxy), f.x), mix(hash(i + e.xyy), hash(i + e.yyy), f.x), f.y), f.z);
    }
    void main() {
      vec3 rd = normalize(vAt - vEye), inv = 1. / (rd + vec3(1e-5));
      vec3 a = (vec3(-uBox.x, 0., -uBox.z) - vEye) * inv, b = (uBox - vEye) * inv, lo = min(a, b), hi = max(a, b);
      float t0 = max(max(lo.x, lo.y), max(lo.z, 0.)), t1 = min(hi.x, min(hi.y, hi.z));
      if (t1 <= t0) discard;
      const int N = 28;
      float h = uLength * uOn, dt = (t1 - t0) / float(N), through = 1.;
      // Start each ray a little differently, or the steps show as rings.
      float t = t0 + dt * hash(vec3(gl_FragCoord.xy, fract(uTime) * 60.));
      vec3 sum = vec3(0.);
      float seen = 0., mean = 0.;
      for (int i = 0; i < N; i++, t += dt) {
        vec3 p = vEye + rd * t;
        float y = p.y / max(h, .01);
        if (y < 0. || y > 1.) continue;
        // The jets run at some tens of metres a second; what shows is slower swirls carried up with them.
        float swirl = noise(vec3(p.xz * 5. / uWide * .16, p.y * 2.6 / uWide * .16 - uTime * 11.)) - .5;
        float fine = noise(vec3(p.xz * 13. / uWide * .16, p.y * 6. / uWide * .16 - uTime * 19.) + 7.) - .5;
        p.x += swirl * uWide * 1.5 * y; p.z += fine * uWide * y;
        float r = uWide * (.32 + .9 * smoothstep(0., .42, y)) * (1. - pow(y, 2.6));
        float x = uApart * (1. - .45 * y), q = min(length(p.xz - vec2(x, 0.)), length(p.xz + vec2(x, 0.))) / r;
        float d = 1. - q + (swirl * .9 + fine * .6) * (.25 + y);
        if (d <= 0.) continue;
        float core = smoothstep(0., .75, d), soot = smoothstep(.07, .24, y + swirl * .1);
        vec3 gas = mix(vec3(.1, .26, 1.), vec3(.55, .8, 1.), core);
        vec3 glow = mix(vec3(1., .36, .05), vec3(1., .86, .5), core * (1. - .55 * y));
        float k = 1. - exp(-dt / uWide * mix(2., 4.6, soot) * core * (1. - .5 * y * y));
        seen += through * k; mean += through * k * t;
        sum += through * k * mix(gas, glow * 1.15, soot);
        // It gives light and hides little, less still where it is clean and blue.
        through *= 1. - k * mix(.35, .8, soot);
      }
      if (seen < .004) discard;
      // It lies where the gas burns, not where the box begins: the can and the near side of the coil are in front.
      vec4 at = projectionMatrix * (modelViewMatrix * vec4(vEye + rd * (mean / seen), 1.));
      gl_FragDepth = clamp(at.z / at.w * .5 + .5, 0., 1.);
      gl_FragColor = vec4(sum, 1. - through);
    }`,
};

class Flame {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  constructor(length: number, wide: number, apart: number) {
    const box = new THREE.Vector3(apart + wide * 2.4, length, wide * 2.4);
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(box.x * 2, length, box.z * 2).translate(0, length / 2, 0), new THREE.ShaderMaterial({
      ...FLAME, transparent: true, depthWrite: false, toneMapped: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uOn: { value: 0 }, uTime: { value: 0 }, uLength: { value: length }, uWide: { value: wide }, uApart: { value: apart }, uBox: { value: box } },
    }));
    this.mesh.renderOrder = 6;
  }
  update(time: number, on: number): void {
    const { uniforms: u } = this.mesh.material;
    this.mesh.visible = on > 0.02;
    u.uTime!.value = time;
    u.uOn!.value = Math.min(1, on * (0.93 + 0.05 * Math.sin(time * 37) + 0.04 * Math.sin(time * 61 + 1)));
  }
}

/**
 * Double burner. For each half: a valve block on the frame, jets in a steel can, and the coil the liquid gas
 * boils in on its way to them. A pilot light always burns in the middle, and one red handle opens both main valves.
 * The origin is the middle of the burner frame.
 */
export class Burner {
  readonly object = new THREE.Group();
  private readonly main = new Flame(LENGTH, 0.19, APART);
  private readonly pilots: Flame[] = [];
  private readonly lever = new THREE.Group();
  private readonly light = new THREE.PointLight(0xffa04a, 0, 9, 1.6);
  private readonly needles: THREE.Object3D[] = [];
  private readonly coils = metal(0x8f857c, 0.38);
  private clock = 0;

  constructor() {
    const steel = metal(0xb9bec4, 0.3), block = metal(0x4a4e54, 0.5), brass = metal(0xb08a3c, 0.3), black = plastic(0x17191c, 0.6), red = plastic(0xc3221c, 0.45);
    const put = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, to: THREE.Object3D = this.object): THREE.Mesh => {
      const b = new THREE.Mesh(g, m);
      b.position.set(x, y, z);
      b.castShadow = true;
      to.add(b);
      return b;
    };
    const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material, to: THREE.Object3D = this.object): void => { to.add(tube(a, b, r, m, 10)); };
    const dial = new THREE.MeshStandardMaterial({ color: 0xf3f1e8, roughness: 0.3 });
    const can = metal(0xc9cdd1, 0.32);
    can.side = THREE.DoubleSide;
    for (const s of [-1, 1]) {
      const x = s * APART;
      put(new THREE.BoxGeometry(0.085, 0.075, 0.1), block, x, 0, 0);
      put(new THREE.CylinderGeometry(0.022, 0.026, JETS - 0.03, 16), brass, x, JETS / 2 + 0.012, 0);
      // Ring of jets on three arms, with a drilled nozzle every 20 degrees.
      put(new THREE.TorusGeometry(0.068, 0.0095, 10, 40).rotateX(Math.PI / 2), brass, x, JETS, 0);
      for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; rod(v3(x, JETS - 0.01, 0), v3(x + Math.cos(a) * 0.068, JETS, Math.sin(a) * 0.068), 0.006, brass); }
      const nozzles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0035, 0.005, 0.012, 8), steel, 18), m = new THREE.Matrix4();
      for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU; nozzles.setMatrixAt(i, m.makeTranslation(x + Math.cos(a) * 0.068, JETS + 0.012, Math.sin(a) * 0.068)); }
      this.object.add(nozzles);
      // Coil inside the can, down again outside it.
      for (const [r, turns, from, to, w] of [[0.1, 7, 0.1, 0.36, 0.0085], [0.122, 4, 0.3, 0.4, 0.0085]] as const) {
        const pts: THREE.Vector3[] = [], n = turns * 14;
        for (let i = 0; i <= n; i++) { const a = (i / n) * turns * TAU; pts.push(v3(x + Math.cos(a) * r, from + (i / n) * (to - from), Math.sin(a) * r)); }
        put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, w, 7), this.coils, 0, 0, 0);
      }
      rod(v3(x + 0.1, 0.1, 0), v3(x + 0.036, 0.02, 0), 0.0085, this.coils);
      put(new THREE.CylinderGeometry(0.137, 0.13, 0.13, 40, 1, true), can, x, 0.135, 0);
      for (const y of [0.07, 0.2]) put(new THREE.TorusGeometry(y < 0.1 ? 0.131 : 0.137, 0.004, 6, 40).rotateX(Math.PI / 2), steel, x, y, 0);
      for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2; rod(v3(x + Math.cos(a) * 0.05, 0.03, Math.sin(a) * 0.05), v3(x + Math.cos(a) * 0.13, 0.075, Math.sin(a) * 0.13), 0.006, steel); }
      // Pilot light with its gold tap, and the blue one for the quiet flame.
      put(new THREE.CylinderGeometry(0.013, 0.011, 0.03, 14), steel, x, JETS + 0.01, 0);
      const pilot = new Flame(0.17, 0.02, 0);
      pilot.mesh.position.set(x, JETS + 0.025, 0);
      this.pilots.push(pilot);
      this.object.add(pilot.mesh);
      for (const [colour, z] of [[0xb8892b, -0.03], [0x2454a8, 0.03]] as const) {
        rod(v3(x + s * 0.04, -0.005, z), v3(x + s * 0.062, -0.005, z), 0.007, steel);
        put(new THREE.BoxGeometry(0.008, 0.014, 0.05), plastic(colour, 0.45), x + s * 0.064, -0.005, z);
      }
      // Pressure gauge, tilted towards whoever stands below.
      const gauge = new THREE.Group();
      gauge.position.set(x, -0.03, -0.062);
      gauge.rotation.x = 0.75;
      put(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 28).rotateX(Math.PI / 2), black, 0, 0, 0, gauge);
      put(new THREE.CircleGeometry(0.026, 28).rotateY(Math.PI), dial, 0, 0, -0.0105, gauge);
      const needle = put(new THREE.BoxGeometry(0.0025, 0.02, 0.001).translate(0, 0.008, 0), red, 0, 0, -0.012, gauge);
      this.needles.push(needle);
      this.object.add(gauge);
    }
    // Shaft through both valves, and the handle on it: two arms and a padded grip across.
    rod(v3(-APART, PIVOT.y, PIVOT.z), v3(APART, PIVOT.y, PIVOT.z), 0.008, steel);
    for (const s of [-1, 1]) put(new THREE.BoxGeometry(0.03, 0.04, 0.04), block, s * APART, -0.05, PIVOT.z);
    this.lever.position.copy(PIVOT);
    for (const s of [-1, 1]) {
      rod(v3(s * 0.075, 0, 0), v3(s * 0.075, 0, -LEVER), 0.0065, red, this.lever);
      put(new THREE.CylinderGeometry(0.014, 0.014, 0.018, 14).rotateZ(Math.PI / 2), red, s * 0.075, 0, 0, this.lever);
    }
    rod(v3(-0.082, 0, -LEVER), v3(0.082, 0, -LEVER), 0.0075, red, this.lever);
    rod(v3(-0.064, 0, -LEVER), v3(0.064, 0, -LEVER), 0.0125, cloth(0xa81d18, 0.8), this.lever);
    this.object.add(this.lever);

    this.main.mesh.position.y = JETS + 0.012;
    this.light.position.y = 0.9;
    this.object.add(this.main.mesh, this.light);
    this.update(0, 0, true);
  }

  /** Middle of the grip, in the burner's space. */
  handle(out: THREE.Vector3): THREE.Vector3 {
    const a = this.lever.rotation.x;
    return out.set(PIVOT.x, PIVOT.y + Math.sin(a) * LEVER, PIVOT.z - Math.cos(a) * LEVER);
  }

  /** @param open main valves, 0..1; @param lit whether the pilot lights burn */
  update(dt: number, open: number, lit: boolean): void {
    this.clock = (this.clock + dt) % 600;
    this.lever.rotation.x = -(CLOSED + (OPEN - CLOSED) * open);
    // The valve is open well before the handle is all the way down.
    const flame = clamp((open - 0.25) / 0.6);
    this.main.update(this.clock, flame);
    this.pilots.forEach((p, i) => p.update(this.clock + i * 3.7, lit ? 0.9 : 0));
    this.light.intensity = flame * (15 + 2.5 * Math.sin(this.clock * 43) + 2 * Math.sin(this.clock * 29 + 1));
    this.needles.forEach((n, i) => { n.rotation.z = 2.1 - flame * (3.1 + 0.05 * Math.sin(this.clock * 50 + i)); });
    // The coils begin to glow where the flame licks them.
    this.coils.emissive.setRGB(0.5, 0.09, 0.01).multiplyScalar(0.6 * flame);
  }
}
