/**
 * The wild brain (HUNTING 2 and 3): the noticing count and the states, one think step at a time.
 * `think` changes the one animal it is given and nothing else; every other member of its group is read
 * through the view. No float, no clock and no draw but the public behaviour draw (`roll`).
 */
import { idiv } from '../num';
import { drinkWindow, tripFromWater, tripToWater } from './drink';
import { avoids, followTarget, regroupTarget, regroups } from './groups';
import { type Field, type PreferStep, boltPath, fleeMap, homeMap, landingPath, nextTile, NEIGHBOURS, ringTiles, stepToward, valueAt, homeStep } from './paths';
import { type Notice, d2, hearsNoise, notices, threshold } from './senses';
import { airWay, coverUnder, crownUp } from './shelter';
import {
  type Creature,
  type Noise,
  type ThinkOut,
  type Tile,
  type WildKind,
  type WildState,
  type WildView,
  THINK_MS,
  WILD,
  awake,
  roll,
} from './types';

export { threshold };

/** What ALERT turns into for a kind; before the fight a defender and a hunter only bluff (HUNTING 11, question 1). */
export function tierState(kind: WildKind, fight = false): WildState {
  if (kind.tier === 'flee') return 'FLEE';
  if (!fight) return 'ALERT';
  return kind.tier === 'defend' ? 'DEFEND' : 'STALK';
}

/** Whole tiles to move at a pace this think, the rest carried in `credit` so pace stays integer. */
export function stepsToMove(c: Creature, paceMs: number): number {
  const total = c.credit + THINK_MS;
  const n = idiv(total, paceMs);
  c.credit = total - n * paceMs;
  return n;
}

/** The quiet state after IDLE, by the kind's weights (BEHAVIOUR 1). */
export function nextQuiet(kind: WildKind, c: Creature, view: WildView): WildState {
  const x = roll(c, view, 100);
  if (x < kind.weights.idle) return 'IDLE';
  if (x < kind.weights.idle + kind.weights.graze) return 'GRAZE';
  return 'WANDER';
}

function same(a: Tile, b: Tile): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

function faceToward(c: Creature, to: Tile): void {
  const dx = to[0] - c.at[0];
  const dy = to[1] - c.at[1];
  if (dx === 0 && dy === 0) return;
  c.face = Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
}

function moveTo(c: Creature, t: Tile): void {
  c.face = [t[0] - c.at[0], t[1] - c.at[1]];
  c.at = [t[0], t[1]];
  (c.trail ??= []).push([t[0], t[1]]);
}

function enter(c: Creature, s: WildState, view: WildView): void {
  c.state = s;
  c.since = view.tick;
  c.credit = 0;
  delete c.up;
  delete c.beats;
  delete c.back;
  delete c.glance;
  delete c.thunderUp;
  delete c.runLeft;
  delete c.bolt;
  delete c.landing;
  delete c.dash;
  delete c.turn;
  delete c.drink;
  delete c.way;
  delete c.roof;
}

function enterQuiet(kind: WildKind, c: Creature, s: WildState, view: WildView, regroup = false): void {
  // one that shelters from the rain stands and feeds at its tree
  if (s === 'WANDER' && c.cover) s = 'IDLE';
  if (s === 'WANDER') {
    const target = wanderTarget(kind, c, view, regroup);
    if (!target) {
      // A stray past its roam (a flight, the spread of one) has no WANDER tile left: it walks home.
      if (d2(c.at, view.anchorAt) > kind.roam * kind.roam) return homeward(kind, c, view);
      return enterQuiet(kind, c, 'IDLE', view);
    }
    enter(c, 'WANDER', view);
    c.target = [target[0], target[1]];
    return;
  }
  enter(c, s, view);
  delete c.target;
  if (s === 'IDLE') c.left = 2 + roll(c, view, 5);
  if (s === 'GRAZE') {
    c.beats = 1 + roll(c, view, 3);
    c.left = 4 + roll(c, view, 9);
    c.up = 0;
  }
}

/** A WANDER target (HUNTING 2): 3 to 8 tiles away inside the roam circle, open, out of the avoided ring. */
function wanderTarget(kind: WildKind, c: Creature, view: WildView, regroup: boolean): Tile | undefined {
  if (view.leader && kind.group !== 'solitary') return followTarget(kind, c, view.leader, view);
  if (regroup) return regroupTarget(c, view);
  const choices = ringTiles(c.at, 3, 8).filter(
    (t) => view.open(t[0], t[1]) && d2(t, view.anchorAt) <= kind.roam * kind.roam && !avoids(c, view.tick, t),
  );
  return choices.length ? choices[roll(c, view, choices.length)] : undefined;
}

function enterAlert(kind: WildKind, c: Creature, src: Tile, view: WildView, out: ThinkOut, glance = false): void {
  enter(c, 'ALERT', view);
  c.count = 0;
  c.left = WILD.alertQuiet;
  c.src = [src[0], src[1]];
  faceToward(c, src);
  if (glance) c.glance = true;
  else if (kind.alarm > 0) out.alarm = kind.alarm;
  out.events.push({ e: 'alert', id: c.id });
}

