import * as THREE from 'three';
import { loadTextureArray } from '@/core/assets';

/** Scanned surfaces for houses, quays and roads. Order matches the constants in the shader; see tools/build_walls.py. */
const LAYERS = ['siding', 'boards', 'slate', 'pantile', 'plaster', 'brick', 'concrete', 'sheet', 'asphalt'];
const urls = import.meta.glob<string>('@/assets/walls/*.jpg', { eager: true, query: '?url', import: 'default' });
const url = (name: string): string => Object.entries(urls).find(([p]) => p.endsWith(`/${name}.jpg`))![1];

export const surfaceUniforms = { tWall: { value: null as THREE.Texture | null }, tWallN: { value: null as THREE.Texture | null } };

export async function loadSurfaces(anisotropy: number): Promise<void> {
  const [d, n] = await Promise.all([loadTextureArray(LAYERS.map((l) => url(`${l}_d`)), 512, false, anisotropy), loadTextureArray(LAYERS.map((l) => url(`${l}_n`)), 512, false, Math.min(anisotropy, 4))]);
  surfaceUniforms.tWall.value = d;
  surfaceUniforms.tWallN.value = n;
}

/**
 * `surfaceAt(layer, q, n, rough)`: q in metres. Returns colour relative to the paint (1 = unchanged), bends the normal
 * and sets the roughness.
 */
export const SURFACES_GLSL = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray tWall, tWallN;
const float WALL_SIZE[9] = float[9](1.36, 1.25, 3.4, 4.4, 3.2, 1.3, 5.2, 4., 2.6);
vec3 surfaceAt(int layer, vec2 q, vec3 at, inout vec3 n, inout float rough) {
  vec2 uv = q / WALL_SIZE[layer];
  vec3 c = texture(tWall, vec3(uv, float(layer))).rgb * 2., b = texture(tWallN, vec3(uv, float(layer))).xyz;
  rough = b.z;
  // Directions of u and v on the surface, from how both change across the screen.
  vec3 px = dFdx(at), py = dFdy(at);
  vec2 ux = dFdx(q), uy = dFdy(q);
  vec3 t = px * uy.y - py * ux.y, v = py * ux.x - px * uy.x;
  float s = sign(ux.x * uy.y - ux.y * uy.x), k = inversesqrt(max(max(dot(t, t), dot(v, v)), 1e-20));
  vec2 slope = (b.xy * 2. - 1.) * 1.15;
  n = normalize(n + (t * slope.x + v * slope.y) * s * k);
  return c;
}
/** Sunlight glancing off a surface that is not a mirror. */
float sheen(vec3 n, vec3 eye, vec3 sun, float rough) {
  vec3 h = normalize(eye + sun);
  float a = rough * rough + .02, nh = max(dot(n, h), 0.), d = nh * nh * (a * a - 1.) + 1.;
  return max(dot(n, sun), 0.) * min(a * a / (3.14 * d * d) * .06, 3.);
}`;
