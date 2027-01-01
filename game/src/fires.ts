/**
 * Tended fires (NEXT 13, G31): what the client says and shows about a fire the
 * player feeds by hand. Pure: every answer comes from the bundle, the state and
 * the game tick the caller passes, never from a clock of the client's own.
 */
import {
  DEFAULT_LOG_LIES,
  KINDLE_FROM,
  OWN_FIRE,
  type Bundle,
  type LogLie,
  burnsAsWood,
  campBuilt,
  fireBurns,
  fireEmbersAt,
  fireOf,
  fireWarnMs,
  idivUp,
  isFireRing,
  isNight,
  lastDusk,
  logMeeting,
  logMsOf,
  logsWanted,
  minuteOfDay,
  nextLogAt,
  nightEnds,
  nightFalls,
  tendHolds,
  type PublicState,
} from '@game/kernel';

/** A fire's name as the player reads it: its id after the namespace, hyphens as spaces ("ext/old-camp-fire" is "old camp fire"), and "fire" for the one the player kindles, which has no place to name. */
export function fireName(id: string): string {
  if (id === OWN_FIRE) return 'fire';
  return id.slice(id.indexOf('/') + 1).replaceAll('-', ' ');
}

/** Only a pile on the camp ring pays toward building that fire. */
export function ringPile(b: Bundle, s: PublicState): PublicState['player']['pile'] {
  const pile = s.player.pile;
  return pile && isFireRing(b, pile.at) ? pile : undefined;
}

/**
 * How many of an item the bag holds that a fire may take: while an open task asks for the campfire, the logs it is built from are the task's,
 * so neither button offers to burn them (a player who took what was offered fell back to 0/2). The kernel burns them when it is asked to.
 */
export function spare(b: Bundle, s: PublicState, item: string): number {
  const held = s.player.bag[item] ?? 0;
  if (held === 0 || logsWanted(b, undefined, item) === 0) return held;
  for (const id in s.player.quests) {
    if (s.player.quests[id] !== 'active' || !b.quests[id]?.steps.some((st) => st.kind === 'build' && st.camp === KINDLE_FROM)) continue;
    return campBuilt(b, s, KINDLE_FROM) ? held : Math.max(0, held - logsWanted(b, ringPile(b, s), item));
  }
  return held;
}

/**
 * How a burning fire looks by the wood left in it (NEXT 21b): full at three quarters of a log or more, steady at half,
 * low above the warning, and embers through the last `fire.warn_min` game minutes, so the flame is seen to dim.
 * A log is the fire's own (`logMsOf`: shorter on dangerous ground), so no count of logs or minutes is ever shown.
 */
export type FireStage = 'out' | 'embers' | 'low' | 'steady' | 'full';

export function fireStage(b: Bundle, s: PublicState, id: string, tick: number): FireStage {
  const fire = fireOf(s, id);
  if (fire === undefined || fire.until <= tick) return 'out';
  const left = fire.until - tick;
  const log = logMsOf(b, s, id);
  if (left * 4 > log * 3) return 'full';
  if (left * 2 > log) return 'steady';
  return tick < fireEmbersAt(b, s, id, fire) ? 'low' : 'embers';
}

/** The wood a fire has left, in logs of its own, 0 once it is out: what its flame, its light, its smoke and its sound are all read from. The stages above are for words and quests. */
export function fireWood(b: Bundle, s: PublicState, id: string, tick: number): number {
  const fire = fireOf(s, id);
  if (fire === undefined || fire.until <= tick) return 0;
  return Math.min(b.params.fire.cap, (fire.until - tick) / logMsOf(b, s, id));
}

/** The wood a Feed sends: a log when the bag holds one to spare, else the first wood item in the bag; undefined with no wood. */
export function woodToFeed(b: Bundle, s: PublicState): string | undefined {
  const bag = s.player.bag;
  if (spare(b, s, 'core/log') > 0 && burnsAsWood(b, 'core/log')) return 'core/log';
  return Object.keys(bag).find((id) => spare(b, s, id) > 0 && burnsAsWood(b, id));
}

