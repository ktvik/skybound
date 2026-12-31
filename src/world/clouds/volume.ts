import * as THREE from 'three';
import { screenTriangle } from '@/core/three';
import { ATMOSPHERE_GLSL, atmosphereUniforms } from '../shaders/atmosphere';

/** Distance written where there is nothing but sky; half floats end just above. */
const SKY = 65000;

const VERTEX = /* glsl */ `
  uniform mat4 uUnproject, uToWorld;
  uniform vec2 uShift; // of the rays, share of the picture
  varying vec2 vUv;
  varying vec3 vRay, vDir;
  void main() {
    vUv = position.xy * .5 + .5 + uShift;
    vec4 far = uUnproject * vec4(position.xy + uShift * 2., 1., 1.);
    vRay = far.xyz / far.w;
    vRay /= -vRay.z;
    vDir = mat3(uToWorld) * vRay;
    gl_Position = vec4(position.xy, 0., 1.);
  }`;

/**
 * Density of the droplets. The map gives each column its height; 3D noise eats into the sides and top
 * in two sizes, and close to the eye a third, so there are wisps to fly past. Clouds thicken upwards.
 */
export const DENSITY = /* glsl */ `
  uniform highp sampler3D tNoise;
  /** x: density 0..1, y: height of the column's top above the base. */
  vec2 density(vec3 p, float t, float lod) {
    float below = p.y - uCloudLayer.x;
    vec2 at = p.xz;
    // A map of heights only has upright walls. Pushing the lookup about makes heads that bulge and overhang.
    if (uCloudLayer.y > 1500. && below > 0.) {
      vec3 r = vec3(p.x, p.y * 1.2 - uTime * 2., p.z);
      vec2 big = textureLod(tNoise, r / 5200. + .13, 0.).rg - .5, mid = textureLod(tNoise, r / 1900. + .57, 0.).gr - .5;
      at += (big * 1500. + mid * 900.) * smoothstep(0., 900., below);
    }
    vec2 heaped = heapsAt(at);
    // Between the rim of an anvil and nothing the map passes through every height below.
    if (heaped.y > 40. && heaped.x < uCloudLayer.y * .6) heaped = vec2(0.);
    float flat_ = layerTop(p.xz), top = max(heaped.x, flat_);
    if (top < 12. || below < -26. || below > top) return vec2(0., top);
    bool heap = heaped.x > flat_;
    // Clear air between the ground weather and an anvil, unless the layer fills it.
    float floor_ = heap && below > flat_ ? heaped.y : 0.;
    if (below < floor_ - 40.) return vec2(0., top);
    vec3 q = vec3(p.x - uCloudDrift.x, p.y - uTime * .5, p.z - uCloudDrift.y);
    float n = textureLod(tNoise, q / 760., lod).r, w = textureLod(tNoise, q / 210. + .37, lod + 1.5).g;
    // Heaps boil: harder edges and deeper folds than a deck.
    if (heap) w = mix(w, textureLod(tNoise, q / 420. + .71, lod).g, .5);
    float soft = clamp(top * .45, 30., 210.), giant = smoothstep(1100., 2400., heaped.x);
    float s = min((below - floor_ + 26.) / (floor_ > 0. ? 160. : 34.), (top - below) / soft);
    s -= heap ? (1. - n) * .5 + (1. - w) * .85 * smoothstep(0., 90., below) : (1. - n) * .72 + (1. - w) * .3;
    // Towers bulge in heads hundreds of metres across, each covered in smaller ones.
    if (giant > 0. && floor_ < 1.) {
      float mid = textureLod(tNoise, q / 1150. + .57, 0.).g;
      s = mix(s, (top - below) / 520. - (1. - mid) * 1.3 - (1. - w) * .5, giant * smoothstep(120., 700., below));
    }
    float d = clamp(s * (heap ? 3.6 : 2.1), 0., 1.);
    if (d > 0. && t < 160.) {
      float f = textureLod(tNoise, q / 46. + .11, 0.).g;
      d *= mix(1., .45 + 1.1 * f, smoothstep(160., 30., t));
    }
    return vec2(d * mix(.5, 1., clamp(below / top, 0., 1.)) * (.7 + .5 * n), top);
  }`;