/** An animal whose head went up at something else (`glance`) senses the threat itself: it makes the call it did not make then, and its group may copy it. */
function warn(kind: WildKind, c: Creature, out: ThinkOut): void {
  if (!c.glance) return;
  delete c.glance;
  if (kind.alarm > 0) out.alarm = kind.alarm;
}

function enterFlee(
  kind: WildKind,
  c: Creature,
  src: Tile,
  view: WildView,
  out: ThinkOut,
  options?: { flushed?: true; scareTick?: number },
): void {
  enter(c, 'FLEE', view);
  c.count = 0;
  c.left = WILD.fleeLost;
  c.runLeft = WILD.fleeMax;
  delete c.fleeEnd;
  c.src = [src[0], src[1]];
  c.scareTick = options?.scareTick ?? view.tick;
  c.from = [c.at[0], c.at[1]];
  delete c.target;
  delete c.cover;
  // A burrower startled this close to its den would be gone before it moved, so it dashes first: some tiles away from
  // the threat with one wide turn, then flat in the grass where the dash ends. The dash is a floor, and the think that
  // reaches it is run out at the full pace: a last stride of one tile would be drawn as a crawl. One flushed out of its
  // den runs on.
  if (kind.flight === 'burrow' && !options?.flushed && d2(c.at, view.anchorAt) < WILD.dash * WILD.dash) c.dash = WILD.dash + roll(c, view, WILD.dashMore);
  out.fledFrom = c.from;
  out.events.push({ e: 'flee', id: c.id });
  flee(kind, c, view, out);
}

function goTier(kind: WildKind, c: Creature, src: Tile, view: WildView, out: ThinkOut, options?: { scareTick: number }): void {
  const s = tierState(kind, view.fight);
  if (s === 'FLEE') return enterFlee(kind, c, src, view, out, options);
  if (s === 'ALERT') {
    if (c.state === 'ALERT' && !c.back) {
      c.left = WILD.alertQuiet;
      c.src = [src[0], src[1]];
      faceToward(c, src);
      return warn(kind, c, out);
    }
    return enterAlert(kind, c, src, view, out);
  }
  enter(c, s, view);
  c.count = 0;
  c.left = s === 'STALK' ? 0 : WILD.giveUp;
  c.src = [src[0], src[1]];
  faceToward(c, src);
}

/**
 * Goes to its rest: a burrower into its den, and any kind out of its hours off the map at its anchor, a form in the grass, a
 * perch, the river's bed (DECISIONS 2026-10-30: the night empties the day's animals, it is not a visible sleep).
 */
function rest(kind: WildKind, c: Creature, view: WildView): void {
  enter(c, 'SLEEP', view);
  delete c.target;
  delete c.src;
  delete c.cover;
  c.count = 0;
  c.left = 0;
  if (kind.flight === 'burrow' || !awake(kind, view.hour)) c.under = true;
}

function homeward(kind: WildKind, c: Creature, view: WildView): void {
  if (same(c.at, view.anchorAt)) return awake(kind, view.hour) ? enterQuiet(kind, c, 'IDLE', view) : rest(kind, c, view);
  enter(c, 'RETURN', view);
  delete c.src;
  delete c.cover;
  c.target = [view.anchorAt[0], view.anchorAt[1]];
}

/** A step straight toward a target: the open neighbour that brings it closest; none at a low point. */
function towardStep(c: Creature, target: Tile, view: WildView, prefer?: PreferStep): Tile | undefined {
  let best: Tile | undefined;
  let near = d2(c.at, target);
  for (const [dx, dy] of NEIGHBOURS) {
    const t: Tile = [c.at[0] + dx, c.at[1] + dy];
    const dd = d2(t, target);
    if (view.open(t[0], t[1]) && (dd < near || (best && dd === near && prefer?.(t, best)))) {
      best = t;
      near = dd;
    }
  }
  return best;
}

/**
 * Walks toward the target at a pace: down its breadth-first map, or a straight step when the target lies
 * past the map's box; 'there' on it, 'stuck' when neither leads closer, else 'on'.
 */
function walk(c: Creature, target: Tile, paceMs: number, view: WildView, stopShort = false): 'there' | 'stuck' | 'on' {
  // Among equally short routes, make progress along the larger offset first. Draw when both are equally direct.
  const prefer: PreferStep | undefined = c.state === 'WANDER' ? (candidate, best) => {
    const closer = d2(candidate, target) - d2(best, target);
    return closer === 0 ? roll(c, view, 2) === 0 : closer < 0;
  } : undefined;
  const n = stepsToMove(c, paceMs);
  for (let i = 0; i < n; i++) {
    if (same(c.at, target)) break;
    const t = stepToward(view.open, c.at, target, prefer) ?? towardStep(c, target, view, prefer);
    if (!t) return 'stuck';
    if (stopShort && same(t, target)) break;
    moveTo(c, t);
  }
  return same(c.at, target) ? 'there' : 'on';
}

