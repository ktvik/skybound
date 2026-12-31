import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { figure } from './crew';
import { thrusterTunnel, type BoatModel, type PartName } from './parts';
import { SHEET, sail } from './sails';
import type { BoatSpec, Vessel } from './types';

const swings = (n: PartName): boolean => /^(boom|gaff|yard)/.test(n);

/** A boat from its data and the function that models it. Crew and sails are put on when it is under way. */
export function defineBoat(b: Pick<Vessel, 'id' | 'order' | 'cruise' | 'moored'> & { spec: BoatSpec; model(spec: BoatSpec): BoatModel }): Vessel {
  const { spec, model, ...rest } = b, { hull } = spec;
  return {
    ...rest, length: hull.length, beam: hull.beam, draft: hull.draft, open: spec.hulls.length === 1 ? hull : undefined,
    shape(sailing): BufferGeometry {
      const m = model(spec), rigged = sailing && spec.sails.length > 0;
      if (spec.thruster) thrusterTunnel(m.body, hull, spec.thruster, spec.hulls.length > 1 ? spec.hulls[0] : 0);
      if (sailing) spec.crew.forEach((c) => figure(m.body, c));
      if (rigged) spec.sails.forEach((s) => sail(m.body, s));
      const parts = m.parts.filter((p) => !p.mesh.empty).map((p) => p.mesh.build().rotateY(rigged && swings(p.name) ? SHEET : 0).translate(p.pivot.x, p.pivot.y, p.pivot.z));
      return mergeGeometries([m.body.build(), ...parts])!;
    },
  };
}