const MARCH = /* glsl */ `
  ${ATMOSPHERE_GLSL}
  ${DENSITY}
  uniform sampler2D tFar;
  uniform float uTurnOf; // changes from picture to picture, so samples fall in new places
  varying vec2 vUv;
  varying vec3 vRay, vDir;
  layout(location = 0) out vec4 oLight;
  layout(location = 1) out vec4 oPlace;
  /** Extinction in full cloud, 1/m: stratus lets you see some 80 m. */
  const float SIGMA = .048;
  float bayer(vec2 p) {
    ivec2 i = ivec2(p) & 3;
    int x = i.x ^ i.y, y = i.y;
    return (float(((x & 1) << 3) | ((y & 1) << 2) | (x & 2) | ((y & 2) >> 1)) + .5) / 16.;
  }
  float lobe(float c, float g) { float k = 1. + g * g - 2. * g * c; return (1. - g * g) / (k * sqrt(k)); }
  uniform vec4 uCraft;
  /** Light that has bounced between droplets for long loses the tint of a high sun; a low one keeps it. */
  vec3 whiteSun() { return mix(uSunColor, vec3(dot(uSunColor, vec3(.3, .5, .2))) * vec3(1.02, 1., .97), .8 * smoothstep(.06, .4, uSunDir.y)); }
  /** By night a cloud is lit by next to nothing, and shows as a dark shape before the stars. */
  vec3 warmSky() { return mix(uSkyLight, vec3(dot(uSkyLight, vec3(.333))), .45) * mix(.3, 1., smoothstep(.07, .22, uSkyLight.g)); }
  /** Coloured rings opposite the sun: bright centre, then red outermost in each ring. Size follows the wavelength. */
  vec3 glory(float deg) {
    vec3 x = deg / (3.1 * vec3(1.12, .95, .78));
    return exp(-deg * .24) * (.5 + .5 * cos(6.2831853 * x));
  }
  /** Sunlight bent back by raindrops: 42 degrees from the point opposite the sun, and fainter and reversed at 51. */
  vec3 rainbow(float deg) {
    vec3 a = (deg - vec3(42.2, 41.5, 40.7)) / vec3(.55, .5, .5), b = (deg - vec3(50.5, 51.6, 53.)) / vec3(.8, .8, .9);
    return exp(-a * a) + .3 * exp(-b * b) + .1 * smoothstep(41.5, 38., deg);
  }

  /** Falling rain and snow between the base and the ground. rgb: light, a: what comes through. */
  vec4 veil(vec3 ro, vec3 rd, float reach, float jitter, inout vec2 place) {
    if (uRain.x + uStorm[0].w + uStorm[1].w < .05) return vec4(0., 0., 0., 1.);
    float edge = (uCloudLayer.x - ro.y) / (abs(rd.y) < 1e-4 ? 1e-4 : rd.y), v0 = 0., v1 = min(reach, 11000.);
    if (ro.y < uCloudLayer.x) { if (rd.y > 0.) v1 = min(v1, edge); } else { if (rd.y >= 0.) return vec4(0., 0., 0., 1.); v0 = edge; }
    if (v1 <= v0) return vec4(0., 0., 0., 1.);
    vec3 glow = vec3(0.), sky = warmSky();
    float through = 1., mean = 0., weight = 0., deg = degrees(acos(clamp(-dot(rd, uSunDir), -1., 1.)));
    vec3 bow = rainbow(deg);
    for (int i = 0; i < 10; i++) {
      float a = float(i) / 10., b = float(i + 1) / 10., t = v0 + (v1 - v0) * pow(mix(a, b, jitter), 1.6), w = (v1 - v0) * (pow(b, 1.6) - pow(a, 1.6));
      vec3 p = ro + rd * t;
      // Drops drift with the wind on their way down, so the curtains lean.
      vec2 xz = p.xz - uRain.zw * (uCloudLayer.x - p.y);
      float r = rainAt(xz);
      if (r < .02) continue;
      float frost = smoothstep(uRain.y - 150., uRain.y + 150., p.y);
      float streak = .45 + 1.1 * textureLod(tNoise, vec3(xz.x / 700., (p.y + uTime * 7.) / 5200., xz.y / 700.), 1.).r;
      // Extinction of light grows with the rain rate to the power 0.67; snowflakes hide far more per millimetre.
      float cut = exp(-.00026 * pow(r * streak, .67) * mix(1., 5.5, frost) * w), k = through * (1. - cut);
      float sun = cloudShadow(p);
      glow += (sky * .42 + uSunColor * (.03 + .1 * sun) + uSunColor * bow * sun * 1.25 * (1. - frost) + uWeather.z * .4) * k;
      mean += t * k; weight += k; through *= cut;
    }
    if (weight < .001) return vec4(0., 0., 0., 1.);
    if (weight > .04) place = vec2(min(place.x, mean / weight), min(place.y, v0));
    return vec4(aerial(min(glow / weight, vec3(1.)), ro + rd * (mean / weight)) * (1. - through), through);
  }

  /** place: mean distance of what was seen, and where it begins. */
  vec4 clouds(vec3 ro, vec3 rd, float reach, float jitter, out vec2 place) {
    place = vec2(40000.);
    // Heaps are only mapped so far out; a layer goes on to the horizon.
    reach = min(reach, uCloudAt.w > .02 ? 60000. : 26000.);
    float lo = uCloudLayer.x - 26. - ro.y, hi = uCloudLayer.x + uCloudLayer.y - ro.y, slope = abs(rd.y) < 1e-4 ? 1e-4 : rd.y;
    float ta = lo / slope, tb = hi / slope, t0 = max(min(ta, tb), 0.), t1 = min(max(ta, tb), reach);
    if (t1 <= t0) return vec4(0., 0., 0., 1.);
    float through = 1., mean = 0., weight = 0.;
    float c = dot(rd, uSunDir), sunUp = max(uSunDir.y, .25), deg = degrees(acos(clamp(-c, -1., 1.)));
    float phase = min(.55 * lobe(c, .72) + .45 * lobe(c, -.2), 5.);
    // The glory, and the broad white bow that droplets this small make instead of a rainbow.
    vec3 back = .16 * glory(deg) + .05 * exp(-(deg - 38.) * (deg - 38.) / 18.);
    vec3 glow = vec3(0.), sky = warmSky(), sunlight = whiteSun();
    float t = t0, ds = 0.;
    bool spent = true;
    for (int i = 0; i < STEPS; i++) {
      float wide = clamp(t * .024, 7. + float(i) * .3, 1400.);
      if (i == 0) t += wide * jitter * 2.;
      vec3 p = ro + rd * t;
      if (t >= t1) { spent = false; break; }
      float lod = clamp(log2(wide / 26.), 0., 4.);
      vec2 d = density(p, t, lod);
      // Small steps in cloud. In clear air as far as the nearest top below allows, further between heaps.
      float clear = p.y - uCloudLayer.x - d.y;
      ds = d.x > 0. ? wide * mix(1.5, .5, min(d.x * 2.5, 1.)) : max(wide * (d.y < 12. ? 2.2 : 1.6), min(clear * 1.1, uCloudLayer.y > 1500. ? 420. : 1e4));
      // Uneven steps, or their ends line up into contours over the billows.
      ds *= .6 + .8 * fract(jitter * 7. + float(i) * .618034);
      ds = min(ds, t1 - t + .01);
      if (d.x > .002) {
        place.y = min(place.y, t);
        // A second look towards the sun gives the billows their light and dark sides.
        float toward = density(p + uSunDir * (40. + t * .012), 1e3, lod).x;
        float over = max(d.y - (p.y - uCloudLayer.x), 0.), h = clamp((p.y - uCloudLayer.x) / d.y, 0., 1.);
        // The side of a tower is lit from the side, however much cloud there is overhead.
        if (over > 500.) over = min(over, 500. + 900. * density(p + uSunDir * 260., 1e3, lod).x + 2600. * density(p + uSunDir * 1000., 1e3, lod).x);
        float tau = SIGMA * (over * .5 / max(sunUp, .5) + toward * 130.);
        // The craft's own shadow on the cloud, softer the further it falls.
        vec3 to = p - uCraft.xyz;
        float behind = -dot(to, uSunDir), off = length(to + uSunDir * behind), blur = behind * .0047;
        float shade = behind > 0. && behind < 900. ? 1. - .75 * smoothstep(uCraft.w + blur, max(uCraft.w - blur, 0.) * .6, off) * min(1., uCraft.w * uCraft.w / ((uCraft.w * .5 + blur) * (uCraft.w * .5 + blur) + 1e-3)) : 1.;
        // Droplets scatter light onwards many times, so it fades far slower than along a straight ray.
        vec3 lit = sunlight * shade * (.43 / (1. + .15 * tau) + (.05 * phase + back) * exp(-.3 * tau))
          + sky * (.13 + .24 * h) * mix(1., .55, smoothstep(300., 2000., over)) + uGroundLight * .3 * (1. - h);
        // Lightning lights the cloud from within.
        if (uFlash.w > 0.) lit += vec3(.75, .82, 1.) * uFlash.w * 2.4 * exp(-distance(p, uFlash.xyz) / 750.);
        float cut = exp(-SIGMA * d.x * ds), a = through * (1. - cut);
        glow += lit * a;
        mean += t * a; weight += a;
        through *= cut;
        if (through < .012) { through = 0.; spent = false; break; }
      }
      t += ds;
    }
    // On long, flat paths through a layer the steps run dry; what is left of the ray ends in its middle.
    if (spent && uCloudAt.w > .1) {
      float end = max(t, (uCloudLayer.x + uCloudLayer.z * (rd.y < 0. ? .6 : .3) - ro.y) / slope);
      vec2 xz = ro.xz + rd.xz * end;
      float a = end < t1 ? through * smoothstep(20., 120., layerTop(xz)) : 0.;
      glow += (rd.y < 0. ? sunlight * .34 + sky * .3 : (sunlight * .12 + sky * .2) * mix(1., .5, smoothstep(300., 1500., uCloudLayer.z))) * a;
      mean += end * a; weight += a; through -= a;
    }
    if (weight < .002) return vec4(0., 0., 0., 1.);
    place = vec2(mean / weight, min(place.y, mean / weight));
    return vec4(aerial(min(glow / weight, vec3(.97)), ro + rd * (mean / weight)) * (1. - through), through);
  }

  void main() {
    vec3 rd = normalize(vDir), ro = cameraPosition;
    float reach = texture2D(tFar, vUv).a, jitter = fract(bayer(gl_FragCoord.xy) + uTurnOf);
    vec2 place;
    vec4 c = clouds(ro, rd, reach, jitter, place), r = c.a > .02 || ro.y < uCloudLayer.x ? veil(ro, rd, reach, jitter, place) : vec4(0., 0., 0., 1.);
    // Rain is in front when seen from below, behind the cloud when seen from above.
    oLight = ro.y < uCloudLayer.x ? vec4(r.rgb + r.a * c.rgb, r.a * c.a) : vec4(c.rgb + c.a * r.rgb, r.a * c.a);
    oPlace = vec4(place, 0., 0.);
  }`;

