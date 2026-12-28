/**
 * Reads one played run of the scripted first hour (./cli) against bars.json. Pure: no browser, so a run that was refused is kept as a test
 * (tools/test/first-hour.test.ts). A line is red when its number is worse than its bar; a red that a named holder already mends is quiet
 * (known.json) until it grows worse than the number held.
 */
export interface Frame {
  /** ms of the page's clock */ t: number;
  /** she can be moved */ can: boolean;
  /** a box is open */ box: boolean;
  /** she is in a house, on her way through its door, or a look over the maze runs: the valley's rules wait */ away: boolean;
  /** she does a work the player asked for (a chop, a dig) */ work: boolean;
  /** the task's words are on the screen */ words: boolean;
  /** a spark of the task is inside the view */ spark: boolean;
  /** a night creature hunts her */ hunt: boolean;
  /** something visible points at safe ground */ points: boolean;
  hp: number;
  /** tiles to the nearest thing drawn that can hurt her, a creature, a pit or a trap; -1 when none is */ foe: number;
  /** everything a press may change: prompt, toast, pose, bag, box, health */ seen: string;
  /** her tile */ at: readonly [number, number];
  /** the words on the screen: box, toast, prompt, task */ says: string;
}
export interface Run { frames: Frame[]; /** ms at which the act key went down */ acts: number[]; /** ms of every other key down */ keys: number[] }
export type Bars = Record<string, { bar: number; is: string }>;
export interface Moment { /** seconds after she was first free */ s: number; tile: readonly [number, number]; says: string }
export interface Line { name: string; value: number; bar: number; red: boolean; at: Moment[] }
/** A red somebody already mends: it stays quiet up to `upTo` (for a share: down to it), and speaks again when it is worse. */
export interface Known { name: string; upTo: number; /** the waking place it was read at; none is every place */ place?: string; /** who mends it, and in which pull request */ by: string }

/** The stretches of frames that hold `on`, as [from, to] in ms. */
export function stretches(f: readonly Frame[], on: (x: Frame) => boolean): [number, number][] {
  const out: [number, number][] = [];
  let from: number | undefined;
  for (const x of f) {
    if (on(x)) from ??= x.t;
    else if (from !== undefined) { out.push([from, x.t]); from = undefined; }
  }
  if (from !== undefined) out.push([from, f.at(-1)!.t]);
  return out;
}

/**
 * The most ms that `on` lasted without its opposite, and when that began. A frame that `waits` stops the clock and does not set it back:
 * twenty-five seconds before a box and twenty-five after it are fifty.
 */
export function longest(f: readonly Frame[], on: (x: Frame) => boolean, waits: (x: Frame) => boolean): { ms: number; from: number } {
  let best = { ms: 0, from: f[0]?.t ?? 0 }, ms = 0, from: number | undefined;
  for (const [i, x] of f.slice(0, -1).entries()) {
    if (waits(x)) continue;
    if (!on(x)) { ms = 0; from = undefined; continue; }
    from ??= x.t;
    ms += f[i + 1]!.t - x.t;
    if (ms > best.ms) best = { ms, from };
  }
  return best;
}

/** How many different tiles she stood on. */
export const tilesWalked = (f: readonly Frame[]): number => new Set(f.map((x) => x.at.join())).size;

/** The moments she died, in ms: she stands at once more than four tiles off, with more health than before (a walk crosses one tile a frame at most). */
export function deaths(f: readonly Frame[]): number[] {
  return f.filter((x, i) => i > 0 && x.hp > f[i - 1]!.hp && Math.abs(x.at[0] - f[i - 1]!.at[0]) + Math.abs(x.at[1] - f[i - 1]!.at[1]) > 4).map((x) => x.t);
}
/** Words that already tell her why a press does nothing: pressed again under them, the screen has its answer up. */
const TOLD = /You need |No room|It can only|Your bag is full/;

