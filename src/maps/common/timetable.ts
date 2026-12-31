/**
 * Timetables, and where a train, bus or ferry is at any moment of the day. Everything follows from the clock,
 * so a flight that is saved, moved or started late finds the traffic where it should be.
 */

/**
 * Departures that share stops and running times. Stops are named as on the map; `<` and `>` are where the line leaves it.
 */
export interface Run {
  stops: readonly string[];
  /** Minutes after the departure for each stop, or arrival and departure. Left out at the ends of the map. */
  takes?: readonly (number | readonly [arrive: number, leave: number] | null)[];
  /** Local times `05:31 07:41 …`, or `09:41/09:50` for arrival and departure, at the first stop on the map. */
  times: string;
  /** Where it goes on to, beyond the map. */
  to?: string;
  /** What runs, if not the usual for the line. */
  vehicle?: string;
}
export interface Line {
  /** Number of the line. Buses and ferries find their route on the map by it. */
  id: string;
  mode: 'rail' | 'bus' | 'ferry';
  /** A file in `models/trains` or `models/buses`; ferries have theirs on the map. */
  vehicle?: string;
  /** Another route on the map than the one named like the line. */
  route?: string;
  /** Station tracks its trains stand on, best first. Those the map does not draw as a siding are the main line. */
  tracks?: readonly string[];
  /** Speed where the line leaves the map, m/s. */
  pace: number;
  runs: readonly Run[];
}
/** Ordinary weekdays. One file `timetable.ts` in the folder of a map. */
export interface Timetable { source: string; lines: readonly Line[] }

/** A way things run along: its length, and how far along it the stops are, m. */
export interface Path { length: number; stops: ReadonlyMap<string, number> }

interface Call { s: number; arrive: number; leave: number; /** Runs on without stopping. */ pass: boolean }
export interface Trip<P extends Path> { line: Line; vehicle: string; path: P; calls: Call[]; from: string; to: string; dir: 1 | -1; /** Track at the station. */ track: string | null }
export interface Whereabouts<P extends Path> { trip: Trip<P>; s: number; speed: number; dir: 1 | -1 }

export const DAY = 86400;
/** How fast they pick up speed and brake, m/s², how long they stand on the way, and how long they may wait to go back, s. */
const HABITS = { rail: { pull: 0.45, dwell: 50, rest: 18000 }, bus: { pull: 0.9, dwell: 15, rest: 2400 }, ferry: { pull: 0.09, dwell: 0, rest: Infinity } } as const;

/** `every('06:00', '22:40', 20)`: departures at fixed intervals. */
export function every(first: string, last: string, minutes: number): string {
  const out: string[] = [];
  for (let t = seconds(first); t <= seconds(last); t += minutes * 60) out.push(clock(t));
  return out.join(' ');
}
/** Seconds since midnight as hours and minutes. */
export const clock = (t: number): string => `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}`;

function seconds(hhmm: string): number { const [h, m] = hhmm.split(':'); return Number(h) * 3600 + Number(m) * 60; }