/** Sets the far half aside: its colour, and in alpha how far away everything is. */
const KEEP_FAR = /* glsl */ `
  uniform sampler2D tDepth, tScene;
  uniform vec2 uRange;
  varying vec2 vUv;
  varying vec3 vRay;
  void main() {
    float d = texture2D(tDepth, vUv).r;
    float z = 2. * uRange.x * uRange.y / (uRange.y + uRange.x - (d * 2. - 1.) * (uRange.y - uRange.x)) * length(vRay);
    gl_FragColor = vec4(texture2D(tScene, vUv).rgb, d >= 1. ? ${SKY}. : min(z, ${SKY}.));
  }`;

/**
 * Builds a fine picture out of coarse ones. Each frame only one pixel in every block gets a ray of its own; the others
 * keep what they had, moved to where that piece of cloud is seen from now. Pixels take turns, so within a fraction of
 * a second all have been looked at, and after that they average ever new samples.
 */
const GATHER = /* glsl */ `
  uniform sampler2D tLight, tPlace, tOldLight, tOldPlace, tFar;
  uniform mat4 uBefore;        // world to the last picture
  uniform vec3 uMoved;         // how far the clouds drifted since
  uniform ivec2 uTurn;         // which pixel of the block has its ray now
  uniform int uBlock;
  uniform float uFresh;        // 1 when there is nothing to keep, or everything changes at once
  varying vec2 vUv;
  varying vec3 vDir;
  layout(location = 0) out vec4 oLight;
  layout(location = 1) out vec4 oPlace;
  /** Sharper than the plain blend of four, so moving the picture again and again does not blur it. */
  vec4 sharp(sampler2D t, vec2 uv) {
    vec2 size = vec2(textureSize(t, 0)), p = uv * size, c = floor(p - .5) + .5, f = p - c;
    vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w12 = w1 + w2;
    vec2 a = (c - 1.) / size, b = (c + w2 / w12) / size, d = (c + 2.) / size;
    vec4 v = textureLod(t, vec2(b.x, a.y), 0.) * w12.x * w0.y + textureLod(t, vec2(a.x, b.y), 0.) * w0.x * w12.y + textureLod(t, b, 0.) * w12.x * w12.y
      + textureLod(t, vec2(d.x, b.y), 0.) * w3.x * w12.y + textureLod(t, vec2(b.x, d.y), 0.) * w12.x * w3.y;
    return v / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y);
  }
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy), cell = at / uBlock, last = textureSize(tLight, 0) - 1;
    vec2 size = vec2(textureSize(tLight, 0));
    float reach = texture2D(tFar, vUv).a;
    // Where the rays of this frame went, seen from this pixel.
    vec2 p = (gl_FragCoord.xy - vec2(uTurn) - .5) / float(uBlock), f = fract(p);
    ivec2 base = ivec2(floor(p));
    vec4 now = vec4(0.), least = vec4(9.), most = vec4(-9.);
    vec2 place = vec2(40000.);
    float sum = 0.;
    for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) {
      ivec2 q = clamp(base + ivec2(x, y), ivec2(0), last);
      vec4 c = texelFetch(tLight, q, 0);
      vec2 d = abs(vec2(x, y) - f), to = texelFetch(tPlace, q, 0).xy;
      least = min(least, c); most = max(most, c);
      // The nearest piece of cloud around leads the way, so edges move with it and not with the sky behind.
      if (d.x < 1.3 && d.y < 1.3) place = min(place, to);
      vec2 k = max(1.5 - d, 0.);
      float w = k.x * k.x * k.y * k.y;
      now += c * w; sum += w;
    }
    now /= sum;
    bool own = all(equal(at - cell * uBlock, uTurn));
    vec4 around = now;
    if (own) now = texelFetch(tLight, cell, 0);
    vec3 world = cameraPosition + normalize(vDir) * min(place.x, 40000.) - uMoved;
    vec4 clip = uBefore * vec4(world, 1.);
    vec2 was = clip.xy / clip.w * .5 + .5;
    bool lost = uFresh > .99 || clip.w <= 0. || any(lessThan(was, vec2(0.))) || any(greaterThan(was, vec2(1.)));
    float age = 0.;
    vec4 light = now;
    if (!lost) {
      vec4 room = (most - least) * .25 + .012, old = clamp(sharp(tOldLight, was), least - room, most + room);
      age = min(textureLod(tOldPlace, was, 0.).z, 24.);
      // A ray of its own counts fully at first and less as the average grows; borrowed ones only nudge.
      float k = own ? max(1. / (age + 1.), .09) : (age < 1. ? .5 : .012);
      // The first few rays of a pixel lean on their neighbours, or each would leave its own speck.
      if (own) now = mix(now, around, .6 / (1. + age * .35));
      light = mix(old, now, max(k, uFresh));
      if (own) age += 1.;
    } else {
      light = around;
      if (own) age = 1.;
    }
    light.a = clamp(light.a, 0., 1.);
    light.rgb = max(light.rgb, 0.);
    // Land that stands before the cloud.
    if (reach < place.y * .92) light = mix(light, vec4(0., 0., 0., 1.), .6);
    oLight = light;
    oPlace = vec4(place, age, 0.);
  }`;