/** A step straight away from the threat when it stands outside the map's box. */
function awayStep(c: Creature, src: Tile, view: WildView): Tile | undefined {
  let best: Tile | undefined;
  let far = d2(c.at, src);
  for (const [dx, dy] of NEIGHBOURS) {
    const t: Tile = [c.at[0] + dx, c.at[1] + dy];
    if (view.open(t[0], t[1]) && d2(t, src) > far) {
      best = t;
      far = d2(t, src);
    }
  }
  return best;
}

/**
 * The wide turn of a dash: for two of its tiles a step across the way it was running, never one that brings the threat
 * nearer. The side is drawn when the turn starts.
 */
function turnStep(c: Creature, src: Tile, view: WildView): Tile | undefined {
  if (c.dash! <= WILD.turnLeft || c.dash! > WILD.turnLeft + WILD.turnTiles) return undefined;
  if (!c.turn) c.turn = roll(c, view, 2) ? [c.face[1], c.face[0]] : [0 - c.face[1], 0 - c.face[0]];
  const other: Tile = [0 - c.turn[0], 0 - c.turn[1]];
  for (const way of [c.turn, other]) {
    const t: Tile = [c.at[0] + way[0], c.at[1] + way[1]];
    if (view.open(t[0], t[1]) && d2(t, src) >= d2(c.at, src)) {
      // the second tile of the turn keeps the side of the first
      c.turn = [way[0], way[1]];
      return t;
    }
  }
  return undefined;
}

/** Enters a tile of a flight and counts it off a dash. */
function flightStep(c: Creature, t: Tile): void {
  moveTo(c, t);
  if (c.dash !== undefined) c.dash -= 1;
}

/**
 * One think of FLEE's run at the run's pace (HUNTING 2; BEHAVIOUR 1, flight): a burrower down its home
 * map while the threat is not between, else down the flee map, which is also where a dash runs. `home`:
 * it stands at its den; `homing`: it ran toward the den this step, so the distance end does not cut the
 * run home short; `spare`: no tile led on, with this many steps of the think's pace unused.
 */
function run(kind: WildKind, c: Creature, view: WildView): { home: boolean; homing: boolean; spare?: number } {
  const src = c.src ?? view.anchorAt;
  const map: Field = fleeMap(view.open, src, c.at, kind.sight + 6);
  const home = kind.flight === 'burrow' && c.dash === undefined ? homeMap(view.open, view.anchorAt, c.at, kind.roam + 4) : undefined;
  let went = false;
  const n = stepsToMove(c, view.pace.run);
  // At the cap also check the next tile in case the last stride landed at a dead end.
  const checks = n + (c.runLeft === 0 ? 1 : 0);
  for (let i = 0; i < checks; i++) {
    if (home && same(c.at, view.anchorAt)) break;
    const denStep = home ? homeStep(home, c.at, src, view.open) : undefined;
    // a map that does not reach the animal (the threat cut off from its ground, or past the box) leaves a straight step away
    const t = denStep
      ?? (c.dash === undefined ? undefined : turnStep(c, src, view))
      ?? (valueAt(map, c.at[0], c.at[1]) === map.none ? awayStep(c, src, view) : nextTile(map, c.at, view.open));
    if (!t) return { home: false, homing: went, spare: n - i };
    if (i === n) break;
    if (denStep) went = true;
    flightStep(c, t);
  }
  return { home: !!home && same(c.at, view.anchorAt), homing: went };
}

function boltOpen(view: WildView, src: Tile, t: Tile): boolean {
  return d2(t, src) >= WILD.boltClearance * WILD.boltClearance && view.open(t[0], t[1]);
}

/** Runs up to `n` tiles of a bolt. It ends the flight where the bolt ends or is shut, or uses up the dash of a dashing animal. A flier on its way to open ground is over the threat's head and is not shut out by it. */
function runBolt(kind: WildKind, c: Creature, view: WildView, path: Tile[], n: number): void {
  const src = c.src ?? view.anchorAt;
  let shut = false;
  let spare = n;
  for (; spare > 0 && path.length; spare--) {
    const t = path.pop()!;
    shut = c.landing ? !view.open(t[0], t[1]) : !boltOpen(view, src, t);
    if (shut) break;
    flightStep(c, t);
  }
  if (!shut && path.length) return;
  if (c.dash === undefined) return comeDown(kind, c, view, c.landing?.capped ?? true, spare);
  c.dash = 0;
}

/** Gone to ground: into its den, or flat in the grass where a dash ended. `thinkUnder` brings it out at the den. */
function toGround(kind: WildKind, c: Creature, view: WildView, out: ThinkOut): void {
  rest(kind, c, view);
  c.left = WILD.denStay;
  c.avoidUntil = view.tick + WILD.avoidSteps * THINK_MS;
  out.events.push({ e: 'home', id: c.id });
}

/**
 * One think of FLEE. An animal caught where no tile leads on bolts out past the threat in the same think, or ends the
 * flight when there is no way out; it never waits in place. One that goes to ground does so in a think in which it has
 * not moved, since it is hidden at once and its last tiles are seen first.
 */