/** All trips of a line through the day. */
export function trips<P extends Path>(line: Line, path: P): Trip<P>[] {
  const { pull, dwell } = HABITS[line.mode], out: Trip<P>[] = [];
  for (const run of line.runs) {
    const at = run.stops.map((name) => {
      const s = name === '<' ? path.stops.get('<') ?? 0 : name === '>' ? path.stops.get('>') ?? path.length : path.stops.get(name);
      if (s === undefined) throw new Error(`Line ${line.id}: no stop called "${name}" on the map`);
      return s;
    });
    const open = (i: number): boolean => run.stops[i] === '<' || run.stops[i] === '>', base = run.stops.findIndex((_, i) => !open(i)), last = at.length - 1;
    for (const text of run.times.trim().split(/\s+/)) {
      const [a, b] = text.split('/'), t0 = seconds(a!), t1 = b ? seconds(b) : t0, calls: Call[] = at.map((s, i) => {
        if (open(i)) return { s, arrive: NaN, leave: NaN, pass: true };
        const w = run.takes?.[i] ?? 0, [x, y] = typeof w === 'number' ? [i === base && b ? 0 : w * 60 - (i === last || i === 0 ? 0 : dwell), w * 60] : [w[0] * 60, w[1] * 60];
        return i === base && b ? { s, arrive: t0, leave: t1, pass: false } : { s, arrive: t1 + x, leave: t1 + y, pass: false };
      });
      // Out of the picture at line speed, once it has got going.
      const beyond = (d: number): number => Math.abs(d) / line.pace + line.pace / (2 * pull);
      if (open(0)) calls[0]!.arrive = calls[0]!.leave = calls[1]!.arrive - beyond(calls[1]!.s - calls[0]!.s);
      if (open(last)) calls[last]!.arrive = calls[last]!.leave = calls[last - 1]!.leave + beyond(calls[last]!.s - calls[last - 1]!.s);
      for (let i = 1; i < calls.length; i++) if (calls[i]!.arrive <= calls[i - 1]!.leave) throw new Error(`Line ${line.id}: ${text} is at ${run.stops[i]} before it has left ${run.stops[i - 1]}`);
      out.push({ line, vehicle: run.vehicle ?? line.vehicle ?? '', path, calls, from: run.stops[0]!, to: run.stops[last]!, dir: at[last]! > at[0]! ? 1 : -1, track: null });
    }
  }
  return out;
}

/** Distance covered of `d` after `t` of `time` seconds, from and to a standstill or in passing. */
function glide(d: number, time: number, t: number, from: boolean, to: boolean, pull: number): [s: number, v: number] {
  const n = (from ? 1 : 0) + (to ? 1 : 0), k = n / (2 * pull);
  // Speed on the way that leaves room for the ramps; shorter ones if it is hardly possible.
  const root = time * time - 4 * k * d, v = !n ? d / time : root >= 0 ? (time - Math.sqrt(root)) / (2 * k) : (2 * d) / time, ramp = !n ? 0 : root >= 0 ? v / pull : time / n;
  if (from && t < ramp) return [(v * t * t) / (2 * ramp), (v * t) / ramp];
  const left = time - t;
  if (to && left < ramp) return [d - (v * left * left) / (2 * ramp), (v * left) / ramp];
  return [v * (t - (from ? ramp / 2 : 0)), v];
}

/** One vehicle and what it does through the day: it waits where it has come to, and goes back from there. */
export class Duty<P extends Path> {
  readonly trips: Trip<P>[] = [];
  private get habits(): (typeof HABITS)[Line['mode']] { return HABITS[this.trips[0]!.line.mode]; }
  get vehicle(): string { return this.trips[0]!.vehicle; }
  get start(): number { return this.trips[0]!.calls[0]!.leave; }
  get end(): number { return this.trips.at(-1)!.calls.at(-1)!.arrive; }
  /** How early it is brought out, and how long it stays after the last trip. */
  private get margin(): number { const { mode } = this.trips[0]!.line; return mode === 'ferry' ? DAY : mode === 'rail' ? 1500 : 300; }
  /** When it stands at the end of a trip, or before the first (`i` = 0). */
  rest(i: number): [from: number, to: number] {
    const a = this.trips[i - 1]?.calls.at(-1), b = this.trips[i]?.calls[0];
    return [a ? a.arrive : b!.pass ? b!.leave : b!.leave - this.margin, b ? b.leave : a!.pass ? a!.arrive : a!.arrive + this.margin];
  }