/** The game ticks of `fire.warn_min` game minutes: how long before a fire goes out its warning opens and its flame dims. */
export function warnTicks(b: Bundle): number {
  return fireWarnMs(b);
}

/** A burning fire within its last `fire.warn_min` game minutes: the embers run down. */
export function fireLow(b: Bundle, s: PublicState, id: string, tick: number): boolean {
  const fire = fireOf(s, id);
  return fire !== undefined && fire.until > tick && fire.until - tick <= warnTicks(b);
}

/**
 * The once-per-burn key of a fire's warning: one value for each uninterrupted burn
 * (one `lit`), while that burn is in its last `fire.warn_min` game minutes.
 */
export function fireWarnKey(b: Bundle, s: PublicState, id: string, tick: number): string | undefined {
  const fire = fireOf(s, id);
  return fire !== undefined && fireLow(b, s, id, tick) ? `${id}@${fire.lit}` : undefined;
}

/** The fires that a `tend` step of an active quest asks the player to keep. */
export function tendedFires(b: Bundle, s: PublicState): Set<string> {
  const out = new Set<string>();
  for (const [id, state] of Object.entries(s.player.quests)) {
    if (state !== 'active') continue;
    for (const st of b.quests[id]?.steps ?? []) if (st.kind === 'tend') out.add(st.fire);
  }
  return out;
}

/**
 * The fire warning to open now (G31), if any: a fire an active tend step names, in the
 * last minutes of a burn not yet warned of, while that fire still wants wood for the night
 * it keeps (`wantsWood`), wherever the player stands: the night is theirs to keep, so the
 * screen does not decide. A burn whose wood reaches dawn goes out at dawn with the night
 * kept, so it is not warned of. The fire the player kindles is one of these by the word
 * `own`; it needs no prop on the map. Sorted, so the same fire warns first on every replay.
 */
export function fireWarning(
  b: Bundle,
  s: PublicState,
  tick: number,
  warned: ReadonlySet<string>,
): { key: string; id: string; name: string } | undefined {
  for (const id of [...tendedFires(b, s)].sort()) {
    const key = fireWarnKey(b, s, id, tick);
    if (key === undefined || warned.has(key) || !wantsWood(b, s, id, tick)) continue;
    return { key, id, name: fireName(id) };
  }
  return undefined;
}

/**
 * Whether a tend step's fire still wants wood for the night it keeps: its vigil does not hold,
 * it burns, it was lit by that night's dusk, and its wood falls short of that dawn. Only then
 * does the journal count logs (`tendLine`) and the running-low warning open (`fireWarning`).
 */
export function wantsWood(b: Bundle, s: PublicState, id: string, tick: number): boolean {
  const fire = fireOf(s, id);
  return (
    fire !== undefined &&
    !tendHolds(b, s, id, tick) &&
    fire.until > tick &&
    fire.lit <= vigilDusk(b, tick) &&
    logsToDawn(b, s, id, tick) > 0
  );
}

/**
 * The logs a fire still needs to burn until the dawn of the night it keeps: the night
 * under way, or by day the one that comes next. 0 when its wood already reaches dawn.
 * A log of the player's own fire is the one it was kindled with, shorter on deeper ground.
 */
export function logsToDawn(b: Bundle, s: PublicState, id: string, tick: number): number {
  const until = fireOf(s, id)?.until ?? tick;
  const dawn = nightEnds(b, vigilDusk(b, tick));
  return dawn > until ? idivUp(dawn - until, logMsOf(b, s, id)) : 0;
}

/** The dusk a vigil kept now belongs to: the last one while it is dark, the next one by day. */
function vigilDusk(b: Bundle, tick: number): number {
  return isNight(b, tick) ? lastDusk(b, tick) : nightFalls(b, tick);
}

/**
 * The game clock of the first minute that starts at or after `tick` ("21:00"), so a time the
 * player may act from is never shown early. text.ts's clock, kept here: text.ts imports this file.
 */