export function judge(run: Run, bars: Bars): Line[] {
  const { frames: f, acts, keys } = run;
  if (f.length < 2) throw new Error('no frames: the run has no verdict');
  const free = f.findIndex((x) => x.can);
  if (free < 0) throw new Error('she was never free to move: the run has no verdict');
  const t0 = f[free]!.t, play = f.slice(free);
  const long = (s: [number, number][]) => s.reduce((a, b) => (b[1] - b[0] > a[1] - a[0] ? b : a), [0, 0] as [number, number]);
  // a box or a house stops the clock of a missing goal: there she reads or trades, she does not look for a way
  const gone = longest(play, (x) => !x.words && !x.spark, (x) => x.box || x.away);
  const held = long(stretches(play, (x) => !x.can && !x.box && !x.work && !x.away));
  const fell = deaths(f);
  // the box she wakes to after a death is the death's own
  const boxes = stretches(play, (x) => x.box).filter(([a]) => !fell.some((d) => Math.abs(a - d) < 5000)).filter(([a]) => ![...acts, ...keys].some((k) => k <= a && a - k < 400));
  const deaf = acts.filter((k) => k > t0).filter((k) => {
    const was = f.filter((x) => x.t <= k).at(-1), next = f.filter((x) => x.t > k && x.t <= k + 500);
    return was !== undefined && next.length > 0 && !TOLD.test(was.says) && next.every((x) => x.seen === was.seen);
  });
  const hunt = play.filter((x) => x.hunt);
  const bites = play.filter((x, i) => i > 0 && x.hp < play[i - 1]!.hp && (x.foe < 0 || x.foe > 3));
  const row = (name: string, value: number, at: number[], under = false): Line => {
    const bar = bars[name]!.bar;
    return { name, value, bar, red: under ? value < bar : value > bar, at: at.slice(0, 12).map((x) => {
      const m = f.find((y) => y.t >= x) ?? f.at(-1)!;
      return { s: Math.round((x - t0) / 1000), tile: m.at, says: m.says };
    }) };
  };
  const out = [
    row('goal_gone_max_s', Math.round(gone.ms / 1000), [gone.from]),
    row('press_unanswered', deaf.length, deaf),
    row('box_unasked', boxes.length, boxes.map(([a]) => a)),
    row('hands_held_max_ms', Math.round(held[1] - held[0]), [held[0]]),
    row('bite_unseen', bites.length, bites.map((x) => x.t)),
  ];
  // rounded down, so that only a hunt pointed at all the way reads 1; no hunt met is no answer, never a pass: the caller prints it as missing
  if (hunt.length > 0) out.push(row('hunt_pointed_share', Math.floor((hunt.filter((x) => x.points).length / hunt.length) * 100) / 100, [hunt[0]!.t], true));
  return out;
}

/** The printed page and whether the run shouts: only at a red nobody holds, or one that grew worse than what is held. */
export function report(place: string, title: string, lines: readonly Line[], known: readonly Known[], bars: Bars): { text: string; loud: boolean } {
  let loud = false;
  const out = [`${place}, ${title}`];
  for (const name of Object.keys(bars).filter((n) => n !== '_')) {
    const l = lines.find((x) => x.name === name);
    if (!l) { out.push(`  NO ANSWER  ${name}: the run met no case of it`); continue; }
    if (!l.red) { out.push(`  ok         ${name} ${l.value} (bar ${l.bar})`); continue; }
    const k = known.find((x) => x.name === name && (x.place === undefined || x.place === place));
    const held = k !== undefined && (name.endsWith('_share') ? l.value >= k.upTo : l.value <= k.upTo);
    if (!held) loud = true;
    out.push(`  ${held ? 'known red ' : 'RED       '} ${name} ${l.value} (bar ${l.bar}): ${bars[name]!.is}${k ? `; ${k.by}${held ? '' : `, held up to ${k.upTo}`}` : ''}`);
    for (const m of l.at) out.push(`      ${m.s} s, tile ${m.tile.join(',')}: "${m.says || 'no words'}"`);
  }
  return { text: out.join('\n'), loud };
}
