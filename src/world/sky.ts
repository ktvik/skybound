import * as THREE from 'three';
import { screenTriangle } from '@/core/three';
import { DEG, clamp, lerp, smoothstep } from '@/core/math';
import type { Forecast } from '@/weather/forecast';
import milkyWay from '@/assets/sky/milkyway.jpg?url';
import moonFace from '@/assets/sky/moon.jpg?url';
import moonHeight from '@/assets/sky/moonheight.jpg?url';
import { loadTexture } from '@/core/assets';
import { LATITUDE, starTime, type Place } from '@/weather/almanac';
import { Stars } from './stars';
import { ATMOSPHERE_GLSL, atmosphereUniforms } from './shaders/atmosphere';

/** Layer for things that belong to the far depth range only. */
export const FAR_ONLY = 1;

/** Air of the Earth: scattering and absorption at sea level per metre, and how fast each part thins out. */
const RAYLEIGH = [5.802e-6, 13.558e-6, 33.1e-6], OZONE = [0.65e-6, 1.881e-6, 0.085e-6], MIE = 3.6e-6;
const GROUND = 6360e3, TOP = 6430e3, H_AIR = 8000, H_DUST = 1200, EYE = 300;
/** Exposure that suits a high sun, and size of the baked panorama. */
const EXPOSURE = 21, WIDTH = 256, HEIGHT = 128;

/** The moon is drawn this much larger than life, as it looks to the eye rather than to a wide lens. */
const MOON_SCALE = 1.5;
/** Faintest star that can be seen, magnitudes, against the height of the sun in degrees. */
const LIMITS = [[2, -4], [-3, -1.5], [-6, 1.6], [-9, 3.8], [-12, 5.6], [-15, 7], [-18, 7.9]] as const;

type V = readonly [number, number, number];
/** Distance to a sphere around the Earth's centre from height radius `r`, looking up with cosine `mu`. */
const exit = (r: number, mu: number, sphere: number): number => { const d = r * r * (mu * mu - 1) + sphere * sphere; return d < 0 ? -1 : -r * mu + Math.sqrt(d); };

/** Optical depth from a point to space: [air, dust, ozone]. Null behind the Earth. */
function depth(r: number, mu: number): V | null {
  if (mu < 0 && r * r * (mu * mu - 1) + GROUND * GROUND > 0) return null;
  const far = exit(r, mu, TOP), N = 10;
  let a = 0, d = 0, o = 0;
  for (let i = 0; i < N; i++) {
    const t = far * ((i + 0.5) / N) ** 2, w = far * (((i + 1) / N) ** 2 - (i / N) ** 2), h = Math.sqrt(r * r + t * t + 2 * r * t * mu) - GROUND;
    a += Math.exp(-h / H_AIR) * w; d += Math.exp(-h / H_DUST) * w; o += Math.max(0, 1 - Math.abs(h - 25000) / 15000) * w;
  }
  return [a, d, o];
}
const through = (x: V, dust: number, k: number): number => Math.exp(-(x[0] * RAYLEIGH[k]! + x[1] * MIE * 1.11 * dust + x[2] * OZONE[k]!));

/** Light of the sky in direction `v`, from a sun of strength one. The panorama shader does the same sums. */
function skyLight(v: THREE.Vector3, sun: THREE.Vector3, dust: number): number[] {
  const r0 = GROUND + EYE, far = exit(r0, v.y, TOP), N = 16, c = v.dot(sun), out = [0, 0, 0];
  const ray = (3 / (16 * Math.PI)) * (1 + c * c), g = 0.78, mie = ((3 / (8 * Math.PI)) * (1 - g * g) * (1 + c * c)) / ((2 + g * g) * (1 + g * g - 2 * g * c) ** 1.5);
  let a = 0, d = 0, o = 0;
  for (let i = 0; i < N; i++) {
    const t = far * ((i + 0.5) / N) ** 2, w = far * (((i + 1) / N) ** 2 - (i / N) ** 2);
    const px = v.x * t, py = r0 + v.y * t, pz = v.z * t, r = Math.hypot(px, py, pz), h = r - GROUND;
    const ea = Math.exp(-h / H_AIR), ed = Math.exp(-h / H_DUST), eo = Math.max(0, 1 - Math.abs(h - 25000) / 15000);
    a += ea * w; d += ed * w; o += eo * w;
    const lit = depth(r, (px * sun.x + py * sun.y + pz * sun.z) / r);
    for (let k = 0; k < 3; k++) {
      const see = through([a, d, o], dust, k), scatter = ea * RAYLEIGH[k]!, haze = ed * MIE * dust;
      if (lit) out[k]! += see * w * through(lit, dust, k) * (scatter * (ray + 0.035) + haze * (mie + 0.03));
    }
  }
  return out;
}

