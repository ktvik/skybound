import type { Registered } from '@/core/registry';
import type { MeshBuilder } from '../../kit/meshBuilder';

/** One vehicle of a train, nose towards -z, rails at y = 0. */
export interface Car {
  /** Between the couplings, m. */
  length: number;
  /** Distance of the bogies from the middle, m. */
  bogies: number;
  build(b: MeshBuilder): void;
}

/** A train as it runs. One file each in `models/trains`; name it as `vehicle` of a line in a timetable. */
export interface TrainSet extends Registered {
  /** From the front. `turned`: runs tail first. The same car may be named many times. */
  cars: readonly { car: Car; turned?: boolean }[];
  /** m/s */
  speed: number;
  /** Seen in made-up country too. */
  roams?: boolean;
}
export const lengthOf = (t: TrainSet): number => t.cars.reduce((sum, c) => sum + c.car.length, 0);