function clockFrom(b: Bundle, tick: number): string {
  const m = minuteOfDay(b, tick);
  const from = minuteOfDay(b, tick - 1) === m ? (m + 1) % (24 * 60) : m;
  return `${Math.floor(from / 60)}:${String(from % 60).padStart(2, '0')}`;
}

/** The clock time from which a fire too full for a whole log takes the next one ("21:00"); undefined while one fits now. */
export function nextLogClock(b: Bundle, s: PublicState, id: string, tick: number): string | undefined {
  const next = nextLogAt(b, s, id, tick);
  return next > tick ? clockFrom(b, next) : undefined;
}

/**
 * How the night of a fire is lost, if it is: `out` in the night when the fire that burned
 * at its dusk has gone out (the kernel tells that `fire_out`), `late` while a fire lit after
 * that dusk burns (it cannot keep the night), and `past` by day after a night the fire went
 * out in, until the next dusk. Undefined while the night can still be kept, once it was
 * kept, and from the next dusk on, which starts clean.
 */
export function nightLost(b: Bundle, s: PublicState, id: string, tick: number): 'out' | 'late' | 'past' | undefined {
  const fire = fireOf(s, id);
  const dusk = lastDusk(b, tick);
  if (fire === undefined || fire.until < dusk || tendHolds(b, s, id, tick)) return undefined;
  if (!isNight(b, tick)) return fire.until < nightEnds(b, dusk) ? 'past' : undefined;
  if (fire.until <= tick) return 'out';
  return fire.lit > dusk ? 'late' : undefined;
}

/** Whether a feed of a kept fire lit it, or fed it, after its night was lost: that is answered plainly, never cheered. */
export function feedTooLate(b: Bundle, s: PublicState, id: string, tick: number): boolean {
  return tendedFires(b, s).has(id) && nightLost(b, s, id, tick) === 'late';
}

const LOST = { out: 'it went out, tonight is lost', late: 'tonight is lost', past: 'it went out in the night' } as const;

/**
 * The journal line of a tend step: "Keep the <name> burning until dawn", and while the
 * vigil does not hold, what it still needs - lighting before dusk when the fire is out
 * or was lit after dark began (saying so while its night is lost, `nightLost`), else the
 * logs that carry it to dawn, and while the fire is too full for a whole log, the time the
 * next one fits (the kernel refuses it before). A fire with wood to dawn still waits for
 * it: the vigil holds only once dawn has come.
 *
 * The player's own fire says no count and no clock (NEXT 21b): its log is shorter the deeper
 * the ground it stands on, so a number of logs would tell the danger level (G30, CR-38).
 * It asks for wood while it needs it and no more.
 */
export function tendLine(b: Bundle, s: PublicState, id: string, tick: number): { text: string; done: boolean } {
  const text = `Keep the ${fireName(id)} burning until dawn`;
  if (tendHolds(b, s, id, tick)) return { text, done: true };
  const lost = nightLost(b, s, id, tick);
  if (lost !== undefined) return { text: `${text} - ${LOST[lost]}: light it before dusk`, done: false };
  const fire = fireOf(s, id);
  if (fire === undefined || fire.until <= tick || fire.lit > vigilDusk(b, tick)) return { text: `${text} - light it before dusk`, done: false };
  if (logsToDawn(b, s, id, tick) === 0) return { text: `${text} - it has the wood: wait for dawn`, done: false };
  if (id === OWN_FIRE) return { text: `${text} - it still needs wood`, done: false };
  const n = logsToDawn(b, s, id, tick);
  const at = nextLogClock(b, s, id, tick);
  const when = at === undefined ? '' : `, the next at ${at}`;
  return { text: `${text} - fed to reach dawn: ${n} more ${n === 1 ? 'log' : 'logs'}${when}`, done: false };
}

/** Whether a prop's note and sign can be read now: always, unless it is lit by a fire that does not burn (`lit_by`). */
export function readable(s: PublicState, litBy: string | undefined, tick: number): boolean {
  return litBy === undefined || fireBurns(s, litBy, tick);
}

