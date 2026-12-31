import * as THREE from 'three';
import { ATMOSPHERE_GLSL, WORLD_OUTPUT_GLSL, atmosphereUniforms } from '../shaders/atmosphere';
import { GUST_GLSL, gustUniforms } from '../shaders/gusts';

/** Wider crowns than the scans, which grew in dense stands. */
const WIDEN = [1.55, 1.4, 1.25, 1.05, 1.05];
/** How easily a tree gives way, and how much its leaves turn their pale side out in a gust: spruces, pine, birch, olive. */
const FLEX = [0.75, 0.75, 0.95, 1.3, 0.8], PALE = [0.35, 0.35, 0.4, 1, 0.7];
/** Distance within which trees cast silhouettes on the ground, m. */
const SHADOW_RANGE = 620;

/** Shared by the crown and its shadow, so both move alike. */
const TREE_GLSL = /* glsl */ `
${ATMOSPHERE_GLSL}
${GUST_GLSL}
attribute vec4 aPlace;  // root position, side of the picture (0 = none)
attribute vec4 aLook;   // species / 8, hue, brightness, mirror
attribute vec4 aGround; // terrain gradient, closeness of the wood, rank
uniform float uWiden[5], uFlex[5];
uniform vec2 uReach;    // where this tier begins and ends to thin out, m; 0 = never
uniform vec2 uThin;     // the same for the trees that stand between those of the widest tier
/** Trees leave one by one with the distance; each shrinks away instead of popping. */
float shown(float dist) {
  if (uReach.y <= 0.) return 1.;
  float last = mix(uReach.y, uReach.x, aGround.w);
  return smoothstep(last, last * .86, dist);
}
/** What is left makes up for those that are gone, so the wood does not open up. */
float spread(float dist) { return uReach.y > 0. ? 1. : 1. + .42 * smoothstep(uThin.x, uThin.y, dist) * aGround.z; }
/** How far the top is carried off, m. It leans with the wind and swings about that at a pace that goes with its height. */
vec3 leanOf(int sp, float size, float blow) {
  float flex = uFlex[sp] * (1. - .6 * snowCover(aPlace.xyz, .9)), pace = 2.1 * sqrt(15. / max(size, 2.));
  float phase = aLook.y * 6.283 + aLook.z * 11., b = max(blow, 0.);
  float along = min(.0009 * b * b, .2) + .0034 * b * sin(uGust.z * pace + phase) + .0011 * b * sin(uGust.z * pace * 2.7 + phase * 3.);
  float across = .0021 * b * sin(uGust.z * pace * .83 + phase * 1.7);
  vec2 o = (uAir.xy * along + vec2(-uAir.y, uAir.x) * across) * flex * size;
  return vec3(o.x, -.5 * dot(o, o) / max(size, .1), o.y);
}
`;

interface Tier { reach: { value: THREE.Vector2 }; thin: { value: THREE.Vector2 } }
const shared = (texture: THREE.Texture, tier: Tier) => ({ ...atmosphereUniforms, ...gustUniforms, tAtlas: { value: texture }, uWiden: { value: WIDEN }, uFlex: { value: FLEX }, uReach: tier.reach, uThin: tier.thin });