function flee(kind: WildKind, c: Creature, view: WildView, out: ThinkOut): void {
  if (c.dash !== undefined && c.dash <= 0) return toGround(kind, c, view, out);
  const src = c.src ?? view.anchorAt;
  const reach = kind.sight + WILD.fleeExtra;
  if (c.bolt) return runBolt(kind, c, view, c.bolt, stepsToMove(c, view.pace.run));
  const went = run(kind, c, view);
  if (went.home) {
    if (!c.trail?.length) toGround(kind, c, view, out);
    return;
  }
  if (c.dash === undefined) {
    if (!went.homing && (d2(c.at, src) >= reach * reach || c.left <= 0)) return comeDown(kind, c, view);
    if (went.spare === undefined && c.runLeft !== 0) return;
  } else if (went.spare === undefined) return;
  const path = went.spare !== undefined && c.src ? boltPath((x, y) => boltOpen(view, src, [x, y]), c.at, src, reach) : undefined;
  if (path) {
    c.bolt = path;
    return runBolt(kind, c, view, path, went.spare!);
  }
  if (c.dash === undefined) return comeDown(kind, c, view, true, went.spare);
  // cornered in its dash: it drops flat where it is
  c.dash = 0;
  if (!c.trail?.length) toGround(kind, c, view, out);
}

/**
 * Ends a flight. A flier over a wall or water flies on to the nearest ground it can stand on, with the `spare` tiles of this think
 * and then the next, and its flight ends there: round the threat, or over it when it is too close to go round.
 */
function comeDown(kind: WildKind, c: Creature, view: WildView, capped = false, spare = 0): void {
  const { lands } = view;
  if (lands && !c.landing && !lands(c.at[0], c.at[1])) {
    const src = c.src ?? view.anchorAt;
    const clear = (x: number, y: number) => boltOpen(view, src, [x, y]);
    const down = (x: number, y: number) => clear(x, y) && lands(x, y);
    const path = landingPath(clear, down, c.at, WILD.landingTiles) ?? landingPath(view.open, down, c.at, WILD.landingTiles);
    if (path) {
      c.bolt = path;
      c.landing = { capped };
      return runBolt(kind, c, view, path, spare);
    }
  }
  endFlee(kind, c, view, capped);
}

function endFlee(kind: WildKind, c: Creature, view: WildView, capped = false): void {
  c.avoidUntil = view.tick + WILD.avoidSteps * THINK_MS;
  if (capped && c.src) c.fleeEnd = { at: c.at, dd: d2(c.at, c.src) };
  c.count = 0;
  if (kind.looksBack) {
    enter(c, 'ALERT', view);
    c.back = true;
    c.left = WILD.backSteps;
    if (c.src) faceToward(c, c.src);
    return;
  }
  enterQuiet(kind, c, 'WANDER', view, regroups(kind));
}

/** Measure an approach from where the capped flight stopped. */
function canFlee(c: Creature, src: Tile): boolean {
  return !c.fleeEnd || d2(c.fleeEnd.at, src) < c.fleeEnd.dd;
}

/** Whether a work blow is the first the animal hears of the work on that tree or rock; from it on, and with every blow after it, the work there is known for `WILD.workKnown` more steps. */
function firstBlow(c: Creature, at: Tile, tick: number): boolean {
  const works = (c.knownWork ?? []).filter((w) => w.until > tick);
  const known = works.find((w) => w.at[0] === at[0] && w.at[1] === at[1]);
  const until = tick + WILD.workKnown * THINK_MS;
  if (known) known.until = until;
  else works.push({ at: [at[0], at[1]], until });
  c.knownWork = works;
  return !known;
}

/** The loudest sound besides the player's gait that the animal hears this step. Of the blows at one tree or rock only the first counts (`firstBlow`). */
function heardNoise(kind: WildKind, c: Creature, view: WildView): Noise | undefined {
  let best: Noise | undefined;
  for (const n of view.noises) {
    if (!hearsNoise(kind, c, n.at, n.r)) continue;
    if (n.work && !firstBlow(c, n.at, view.tick)) continue;
    if (!best || n.r > best.r) best = n;
  }
  return best;
}

/**
 * A group member within 8 tiles in a state, read and never written (HUNTING 2; question 10 default A). One that only raised its head
 * at something else (`glance`) is not copied: it would be copied back, and a group would keep itself alert with nothing there.
 */
function kinIn(kind: WildKind, c: Creature, view: WildView, s: WildState, accepts?: (kin: Creature) => boolean): Creature | undefined {
  if (kind.group === 'solitary') return undefined;
  const reach = WILD.spread * WILD.spread;
  for (const k of view.kin) {
    if (k.id !== c.id && !k.under && !k.glance && k.state === s && d2(k.at, c.at) <= reach && (!accepts || accepts(k))) return k;
  }
  return undefined;
}

