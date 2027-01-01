import * as THREE from 'three';
import { ATMOSPHERE_GLSL, WORLD_OUTPUT_GLSL, atmosphereUniforms } from '../shaders/atmosphere';
import { GUST_GLSL, gustUniforms } from '../shaders/gusts';
import type { Seen } from './cell';

/** Wider crowns than the scans, which grew in dense stands. */
const WIDEN = [1.55, 1.4, 1.25, 1.05, 1.05];
/** How easily a tree gives way: spruces, pine, birch, olive. */
const FLEX = [0.75, 0.75, 0.95, 1.25, 0.7];
/** Within this distance trees are pictures that stand still in the land and cross each other, m. Further off one picture that faces the
 * camera looks the same, for there its turning is too slow to be seen. */
export const STILL = 260;
/** Distance within which trees cast silhouettes on the ground, m. */
export const DARK = 620;

const TREE_GLSL = /* glsl */ `
${ATMOSPHERE_GLSL}
${GUST_GLSL}
attribute vec4 aPlace;  // root position, side of the picture
attribute vec4 aLook;   // species / 8, hue, brightness, mirror
attribute vec4 aGround; // terrain gradient, set, rank
uniform float uWiden[5], uFlex[5];
uniform vec2 uSeen[3];
/** 1 = there, 0 = too far off. Nothing grows or shrinks: a tree comes in dot by dot where it is only a few dots high. */
float shown(float dist) {
  vec2 s = uSeen[int(aGround.z * 127. / 40. + .5)];
  float last = mix(s.y, s.x, max(aGround.w, 0.));
  return 1. - smoothstep(last * .84, last, dist);
}
/** How far the top is carried off by the wind, m: a steady lean, and a slow swing about it, slower the taller the tree. */
vec3 leanOf(int sp, float size, float blow) {
  float flex = uFlex[sp] * (1. - .6 * snowCover(aPlace.xyz, .9)), pace = 1.25 * sqrt(15. / max(size, 6.)), b = clamp(blow, 0., 25.);
  float phase = aLook.y * 6.283 + aLook.z * 11.;
  float along = .00035 * b * b + .0013 * b * sin(uGust.z * pace + phase);
  float across = .0006 * b * sin(uGust.z * pace * .77 + phase * 1.7);
  vec2 o = (uAir.xy * along + vec2(-uAir.y, uAir.x) * across) * flex * size;
  return vec3(o.x, 0., o.y);
}
`;

const shared = (texture: THREE.Texture, seen: Seen) => ({ ...atmosphereUniforms, ...gustUniforms, tAtlas: { value: texture }, uWiden: { value: WIDEN }, uFlex: { value: FLEX }, uSeen: { value: seen.map(([a, b]) => new THREE.Vector2(a, b)) } });