  at(time: number): Whereabouts<P> | null {
    for (const t of [time, time + DAY, time - DAY]) {
      if (t < this.rest(0)[0] || t > this.rest(this.trips.length)[1]) continue;
      let i = 0;
      while (i < this.trips.length - 1 && t >= this.trips[i]!.calls.at(-1)!.arrive && t >= this.trips[i + 1]!.calls[0]!.leave) i++;
      const trip = this.trips[i]!, { calls, dir } = trip;
      if (t <= calls[0]!.leave) return { trip, s: calls[0]!.s, speed: 0, dir };
      for (let k = 1; k < calls.length; k++) {
        const a = calls[k - 1]!, b = calls[k]!;
        if (t < b.arrive) {
          const way = Math.abs(b.s - a.s), [s, speed] = glide(way, b.arrive - a.leave, t - a.leave, !a.pass, !b.pass, this.habits.pull);
          return { trip, s: a.s + Math.sign(b.s - a.s) * s, speed, dir };
        }
        if (t <= b.leave) return { trip, s: b.s, speed: 0, dir };
      }
      return { trip, s: calls.at(-1)!.s, speed: 0, dir };
    }
    return null;
  }
}

/** Shares the trips out among as few vehicles as will do, first come, first gone. */
export function duties<P extends Path>(all: readonly Trip<P>[]): Duty<P>[] {
  const out: Duty<P>[] = [];
  for (const trip of [...all].sort((a, b) => a.calls[0]!.leave - b.calls[0]!.leave)) {
    const go = trip.calls[0]!.leave, { rest } = HABITS[trip.line.mode];
    const waiting = trip.calls[0]!.pass ? [] : out.filter((d) => { const l = d.trips.at(-1)!; return l.vehicle === trip.vehicle && l.line.mode === trip.line.mode && l.to === trip.from && d.end <= go && go - d.end < rest; });
    const duty = waiting.sort((a, b) => a.end - b.end)[0] ?? new Duty<P>();
    if (!duty.trips.length) out.push(duty);
    duty.trips.push(trip);
  }
  // Trains that are at a station at the same time need a track each; those that wait or pass on one keep it from arrival to departure.
  const stays: { from: number; to: number; place: string; trips: Trip<P>[] }[] = [];
  for (const d of out) {
    for (let i = 0; i <= d.trips.length; i++) {
      const a = d.trips[i - 1], b = d.trips[i], [from, to] = d.rest(i);
      if (!(a ? a.calls.at(-1)! : b!.calls[0]!).pass) stays.push({ from, to, place: a ? a.to : b!.from, trips: [a, b].filter((t) => t !== undefined) });
    }
    for (const t of d.trips) if (t.calls[0]!.pass && t.calls.at(-1)!.pass) stays.push({ from: t.calls[1]!.arrive, to: t.calls.at(-2)!.leave, place: '', trips: [t] });
  }
  stays.sort((a, b) => a.from - b.from).forEach((stay, i) => {
    const tracks = stay.trips[0]!.line.tracks;
    if (!tracks) return;
    const taken = new Set(stays.slice(0, i).filter((s) => s.from < stay.to + 100 && s.to > stay.from - 100).map((s) => s.trips[0]!.track));
    const track = tracks.find((t) => !taken.has(t)) ?? tracks[0]!;
    for (const t of stay.trips) t.track = track;
  });
  return out;
}

/** The next departures from a stop, or from several that lie together. */
export function departures(table: Timetable, stops: readonly string[], time: number, count: number): { at: number; line: string; to: string }[] {
  const found: { at: number; line: string; to: string }[] = [];
  for (const line of table.lines) for (const run of line.runs) {
    const i = run.stops.findIndex((s) => stops.includes(s));
    if (i < 0 || i === run.stops.length - 1) continue;
    const w = run.takes?.[i] ?? 0, later = (typeof w === 'number' ? w : w[1]) * 60, to = run.to ?? run.stops.at(-1)!;
    for (const text of run.times.trim().split(/\s+/)) { const at = (seconds(text.split('/').at(-1)!) + later) % DAY; found.push({ at, line: line.id, to }); }
  }
  const wait = (at: number): number => (at - (time % DAY) + DAY) % DAY;
  return found.sort((a, b) => wait(a.at) - wait(b.at)).slice(0, count);
}