/** What looking at an unlit `lit_by` prop says. */
export const TOO_DARK = 'Too dark to read.';

/** The share of a 64 px wide fire ring the kit's rings are drawn at since 19.12 (51 art px across, the painted ring's own width, tools/src/kit/object-sizes.ts): what stands over the ring in code is drawn at it too. */
export const FIRE_SHARE = 51 / 64;
/** A fire laid by hand on open ground: a log is a little over half a body long, and the burnt logs it leaves are the same wood. */
export const OWN_FIRE_FIT = 0.88;

/** How far over the ring's foot each part of a fire starts, in world units (4 art px). */
export const FIRE_RISE = { flame: 3 * FIRE_SHARE, light: 4 * FIRE_SHARE, sparks: 6 * FIRE_SHARE, pop: 7 * FIRE_SHARE, smoke: 12 * FIRE_SHARE } as const;

/**
 * A fire drawn as its own piece in place of the ring (#1602), keyed by the map prop's sprite, which is the cold piece: burning, it wears `base` and its drawn `flames` stand in it.
 * World units. `dx`, `dy` move the piece's foot from the tile's bottom middle; `flame` and `rise` are over that foot.
 */
export interface FireLook {
  base: string;
  flames: readonly string[];
  dx: number;
  dy: number;
  flame: number;
  rise: { light: number; sparks: number; pop: number; smoke: number };
}

export const FIRE_LOOKS: Readonly<Record<string, FireLook>> = {
  // the town's basket (the owner, 21.12): its foot stands where the painted well's did
  'core/base-kit:props/town_fire_low_cold': {
    base: 'core/base-kit:props/town_fire_low_base',
    flames: ['a', 'b', 'c'].map((n) => `core/base-kit:props/flame_licking_${n}`),
    dx: 0.75,
    dy: -6.5,
    flame: 10.2,
    rise: { light: 10.5, sparks: 14.8, pop: 15.8, smoke: 17.8 },
  },
};

/** Project a ground pose at the foot row of the tile's drawing. */
export const LOG_FOOT = 0.4;
export const HAND_FIRE_FLAME_LIFT = FIRE_RISE.flame;

export function logCentre(at: readonly [number, number], { x, y }: LogLie, tilePx: number): readonly [number, number] {
  return [(at[0] + 0.5 + x / 16) * tilePx, (at[1] + 0.5 + y / 16 + LOG_FOOT) * tilePx];
}

export interface FireSpot {
  x: number;
  bottom: number;
  flameY: number;
  lightY: number;
  sparksY: number;
  smokeY: number;
  /** the sprite's depth, which the flame, sparks and smoke stand just above */
  depth: number;
  flameDepth: number;
  sparksDepth: number;
  smokeDepth: number;
}

/** The parts of a fire on `tile` of `tilePx` pixels: a fire kindled a row lower draws, and smokes, from its own row. */
export function fireSpot(tile: readonly [number, number], tilePx: number, lie?: readonly LogLie[]): FireSpot {
  const [first, second] = lie ?? DEFAULT_LOG_LIES;
  const pose = first ?? DEFAULT_LOG_LIES[0]!;
  const meeting = second && logMeeting(pose, second);
  const anchor = meeting
    ? { ...pose, x: meeting.x / meeting.denominator, y: meeting.y / meeting.denominator }
    : pose;
  const [x, foot] = logCentre(tile, anchor, tilePx);
  const bottom = foot + HAND_FIRE_FLAME_LIFT;
  const depth = (tile[1] + 1 + anchor.y / 16) * tilePx;
  return {
    x,
    bottom,
    flameY: bottom - FIRE_RISE.flame,
    lightY: bottom - FIRE_RISE.light,
    sparksY: bottom - FIRE_RISE.sparks,
    smokeY: bottom - FIRE_RISE.smoke,
    depth,
    flameDepth: depth + 0.01,
    sparksDepth: depth + 0.02,
    smokeDepth: depth + 0.005,
  };
}
