import * as THREE from 'three';
import { POI } from '@/maps/common/poi';
import type { LayerModule } from '../../layer';

/** Shown or not; the settings dialog decides. */
export const labels = { on: false };

function tag(name: string): THREE.Sprite {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, font = '600 44px "Barlow Condensed", "Arial Narrow", sans-serif';
  g.font = font;
  c.width = Math.ceil(g.measureText(name).width) + 48; c.height = 92;
  g.font = font; g.textBaseline = 'middle'; g.textAlign = 'center';
  g.fillStyle = 'rgba(16,28,38,.74)';
  g.beginPath(); g.roundRect(0, 0, c.width, 70, 16); g.fill();
  g.beginPath(); g.moveTo(c.width / 2 - 12, 69); g.lineTo(c.width / 2 + 12, 69); g.lineTo(c.width / 2, 90); g.fill();
  g.fillStyle = '#f3f6f7'; g.fillText(name, c.width / 2, 37);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, sizeAttenuation: false, depthWrite: false, transparent: true, toneMapped: false }));
  s.scale.set((0.042 * c.width) / c.height, 0.042, 1);
  s.center.set(0.5, 0);
  s.renderOrder = 20;
  return s;
}

/** Names of points of interest, floating above them. */
const module_: LayerModule = {
  id: 'labels', order: 90, local: 'near',
  create({ field }) {
    const { map } = field, list = map?.header.pois;
    if (!map || !list?.length) return null;
    const group = new THREE.Group();
    for (const [name, e, n, up, kind] of list) {
      const s = tag(name), { x, z } = map.frame.spot(e, n);
      s.position.set(x, field.height(x, z) + up, z);
      // Minor ones show closer in, so that the view does not fill up.
      s.userData.reach = 6500 - (POI[kind]?.rank ?? 3) * 1000;
      group.add(s);
    }
    return {
      object: group,
      update(_dt, camera) { group.visible = labels.on; if (labels.on) for (const s of group.children) s.visible = s.position.distanceTo(camera) < s.userData.reach; },
      dispose: () => group.traverse((o) => { if (o instanceof THREE.Sprite) { o.material.map?.dispose(); o.material.dispose(); } }),
    };
  },
};
export default module_;