const BAKE = /* glsl */ `
  uniform vec3 uSunAt, uNightSky;
  uniform float uDust, uExposure, uGrey;
  varying vec2 vUv;
  const vec3 RAYLEIGH = vec3(${RAYLEIGH.map((v) => v.toExponential()).join()}), OZONE = vec3(${OZONE.map((v) => v.toExponential()).join()});
  const float MIE = ${MIE.toExponential()}, GROUND = ${GROUND}., TOP = ${TOP}.;
  float leave(float r, float mu) { return -r * mu + sqrt(max(r * r * (mu * mu - 1.) + TOP * TOP, 0.)); }
  vec3 air(float h) { return vec3(exp(-h / ${H_AIR}.), exp(-h / ${H_DUST}.), max(0., 1. - abs(h - 25000.) / 15000.)); }
  vec3 pass(vec3 d) { return exp(-(d.x * RAYLEIGH + d.y * MIE * 1.11 * uDust + d.z * OZONE)); }
  void main() {
    float az = (vUv.x - .5) * 6.2831853, el = vUv.y * 1.5707963;
    vec3 v = vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el)), sum = vec3(0.), od = vec3(0.);
    float r0 = GROUND + ${EYE}., far = leave(r0, v.y), c = dot(v, uSunAt), g = .78;
    float ray = .0596831 * (1. + c * c), mie = .1193662 * (1. - g * g) * (1. + c * c) / ((2. + g * g) * pow(1. + g * g - 2. * g * c, 1.5));
    for (int i = 0; i < 24; i++) {
      float a = float(i) / 24., b = (float(i) + 1.) / 24., m = (a + b) * .5, t = far * m * m, w = far * (b * b - a * a);
      vec3 p = vec3(0., r0, 0.) + v * t;
      float r = length(p), mu = dot(p, uSunAt) / r;
      vec3 e = air(r - GROUND);
      od += e * w;
      // Soft edge of the Earth's shadow: the sun is a disc and air bends its light.
      float rim = -sqrt(max(1. - (GROUND / r) * (GROUND / r), 0.)), day = smoothstep(rim - .012, rim + .012, mu);
      if (day <= 0.) continue;
      float s = leave(r, mu);
      vec3 to = vec3(0.);
      for (int j = 0; j < 8; j++) {
        float a2 = float(j) / 8., b2 = (float(j) + 1.) / 8., m2 = (a2 + b2) * .5;
        to += air(max(length(p + uSunAt * s * m2 * m2) - GROUND, 0.)) * s * (b2 * b2 - a2 * a2);
      }
      sum += pass(od) * w * day * pass(to) * (e.x * RAYLEIGH * (ray + .035) + e.y * MIE * uDust * (mie + .03));
    }
    vec3 col = 1. - exp(-sum * uExposure) + uNightSky * (1. - .45 * v.y);
    // Thin high cloud washes the blue out.
    gl_FragColor = vec4(mix(col, vec3(dot(col, vec3(.3, .5, .2)) * 1.08), uGrey * .55), 1.);
  }`;

/** Sky computed from where the sun and moon stand; it also sets the colour of every light in the world. */
export class Sky {
  readonly mesh: THREE.Mesh;
  /** Towards the sun, or the moon at night: whatever casts the shadows. */
  readonly sun = new THREE.Vector3(0, 1, 0);
  /** Colours under an open sky; clouds dim the shared uniforms from here. */
  readonly clear = { sun: new THREE.Color(), horizon: new THREE.Color(), glow: new THREE.Color(), light: new THREE.Color(), ground: new THREE.Color() };
  readonly stars = new Stars();
  private readonly turn = new THREE.Matrix3();
  /** 0 at night .. 1 in full daylight. */
  day = 1;
  /** Counts up when reflections should be renewed. */
  version = 0;
  private readonly material: THREE.ShaderMaterial;
  private readonly baker: THREE.ShaderMaterial;
  private readonly panorama = new THREE.WebGLRenderTarget(WIDTH, HEIGHT, { type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, depthBuffer: false });
  private readonly quad = new THREE.Scene();
  private readonly disc = new THREE.Vector4();
  private stale = true;
  private last = { height: 9, bearing: 9, sight: 0, high: 0 };
  private env = { height: 9, bearing: 9, high: 0 };
  /** Which way the world lies: added to compass directions. */
  private north = 0;