const COMPOSE = /* glsl */ `
  uniform sampler2D tScene, tFar, tCloud, tPlace, tDepth;
  uniform vec4 uCraft;
  uniform vec2 uRange;
  uniform vec4 uDrops; // how wet the visor is, time, wind along it, aspect
  varying vec2 vUv;
  varying vec3 vRay;
  vec3 hash3(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .103, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
  /** Drops on the visor: they land, sit, and are blown up and away. xy: how the view is bent, z: cover. */
  vec3 drops(vec2 uv, float cell, float seed) {
    uv.y -= uDrops.y * uDrops.z * .02 * seed;
    vec2 g = uv / cell, id = floor(g), f = fract(g) - .5;
    vec3 h = hash3(id + seed * 19.);
    float life = fract(uDrops.y * (.05 + .1 * h.z) + h.x * 7.), size = (.1 + .26 * h.y * h.y) * smoothstep(0., .04, life) * smoothstep(1., .6, life);
    if (h.z > uDrops.x || size < .02) return vec3(0.);
    vec2 d = f - (h.xy - .5) * .45;
    d.y *= 1. - .35 * min(uDrops.z, 1.);
    float r = length(d) / size;
    return r < 1. ? vec3(d / size * r, smoothstep(1., .82, r)) : vec3(0.);
  }
  vec3 linear(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
  vec3 encoded(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
  /** Light and shade of the clouds before the far half. rgb is added, a is what gets through. */
  vec4 cloudAt(vec2 uv, float z) {
    float here = log(z + .1);
    vec2 size = vec2(textureSize(tCloud, 0)), p = uv * size;
    ivec2 at = ivec2(floor(p)), last = ivec2(size) - 1;
    vec4 c = vec4(0.);
    float sum = 0.;
    // A soft brush over nine neighbours takes the grain of single rays away. It favours those at the same
    // distance, so ridges stay crisp against the cloud behind.
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      ivec2 q = clamp(at + ivec2(x, y), ivec2(0), last);
      vec2 d = abs(vec2(at + ivec2(x, y)) + .5 - p), m = mix(.75 - d * d, .5 * (1.5 - d) * (1.5 - d), step(.5, d)) * step(d, vec2(1.5));
      float w = m.x * m.y * (exp(-6. * abs(log(textureLod(tFar, (vec2(q) + .5) / size, 0.).a + .1) - here)) + 1e-3);
      c += texelFetch(tCloud, q, 0) * w; sum += w;
    }
    return c / max(sum, 1e-6);
  }
  /** The part of it that lies nearer than z: none in clear air, and in cloud more the further one looks. */
  vec4 fogBefore(vec4 c, vec2 uv, float z) {
    vec2 place = textureLod(tPlace, uv, 0.).xy;
    float a = max(c.a, exp(-max(z - place.y, 0.) / max(place.x - place.y, 15.)));
    return vec4(c.rgb * (1. - a) / max(1. - c.a, 1e-3), a);
  }
  void main() {
    vec2 at_ = vUv;
    float rim = 0., tilt = 0.;
    if (uDrops.x > .01) {
      vec2 q = vec2((vUv.x - .5) * uDrops.w, vUv.y);
      vec3 a = drops(q, .085, 1.), b = drops(q, .04, 1.7), w = a.z > 0. ? a : b;
      // Each drop is a small fisheye lens, too close to focus on.
      at_ = clamp(vUv - w.xy * vec2(1. / uDrops.w, 1.) * (a.z > 0. ? .2 : .1) * w.z, .002, .998);
      rim = w.z * dot(w.xy, w.xy);
      // Turned upside down: land in the top of the drop, sky at the bottom.
      tilt = w.z * w.y;
    }
    // Far half first, under its own clouds.
    vec4 far = texture2D(tFar, at_);
    vec4 c = cloudAt(at_, far.a);
    vec3 col = encoded(linear(far.rgb) * c.a + c.rgb);
    // Then the near half with its true coverage, so a wire thinner than a cloud pixel stays in front of what is behind it.
    vec4 near = texture2D(tScene, at_);
    if (near.a > .002) {
      float d = texture2D(tDepth, at_).r;
      if (d >= 1.) {
        // An edge that its pixel's depth sample missed: borrow from next door.
        vec2 px = 1. / vec2(textureSize(tDepth, 0));
        d = min(min(texture2D(tDepth, at_ + vec2(px.x, 0.)).r, texture2D(tDepth, at_ - vec2(px.x, 0.)).r), min(texture2D(tDepth, at_ + vec2(0., px.y)).r, texture2D(tDepth, at_ - vec2(0., px.y)).r));
      }
      float z = d >= 1. ? length(uCraft.xyz - cameraPosition) : 2. * uRange.x * uRange.y / (uRange.y + uRange.x - (d * 2. - 1.) * (uRange.y - uRange.x)) * length(vRay);
      vec4 fog = fogBefore(c, at_, z);
      vec3 front = encoded(linear(min(near.rgb / near.a, 1.)) * fog.a + fog.rgb);
      col = mix(col, front, near.a);
    }
    col *= (1. - .3 * rim) * (1. - .3 * tilt);
    // Fog is all soft gradients; a grain of noise keeps them from banding.
    float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
    gl_FragColor = vec4(col + grain / 200. * (1. - c.a), 1.);
  }`;

