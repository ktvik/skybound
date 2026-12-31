import * as THREE from 'three';
import { gelcoat, glass } from '../build/materials';

export interface HullPaint {
  /** Colours from the top down. */
  top: number; band: number; belly: number; inside: number;
  /** GLSL on `p`, the point in the hull's own space, m. `edge` is the height of the band's middle. */
  edge: string;
  /** Half height of the band, m. */
  width: number;
  /** GLSL boolean on `p`: true where the hull is glazed. */
  window: string;
}

/** Paint and glazing worked out per pixel, so lines stay sharp however coarse the hull is. */
export function hullMaterials(c: HullPaint): { paint: THREE.MeshPhysicalMaterial; panes: THREE.MeshPhysicalMaterial } {
  const dress = (m: THREE.MeshPhysicalMaterial, body: string): THREE.MeshPhysicalMaterial => {
    m.side = THREE.DoubleSide;
    m.onBeforeCompile = (s) => {
      s.uniforms.uPaint = { value: [c.top, c.band, c.belly, c.inside].map((x) => new THREE.Color(x)) };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHull;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHull = position;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vHull;\nuniform vec3 uPaint[4];\nbool glazed(vec3 p) { return ${c.window}; }`)
        .replace('#include <color_fragment>', body);
    };
    m.customProgramCacheKey = () => body + c.window + c.edge + c.width;
    return m;
  };
  const paint = dress(gelcoat(), `{
    vec3 p = vHull;
    if (glazed(p)) discard;
    float h = p.y - (${c.edge}), w = fwidth(h) + 1e-4;
    diffuseColor.rgb = mix(uPaint[2], mix(uPaint[1], uPaint[0], smoothstep(-w, w, h - ${c.width.toFixed(3)})), smoothstep(-w, w, h + ${c.width.toFixed(3)}));
    if (!gl_FrontFacing) diffuseColor.rgb = uPaint[3];
  }`);
  return { paint, panes: dress(glass(), 'if (!glazed(vHull)) discard;') };
}
