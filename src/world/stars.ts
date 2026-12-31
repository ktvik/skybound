import * as THREE from 'three';
import { TAU } from '@/core/math';
import catalogue from '@/assets/sky/stars.json';
import { bytes } from '@/core/bytes';
import { atmosphereUniforms } from './shaders/atmosphere';

/** 25 000 stars at their catalogued places, brightnesses and colours; how many show depends on how dark the sky is. */
export class Stars {
  readonly mesh = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: atmosphereUniforms.uTime, uTurn: { value: new THREE.Matrix3() }, uLimit: { value: -9 }, uMoon: { value: new THREE.Vector4(0, -1, 0, 1) }, uPixels: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec2 aLook; // magnitude, colour index B-V
      uniform mat3 uTurn;
      uniform float uLimit, uPixels, uTime;
      uniform vec4 uMoon; // direction, cosine of its radius
      varying vec3 vCol;
      void main() {
        vec3 v = uTurn * position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * v, 1.);
        gl_Position = p.xyww;
        // Five magnitudes are a factor of a hundred in light; the eye squeezes that a good deal.
        float light = pow(10., -.4 * (aLook.x - 1.)) * mix(.35, 1.15, smoothstep(2., 7., uLimit));
        // Air near the horizon swallows the faint ones, and makes all of them flicker.
        float path = 1. / (max(v.y, 0.) + .06), clear = exp(-.13 * path);
        // They come out one by one, brightest first, as the faintest that can be seen grows fainter.
        float show = smoothstep(0., 1.7, uLimit - .17 * (path - 1.) - aLook.x);
        light *= clear * show * (1. + .035 * path * sin(uTime * (9. + fract(position.x * 91.) * 14.) + position.y * 400.));
        float b = aLook.y;
        vec3 hue = b < .4 ? mix(vec3(.66, .77, 1.), vec3(1.), clamp((b + .3) / .7, 0., 1.)) : mix(vec3(1.), vec3(1., .72, .45), clamp((b - .4) / 1.3, 0., 1.));
        gl_PointSize = uPixels * clamp(1.45 + 1.95 * pow(light, .33), 1.6, 7.);
        vCol = hue * min(pow(light, .5) * 1.7, 2.);
        if (v.y < -.02 || show <= 0. || dot(v, uMoon.xyz) > uMoon.w) gl_Position = vec4(2., 2., 2., 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol;
      void main() {
        float r = length(gl_PointCoord * 2. - 1.);
        gl_FragColor = vec4(vCol * (smoothstep(.75, .1, r) + .18 * smoothstep(1., 0., r)), 1.);
      }`,
  }));

  constructor() {
    void bytes(`data:,${catalogue.data}`).then((buffer) => {
      const view = new DataView(buffer), n = buffer.byteLength / 6, at = new Float32Array(n * 3), look = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        const ra = (view.getUint16(i * 6, true) / 65535) * TAU, dec = (view.getInt16(i * 6 + 2, true) / 32767) * (Math.PI / 2);
        at.set([Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)], i * 3);
        look.set([view.getUint8(i * 6 + 4) / 28 - 1.5, view.getUint8(i * 6 + 5) / 100 - 0.4], i * 2);
      }
      this.mesh.geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
      this.mesh.geometry.setAttribute('aLook', new THREE.BufferAttribute(look, 2));
    });
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -9;
  }

  /** @param turn from equatorial coordinates to the world; @param limit magnitude of the faintest star that can be seen; @param moon its direction and the cosine of its radius: nothing shines through it */
  update(turn: THREE.Matrix3, limit: number, moon: THREE.Vector4): void {
    const u = this.mesh.material.uniforms;
    u.uTurn!.value.copy(turn);
    u.uLimit!.value = limit;
    u.uMoon!.value.copy(moon);
    u.uPixels!.value = Math.min(window.devicePixelRatio || 1, 2);
    this.mesh.visible = limit > -1.4;
  }
}