/** Gone to ground: out at its waking hour once nobody is within a walk's hearing of the mouth for 8 steps. */
function thinkUnder(kind: WildKind, c: Creature, view: WildView, out: ThinkOut): void {
  if (c.flushed) {
    const at = c.flushed;
    delete c.flushed;
    c.under = false;
    c.at = [at[0], at[1]];
    return enterFlee(kind, c, view.player?.at ?? view.anchorAt, view, out, { flushed: true });
  }
  if (!awake(kind, view.hour)) return;
  const p = view.player;
  const ear = WILD.walkNoise + kind.ear;
  if (p && !p.asleep && d2(p.at, view.anchorAt) <= ear * ear) {
    c.left = WILD.denStay;
    return;
  }
  if (c.left > 0) c.left -= 1;
  if (c.left > 0) return;
  c.under = false;
  c.at = [view.anchorAt[0], view.anchorAt[1]];
  out.events.push({ e: 'out', id: c.id });
  enterQuiet(kind, c, 'WANDER', view);
}

/** A tileless scare leaves the animal's quiet beat, target and sense of the player in place. */
function thunderGlance(c: Creature, view: WildView, out: ThinkOut): boolean {
  if (view.thunder) {
    c.thunderUp = view.tick + WILD.alertQuiet * THINK_MS;
    // This animal heard the same scare as its fleeing kin and has already answered it.
    if (view.thunder.near) c.scareTick = Math.max(c.scareTick ?? 0, view.thunder.tick);
    out.events.push({ e: 'alert', id: c.id });
  }
  return c.thunderUp !== undefined;
}

function hearThunder(kind: WildKind, c: Creature, view: WildView, out: ThinkOut, n?: Notice, sound?: Noise): boolean {
  if (c.state === 'FLEE' || c.state === 'STALK' || c.state === 'CHASE' || c.state === 'DEFEND') return false;
  const sheltered = c.under || (!!c.cover && !!view.rain && same(c.at, c.cover));
  const strike = view.thunder;
  if (strike?.near && kind.tier !== 'hunt' && !sheltered && (c.state !== 'ROOST' || awake(kind, view.hour))) {
    // Run away from the tile behind the animal, carrying its heading into the existing flight rules.
    const behind: Tile = [c.at[0] - c.face[0], c.at[1] - c.face[1]];
    goTier(kind, c, behind, view, out, { scareTick: strike.tick });
    return true;
  }
  return c.state !== 'ALERT' && !n && !sound && thunderGlance(c, view, out);
}

/** A distant animal hears thunder without waking into the ordinary simulation. */
export function thinkThunder(kind: WildKind, c: Creature, view: WildView): ThinkOut {
  const out: ThinkOut = { events: [] };
  delete c.trail;
  hearThunder(kind, c, view, out);
  return out;
}

/** One think step of one animal. Changes `c` only. */
export function think(kind: WildKind, c: Creature, view: WildView): ThinkOut {
  const out: ThinkOut = { events: [] };
  delete c.trail;
  if (c.thunderUp !== undefined && view.tick >= c.thunderUp) delete c.thunderUp;
  if (c.under && c.state !== 'ROOST') {
    if (c.flushed || !thunderGlance(c, view, out)) thinkUnder(kind, c, view, out);
    return out;
  }
  const isAwake = awake(kind, view.hour);
  const n: Notice | undefined = notices(kind, c, view);
  // A threat that is still here must approach even after the avoided ring expires.
  if (c.fleeEnd && !n && view.tick >= (c.avoidUntil ?? 0)) delete c.fleeEnd;
  c.count = n ? c.count + 1 : 0;
  const p = view.player;
  const sound = heardNoise(kind, c, view);
  const playerLoud = !!p && !p.asleep && p.noise >= WILD.loud && !!hearsNoise(kind, c, p.at, p.noise);
  const loud = !!view.hit || playerLoud || (!!sound && sound.r >= WILD.loud);
  const loudAt: Tile | undefined = view.hit || playerLoud ? p?.at : sound?.at;
  if ((!loud || !loudAt) && (view.thunder || c.thunderUp !== undefined) && hearThunder(kind, c, view, out, n, sound)) return out;

  switch (c.state) {
    case 'SLEEP':
    case 'IDLE':
    case 'GRAZE':
    case 'WANDER':
    case 'DRINK':
    case 'RETURN': {
      const listens = c.state !== 'RETURN' || kind.tier === 'flee';
      if (!listens || !react(kind, c, view, out, n, sound, loud ? loudAt : undefined)) quiet(kind, c, view, isAwake);
      return out;
    }
    case 'ALERT': {
      if (loud && loudAt) {
        goTier(kind, c, loudAt, view, out);
        return out;
      }
      const fleeFrom = kinThreat(kind, c, view);
      if (fleeFrom) {
        enterFlee(kind, c, fleeFrom.at, view, out, { scareTick: fleeFrom.tick });
        return out;
      }
      if (n) {
        c.src = [n.at[0], n.at[1]];
        warn(kind, c, out);
      }
      if (c.src) faceToward(c, c.src);
      if (c.back) {
        c.left -= 1;
        if (c.left <= 0) enterQuiet(kind, c, 'WANDER', view, regroups(kind));
        return out;
      }
      if (n) {
        c.left = WILD.alertQuiet;
        if (c.count >= WILD.alertMore && canFlee(c, n.at)) goTier(kind, c, n.at, view, out);
        return out;
      }
      c.left -= 1;
      if (c.left <= 0) {
        delete c.src;
        enterQuiet(kind, c, 'IDLE', view);
        out.events.push({ e: 'calm', id: c.id });
      }
      return out;
    }
    case 'FLEE': {
      c.runLeft = Math.max(0, (c.runLeft ?? WILD.fleeMax) - 1);
      if (n) {
        if (!c.src || !same(c.src, n.at)) c.scareTick = view.tick;
        c.src = [n.at[0], n.at[1]];
        c.left = WILD.fleeLost;
      } else c.left -= 1;
      flee(kind, c, view, out);
      return out;
    }
    case 'ROOST':
      roost(kind, c, view, out, n, loud ? loudAt : undefined);
      return out;
    case 'DEFEND': {
      if (!n) homeward(kind, c, view);
      else faceToward(c, n.at);
      return out;
    }
    case 'STALK':
    case 'CHASE':
      hunt(kind, c, view, n);
      return out;
  }
}