const BEFORE = new THREE.Color(), AHEAD = new THREE.Vector3();

/** `scale`: fineness of the clouds as a share of the picture per side. `block`: one ray per frame for this many pixels squared. */
export interface CloudQuality { scale: number; block: number; steps: number }

/** Order in which the pixels of a block take their turns, far apart from one to the next. */
function turns(n: number): [number, number][] {
  const all = Array.from({ length: n * n }, (_, i): [number, number] => [i % n, Math.floor(i / n)]), out = [all.splice(0, 1)[0]!];
  while (all.length) {
    const apart = (a: number, b: number): number => { const d = Math.abs(a - b); return Math.min(d, n - d); };
    // As far as possible from the latest ones, the last counting most.
    const worth = all.map((p) => Math.min(...out.slice(-n).map((q, i, l) => Math.hypot(apart(p[0], q[0]), apart(p[1], q[1])) + (l.length - 1 - i) * 0.3)));
    out.push(all.splice(worth.indexOf(Math.max(...worth)), 1)[0]!);
  }
  return out;
}

/**
 * Volumetric clouds: the scene is drawn off-screen with its depth, a few rays gather light between the eye and
 * whatever they hit, their results are gathered over time into a fine picture, and that is laid over the scene.
 * Being inside a cloud is no special case; the ray just starts in it.
 */
