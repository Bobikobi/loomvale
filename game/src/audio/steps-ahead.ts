/**
 * The step recordings of a land, asked for before she first walks there, so the first step on a new ground is heard: one file at a time, each in a quiet moment of the page, and none until the entry
 * has settled. A step that comes first still asks for its own (takes.ts `near`).
 */
import type { RecordedId } from './recorded';
import { BRIDGE_SPRITE, STEP_RECORDING, STEP_VOICE, type StepGround } from './steps';

/** The entry may stay unsettled while she walks into new land: from this long after the first look in play the files come all the same, s. */
export const SETTLED_BY = 10;
/** A busy phone may have no quiet moment: the next file then waits no longer than this, ms. */
const QUIET_BY = 2_000;

/** The recordings of every ground the map names, by its legend alone; a bridge, whole or mended, is wood. */
export function stepFilesOf({ map, restores }: StepGround): RecordedId[] {
  const tiles = Object.values(map.legend);
  const bridge = tiles.some(({ sprite }) => sprite === BRIDGE_SPRITE) || Object.values(restores).some(({ after }) => after === BRIDGE_SPRITE);
  const voices = [...tiles.map(({ sprite, tag }) => (sprite === BRIDGE_SPRITE ? 'wood' : STEP_VOICE[tag])), bridge ? 'wood' as const : 'none' as const];
  return [...new Set(voices.flatMap((voice) => (voice === 'none' ? [] : STEP_RECORDING[voice] ?? [])))];
}

export type Quiet = (then: () => void) => void;
const quietMoment: Quiet = (then) => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(then, { timeout: QUIET_BY });
  else setTimeout(then, 50);
};

export class StepsAhead {
  private left: RecordedId[] | undefined;
  private busy = false;
  private from: number | undefined;

  /** `fetched` asks for one file and settles when it is decoded, or when it would not come; `on` is false in a muted game. */
  constructor(private readonly fetched: (id: RecordedId) => Promise<void>, private readonly on: () => boolean, private readonly quiet: Quiet = quietMoment) {}

  /** Four times a second. `now`: a clock in seconds, counted from the first look, for the title screen may last; `settled` is asked until it has once said yes, and never again. */
  look(now: number, settled: () => boolean, files: () => RecordedId[]): void {
    if (this.busy || this.left?.length === 0) return;
    if (!this.left) {
      this.from ??= now;
      if (now - this.from < SETTLED_BY && !settled()) return;
      this.left = files();
    }
    this.next();
  }

  /** One file, then the next. Muted on the way, it stops after the file under way, and a later look goes on from there. */
  private next(): void {
    this.busy = this.left!.length > 0 && this.on();
    if (!this.busy) return;
    this.quiet(() => {
      if (!this.on()) {
        this.busy = false;
        return;
      }
      void this.fetched(this.left!.shift()!).then(() => this.next());
    });
  }
}