/** @param range half side of the window of the widest tier, m */
export function crownMaterial(texture: THREE.Texture, tier: Tier, range: number, craft: { value: THREE.Vector4 }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...shared(texture, tier), uRange: { value: range }, uCraft: craft, uPale: { value: PALE } },
    vertexShader: /* glsl */ `
      ${TREE_GLSL}
      uniform float uRange, uPale[5];
      uniform vec4 uCraft; // position, 1 while following
      varying vec2 vCell, vQuad;
      varying vec3 vWorld, vTint, vMove;
      flat varying vec2 vFrame;
      varying float vDist, vFade;
      void main() {
        float size = aPlace.w;
        vec3 centre = aPlace.xyz + vec3(0., size * .5, 0.);
        vec3 toCam = cameraPosition - centre;
        vDist = length(toCam);
        // Shrink away at the edge of the forest window instead of popping.
        vec2 edge = abs(aPlace.xz - cameraPosition.xz);
        size *= smoothstep(uRange, uRange * .86, max(edge.x, edge.y)) * shown(vDist);
        if (size < .05) { gl_Position = vec4(2., 2., 2., 1.); return; }
        centre.y = aPlace.y + size * .5;
        // Trees between the camera and the craft turn sparse instead of blocking the view.
        vec3 line = uCraft.xyz - cameraPosition;
        float reach = length(line), t = dot(centre - cameraPosition, line) / max(reach, 1.);
        float off = distance(centre, cameraPosition + line / max(reach, 1.) * clamp(t, 0., reach));
        vFade = uCraft.w * smoothstep(size * .75, size * .45, off) * smoothstep(reach, reach - size * .4, t) * smoothstep(-size, 0., t);
        vec3 dir = toCam / vDist;
        vec3 right = normalize(vec3(dir.z, 0., -dir.x) + vec3(1e-4, 0., 0.));
        vec3 up = cross(dir, right);
        int sp = int(aLook.x * 8. + .5);
        float widen = uWiden[sp] * spread(vDist);
        vec3 w = centre + right * position.x * size * widen + up * position.y * size;
        // The wind. Further off than one can see a tree move only the gusts are left, as light running over the wood.
        float gust = gustAt(aPlace.xz), blow = blowAt(gust);
        vMove = vec3(0.);
        if (vDist < 900.) {
          vec3 lean = leanOf(sp, size, blow) * smoothstep(900., 650., vDist);
          // From above one looks down on the top, and all of the picture goes with it.
          w += lean * mix(position.y + .5, .8, smoothstep(.45, .95, dir.y));
          vMove = vec3(dot(lean, right) / (size * widen), smoothstep(280., 70., vDist) * max(blow, 0.) * .0011 * uFlex[sp], aLook.y * 40.);
        }
        vWorld = w;
        vQuad = position.xy * 2.;
        float el = degrees(asin(clamp(dir.y, 0., 1.)));
        float row = floor(clamp(el / 30. + .5, 0., 3.));
        vCell = position.xy + .5;
        vFrame = vec2(aLook.w > .5 ? -1. - float(sp) : 1. + float(sp), 3. - row);
        // Broad-leaved trees turn in autumn, each in its own shade.
        float leaf = step(2.5, aLook.x * 8.) * uWeather.w;
        vTint = mix(vec3(1.), mix(vec3(2.6, 1.15, .3), vec3(2.3, .55, .25), aLook.y), leaf * .85) * mix(vec3(.84, .95, .78), vec3(1.2, 1.08, .8), aLook.y) * mix(1.1, 1.6, aLook.z);
        // Leaves show their pale side in a gust, and are darker when wet.
        vTint *= (1. + uPale[sp] * clamp(blow * .04, 0., .4) * (gust - .5) * 1.5) * mix(1., .8, uWeather.x);
        gl_Position = projectionMatrix * (viewMatrix * vec4(w, 1.));
      }`,
    fragmentShader: /* glsl */ `
      ${ATMOSPHERE_GLSL}
      uniform sampler2D tAtlas;
      uniform vec3 uGust;
      varying vec2 vCell, vQuad;
      varying vec3 vWorld, vTint, vMove;
      flat varying vec2 vFrame;
      varying float vDist, vFade;
      void main() {
        vec2 c = vCell;
        // The stem bends like a rod held at the root, and the ends of the branches tremble.
        c.x += vMove.x * c.y * (1. - c.y);
        if (vMove.y > 0.) c += vMove.y * c.y * abs(c.x - .5) * vec2(sin(c.y * 31. + uGust.z * 7.3 + vMove.z) + sin(c.y * 13. - c.x * 17. + uGust.z * 4.1), 1.4 * sin(c.x * 27. + uGust.z * 6.1 + vMove.z));
        c = mix(vec2(.012), vec2(.988), clamp(c, 0., 1.));
        if (vFrame.x < 0.) c.x = 1. - c.x;
        vec4 t = texture2D(tAtlas, (vec2(abs(vFrame.x) - 1., vFrame.y) + c) / vec2(5., 4.));
        if (t.a < mix(.42, .22, smoothstep(80., 900., vDist))) discard;
        if (hash12(floor(gl_FragCoord.xy)) < vFade * .82) discard;
        // Fake a rounded crown for the sun, darker towards the trunk.
        vec3 dir = normalize(cameraPosition - vWorld);
        vec3 right = normalize(vec3(dir.z, 0., -dir.x));
        vec3 n = normalize(right * vQuad.x * 1.6 + cross(dir, right) * (vQuad.y * .8 + .35) + dir * .5);
        float low = smoothstep(-1., .5, vQuad.y);
        vec3 light = irradiance(n, cloudShadow(vWorld)) * .85 + uSunColor * .16;
        // Snow settles on the branches that face the sky.
        float frost = snowCover(vWorld, .9) * smoothstep(-.1, .75, n.y + (t.g - .2) * .6 + vQuad.y * .25);
        t.rgb = mix(t.rgb * vTint, vec3(.7, .75, .82), frost * .75);
        gl_FragColor = vec4(t.rgb * light * mix(.55, 1.1, low), 1.);
        ${WORLD_OUTPUT_GLSL}
      }`,
  });
}

/** Tree silhouettes laid on the ground along the sun, following the slope. */
export function shadowMaterial(texture: THREE.Texture, tier: Tier): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: shared(texture, tier),
    vertexShader: /* glsl */ `
      ${TREE_GLSL}
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        float dist = distance(aPlace.xyz, cameraPosition), size = aPlace.w * shown(dist);
        vAlpha = smoothstep(${SHADOW_RANGE}., ${SHADOW_RANGE * 0.6}., dist);
        if (size < .05 || vAlpha <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        vec2 away = -normalize(uSunDir.xz);
        float stretch = min(length(uSunDir.xz) / max(uSunDir.y, .05), 3.2);
        int sp = int(aLook.x * 8. + .5);
        vec2 g = vec2(-away.y, away.x) * position.x * size * uWiden[sp] * spread(dist) + away * (position.y + .5) * size * stretch;
        g += leanOf(sp, size, blowAt(gustAt(aPlace.xz))).xz * (position.y + .5);
        vec3 w = aPlace.xyz + vec3(g.x, dot(g, aGround.xy) + .5 + dist * .004, g.y);
        vUv = (vec2(float(sp), 3.) + mix(vec2(.012), vec2(.988), position.xy + .5)) / vec2(5., 4.);
        vAlpha *= cloudShadow(aPlace.xyz);
        gl_Position = projectionMatrix * (viewMatrix * vec4(w, 1.));
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tAtlas;
      uniform vec3 uSunColor;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        float a = texture2D(tAtlas, vUv, 1.).a * vAlpha * clamp(uSunColor.r * .26, 0., .58);
        if (a < .02) discard;
        gl_FragColor = vec4(.012, .018, .022, a);
      }`,
  });
}