export function crownMaterial(texture: THREE.Texture, seen: Seen, craft: { value: THREE.Vector4 }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...shared(texture, seen), uCraft: craft },
    vertexShader: /* glsl */ `
      ${TREE_GLSL}
      uniform vec4 uCraft; // position, 1 while following
      varying vec2 vCell, vQuad;
      varying vec3 vWorld;
      flat varying vec3 vTint, vRight;
      flat varying vec4 vShow; // drawn from, drawn to (shares of the dots), elevation / 30, part
      flat varying float vColumn, vFade;
      varying float vDist;
      void main() {
        float size = aPlace.w, part = position.z;
        vec3 centre = aPlace.xyz + vec3(0., size * .5, 0.), toCam = cameraPosition - centre;
        vDist = length(toCam);
        vec3 dir = toCam / vDist;
        float there = shown(vDist);
        // From the standing pictures to the one that turns, and for that one from the side view to the crown from above. Each takes over
        // exactly the dots the other leaves.
        float still = 1. - smoothstep(${(STILL * 0.7).toFixed(1)}, ${(STILL * 0.95).toFixed(1)}, vDist + aLook.y * 20.);
        float above = smoothstep(.62, .84, dir.y), from = 0., to = 1.;
        int sp = int(aLook.x * 8. + .5);
        float widen = uWiden[sp], turn = aLook.y * 6.283 + aLook.z * 3.;
        vec3 right, up, w;
        if (part < .5) {
          from = still; to = mix(1., still, above);
          right = normalize(vec3(dir.z, 0., -dir.x) + vec3(1e-4, 0., 0.));
          up = cross(dir, right);
          w = centre + right * position.x * size * widen + up * position.y * size;
        } else if (part < 1.5) {
          // Lies still in the land, whichever way one passes over it.
          from = mix(1., still, above) * (1. - still); to = mix(1., smoothstep(.15, .5, dir.y), still);
          right = vec3(cos(turn), 0., sin(turn));
          up = vec3(-right.z, 0., right.x);
          w = aPlace.xyz + vec3(0., size * .62, 0.) + (right * position.x + up * position.y) * size * widen;
        } else {
          float a = turn + (part - 2.) * 1.0472;
          right = vec3(cos(a), 0., sin(a));
          up = vec3(0., 1., 0.);
          w = centre + right * position.x * size * widen + up * position.y * size;
          // A picture seen from its edge is only a line.
          to = still * smoothstep(.1, .3, abs(dot(vec3(-right.z, 0., right.x), dir)));
        }
        to = min(to, from + (to - from) * there);
        if (to <= from + .004) { gl_Position = vec4(2., 2., 2., 1.); return; }
        // Trees between the camera and the craft turn sparse instead of blocking the view.
        vec3 line = uCraft.xyz - cameraPosition;
        float reach = length(line), t = dot(centre - cameraPosition, line) / max(reach, 1.);
        float off = distance(centre, cameraPosition + line / max(reach, 1.) * clamp(t, 0., reach));
        vFade = uCraft.w * smoothstep(size * .75, size * .45, off) * smoothstep(reach, reach - size * .4, t) * smoothstep(-size, 0., t);
        float gust = gustAt(aPlace.xz), blow = blowAt(gust);
        if (vDist < 700.) w += leanOf(sp, size, blow) * smoothstep(700., 500., vDist) * (part > .5 && part < 1.5 ? .6 : position.y + .5);
        vWorld = w;
        vRight = right;
        vQuad = position.xy * 2.;
        vCell = position.xy + .5;
        vColumn = aLook.w > .5 ? -1. - float(sp) : 1. + float(sp);
        vShow = vec4(from, to, clamp(degrees(asin(clamp(dir.y, 0., 1.))) / 30., 0., 3.), part);
        // Broad-leaved trees turn in autumn, each in its own shade.
        float leaf = step(2.5, aLook.x * 8.) * uWeather.w;
        vTint = mix(vec3(1.), mix(vec3(2.6, 1.15, .3), vec3(2.3, .55, .25), aLook.y), leaf * .85) * mix(vec3(.84, .95, .78), vec3(1.2, 1.08, .8), aLook.y) * mix(1.1, 1.6, aLook.z);
        // Wet leaves are darker, and a gust runs over the wood as a faint change of light.
        vTint *= mix(1., .82, uWeather.x) * (1. + clamp(blow * .012, 0., .14) * (gust - .5) * 2.);
        gl_Position = projectionMatrix * (viewMatrix * vec4(w, 1.));
      }`,
    fragmentShader: /* glsl */ `
      ${ATMOSPHERE_GLSL}
      uniform sampler2D tAtlas;
      varying vec2 vCell, vQuad;
      varying vec3 vWorld;
      flat varying vec3 vTint, vRight;
      flat varying vec4 vShow;
      flat varying float vColumn, vFade;
      varying float vDist;
      void main() {
        // Close by the leaves themselves get fewer, in tufts that belong to the tree. Where the tufts are smaller than a dot of the
        // screen, an even spread of dots does the same.
        vec2 tuft = vCell * 30. + vec2(vShow.w * 17., vColumn * 9.);
        float small = max(fwidth(tuft.x), fwidth(tuft.y));
        float dot_ = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715))));
        float leaf = clamp((vnoise(tuft) * .7 + vnoise(tuft * 2.7) * .3 - .5) * 1.45 + .5, .001, .999);
        dot_ = small < 1.1 ? leaf : dot_;
        if (dot_ < vShow.x || dot_ >= vShow.y && vShow.y < 1.) discard;
        vec2 c = mix(vec2(.012), vec2(.988), vCell), dx = dFdx(c) / vec2(5., 4.), dy = dFdy(c) / vec2(5., 4.);
        if (vColumn < 0.) { c.x = 1. - c.x; dx.x = -dx.x; dy.x = -dy.x; }
        // The next view from above comes in dot by dot as well.
        float row = vShow.w < .5 ? clamp(floor(vShow.z + .5 + (fract(dot_ * 7.13) - .5) * .5), 0., 2.) : vShow.w < 1.5 ? 3. : 0.;
        vec4 t = textureGrad(tAtlas, (vec2(abs(vColumn) - 1., 3. - row) + c) / vec2(5., 4.), dx, dy);
        if (t.a < mix(.42, .22, smoothstep(80., 900., vDist))) discard;
        if (hash12(floor(gl_FragCoord.xy)) < vFade * .82) discard;
        // Fake a rounded crown for the sun, darker towards the trunk.
        vec3 dir = normalize(cameraPosition - vWorld), n;
        float low = 1.;
        if (vShow.w > .5 && vShow.w < 1.5) { n = normalize(vec3(vRight.x * vQuad.x - vRight.z * vQuad.y, .75, vRight.z * vQuad.x + vRight.x * vQuad.y) + dir * .4); low = .72 - .25 * dot(vQuad, vQuad); }
        else {
          n = normalize(vRight * vQuad.x * 1.6 + vec3(0., vQuad.y * .8 + .35, 0.) + vec3(dir.x, 0., dir.z) * .5);
          low = smoothstep(-1., .5, vQuad.y);
        }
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
export function shadowMaterial(texture: THREE.Texture, seen: Seen): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: shared(texture, seen),
    vertexShader: /* glsl */ `
      ${TREE_GLSL}
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        float dist = distance(aPlace.xyz, cameraPosition), size = aPlace.w;
        vAlpha = smoothstep(${DARK}., ${DARK * 0.6}., dist) * shown(dist);
        if (vAlpha <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        vec2 away = -normalize(uSunDir.xz);
        float stretch = min(length(uSunDir.xz) / max(uSunDir.y, .05), 3.2);
        int sp = int(aLook.x * 8. + .5);
        vec2 g = vec2(-away.y, away.x) * position.x * size * uWiden[sp] + away * (position.y + .5) * size * stretch;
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