/**
 * The scare a kin in flight hands on, with the tick it was first sensed. That tick travels with it unchanged, and an animal takes over
 * only a scare newer than the last one it fled from, wherever that was: so a scare runs through a group once and then ends.
 */
function kinThreat(kind: WildKind, c: Creature, view: WildView): { at: Tile; tick: number } | undefined {
  if (kind.tier !== 'flee') return undefined;
  const scareOf = (kin: Creature): number => kin.scareTick ?? kin.since;
  const fleeing = kinIn(kind, c, view, 'FLEE', (kin) => c.scareTick === undefined || scareOf(kin) > c.scareTick);
  if (!fleeing) return undefined;
  const at = fleeing.src ?? fleeing.at;
  return canFlee(c, at) ? { at, tick: scareOf(fleeing) } : undefined;
}

/**
 * What moves a quiet animal, most pressing first: a hit or a loud noise to the tier's state, a group
 * member fleeing within 8 to FLEE, the noticing count to ALERT (asleep, any sense at once), another
 * kind's alarm or a work blow to ALERT, a group member alert within 8 to ALERT. False when nothing did.
 */
function react(
  kind: WildKind,
  c: Creature,
  view: WildView,
  out: ThinkOut,
  n: Notice | undefined,
  sound: Noise | undefined,
  loudAt: Tile | undefined,
): boolean {
  const fleeFrom = kinThreat(kind, c, view);
  const alerted = kinIn(kind, c, view, 'ALERT');
  if (loudAt) goTier(kind, c, loudAt, view, out);
  else if (fleeFrom) enterFlee(kind, c, fleeFrom.at, view, out, { scareTick: fleeFrom.tick });
  else if (n && (c.state === 'SLEEP' || c.count >= threshold(n.dd, n.r))) enterAlert(kind, c, n.at, view, out);
  else if (sound) enterAlert(kind, c, sound.at, view, out, true);
  else if (alerted?.src) enterAlert(kind, c, alerted.src, view, out, true);
  else return false;
  return true;
}

function beginDrink(kind: WildKind, c: Creature, view: WildView): boolean {
  if (!kind.drink || view.tick < (c.avoidUntil ?? 0)) return false;
  const window = drinkWindow(kind, view);
  if (window === undefined || (c.drankAt !== undefined && c.drankAt >= window)) return false;
  if (d2(c.at, view.anchorAt) > kind.roam * kind.roam) return false;
  c.drankAt = window;
  const trip = tripToWater(kind, c, view);
  if (!trip) return false;
  enter(c, 'DRINK', view);
  delete c.target;
  c.drink = trip;
  c.left = kind.drink.steps;
  if (trip.water && !trip.path.length) faceToward(c, trip.water);
  return true;
}

function drink(kind: WildKind, c: Creature, view: WildView): void {
  let trip = c.drink;
  if (!trip) return homeward(kind, c, view);
  if (trip.water && !trip.path.length) {
    faceToward(c, trip.water);
    c.left -= 1;
    if (c.left > 0) return;
    trip = tripFromWater(kind, c, view);
    if (!trip) return homeward(kind, c, view);
    c.drink = trip;
    c.credit = 0;
  }
  const n = stepsToMove(c, view.pace.walk);
  for (let i = 0; i < n && trip.path.length; i++) {
    const t = trip.path.pop()!;
    if (!view.open(t[0], t[1])) return homeward(kind, c, view);
    moveTo(c, t);
  }
  if (trip.path.length) return;
  if (trip.water) faceToward(c, trip.water);
  else enterQuiet(kind, c, 'IDLE', view);
}

/**
 * Rain, for a quiet animal of a kind that minds it: to its tree, and out from under it when the rain is over. True when that is all it
 * does this think; at its tree it stands and feeds as ever (`enterQuiet` keeps it there), and with no tree to go to it lives as on a dry day.
 */
