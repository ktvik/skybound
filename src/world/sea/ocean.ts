import * as THREE from 'three';
import { TAU } from '@/core/math';
import { ATMOSPHERE_GLSL, atmosphereUniforms } from '../shaders/atmosphere';
import { SURF_CLOCK_GLSL } from '../shaders/surf';
import { foamTexture, rippleTexture } from './textures';
import { Sectors } from './sectors';
import { SURF } from './waveModel';
import { WAVES_GLSL, seaUniforms } from './waves.glsl';

const EDGE = 95000;

/** The surface of the sea: a round mesh that follows the camera, dense below it and coarse at the horizon. */
export class Ocean {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly own = {
    tSky: { value: null as THREE.Texture | null }, tFoam: { value: foamTexture() }, tRipple: { value: rippleTexture() },
    uFirst: { value: 0.35 }, uRatio: { value: 1.05 }, uBreeze: { value: new THREE.Vector2(3, 0) }, uMurk: { value: 1 },
  };
  /** How quickly the water swallows light: 1 is clear, Norwegian harbours are two or three times as dark. */
  set murk(v: number) { this.own.uMurk.value = v; }

  constructor() {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { ...atmosphereUniforms, ...seaUniforms, ...this.own },
      vertexShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        ${SURF_CLOCK_GLSL}
        ${WAVES_GLSL}
        uniform float uFirst, uRatio;
        varying vec2 vP;
        varying vec3 vWorld;
        varying vec4 vSite;
        varying float vJac;
        varying vec4 vBend[6];
        void main() {
          // position: direction, and the number of the ring.
          float r = position.y < .5 ? 0. : min(uFirst * pow(uRatio, position.y - 1.), ${EDGE}.);
          vP = cameraPosition.xz + position.xz * r;
          vWorld = onSea(vP, r * (uRatio - 1.) + uFirst * .1, vJac, vSite);
          // The long waves turn towards land: phase, and its slope each way.
          vBend[0] = bendA; vBend[1] = bendB;
          vBend[2] = vBend[3] = vBend[4] = vBend[5] = vec4(0.);
          if (uBendOn.y > 0.) {
            vec4 a, b;
            bendAt(vP + vec2(BEND_STEP, 0.), a, b); vBend[2] = (a - bendA) / BEND_STEP; vBend[3] = (b - bendB) / BEND_STEP;
            bendAt(vP + vec2(0., BEND_STEP), a, b); vBend[4] = (a - bendA) / BEND_STEP; vBend[5] = (b - bendB) / BEND_STEP;
          }
          gl_Position = projectionMatrix * (viewMatrix * vec4(vWorld, 1.));
        }`,
      fragmentShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        ${SURF_CLOCK_GLSL}
        ${WAVES_GLSL}
        uniform sampler2D tSky, tFoam, tRipple;
        uniform vec2 uBreeze;
        uniform float uMurk;
        varying vec2 vP;
        varying vec3 vWorld;
        varying vec4 vSite;
        varying float vJac;
        varying vec4 vBend[6];
        float lace(vec2 p) { return texture2D(tFoam, p * .195 + .13).b * .6 + texture2D(tFoam, p * .63 - .07).b * .5; }
        void main() {
          vec3 V = cameraPosition - vWorld;
          float dist = length(V);
          V /= dist;
          vec2 p = vWorld.xz;
          // Size of a pixel on the water; waves smaller than that turn into roughness.
          float foot = min(max(length(dFdx(vP)), length(dFdy(vP))), dist * .05);
          vec4 site = seaSite(p);
          float depth = max(0., -site.x), limit = seaLimit(site, depth), jac = 0., lost = 0.;
          vec2 sl = vec2(0.);
          // Short waves come in patches, or their crossing trains would weave a grid.
          float patchy = .25 + 1.5 * texture2D(tFoam, p * .0091 - uTime * .0015).r;
          for (int i = 0; i < WAVES; i++) {
            vec4 A = uWaveA[i], B = uWaveB[i];
            float steep = B.x * waveWeight(i, site, depth, limit) * A.z, kk = steep * (A.z > .5 ? patchy : 1.);
            if (kk < .0006) continue;
            float keep = 1. - smoothstep(.3, 1.3, A.z * foot);
            lost += kk * kk * .5 * (1. - keep);
            if (keep <= 0.) continue;
            float th = A.z * dot(A.xy, vP) + B.y + bendOf(i, vBend[0], vBend[1]), c = cos(th);
            vec2 turn = vec2(bendOf(i, vBend[2], vBend[3]), bendOf(i, vBend[4], vBend[5])) / A.z;
            // Sharper crests are steeper on both sides.
            sl -= (A.xy + turn) * kk * sin(th) * (1. + 4. * peaking(i, depth * A.z, steep) * c) * keep; jac += A.w * kk * c * keep;
          }
          // The slope of a breaker near land.
          if (site.w < ${SURF}. && foot < 14.) {
            vec2 e = vec2(1., 0.);
            float here = shoreWave(p, site);
            sl += clamp(vec2(shoreWave(p + e.xy, seaSite(p + e.xy)), shoreWave(p + e.yx, seaSite(p + e.yx))) - here, -1.2, 1.2) * smoothstep(14., 5., foot);
          }
          // Ripples follow the local wind and show the gusts.
          float wind = length(uBreeze);
          vec2 wd = uBreeze / max(wind, .01), wp = vec2(-wd.y, wd.x);
          float gust = smoothstep(.3, .75, texture2D(tFoam, p * .0021 - uBreeze * uTime * .0013).r);
          float local = wind * mix(.35, 1., site.z) * mix(.55, 1.35, gust), rip = clamp(local * .017, .006, .21);
          vec2 q = vec2(dot(p, wp), dot(p, wd));
          vec2 r1 = texture2D(tRipple, q * .19 - vec2(0., uTime * .21)).xy - .5, r2 = texture2D(tRipple, mat2(.809, -.588, .588, .809) * q * .0637 + vec2(uTime * -.05, -uTime * .1)).xy - .5, r3 = texture2D(tRipple, mat2(.927, .375, -.375, .927) * q * .63 + vec2(uTime * .13, -uTime * .41)).xy - .5;
          vec2 rr = r1 * (1. - smoothstep(.2, 1.3, foot)) + r2 * 1.2 * (1. - smoothstep(.6, 4., foot)) + r3 * .8 * (1. - smoothstep(.05, .4, foot));
          // Cat's-paws: the ripples come and go, which also hides that they repeat.
          rr *= .55 + .9 * texture2D(tFoam, p * .0137 + uTime * .002).r;
          sl += (wp * rr.x + wd * rr.y) * rip * 3.6;
          vec3 N = normalize(vec3(-sl.x, 1., -sl.y));
          if (dot(N, V) < .02) N = normalize(N + V * (.03 - dot(N, V)));
          float NoV = max(dot(N, V), .02);
          float rough = sqrt(clamp(.0016 + lost * 1.1 + rip * rip * .55 * smoothstep(.1, 1.2, foot), .0009, .09));
          // Mean Fresnel of a rough sea: ripples too small to see soften the edge between sky and water.
          float sigma = sqrt(lost + rip * rip * .8);
          float F = .02 + .98 * pow(1. - NoV, 5. * exp(-2.69 * sigma)) / (1. + 22.7 * pow(sigma, 1.5));

          // The sky in the water. A ray that points down hits another wave, which is darker.
          vec3 R = reflect(-V, N);
          float down = R.y;
          R.y = .5 * (R.y + sqrt(R.y * R.y + .012));
          R = normalize(R);
          float el = asin(clamp(R.y, 0., 1.)) / 1.5707963;
          vec3 sky = mix(skyGlow(R), textureLod(tSky, vec2(atan(R.x, -R.z) / 6.2831853 + .5, clamp(el, .02, .99)), 2. + rough * 10.).rgb, smoothstep(0., .12, el));
          // Under a closed layer the water mirrors grey cloud.
          sky = mix(sky, uHorizon * .85, smoothstep(.8, 1.35, uCloudAt.w) * smoothstep(uCloudLayer.x + 200., uCloudLayer.x, cameraPosition.y));
          sky *= mix(.42, 1., smoothstep(-.32, .06, down));

          // Light that comes back out of the water: the bed where it is shallow, green to blue where it is deep.
          float shade = cloudShadow(vWorld), key = max(uSunDir.y, 0.), coast = smoothstep(60., 8., depth);
          vec3 sun = uSunColor * shade, light = uSkyLight * .95 + sun * key * .33;
          vec3 body = mix(vec3(.0042, .021, .034), vec3(.0065, .030, .026), coast) * light * 1.9;
          float lift = clamp(vWorld.y * .32 + .3, 0., 1.);
          body += vec3(.012, .10, .075) * pow(max(dot(-V, normalize(uSunDir * vec3(1., .1, 1.) + N * .25)), 0.), 3.) * lift * smoothstep(.02, .25, length(sl)) * sun * .3;
          float vert = max(vWorld.y - site.x, 0.), shallow = exp(-vert * .06);
          if (shallow > .02) {
            vec3 into = refract(-V, N, .75);
            vec2 bed = p + into.xz / max(-into.y, .3) * vert, cq = bed + uSunDir.xz * vert * .7;
            float caustic = texture2D(tFoam, cq * .16 + uTime * .013).b * texture2D(tFoam, cq * .21 - uTime * .017).b;
            float weed = smoothstep(.42, .6, texture2D(tFoam, bed * .011).r + .25 * texture2D(tShore, (p - uChart) / ${6144 * 2}. + .5).a);
            vec3 ground = mix(vec3(.42, .38, .29), vec3(.055, .06, .035), weed) * (.8 + .4 * texture2D(tFoam, bed * .09).r) * (uSkyLight * .5 + sun * key * .5);
            ground *= 1. + (caustic * 3.4 - .45) * smoothstep(.05, .6, vert) * exp(-vert * .35) * key * smoothstep(1.5, .3, foot);
            vec3 through = exp(-vec3(.44, .11, .105) * uMurk * vert * (1. / max(-into.y, .4) + .6));
            body = ground * through + body * (1. - through);
          }

          // White caps, breakers, the edge of the beach.
          vec2 fp = p - wd * uTime * .12;
          float lc = mix(lace(fp), .5, smoothstep(.35, 2., foot) * .7);
          float cap = smoothstep(mix(.5, .16, smoothstep(5., 17., local)), mix(1., .62, smoothstep(5., 17., local)), max(jac, vJac * .9) + (texture2D(tFoam, p * .019).r - .5) * .45) * smoothstep(5., 9., local);
          float streak = smoothstep(11., 20., local) * smoothstep(.55, .8, texture2D(tFoam, vec2(q.x * .11, q.y * .012)).r) * .45;
          float size = breakerHeight(site), surf = 0.;
          if (site.w < ${SURF}.) {
            // Closest in the foam tumbles ahead of the crest, and is the first to reach the land.
            float turns = shorePhaseAt(p, site.w) / 6.2831853 - .25, ph = fract(turns), lead = mix(.76, .93, smoothstep(0., 7., site.w)), decay = exp(-ph * 3.2) + smoothstep(lead, mix(lead, 1., .7), ph);
            // A wave breaks here and there, not all along the shore.
            float piece = .35 + .65 * surfPiece(p, floor(turns + 1. - lead));
            // The outer edge is ragged, or a crest that has just begun to break would be drawn as a line.
            float reach = site.w + (texture2D(tFoam, p * .037).r - .5) * (5. + size * 10.), zone = min(8. + size * 20., 85.);
            surf = decay * smoothstep(.06, .65, size) * (1. - smoothstep(zone * .4, zone, reach)) * 1.15 * piece;
            surf += smoothstep(.35 + size * .5, 0., vert) * smoothstep(.02, .3, size) * .75 * (.55 + .45 * decay);
            surf *= smoothstep(9000., 2500., dist);
          }
          float amount = clamp(max(cap, surf) + streak * .6 + smoothstep(.16, 0., vert) * .35 * smoothstep(0., .12, size + local * .01), 0., 1.3);
          float foam = smoothstep(1.02 - amount, 1.32 - amount * .75, lc + .17) * smoothstep(0., .12, amount);

          // The path of sun or moon.
          vec3 H = normalize(uSunDir + V);
          float NoH = max(dot(N, H), 0.), a2 = max(rough * rough, .00035), dd = NoH * NoH * (a2 - 1.) + 1.;
          float glint = min(a2 / (3.14159 * dd * dd), 900.) * (.02 + .98 * pow(1. - max(dot(V, H), 0.), 5.)) * .25 / max(NoV, .12) * max(dot(N, uSunDir), 0.) * smoothstep(-.01, .04, uSunDir.y);
          vec3 col = mix(filmic(body), sky, F) + filmic(sun * min(glint, 40.));
          col = mix(col, filmic(vec3(.8, .84, .86) * (uSkyLight * .8 + sun * (.1 + .24 * max(dot(N, uSunDir), 0.)))), clamp(foam, 0., 1.) * .94);
          gl_FragColor = vec4(aerial(min(col, vec3(1.)), vWorld), 1.);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    // After the land, which hides most of it, and after the lids of boats.
    this.mesh.renderOrder = 2;
    this.sectors = new Sectors(this.mesh, this.radius);
    this.setDetail(128);
  }

  /** How far out a ring is, m. */
  private readonly radius = (ring: number): number => (ring < 1 ? 0 : Math.min(this.own.uFirst.value * this.own.uRatio.value ** (ring - 1), EDGE));
  private readonly sectors: Sectors;
  private spokes = 0;

  /** @param spokes corners in each ring. */
  setDetail(spokes: number): void {
    if (this.spokes === spokes) return;
    this.spokes = spokes;
    const ratio = 1 + TAU / spokes, rings = Math.ceil(Math.log(EDGE / 0.35) / Math.log(ratio)) + 2, w = spokes + 1, pos = new Float32Array((rings + 1) * w * 3);
    for (let j = 0; j <= rings; j++) for (let i = 0; i <= spokes; i++) { const a = (i / spokes) * TAU; pos.set([Math.sin(a), j, Math.cos(a)], (j * w + i) * 3); }
    this.own.uRatio.value = ratio;
    this.own.uFirst.value = 0.35;
    this.sectors.cut(new THREE.BufferAttribute(pos, 3), spokes, rings);
  }

  /** Leaves out what this camera does not see; for every picture anew, just before it is drawn. */
  cull(camera: THREE.Camera): void { if (this.whole) this.sectors.all(); else this.sectors.cull(camera); }
  /** Set to draw all of it, to compare. */
  whole = false;

  update(camera: THREE.Vector3, sky: THREE.Texture, wind: THREE.Vector3): void {
    // From high up nothing on the water is closer than the height, so the rings can start further out.
    this.own.uFirst.value = Math.max(0.35, camera.y * 0.02);
    this.own.tSky.value = sky;
    this.own.uBreeze.value.set(wind.x, wind.z);
  }
}
