import type { PlaceMap } from '@/maps/common/map';
import type { Pack } from '@/maps/common/pack';
import { roadOf, streamOf } from '@/maps/common/survey';
import { squareLines, type Features, type SquareLines } from '../features';

/** Lays a fetched square into the map and the roads and streams through it into the features: ground and roads change in one stroke, so they always agree. */
export function* laySquare(map: PlaceMap, features: Features, square: number, pack: Pack): Generator<void, SquareLines, void> {
  const lines = squareLines(), known = features.known(), { header } = pack;
  for (const r of header.rivers) { const l = known.rivers.get(r.id!) ?? streamOf(map.frame, r); lines.rivers.set(r.id!, l); lines.river.add(l); yield; }
  for (const r of header.routes) { const l = known.routes.get(r.id!) ?? roadOf(map.frame, r); lines.routes.set(r.id!, l); lines.road.add(l.points); yield; }
  map.lay(square, pack);
  features.lay(square, lines);
  return lines;
}
/** Takes it out again. */
export function liftSquare(map: PlaceMap, features: Features, square: number): void {
  map.lay(square, undefined);
  features.lay(square, undefined);
}
