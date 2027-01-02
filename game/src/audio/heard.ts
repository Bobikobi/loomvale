/**
 * Which effects are heard, and how loud (docs/design/SOUND.md sections 1.3 and 1.4): the batch rule for the
 * cues of one step, the gap that keeps a repeated cause from stacking, and the level by the cause's distance
 * from the player's own character. Pure: no audio graph, so the rules are tested on their own.
 */
import { INDOOR_CUTOFF, INDOOR_SHARE } from './beds';
import { DISTANCES, ROW_OF, carried, intoHouse, sideOf, type DistanceId } from './distance';
import type { PickupSound } from './pickup';
import type { SfxId } from './sfx';

export type JingleId = 'level' | 'quest' | 'found';

/** One cue of a batch: an effect (with its own gain and pitch) or a jingle. */
export type Cue = { sfx: SfxId; gain?: number; detune?: number; heard?: Heard; pickup?: PickupSound } | { jingle: JingleId };

/** Whose cause an effect is: the player's own, the world's (a wolf, a far bell, birds), or another player's. */
export type Owner = 'self' | 'world' | 'other';

/** Where an effect's cause is, as the player's character hears it. */
export interface Heard {
  /** whose cause it is; left out, the player's own */
  owner?: Owner;
  /** tiles from the player's character to the cause, as the crow flies; left out, beside the player */
  tiles?: number;
  /** how many of them are to the right (left is under 0): the side it is heard from */
  dx?: number;
  /** its row in distance.ts, when it is not its effect's own: a thud is a blow, a wolf's paws or a tree coming down */
  as?: DistanceId;
}

/** A jingle carries its batch alone: the level first, then a rare find, then a task done or a place restored. */
const JINGLE_RANK: readonly JingleId[] = ['level', 'found', 'quest'];

/** Without a jingle, at most two small cues speak for the batch: danger first (seen, a fall, hurt), then the earned cues in this order; any other effect comes after. */
const SMALL_RANK: readonly SfxId[] = ['growl', 'bell', 'thud', 'drop', 'journal', 'coin', 'ui', 'perfect', 'pickup-tool', 'pickup'];
export const SMALL_PER_BATCH = 2;

const smallRank = (id: SfxId): number => {
  const i = SMALL_RANK.indexOf(id);
  return i < 0 ? SMALL_RANK.length : i;
};

/**
 * The cues a batch plays: a batch with a jingle plays that jingle alone; one without plays its two first small
 * cues by rank. A tool pickup takes priority, with a page tick for a first-of-kind item.
 */
export function planBatch(cues: readonly Cue[]): Cue[] {
  const jingles = cues.filter((c): c is { jingle: JingleId } => 'jingle' in c);
  if (jingles.length > 0) {
    const best = jingles.reduce((a, b) => (JINGLE_RANK.indexOf(b.jingle) < JINGLE_RANK.indexOf(a.jingle) ? b : a));
    return [best];
  }
  let small = cues.filter((c): c is Exclude<Cue, { jingle: JingleId }> => 'sfx' in c);
  const tool = small.some((c) => c.sfx === 'pickup-tool');
  const journals = small.filter((c) => c.sfx === 'journal');
  const journal = journals.find((c) => c.pickup === 'pickup-tool')
    ?? journals.find((c) => !tool || c.pickup === undefined);
  if (journals.length > 0 || tool) {
    const pickup = journal?.pickup ?? (tool ? 'pickup-tool' : 'pickup');
    small = small.filter((c) => c.sfx !== 'pickup' && c.sfx !== 'journal' && (!journal || c.sfx !== 'pickup-tool'));
    if (journal) small.push({ ...journal, pickup });
  }
  // a stable sort: two cues of the same rank keep the order the step made them
  return small
    .map((c, i) => ({ c, i }))
    .sort((a, b) => smallRank(a.c.sfx) - smallRank(b.c.sfx) || a.i - b.i)
    .slice(0, SMALL_PER_BATCH)
    .map((x) => x.c);
}

/** A blow of the work is quieter than the work's end: the tree's landing and the stone's split keep their whole level. */
export const BLOW_GAIN = { thud: 0.6, strike: 0.65, dig: 0.7 } as const;

/** The least time between two of the same effect, in ms: a cause that repeats inside it shares one sound. */
export const MIN_GAP_MS: Partial<Record<SfxId, number>> = { wings: 1_500, bag: 1_000 };

/** Whether an effect may sound now, given when it last sounded (ms on the same clock), or never. */
export function gapAllows(id: SfxId, nowMs: number, lastMs: number | undefined): boolean {
  const gap = MIN_GAP_MS[id];
  return gap === undefined || lastMs === undefined || nowMs - lastMs >= gap;
}

/**
 * Effects that belong to the one who caused them: a coin, a pickup, a page of the journal, a press. Another
 * player's are never heard (CR-113): their chop is in the world, their purse is not.
 */
export const OWN_ONLY: ReadonlySet<SfxId> = new Set<SfxId>(['coin', 'pickup', 'pickup-tool', 'journal', 'ui', 'back', 'perfect', 'good', 'miss', 'click', 'safe', 'bag', 'cloth', 'map', 'papers', 'drawer']);

/**
 * How an effect is heard: null when it is silent by rule, else the share of its level, its highs (Hz) and its side, by its row in distance.ts. `indoors`: the player is in a house, and what the world
 * or another player does outside comes in as its row says.
 */
export function hearing(id: SfxId, heard: Heard = {}, indoors = false): { gain: number; lowpass?: number; pan?: number } | null {
  if (heard.owner === 'other' && OWN_ONLY.has(id)) return null;
  return heardBy(heard.as ?? ROW_OF[id], heard, indoors);
}

/** The same for a sound that is no effect, by the name of its row; with none, no distance changes it. */
export function heardBy(name: DistanceId | null, heard: Heard, indoors = false): { gain: number; lowpass?: number; pan?: number } | null {
  const row = name === null ? undefined : DISTANCES[name];
  const tiles = heard.tiles ?? 0;
  const { level, highs } = row ? carried(row, tiles) : { level: 1, highs: undefined };
  if (level <= 0) return null;
  const way = indoors && heard.owner !== undefined && heard.owner !== 'self' ? intoHouse(name, tiles) : 'same';
  if (!way) return null;
  const walled = way === 'dull';
  const lowpass = walled ? Math.min(INDOOR_CUTOFF, highs ?? INDOOR_CUTOFF) : highs;
  return {
    gain: walled ? level * INDOOR_SHARE : level,
    ...(lowpass === undefined ? {} : { lowpass }),
    ...(row && heard.dx !== undefined ? { pan: sideOf(heard.dx, tiles, row.whole) } : {}),
  };
}
