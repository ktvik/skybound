import type { BendAnswer } from '../sea/bendField';
import type { GroundSpec } from './groundwork';

/** From the game to the worker. They are answered strictly in turn. `epoch` counts landscapes, so late answers about the last one can be told apart. */
export type ToWorker =
  | { kind: 'open'; epoch: number; spec: GroundSpec }
  /** A square of the map has come (or gone) in the game. */
  | { kind: 'lay'; epoch: number; square: number; here: boolean }
  | { kind: 'chunk'; epoch: number; order: number; x: number; z: number; size: number; /** Used before, to be filled again. */ spare?: ArrayBuffer }
  /** How the waves bend over the bed round a spot. Worked out between other orders. */
  | { kind: 'bend'; epoch: number; x: number; z: number; dirs: number[] }
  /** What the worker asked to have read. */
  | { kind: 'bytes'; url: string; data: ArrayBuffer | null };

export type FromWorker =
  | { kind: 'ready'; epoch: number }
  /** This landscape is beyond the worker; the game builds it itself. */
  | { kind: 'failed'; epoch: number; why: string }
  | { kind: 'chunk'; epoch: number; order: number; lo: number; hi: number; ms: number; data: ArrayBuffer }
  | { kind: 'bend'; epoch: number; answer: BendAnswer | null; ms: number }
  | { kind: 'bytes'; url: string };