export class CloudVolume {
  private target: THREE.WebGLRenderTarget | null = null;
  /** The far half at full size. */
  private readonly far: THREE.WebGLRenderTarget;
  private readonly raw: THREE.WebGLRenderTarget;
  /** The gathered picture, this frame's and the last one's. */
  private gathered: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private order = turns(3);
  private block = 3;
  private frame = 0;
  private stale = true;
  private readonly before = new THREE.Matrix4();
  private readonly eye = new THREE.Vector3();
  private readonly facing = new THREE.Vector3();
  private readonly drift = new THREE.Vector2();
  private readonly scene = new THREE.Scene();
  private readonly quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly view = { uUnproject: { value: new THREE.Matrix4() }, uToWorld: { value: new THREE.Matrix4() }, uRange: { value: new THREE.Vector2() }, tDepth: { value: null as THREE.Texture | null }, uShift: { value: new THREE.Vector2() } };
  private readonly passes: Record<'keep' | 'march' | 'gather' | 'compose', THREE.ShaderMaterial>;
  private readonly size = new THREE.Vector2();
  private scale = 0.5;
  /** Where the craft is and how large, for its shadow on the clouds. */
  readonly craft = { value: new THREE.Vector4(0, 0, 0, 1) };
  /** Rain on the visor: amount, time, airflow, aspect. */
  readonly drops = { value: new THREE.Vector4() };

