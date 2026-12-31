import * as THREE from 'three';

/** Shadows that the sun throws: of buildings and vehicles nearby, and of whole mountains. Read through `cloudShadow`. */
export const sunShadowUniforms = {
  /** Depth of everything built, as seen from the sun. */
  tSunDepth: { value: null as THREE.Texture | null },
  uSunView: { value: new THREE.Matrix4() },
  /** 1 while the map is in use, size of one of its cells in the picture. */
  uSunNear: { value: new THREE.Vector2(0, 1 / 2048) },
  /** How high the shadow of the terrain reaches over each spot, m above sea level. */
  tRelief: { value: null as THREE.Texture | null },
  /** Corner of that map, 1 / its side, 1 while it is in use. */
  uRelief: { value: new THREE.Vector4() },
};

export const SUN_SHADOW_GLSL = /* glsl */ `
uniform highp sampler2DShadow tSunDepth;
uniform highp sampler2D tRelief;
uniform mat4 uSunView;
uniform vec2 uSunNear;
uniform vec4 uRelief;
/** Share of the close map in what is seen here: it fades out before it ends. */
float sunMapped(vec3 p) {
  if (uSunNear.x < .5) return 0.;
  vec2 e = abs((uSunView * vec4(p, 1.)).xy);
  return smoothstep(.98, .86, max(e.x, e.y));
}
float sunlit(vec3 p) {
  float lit = 1.;
  if (uSunNear.x > .5) {
    vec3 q = (uSunView * vec4(p, 1.)).xyz * .5 + .5;
    vec2 e = abs(q.xy - .5) * 2.;
    float w = smoothstep(.98, .86, max(e.x, e.y));
    if (w > 0.) {
      vec2 o = vec2(uSunNear.y * .75, uSunNear.y * -.75);
      float s = textureLod(tSunDepth, vec3(q.xy + o.xx, q.z), 0.) + textureLod(tSunDepth, vec3(q.xy + o.xy, q.z), 0.) + textureLod(tSunDepth, vec3(q.xy + o.yx, q.z), 0.) + textureLod(tSunDepth, vec3(q.xy + o.yy, q.z), 0.);
      lit = mix(1., s * .25, w);
    }
  }
  if (uRelief.w > .5) {
    vec2 uv = (p.xz - uRelief.xy) * uRelief.z, e = abs(uv - .5) * 2.;
    float w = smoothstep(.99, .9, max(e.x, e.y));
    if (w > 0.) lit *= mix(1., smoothstep(-8., 14., p.y - textureLod(tRelief, uv, 0.).r), w);
  }
  return lit;
}
`;