function shelter(kind: WildKind, c: Creature, view: WildView): boolean {
  if (!kind.shelters) return false;
  if (!view.rain) {
    if (c.coverAfter !== undefined) delete c.coverAfter;
    if (!c.cover) return false;
    delete c.cover;
    enterQuiet(kind, c, 'WANDER', view);
    return true;
  }
  if (!c.cover && view.tick < (c.coverAfter ?? 0)) return false;
  if (kind.shelters === 'up') {
    const tree = crownUp(kind, c, view);
    const way = tree && airWay(c.at, tree, view.open);
    if (!way?.length) return treeless(c, view);
    enter(c, 'ROOST', view);
    delete c.target;
    c.cover = tree;
    c.way = way;
    fly(c, view);
    return true;
  }
  if (c.cover && same(c.at, c.cover) && (c.state === 'IDLE' || c.state === 'GRAZE')) return false;
  // a head raised on the way ends the walk: it looks for the nearest tree again from where it stands
  if (!c.way) {
    const way = coverUnder(kind, c, view);
    if (!way) return treeless(c, view);
    if (c.state !== 'WANDER') enter(c, 'WANDER', view);
    c.way = way;
    c.cover = c.target = way.length ? [way[0]![0], way[0]![1]] : [c.at[0], c.at[1]];
  }
  for (let n = stepsToMove(c, view.pace.walk); n > 0 && c.way.length; n--) {
    const t = c.way.pop()!;
    if (view.open(t[0], t[1])) moveTo(c, t);
    else {
      treeless(c, view);
      break;
    }
  }
  if (!c.cover || !c.way.length) enterQuiet(kind, c, 'IDLE', view);
  return true;
}

/** No tree for it now: it looks again in a while. */
function treeless(c: Creature, view: WildView): false {
  delete c.cover;
  c.coverAfter = view.tick + WILD.coverAgain * THINK_MS;
  return false;
}

/**
 * A bird of a dry day goes up to sit on a roof in its roam, now and then. True when it set off. One with no roof draws nothing, so it lives as it did.
 */
function toRoof(kind: WildKind, c: Creature, view: WildView): boolean {
  if (kind.flight !== 'fly' || !view.roof || view.rain) return false;
  const roof = crownUp(kind, c, view, view.roof);
  // from right beside the house it would rise straight up its wall: it goes from farther off, or another time
  if (!roof || d2(roof, c.at) < WILD.roostFlight * WILD.roostFlight || roll(c, view, WILD.roofOneIn)) return false;
  enter(c, 'ROOST', view);
  delete c.target;
  c.cover = roof;
  c.roof = true;
  c.left = WILD.roofStay + roll(c, view, WILD.roofMore);
  c.way = airWay(c.at, roof, view.open);
  fly(c, view);
  return true;
}

/** Flies this think's part of a bird's way through the air. */
function fly(c: Creature, view: WildView): void {
  for (let n = stepsToMove(c, view.pace.run); n > 0 && c.way?.length; n--) moveTo(c, c.way.pop()!);
}

/**
 * A bird in the rain. It flies to its tree and is in the crown, out of sight, from the think after it got there, so its last tiles are seen. On the wing and
 * in the crown it keeps its senses: what would have put it up from the ground, after the same count, sends it off. When the rain is over it flies down to
 * open ground near by. On a roof (`roof`) it sits in sight for its stay, and nobody on the ground below puts it up: only a loud noise does, or its kin in flight. Rain and its night end the stay.
 */
function roost(kind: WildKind, c: Creature, view: WildView, out: ThinkOut, n: Notice | undefined, loudAt: Tile | undefined): void {
  // out of its hours it sleeps where it sits, as it does at its perch, and comes down in the morning
  const isAwake = awake(kind, view.hour);
  const near = !c.roof && n && c.count >= threshold(n.dd, n.r) + WILD.alertMore && canFlee(c, n.at) ? n.at : undefined;
  const kin = isAwake && !loudAt ? kinThreat(kind, c, view) : undefined;
  const from = isAwake ? loudAt ?? kin?.at ?? near : undefined;
  if (from) {
    c.under = false;
    return enterFlee(kind, c, from, view, out, kin && { scareTick: kin.tick });
  }
  if (c.way?.length) {
    fly(c, view);
    if (!c.way.length && !c.cover) enterQuiet(kind, c, 'IDLE', view);
    return;
  }
  if (c.roof && !view.rain && isAwake && c.left > 0) {
    c.left -= 1;
    return;
  }
  if (c.cover && !c.roof && (view.rain || !isAwake)) {
    c.under = true;
    return;
  }
  delete c.cover;
  delete c.roof;
  c.under = false;
  const lands = view.lands ?? view.open;
  const ground = ringTiles(c.at, WILD.roostFlight, 8).filter((t) => lands(t[0], t[1]) && d2(t, view.anchorAt) <= kind.roam * kind.roam && !avoids(c, view.tick, t));
  c.way = airWay(c.at, ground.length ? ground[roll(c, view, ground.length)]! : view.anchorAt, lands);
  fly(c, view);
  if (!c.way.length) enterQuiet(kind, c, 'IDLE', view);
}

