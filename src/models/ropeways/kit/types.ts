import type { Registered } from '@/core/registry';
import type { MeshBuilder } from '../../kit/meshBuilder';

/** How a ropeway is built and run. Speeds and cabin counts come from the operators. */
export interface RopewaySpec {
  /** `shuttle`: two cabins that balance each other. `loop`: many that go round. */
  run: 'shuttle' | 'loop' | 'still';
  cabins: number;
  /** m/s */
  speed: number;
  /** Distance between the two tracks, m. */
  gauge: number;
  /** Track ropes on each side besides the one that hauls. */
  tracks: 0 | 1 | 2;
  /** What hangs from it: a file in this folder. */
  body: string;
  colours: readonly number[];
  /** Drop of the rope in the middle of a span, as a share of its length. */
  sag: number;
  /** Heights of the rope above ground at each point of the line, where the scan does not tell, m. */
  heights?: readonly (number | null)[];
  /** Points of the line that carry no tower. */
  bare?: readonly number[];
  /** Tower that leans out from the mountain, by the index of its point: metres towards the valley. */
  lean?: Readonly<Record<number, number>>;
}

/** Cabin, chair or bar, and the towers that go with it. One file each in `models/ropeways`. */
export interface Carrier extends Registered {
  /** From the rope down to the floor or the seat, m. */
  drop: number;
  /** Lattice on four legs, or a pole of a thickness, m. */
  tower: 'lattice' | number;
  /** Lets nobody up when there is no snow. */
  winter?: boolean;
  /** Taken off the rope for the summer. */
  stored?: boolean;
  /** Metres between carriers where the operator does not say how many there are. */
  spacing?: number;
  /** Models it hanging from the origin and moving along z. */
  build(b: MeshBuilder): void;
}
