import * as THREE from 'three';
import { SURFACES_GLSL, surfaceUniforms } from '../../kit/surfaces';
import { ATMOSPHERE_GLSL, WORLD_OUTPUT_GLSL, atmosphereUniforms } from '@/world/shaders/atmosphere';

/**
 * Walls, roofs and windows for all houses of a town in one draw. `aFace` = metres along the wall, metres above the
 * ground, height of the wall, and what it is: 0 roof, 1 timber wall with windows, 2 wall without, 3 masonry with
 * windows, 4 foundation, 5 clad hall with gates; `aSeed` tells houses apart.
 */
export const houseMaterial = new THREE.ShaderMaterial({
  side: THREE.DoubleSide, uniforms: { ...atmosphereUniforms, ...surfaceUniforms },
  vertexShader: /* glsl */ `
    attribute vec3 color;
    attribute vec4 aFace;
    attribute float aSeed;
    varying vec3 vWorld, vN, vCol;
    varying vec4 vFace;
    flat varying float vSeed;
    void main() {
      vWorld = position; vN = normal; vCol = color; vFace = aFace; vSeed = floor(aSeed * 997.) / 997.;
      gl_Position = projectionMatrix * (viewMatrix * vec4(position, 1.));
    }`,
  fragmentShader: /* glsl */ `
    ${ATMOSPHERE_GLSL}
    ${SURFACES_GLSL}
    varying vec3 vWorld, vN, vCol;
    varying vec4 vFace;
    flat varying float vSeed;
    float box2(vec2 p, vec2 b, vec2 a) { vec2 d = smoothstep(b + a, b - a, abs(p)); return d.x * d.y; }
    void main() {
      vec3 eye = normalize(cameraPosition - vWorld), n = normalize(vN);
      if (dot(n, eye) < 0.) n = -n;
      int kind = int(vFace.w + .5);
      vec2 q = vFace.xy, px = max(fwidth(q) * .7, vec2(.004));
      vec3 col = vCol;
      float glass = 0., lamp = 0., coarse = vnoise(q * .9 + vSeed * 40.);
      col *= .9 + .18 * coarse;
      // What the wall or roof is made of: lapped or upright boards, slate, tiles, sheet, felt, plaster, brick or concrete.
      bool ruddy = vCol.r > vCol.g * 1.5;
      int layer = kind == 0 ? (normalize(vN).y > .985 || vCol.g > vCol.r * 1.05 ? 8 : ruddy ? 3 : vSeed < .4 ? 2 : vSeed < .8 ? 3 : 7) : kind == 5 ? 7 : kind == 4 ? 6 : kind == 3 ? (ruddy ? 5 : vSeed < .6 ? 4 : 6) : kind == 1 && vSeed > .45 ? 0 : 1;
      float rough = .8;
      vec3 grain = surfaceAt(layer, kind == 0 ? vec2(q.x, -q.y) : q + vSeed * 13., vWorld, n, rough);
      if (layer == 8) grain = mix(grain, vec3(1.), .3);
      if (kind == 0) {
        // Moss and streaks from years of rain.
        col *= grain * (.86 + .26 * vnoise(vec2(q.x * 1.1, q.y * .16) + vSeed * 9.));
        col = mix(col, vec3(.13, .15, .08), smoothstep(.55, .9, vnoise(q * .7 + vSeed * 60.)) * .3 * step(.35, vSeed));
      } else if (kind == 4) col *= grain;
      else if (kind == 5) {
        // Sheet steel: ribs, a darker plinth, gates here and there and a strip of windows under the roof.
        col *= mix(grain, vec3(1.), .35) * (.93 + .12 * vnoise(vec2(q.x * .5, q.y * .07) + vSeed * 20.)) * mix(.7, 1., smoothstep(.55, .75, q.y));
        float bay = 7.5 + vSeed * 3., no = floor(q.x / bay), pick = hash12(vec2(no, vSeed * 331.)), high = min(4.6, vFace.z * .72);
        vec2 p = vec2((fract(q.x / bay) - .5) * bay, q.y - high * .5);
        float gate = box2(p, vec2(2.1, high * .5), px) * step(pick, .3), rim = box2(p, vec2(2.35, high * .5 + .25), px) * step(pick, .3);
        col = mix(col, vCol * .45, rim);
        col = mix(col, mix(vec3(.62, .64, .65), vec3(.2, .28, .38), step(.15, pick)) * (.86 + .14 * step(.12, fract(q.y / .62))), gate);
        float row = step(.35, vSeed) * step(5.5, vFace.z), wy = abs(q.y - vFace.z + 1.7);
        float strip = row * box2(vec2((fract(q.x / 3.1) - .5) * 3.1, q.y - vFace.z + 1.7), vec2(1.2, .48), px) * step(.25, hash12(vec2(floor(q.x / 3.1), vSeed * 77.)));
        col = mix(col, vec3(.03, .04, .045), strip);
        glass = strip; lamp = strip * step(.6, hash12(vec2(floor(q.x / 3.1), vSeed * 13.)));
      }
      else {
        if (kind < 3) {
          // Paint covers most of the grain; bare and stained wood shows it all.
          col *= mix(grain, vec3(1.), dot(vCol, vec3(.3, .5, .2)) * .55);
        } else {
          float stain = vnoise(vec2(q.x * 1.7, q.y * .13 + vSeed * 30.));
          col *= mix(grain, vec3(1.), layer == 5 ? 0. : .25) * (.84 + .24 * stain);
          col *= 1. - .22 * smoothstep(.025 + px.y, .0, abs(fract(q.y / 3.2) - .02) * 3.2) * smoothstep(.3, .05, px.y);
        }
        // Weather and dirt towards the ground; little light gets in under the eaves.
        col *= mix(.62, 1., smoothstep(-.1, 1.3, q.y));
        if (kind != 2) col *= mix(.5, 1., smoothstep(-.1, 1.1, vFace.z - q.y));
        if (kind != 2) {
          float floorH = kind == 3 ? 3.2 : 2.6, bay = kind == 3 ? 2.9 : 2.5 + vSeed;
          vec2 cell = vec2(floor(q.x / bay), floor((q.y - .1) / floorH));
          vec2 p = vec2((fract(q.x / bay) - .5) * bay, (fract((q.y - .1) / floorH) - .56) * floorH);
          float room = step(cell.y * floorH + floorH * .92, vFace.z + .25) * step(.0, q.y);
          float some = step(.16, hash12(cell + vSeed * 91.)) * room;
          vec2 half_ = kind == 3 ? vec2(.92, .72) : vec2(.52, .62);
          float frame = box2(p, half_ + .13, px) * some, pane = box2(p, half_, px) * some;
          // Glazing bars.
          // The glass sits back in the wall: the upper edge lies in shade.
          col *= 1. - .5 * box2(p - vec2(0., -.1), half_ + .2, px + .1) * some * (1. - frame);
          pane *= 1. - .8 * smoothstep(.035 + px.x, .03, abs(p.x)) * smoothstep(.2, .05, px.x);
          col = mix(col, vec3(.74, .73, .69), frame);
          vec3 inside = mix(vec3(.02, .026, .03), vec3(.16, .15, .13), step(.62, hash12(cell * 1.7 + vSeed * 7.)) * smoothstep(.35, .3, abs(abs(p.x) - half_.x)));
          col = mix(col, inside * mix(.35, 1., smoothstep(half_.y, half_.y - .4, p.y)), pane);
          glass = pane;
          lamp = pane * step(.52, hash12(cell * 3.1 + vSeed * 17.));
        }
      }
      float snow = kind == 0 ? smoothstep(-.1, .35, snowCover(vWorld, 1.)) : 0.;
      col = mix(col * (1. - .3 * uWeather.x), vec3(.8, .84, .9), snow);
      float shade = cloudShadow(vWorld);
      vec3 lit = col * irradiance(n, shade) + uSunColor * shade * sheen(n, eye, uSunDir, rough) * (1. - glass);
      vec3 r = reflect(-eye, normalize(mix(n, normalize(vN) * sign(dot(vN, eye)), glass)));
      float f = .04 + .96 * pow(1. - max(dot(n, eye), 0.), 5.);
      vec3 sky = mix(uGroundLight * .6, mix(skyGlow(r), uSkyLight, smoothstep(0., .8, r.y)), smoothstep(-.2, .15, r.y));
      lit += glass * f * sky * 1.4 + glass * uSunColor * shade * pow(max(dot(r, uSunDir), 0.), 300.) * 6.;
      float dark = smoothstep(.3, .04, dot(uSkyLight, vec3(.333)));
      lit += vec3(1., .62, .28) * lamp * dark * .6;
      gl_FragColor = vec4(lit, 1.);
      ${WORLD_OUTPUT_GLSL}
    }`,
});

/** Beyond the close shadow map: the same houses pressed flat onto the ground along the sun. `aBase` is the ground under each. */
export const houseShadowMaterial = new THREE.ShaderMaterial({
  transparent: true, depthFunc: THREE.LessDepth, side: THREE.DoubleSide, uniforms: { ...atmosphereUniforms },
  vertexShader: /* glsl */ `
    ${ATMOSPHERE_GLSL}
    attribute float aBase;
    varying float vA;
    void main() {
      vec3 w = position;
      float base = aBase + .16, dist = distance(w, cameraPosition), up = max(w.y - base, 0.);
      vA = smoothstep(1300., 800., dist) * clamp(uSunColor.r * .24, 0., .52) * (1. - sunMapped(w));
      if (vA > .004) vA *= cloudShadow(w);
      w.xz -= uSunDir.xz / max(uSunDir.y, .22) * up;
      w.y = base + dist * .002;
      gl_Position = projectionMatrix * (viewMatrix * vec4(w, 1.));
    }`,
  fragmentShader: 'varying float vA; void main() { if (vA < .004) discard; gl_FragColor = vec4(.012, .018, .022, vA); }',
});