  constructor(noise: THREE.Data3DTexture) {
    const half = (filter: THREE.MagnificationTextureFilter, count = 1): THREE.WebGLRenderTarget =>
      new THREE.WebGLRenderTarget(4, 4, { format: THREE.RGBAFormat, type: THREE.HalfFloatType, minFilter: filter, magFilter: filter, depthBuffer: false, count });
    this.far = half(THREE.NearestFilter);
    this.raw = half(THREE.NearestFilter, 2);
    this.gathered = [half(THREE.LinearFilter, 2), half(THREE.LinearFilter, 2)];
    const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, several = false): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms: { ...this.view, ...uniforms }, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, glslVersion: several ? THREE.GLSL3 : null });
    const tFar = { value: this.far.texture }, none = (): { value: THREE.Texture | null } => ({ value: null });
    this.passes = {
      keep: pass(KEEP_FAR, { tScene: none() }),
      march: pass(MARCH, { ...atmosphereUniforms, tFar, tNoise: { value: noise }, uCraft: this.craft, uTurnOf: { value: 0 } }, true),
      gather: pass(GATHER, { tFar, tLight: { value: this.raw.textures[0] }, tPlace: { value: this.raw.textures[1] }, tOldLight: none(), tOldPlace: none(),
        uBefore: { value: new THREE.Matrix4() }, uMoved: { value: new THREE.Vector3() }, uTurn: { value: [0, 0] }, uBlock: { value: 3 }, uFresh: { value: 1 } }, true),
      compose: pass(COMPOSE, { tScene: none(), tFar, tCloud: none(), tPlace: none(), uCraft: this.craft, uDrops: this.drops }),
    };
    this.passes.march.defines = { STEPS: 40 };
    this.quad = screenTriangle(this.passes.march);
    this.scene.add(this.quad);
  }

  setQuality(q: CloudQuality): void {
    this.scale = q.scale;
    if (q.block !== this.block) { this.block = q.block; this.order = turns(q.block); this.frame = 0; }
    this.passes.march.defines.STEPS = q.steps;
    this.passes.march.needsUpdate = true;
    this.size.set(0, 0);
  }

  /** Redirect the drawing that follows. */
  begin(gl: THREE.WebGLRenderer): void {
    const size = gl.getDrawingBufferSize(new THREE.Vector2());
    if (!this.target || !size.equals(this.size)) {
      this.size.copy(size);
      this.target?.dispose();
      this.target?.depthTexture?.dispose();
      const t = (this.target = new THREE.WebGLRenderTarget(size.x, size.y, {
        samples: 4, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, colorSpace: THREE.SRGBColorSpace,
        depthTexture: new THREE.DepthTexture(size.x, size.y, THREE.UnsignedIntType),
      }));
      // Everything must come out exactly as on the canvas: tone mapped, encoded and stored as is.
      t.texture.internalFormat = 'RGBA8';
      (t as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
      const n = this.block, w = Math.max(4, Math.ceil((size.x * this.scale) / n)), h = Math.max(4, Math.ceil((size.y * this.scale) / n));
      this.raw.setSize(w, h);
      for (const g of this.gathered) g.setSize(w * n, h * n);
      this.far.setSize(size.x, size.y);
      this.stale = true;
      this.view.tDepth.value = t.depthTexture;
      this.passes.compose.uniforms.tScene!.value = this.passes.keep.uniforms.tScene!.value = t.texture;
    }
    gl.setRenderTarget(this.target);
  }

  /** Take over the half just drawn, and make ready for the near one. */
  measure(gl: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, near: boolean): void {
    this.view.uUnproject.value.copy(camera.projectionMatrixInverse);
    this.view.uToWorld.value.copy(camera.matrixWorld);
    this.view.uRange.value.set(camera.near, camera.far);
    if (near) return;
    // The near half starts on an empty, see-through picture, so what it covers can be told from what it does not.
    this.draw(gl, camera, 'keep', this.far);
    gl.setRenderTarget(this.target);
    const alpha = gl.getClearAlpha();
    gl.getClearColor(BEFORE);
    gl.setClearColor(0x000000, 0);
    gl.clear();
    gl.setClearColor(BEFORE, alpha);
  }

  finish(gl: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void {
    const { march, gather, compose } = this.passes, n = this.block, turn = this.order[this.frame % this.order.length]!, u = gather.uniforms;
    const shift = this.view.uShift.value, drift = atmosphereUniforms.uCloudDrift.value;
    // One pixel of each block has its ray this time.
    shift.set(((turn[0] + 0.5) / n - 0.5) / this.raw.width, ((turn[1] + 0.5) / n - 0.5) / this.raw.height);
    march.uniforms.uTurnOf!.value = (Math.floor(this.frame / this.order.length) * 0.618034 + this.frame * 0.0618) % 1;
    this.draw(gl, camera, 'march', this.raw);
    shift.set(0, 0);
    // A cut to another place or view leaves nothing worth keeping; lightning changes everything at once.
    camera.getWorldDirection(AHEAD);
    if (this.eye.distanceTo(camera.position) > 90 || AHEAD.dot(this.facing) < 0.8) this.stale = true;
    const [now, old] = this.gathered;
    u.tOldLight!.value = old.textures[0]; u.tOldPlace!.value = old.textures[1];
    u.uBefore!.value.copy(this.before);
    u.uMoved!.value.set(drift.x - this.drift.x, 0, drift.y - this.drift.y);
    u.uTurn!.value = turn; u.uBlock!.value = n;
    u.uFresh!.value = this.stale ? 1 : Math.min(0.6, atmosphereUniforms.uFlash.value.w * 2);
    this.draw(gl, camera, 'gather', now);
    compose.uniforms.tCloud!.value = now.textures[0]; compose.uniforms.tPlace!.value = now.textures[1];
    this.draw(gl, camera, 'compose', null);
    this.gathered = [old, now];
    this.before.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.eye.copy(camera.position);
    this.facing.copy(AHEAD);
    this.drift.set(drift.x, drift.y);
    this.stale = false;
    this.frame++;
  }

  private draw(gl: THREE.WebGLRenderer, camera: THREE.Camera, pass: keyof CloudVolume['passes'], to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = this.passes[pass];
    gl.setRenderTarget(to);
    gl.render(this.scene, camera);
  }
}