/** The quiet states' own beats when nothing moved them (HUNTING 2). */
function quiet(kind: WildKind, c: Creature, view: WildView, isAwake: boolean): void {
  if (c.state === 'RETURN') {
    // Rest only on arrival. Stuck (walled off from the anchor): awake it stands at IDLE; out of hours it
    // keeps RETURN and tries again next think, never going under where it stands.
    const target = c.target ?? view.anchorAt;
    const went = walk(c, target, view.pace.walk, view);
    if (went === 'there') {
      if (isAwake) enterQuiet(kind, c, 'IDLE', view);
      else rest(kind, c, view);
    } else if (went === 'stuck' && isAwake) enterQuiet(kind, c, 'IDLE', view);
    return;
  }
  if (c.state === 'SLEEP') {
    if (isAwake) enterQuiet(kind, c, 'IDLE', view);
    return;
  }
  if (!isAwake) return homeward(kind, c, view);
  if (shelter(kind, c, view)) return;
  if (c.state === 'DRINK') return drink(kind, c, view);
  if (!c.cover && beginDrink(kind, c, view)) return;
  if (c.state === 'IDLE') {
    c.left -= 1;
    if (c.left <= 0 && !toRoof(kind, c, view)) enterQuiet(kind, c, nextQuiet(kind, c, view), view);
    return;
  }
  if (c.state === 'GRAZE') {
    if (c.up) {
      c.up -= 1;
      if (c.up > 0) return;
      c.beats = (c.beats ?? 1) - 1;
      if (c.beats <= 0) return enterQuiet(kind, c, nextQuiet(kind, c, view), view);
      c.left = 4 + roll(c, view, 9);
      return;
    }
    c.left -= 1;
    if (c.left <= 0) c.up = 2;
    return;
  }
  // WANDER
  if (!c.target || walk(c, c.target, view.pace.walk, view) !== 'on') enterQuiet(kind, c, 'IDLE', view);
}

/**
 * STALK and CHASE (HUNTING 2), reached only once the fight is built: a stalker closes at the sneak and
 * holds while the player faces it, a chaser follows at the walk and never faster, inside its leash.
 */
function hunt(kind: WildKind, c: Creature, view: WildView, n: Notice | undefined): void {
  const p = view.player;
  if (!p || p.asleep) return homeward(kind, c, view);
  const dd = d2(c.at, p.at);
  if (c.state === 'STALK') {
    const faced = p.face[0] * (c.at[0] - p.at[0]) + p.face[1] * (c.at[1] - p.at[1]) > 0;
    if (faced && dd <= WILD.stalkFaced * WILD.stalkFaced) {
      c.left += 1;
      if (c.left >= 2) homeward(kind, c, view);
      return;
    }
    c.left = 0;
    if (dd <= WILD.stalkClose * WILD.stalkClose) {
      enter(c, 'CHASE', view);
      c.left = WILD.giveUp;
      return;
    }
    walk(c, p.at, view.pace.sneak, view, true);
    return;
  }
  if (n) c.left = WILD.giveUp;
  else c.left -= 1;
  if (c.left <= 0 || d2(c.at, view.anchorAt) > WILD.leash * WILD.leash) return homeward(kind, c, view);
  walk(c, p.at, view.pace.walk, view, true);
  faceToward(c, p.at);
}

/**
 * The rest pose after a long gap (more than 64 think steps): O(1) instead of simulating every think.
 * Out of hours at its rest; awake, standing at IDLE where it was, or at the anchor if it strayed; in the rain at its tree.
 */
export function settle(kind: WildKind, c: Creature, view: WildView): void {
  c.count = 0;
  delete c.trail;
  delete c.target;
  delete c.src;
  delete c.cover;
  delete c.coverAfter;
  if (!awake(kind, view.hour)) {
    c.at = [view.anchorAt[0], view.anchorAt[1]];
    rest(kind, c, view);
    return;
  }
  // a bird that was on the wing, to its tree or in a flight, may have been over water or a wall
  if (c.under || c.state === 'ROOST' || (view.lands && !view.lands(c.at[0], c.at[1])) || d2(c.at, view.anchorAt) > kind.roam * kind.roam) c.at = [view.anchorAt[0], view.anchorAt[1]];
  c.under = false;
  enter(c, 'IDLE', view);
  c.left = 2;
  // in the rain it has long been at its tree
  if (!view.rain || !kind.shelters) return;
  const tree = kind.shelters === 'up' ? crownUp(kind, c, view) : coverUnder(kind, c, view)?.[0] ?? (view.shelter?.(c.at[0], c.at[1]) ? c.at : undefined);
  if (!tree) return;
  c.at = [tree[0], tree[1]];
  c.cover = [tree[0], tree[1]];
  if (kind.shelters !== 'up') return;
  enter(c, 'ROOST', view);
  c.under = true;
}
