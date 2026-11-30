/**
 * The wild brain (HUNTING 2 and 3): the noticing count and the states, one think step at a time.
 * `think` changes the one animal it is given and nothing else; every other member of its group is read
 * through the view. No float, no clock and no draw but the public behaviour draw (`roll`).
 */
import { idiv } from '../num';
import { drinkWindow, tripFromWater, tripToWater } from './drink';
import { avoids, followTarget, regroupTarget, regroups } from './groups';
import { type Field, type PreferStep, boltPath, fleeMap, homeMap, nextTile, NEIGHBOURS, ringTiles, stepToward, valueAt, homeStep } from './paths';
import { type Notice, d2, hearsNoise, notices, threshold } from './senses';
import {
  type Creature,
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
  delete c.runLeft;
  delete c.bolt;
  delete c.drink;
}

function enterQuiet(kind: WildKind, c: Creature, s: WildState, view: WildView, regroup = false): void {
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

function enterAlert(kind: WildKind, c: Creature, src: Tile, view: WildView, out: ThinkOut): void {
  enter(c, 'ALERT', view);
  c.count = 0;
  c.left = WILD.alertQuiet;
  c.src = [src[0], src[1]];
  faceToward(c, src);
  if (kind.alarm > 0) out.alarm = kind.alarm;
  out.events.push({ e: 'alert', id: c.id });
}

function enterFlee(kind: WildKind, c: Creature, src: Tile, view: WildView, out: ThinkOut): void {
  enter(c, 'FLEE', view);
  c.count = 0;
  c.left = WILD.fleeLost;
  c.runLeft = WILD.fleeMax;
  delete c.fleeEnd;
  c.src = [src[0], src[1]];
  c.from = [c.at[0], c.at[1]];
  delete c.target;
  out.fledFrom = c.from;
  out.events.push({ e: 'flee', id: c.id });
  flee(kind, c, view, out);
}

function goTier(kind: WildKind, c: Creature, src: Tile, view: WildView, out: ThinkOut): void {
  const s = tierState(kind, view.fight);
  if (s === 'FLEE') return enterFlee(kind, c, src, view, out);
  if (s === 'ALERT') {
    if (c.state === 'ALERT' && !c.back) {
      c.left = WILD.alertQuiet;
      c.src = [src[0], src[1]];
      faceToward(c, src);
      return;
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
  c.count = 0;
  c.left = 0;
  if (kind.flight === 'burrow' || !awake(kind, view.hour)) c.under = true;
}

function homeward(kind: WildKind, c: Creature, view: WildView): void {
  if (same(c.at, view.anchorAt)) return awake(kind, view.hour) ? enterQuiet(kind, c, 'IDLE', view) : rest(kind, c, view);
  enter(c, 'RETURN', view);
  delete c.src;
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
 * One think of FLEE's run at the run's pace (HUNTING 2; BEHAVIOUR 1, flight): a burrower down its home
 * map while the threat is not between, else down the flee map. `home`: it stands at its den; `homing`:
 * it ran toward the den this step, so the distance end does not cut the run home short.
 */
function run(kind: WildKind, c: Creature, view: WildView): { home: boolean; homing: boolean; blocked: boolean } {
  const src = c.src ?? view.anchorAt;
  const map: Field = fleeMap(view.open, src, c.at, kind.sight + 6);
  const home = kind.flight === 'burrow' ? homeMap(view.open, view.anchorAt, c.at, kind.roam + 4) : undefined;
  let went = false;
  const n = stepsToMove(c, view.pace.run);
  // At the cap also check the next tile in case the last stride landed at a dead end.
  const checks = n + (c.runLeft === 0 ? 1 : 0);
  for (let i = 0; i < checks; i++) {
    if (home && same(c.at, view.anchorAt)) break;
    const denStep = home ? homeStep(home, c.at, src, view.open) : undefined;
    const t = denStep ?? (valueAt(map, src[0], src[1]) === map.none ? awayStep(c, src, view) : nextTile(map, c.at, view.open));
    if (!t) return { home: false, homing: went, blocked: true };
    if (i === n) break;
    if (denStep) went = true;
    moveTo(c, t);
  }
  return { home: !!home && same(c.at, view.anchorAt), homing: went, blocked: false };
}

function boltOpen(view: WildView, src: Tile, t: Tile): boolean {
  return d2(t, src) >= WILD.boltClearance * WILD.boltClearance && view.open(t[0], t[1]);
}

function runBolt(kind: WildKind, c: Creature, view: WildView, path: Tile[]): void {
  const src = c.src ?? view.anchorAt;
  const n = stepsToMove(c, view.pace.run);
  for (let i = 0; i < n && path.length; i++) {
    const t = path.pop()!;
    if (!boltOpen(view, src, t)) return endFlee(kind, c, view, true);
    moveTo(c, t);
  }
  if (!path.length) endFlee(kind, c, view, true);
}

function flee(kind: WildKind, c: Creature, view: WildView, out: ThinkOut): void {
  if (c.bolt) return runBolt(kind, c, view, c.bolt);
  const went = run(kind, c, view);
  if (went.home) {
    rest(kind, c, view);
    c.left = WILD.denStay;
    c.avoidUntil = view.tick + WILD.avoidSteps * THINK_MS;
    out.events.push({ e: 'home', id: c.id });
    return;
  }
  const src = c.src ?? view.anchorAt;
  const reach = kind.sight + WILD.fleeExtra;
  if (!went.homing && (d2(c.at, src) >= reach * reach || c.left <= 0)) return endFlee(kind, c, view);
  if (c.runLeft !== 0) return;
  const path = went.blocked && c.src && boltPath((x, y) => boltOpen(view, src, [x, y]), c.at, src, reach);
  if (path) c.bolt = path;
  else endFlee(kind, c, view, true);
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

/** The loudest sound besides the player's gait that the animal hears this step. */
function heardNoise(kind: WildKind, c: Creature, view: WildView): { at: Tile; r: number } | undefined {
  let best: { at: Tile; r: number } | undefined;
  for (const n of view.noises) {
    if (hearsNoise(kind, c, n.at, n.r) && (!best || n.r > best.r)) best = n;
  }
  return best;
}

/** A group member within 8 tiles in a state, read and never written (HUNTING 2; question 10 default A). */
function kinIn(kind: WildKind, c: Creature, view: WildView, s: WildState): Creature | undefined {
  if (kind.group === 'solitary') return undefined;
  const reach = WILD.spread * WILD.spread;
  for (const k of view.kin) if (k.id !== c.id && !k.under && k.state === s && d2(k.at, c.at) <= reach) return k;
  return undefined;
}

/** Gone to ground: out at its waking hour once nobody is within a walk's hearing of the mouth for 8 steps. */
function thinkUnder(kind: WildKind, c: Creature, view: WildView, out: ThinkOut): void {
  if (c.flushed) {
    const at = c.flushed;
    delete c.flushed;
    c.under = false;
    c.at = [at[0], at[1]];
    return enterFlee(kind, c, view.player?.at ?? view.anchorAt, view, out);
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

/** One think step of one animal. Changes `c` only. */
export function think(kind: WildKind, c: Creature, view: WildView): ThinkOut {
  const out: ThinkOut = { events: [] };
  delete c.trail;
  if (c.under) {
    thinkUnder(kind, c, view, out);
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
        enterFlee(kind, c, fleeFrom, view, out);
        return out;
      }
      if (n) c.src = [n.at[0], n.at[1]];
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
        c.src = [n.at[0], n.at[1]];
        c.left = WILD.fleeLost;
      } else c.left -= 1;
      flee(kind, c, view, out);
      return out;
    }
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

function kinThreat(kind: WildKind, c: Creature, view: WildView): Tile | undefined {
  if (kind.tier !== 'flee') return undefined;
  const fleeing = kinIn(kind, c, view, 'FLEE');
  const src = fleeing?.src ?? fleeing?.at;
  return src && canFlee(c, src) ? src : undefined;
}

/**
 * What moves a quiet animal, most pressing first: a hit or a loud noise to the tier's state, a group
 * member fleeing within 8 to FLEE, the noticing count to ALERT (asleep, any sense at once), another
 * kind's alarm to ALERT, a group member alert within 8 to ALERT. False when nothing did.
 */
function react(
  kind: WildKind,
  c: Creature,
  view: WildView,
  out: ThinkOut,
  n: Notice | undefined,
  sound: { at: Tile } | undefined,
  loudAt: Tile | undefined,
): boolean {
  const fleeFrom = kinThreat(kind, c, view);
  const alerted = kinIn(kind, c, view, 'ALERT');
  if (loudAt) goTier(kind, c, loudAt, view, out);
  else if (fleeFrom) enterFlee(kind, c, fleeFrom, view, out);
  else if (n && (c.state === 'SLEEP' || c.count >= threshold(n.dd, n.r))) enterAlert(kind, c, n.at, view, out);
  else if (sound) enterAlert(kind, c, sound.at, view, out);
  else if (alerted?.src) enterAlert(kind, c, alerted.src, view, out);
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
  if (c.state === 'DRINK') return drink(kind, c, view);
  if (beginDrink(kind, c, view)) return;
  if (c.state === 'IDLE') {
    c.left -= 1;
    if (c.left <= 0) enterQuiet(kind, c, nextQuiet(kind, c, view), view);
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
 * Out of hours at its rest; awake, standing at IDLE where it was, or at the anchor if it strayed.
 */
export function settle(kind: WildKind, c: Creature, view: WildView): void {
  c.count = 0;
  delete c.trail;
  delete c.target;
  delete c.src;
  if (!awake(kind, view.hour)) {
    c.at = [view.anchorAt[0], view.anchorAt[1]];
    rest(kind, c, view);
    return;
  }
  if (c.under || d2(c.at, view.anchorAt) > kind.roam * kind.roam) c.at = [view.anchorAt[0], view.anchorAt[1]];
  c.under = false;
  enter(c, 'IDLE', view);
  c.left = 2;
}