  constructor() {
    const v3 = (): { value: THREE.Vector3 } => ({ value: new THREE.Vector3(0, 1, 0) }), n = (value: number): { value: number } => ({ value });
    this.baker = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false, fragmentShader: BAKE,
      uniforms: { uSunAt: v3(), uNightSky: v3(), uDust: n(1), uExposure: n(EXPOSURE), uGrey: n(0) },
      vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
    });
    this.quad.add(screenTriangle(this.baker));
    this.material = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false,
      uniforms: { ...atmosphereUniforms, tSky: { value: this.panorama.texture }, uSunAt: v3(), uMoonAt: v3(), uDisc: { value: new THREE.Color() }, uNight: n(0), uHigh: n(0), tMilky: { value: null }, tMoon: { value: null }, tMoonHeight: { value: null }, uMoonUp: v3(), uMoonTint: { value: new THREE.Color() }, uMoonTurn: v3(), uTurn: { value: this.turn }, uDark: n(0) },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
          gl_Position = p.xyww;
        }`,
      fragmentShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        uniform sampler2D tSky, tMilky, tMoon, tMoonHeight;
        uniform vec3 uMoonUp, uMoonTint, uMoonTurn; // celestial north; colour through the air; libration east and north, radius
        uniform mat3 uTurn;
        uniform float uDark;
        uniform vec3 uSunAt, uMoonAt, uDisc;
        uniform float uNight, uHigh;
        varying vec3 vDir;
        float fbm(vec2 p) { return vnoise(p) * .5 + vnoise(p * 2.1 + 7.) * .27 + vnoise(p * 4.3 + 3.) * .15 + vnoise(p * 9.1) * .08; }
        void main() {
          vec3 v = normalize(vDir);
          float el = asin(clamp(v.y, -1., 1.)) / 1.5707963;
          vec2 uv = vec2(fract(atan(v.x, -v.z) / 6.2831853 + .5), clamp(el, .004, .996));
          // Explicit LOD: the wrap-around seam would otherwise pick the smallest mip.
          vec3 col = textureLod(tSky, uv, 0.).rgb;
          float up = smoothstep(-.02, .01, el);
          vec3 glow = vec3(0.);
          if (uDark > .01 && v.y > 0.) {
            // The Milky Way lies where it does in the real sky. The turn is a rotation, so its transpose undoes it.
            vec3 e = v * uTurn;
            // The photograph is laid out along the galaxy: longitude grows to the left from its centre.
            vec3 g = vec3(dot(e, vec3(-.0548756, -.8734371, -.4838350)), dot(e, vec3(.4941094, -.4448296, .7469822)), dot(e, vec3(-.8676661, -.1980764, .4559838)));
            vec2 at = vec2(fract(.5 - atan(g.y, g.x) / 6.2831853), asin(clamp(g.z, -1., 1.)) / 3.1415927 + .5);
            glow = textureLod(tMilky, at, 0.).rgb * 1.5 * uDark * exp(-.12 / (v.y + .05));
          }
          float near = dot(v, uMoonAt), m = acos(clamp(near, -1., 1.)) / uMoonTurn.z, disc = 0.;
          // Light spread by the air around it.
          float full = .5 - .5 * dot(uSunAt, uMoonAt);
          near = max(near, 0.);
          col += uMoonTint * uNight * full * (.06 * pow(near, 1400.) + .022 * pow(near, 90.)) * up;
          if (m < 1.02) {
            disc = smoothstep(1., 1. - max(fwidth(m), .002) * 1.5, m) * up;
            vec3 top = normalize(uMoonUp - uMoonAt * dot(uMoonUp, uMoonAt)), right = cross(uMoonAt, top);
            vec2 p = vec2(dot(v, right), dot(v, top)) / uMoonTurn.z;
            float cb = cos(uMoonTurn.y), sb = sin(uMoonTurn.y), front = sqrt(max(1. - dot(p, p), 0.));
            // Into the moon's own frame, nodded by its libration in latitude.
            vec3 n = vec3(p.x, p.y * cb + front * sb, front * cb - p.y * sb);
            vec3 sun = vec3(dot(uSunAt, right), dot(uSunAt, top), -dot(uSunAt, uMoonAt));
            sun = vec3(sun.x, sun.y * cb + sun.z * sb, sun.z * cb - sun.y * sb);
            float lon = atan(n.x, n.z), lat = asin(clamp(n.y, -1., 1.)), cl = max(cos(lat), .15);
            vec2 at = vec2((lon + uMoonTurn.x) / 3.4906585 + .5, lat / 3.1415927 + .5), px = vec2(1. / 568., 1. / 511.);
            // Relief shows where the light comes in low.
            float dx = textureLod(tMoonHeight, at + vec2(px.x, 0.), 0.).r - textureLod(tMoonHeight, at - vec2(px.x, 0.), 0.).r;
            float dy = textureLod(tMoonHeight, at + vec2(0., px.y), 0.).r - textureLod(tMoonHeight, at - vec2(0., px.y), 0.).r;
            vec3 east = vec3(cos(lon), 0., -sin(lon)), north = vec3(-sin(lat) * sin(lon), cos(lat), -sin(lat) * cos(lon));
            float lit = dot(normalize(n - (east * dx / cl + north * dy) * 2.6), sun), flat_ = dot(n, sun);
            lit = max(lit, 0.) * smoothstep(-.03, .05, flat_);
            // Dust throws light back the way it came, so a full moon is as bright at the rim as in the middle.
            float shade = 2. * lit / (lit + front + .02);
            // The dark side has a little light from the Earth, most when the moon is thin.
            vec3 face = texture2D(tMoon, at).rgb * (shade * 1.25 + .022 * (1. - full) * uNight);
            col += uMoonTint * face * mix(.42, 1., uNight) * disc;
          }
          col += glow * (1. - disc);
          float s = max(dot(v, uSunAt), 0.);
          col += uDisc * (smoothstep(.99998, .999991, s) * 3. + pow(s, 1800.) * .6 + pow(s, 90.) * .1) * up;
          if (uHigh > .01 && v.y > .015) {
            // Ice cloud some nine kilometres up, combed out by the wind.
            vec2 p = v.xz / (v.y + .06) * 1.7 + uCloudDrift.xy * .00004;
            vec2 comb = vec2(dot(p, vec2(.8, .6)) * .45, dot(p, vec2(-.6, .8)) * 1.9);
            float veil = smoothstep(.72 - .5 * uHigh, 1.05 - .3 * uHigh, fbm(comb + fbm(p * .7) * 1.3) + .12);
            col = mix(col, max(col, uHorizon * .85 + uDisc * (.14 + .5 * pow(s, 8.))), veil * .75 * smoothstep(.015, .2, v.y));
          }
          // Melt into the same haze the land dissolves into.
          col = mix(skyGlow(v), col, smoothstep(-.01, .06, el));
          gl_FragColor = vec4(col, 1.);
          #include <colorspace_fragment>
        }`,
    });
    void loadTexture(milkyWay).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true; this.material.uniforms.tMilky!.value = t; });
    void loadTexture(moonFace).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; this.material.uniforms.tMoon!.value = t; });
    void loadTexture(moonHeight).then((t) => { t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; this.material.uniforms.tMoonHeight!.value = t; });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), this.material);
    this.mesh.frustumCulled = false;
    this.stars.mesh.layers.set(FAR_ONLY);
    this.mesh.renderOrder = -10;
    this.mesh.layers.set(FAR_ONLY);
  }

  get texture(): THREE.Texture { return this.panorama.texture; }

  /** @param noon where the midday sun stands: 0 is straight ahead (-Z), positive to the right. */
  orient(noon: number): void { this.north = noon - Math.PI; this.last.height = 9; this.env.height = 9; }

  private toward(p: Place, out: THREE.Vector3): THREE.Vector3 {
    const a = p.bearing + this.north;
    return out.set(Math.sin(a) * Math.cos(p.height), Math.sin(p.height), -Math.cos(a) * Math.cos(p.height));
  }

  /** Turn the stars to where they stand over western Norway at this hour. */
  private turnStars(lst: number): void {
    const n = this.north, south = [Math.sin(Math.PI + n), -Math.cos(Math.PI + n)], west = [Math.sin(1.5 * Math.PI + n), -Math.cos(1.5 * Math.PI + n)];
    const sl = Math.sin(lst), cl = Math.cos(lst), sf = Math.sin(LATITUDE), cf = Math.cos(LATITUDE);
    // Columns of the turn: towards the meridian, west, and the celestial pole.
    const column = (x: number, y: number, z: number): number[] => {
      const m = cl * x + sl * y, w = sl * x - cl * y, s = sf * m - cf * z;
      return [south[0]! * s + west[0]! * w, sf * z + cf * m, south[1]! * s + west[1]! * w];
    };
    const [a, b, c] = [column(1, 0, 0), column(0, 1, 0), column(0, 0, 1)];
    this.turn.set(a![0]!, b![0]!, c![0]!, a![1]!, b![1]!, c![1]!, a![2]!, b![2]!, c![2]!);
  }

  /** What wanders over the sky moves a little every frame; the light it gives is worked out less often. */
  private wheel(f: Forecast): void {
    const { sun, moon, air } = f, u = this.material.uniforms, s = sun.height / DEG;
    this.toward(sun, u.uSunAt!.value);
    const m = this.toward(moon, u.uMoonAt!.value);
    this.turnStars(starTime(f.day, f.hour));
    // North of the moon is nearly north of the ecliptic, so its face tips over as it crosses the sky.
    u.uMoonUp!.value.set(0, -0.39777, 0.91748).applyMatrix3(this.turn);
    u.uMoonTurn!.value.set(moon.east, moon.north, moon.radius * MOON_SCALE);
    let i = 0;
    while (i < LIMITS.length - 2 && s < LIMITS[i + 1]![0]) i++;
    const [a, b] = [LIMITS[i]!, LIMITS[i + 1]!], dusk = lerp(a[1], b[1], clamp((s - a[0]) / (b[0] - a[0])));
    // Moonlight, haze and thin cloud drown the faint ones.
    const limit = dusk - 2.7 * moon.lit ** 1.5 * smoothstep(-0.02, 0.35, moon.height) - 2.6 * air.high - 0.5 * Math.max(0, 34 / air.sight - 1);
    u.uDark!.value = smoothstep(5, 7.6, limit);
    this.stars.update(this.turn, limit, this.disc.set(m.x, m.y, m.z, Math.cos(moon.radius * MOON_SCALE)));
  }

  /** Follow the hour and the state of the air. Cheap unless something has visibly changed. */
  follow(f: Forecast): void {
    const { last } = this, { sun, moon, air } = f;
    this.wheel(f);
    if (Math.abs(sun.height - last.height) < 0.004 && Math.abs(Math.sin((sun.bearing - last.bearing) / 2)) < 0.004 && Math.abs(air.sight - last.sight) < 0.5 && Math.abs(air.high - last.high) < 0.03) return;
    this.last = { height: sun.height, bearing: sun.bearing, sight: air.sight, high: air.high };
    this.stale = true;
    const at = this.toward(sun, new THREE.Vector3()), moonAt = this.toward(moon, new THREE.Vector3()), dust = clamp(34 / air.sight, 0.8, 3);
    const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(at.x, 0, at.z).normalize();
    const tilt = (dir: THREE.Vector3, el: number): THREE.Vector3 => dir.clone().multiplyScalar(Math.cos(el)).setY(Math.sin(el));
    const zenith = skyLight(up, at, dust), ahead = skyLight(tilt(side, 0.07), at, dust), away = skyLight(tilt(side.clone().negate(), 0.07), at, dust), across = skyLight(tilt(new THREE.Vector3(-side.z, 0, side.x), 0.07), at, dust);
    // The eye opens up as the light goes, but not all the way: evenings stay evenings.
    const mean = (zenith[1]! + across[1]! + away[1]! + ahead[1]!) / 4, open = clamp((0.016 / Math.max(mean, 1e-9)) ** 0.74, 1, 900), exposure = EXPOSURE * open;
    const night = smoothstep(-0.07, -0.24, sun.height), moonlight = smoothstep(0, 0.35, moon.height) * moon.lit * night;
    const dark = new THREE.Vector3(0.0036, 0.0062, 0.0145).multiplyScalar(smoothstep(-0.03, -0.2, sun.height) * (1 + 1.6 * moonlight));
    const show = (c: number[], out: THREE.Color): THREE.Color => {
      out.setRGB(1 - Math.exp(-c[0]! * exposure) + dark.x, 1 - Math.exp(-c[1]! * exposure) + dark.y, 1 - Math.exp(-c[2]! * exposure) + dark.z);
      const grey = (out.r * 0.3 + out.g * 0.5 + out.b * 0.2) * 1.08, k = air.high * 0.55;
      return out.setRGB(lerp(out.r, grey, k), lerp(out.g, grey, k), lerp(out.b, grey, k));
    };
    const { clear } = this, z = show(zenith, new THREE.Color()), b = show(across, new THREE.Color());
    show(away, clear.horizon).lerp(b, 0.5);
    show(ahead, clear.glow);
    clear.light.copy(z).multiplyScalar(0.62).add(b.clone().multiplyScalar(0.38)).multiplyScalar(1.12);
    // A dim floor, so dusk and a moonless night can still be flown.
    const floor = smoothstep(-0.02, -0.16, sun.height);
    clear.light.r += 0.05 * floor; clear.light.g += 0.062 * floor; clear.light.b += 0.092 * floor;

    // Sunlight after its way through the air; at night the moon takes over.
    const way = depth(GROUND + EYE, Math.max(at.y, 0.002)), low = smoothstep(-0.015, 0.03, sun.height), u = atmosphereUniforms;
    const beam = [0, 1, 2].map((k) => through(way!, dust, k) * low);
    const strength = 2.75 * open ** 0.28 * (1 - 0.35 * air.high);
    u.uSunColor.value.setRGB(beam[0]!, beam[1]!, beam[2]!).multiplyScalar(strength);
    this.sun.copy(at);
    if (low <= 0 && moonlight > 0.002) {
      this.sun.copy(moonAt);
      u.uSunColor.value.setRGB(0.6, 0.72, 1).multiplyScalar(0.34 * moonlight);
    }
    clear.sun.copy(u.uSunColor.value);
    if (this.sun.y < 0.04) { this.sun.y = 0.04; this.sun.normalize(); }
    u.uSunDir.value.copy(this.sun);
    this.day = clamp((clear.light.r + clear.light.g + clear.light.b) / 1.3);
    clear.ground.setRGB(0.2, 0.18, 0.13).multiplyScalar(0.85 * this.day + 0.012);
    u.uHaze.value = 1 / (air.sight * 1000);

    const bake = this.baker.uniforms, dome = this.material.uniforms;
    bake.uSunAt!.value.copy(at); bake.uNightSky!.value.copy(dark);
    bake.uDust!.value = dust; bake.uExposure!.value = exposure; bake.uGrey!.value = air.high;
    const rise = depth(GROUND + EYE, Math.max(moonAt.y, 0.004))!;
    dome.uMoonTint!.value.setRGB(through(rise, dust, 0), through(rise, dust, 1), through(rise, dust, 2)).multiplyScalar(1.12);
    dome.uDisc!.value.setRGB(beam[0]!, beam[1]!, beam[2]!).multiplyScalar(1.1 * open ** 0.15);
    dome.uNight!.value = night; dome.uHigh!.value = air.high;
    const e = this.env;
    if (Math.abs(sun.height - e.height) > 0.03 || Math.abs(Math.sin((sun.bearing - e.bearing) / 2)) > 0.04 || Math.abs(air.high - e.high) > 0.2) {
      this.env = { height: sun.height, bearing: sun.bearing, high: air.high };
      this.version++;
    }
  }

  /** Paint the panorama if the light has changed. */
  bake(gl: THREE.WebGLRenderer): void {
    if (!this.stale) return;
    this.stale = false;
    const before = gl.getRenderTarget();
    gl.setRenderTarget(this.panorama);
    gl.render(this.quad, new THREE.Camera());
    gl.setRenderTarget(before);
  }
}
