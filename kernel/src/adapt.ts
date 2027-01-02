/**
 * A save from older content, brought to the content of today (DECISIONS.md, 2026-10-07: "A save from older
 * content is adapted by dropping ids that no longer exist"). The phone runs it on a save it loads, and the
 * server on a state it stored under a bundle it no longer runs, so a new version of the world never locks a
 * character out: `step` refuses a state whose `content` is not the bundle's tag.
 */
import type { Bundle } from './bundle';
import { isTownTile } from './danger';
import { preyKey, recordHuntBatches } from './hunt';
import { mulDiv } from './num';
import { isFireRing, noPileAt } from './own-fire';
import { appearSlots } from './reactions';
import { firstSky } from './sky';
import { anchorId } from './wild/den';
import { relocationOf } from './relocate';
import { inRect, placeName } from './world';
import { scaleLayout } from './grid';
import { BURNING_BRANCH, FLAME_TOUCH_KERNEL, KERNEL_VERSION, ONE_SKY_KERNEL, SMALL_CELLS_KERNEL, TOWN_TORCH_KERNEL, fitWorn, groundKey, kernelBefore, mapFrame, mergeWear, migrateStoneState, onceLeft, type HuntStock, type State } from './state';
import type { OpeningUpload } from './patch';
import { startRecipes, type Action, type Tile } from './step';

/**
 * The state as today's content can play it: what still exists is kept, what left the content is dropped,
 * and the state takes the bundle's tag. Undefined when the character's race left the content: nothing can
 * stand in for it. Pure: returns a new object and leaves the input as it was. `now` is the tick the game goes on from, when its
 * clock ran on past its last step. Account proof may keep the pre-town torch rule when replaying an older content adaptation.
 */
export function adaptState(bundle: Bundle, saved: State, now = saved.tick, runningKernel = KERNEL_VERSION): State | undefined {
  const state = structuredClone(saved);
  const p = state.player;
  if (kernelBefore(state.kernel, FLAME_TOUCH_KERNEL)) { delete p.fireTouchRemainder; delete p.fireTouchTold; } // A save from before the flame rule starts contact afresh.
  // kernel 0.53.0: the bag's cells were halved. A save from before holds its layout in the old cells: each thing keeps its top left corner, doubled,
  // and a footprint of today fits inside its old one doubled, so every thing keeps its place. The version stamped below makes it happen once.
  if (p.layout && kernelBefore(state.kernel, SMALL_CELLS_KERNEL)) p.layout = scaleLayout(p.layout, 2);
  // kernel 0.61.0: one sky for all. The day being played keeps the weather it has; the next is the world's first
  if (kernelBefore(state.kernel, ONE_SKY_KERNEL)) state.sky = firstSky(bundle, now);
  if (p.stones) {
    const book = (p.stones = migrateStoneState(p.stones));
    if (book.carry && bundle.params.liftables[book.carry]?.class !== 'arms') delete book.carry;
    book.returns = book.returns.filter(({ kind }) => !!bundle.params.liftables[kind]);
    for (const [key, pile] of Object.entries(book.placed)) {
      for (const kind of Object.keys(pile)) if (!bundle.params.liftables[kind]) delete pile[kind];
      if (Object.keys(pile).length === 0) delete book.placed[key];
    }
  }
  if (p.race !== '' && !bundle.races[p.race]) return undefined;
  // a wake pocket that left the content: the mist and the first task fall back to the map's spawn
  if (p.pocket !== '' && !bundle.pockets[p.pocket]) p.pocket = '';
  // saves from kernel 0.1 have no look, and a look can be withdrawn with its sprite
  if (typeof p.look !== 'number' || (p.look === 1 && p.race !== '' && !bundle.races[p.race]?.sprite_alt)) p.look = 0;
  const keepKeys = <T>(record: Record<string, T>, known: Record<string, unknown>): Record<string, T> =>
    Object.fromEntries(Object.entries(record).filter(([k]) => k in known));
  p.bag = keepKeys(p.bag, bundle.items);
  if (p.huntStock) p.huntStock.bag = keepKeys(p.huntStock.bag, p.bag);
  // what lies dropped, and in the packs a fall left, goes as what was carried does: picked up, it would be a thing with no name and no picture
  if (p.ground) p.ground = Object.fromEntries(Object.entries(p.ground).map(([key, pile]) => [key, keepKeys(pile, bundle.items)] as const).filter(([, pile]) => Object.keys(pile).length > 0));
  if (p.huntStock) p.huntStock.ground = Object.fromEntries(Object.entries(p.huntStock.ground).filter(([key]) => p.ground?.[key]).map(([key, stock]) => [key, keepKeys(stock, bundle.items)]));
  if (p.packs) {
    for (const pack of p.packs) {
      pack.items = keepKeys(pack.items, bundle.items);
      if (pack.drops) pack.drops = pack.drops.map((item) => (item !== null && item in bundle.items ? item : null));
      if (pack.batches) pack.batches = keepKeys(pack.batches, bundle.items);
      if (pack.wear) pack.wear = keepKeys(pack.wear, bundle.items);
      if (pack.once) {
        pack.once = onceLeft(pack.once, pack.items);
        if (pack.once.length === 0) delete pack.once;
      }
    }
    p.packs = p.packs.filter((pack) => Object.keys(pack.items).length > 0);
    if (p.packs.length === 0) delete p.packs;
  }
  p.wear = keepKeys(p.wear, bundle.items);
  if (p.groundWear) p.groundWear = Object.fromEntries(Object.entries(p.groundWear).map(([key, worn]) => [key, keepKeys(worn, bundle.items)] as const).filter(([, worn]) => Object.keys(worn).length > 0));
  // a tool whose uses the content lowered under what is already taken has one use left, wherever it lies: never a count past its end
  for (const book of [p.wear, ...Object.values(p.groundWear ?? {}), ...(p.packs ?? []).map((pack) => pack.wear ?? {})]) {
    for (const item of Object.keys(book)) {
      const uses = bundle.items[item]?.tool?.uses;
      if (uses !== undefined && book[item]! >= uses) book[item] = uses - 1;
    }
  }
  p.made = keepKeys(p.made, bundle.recipes);
  p.quests = keepKeys(p.quests, bundle.quests);
  p.rep = keepKeys(p.rep, bundle.npcs);
  p.xp = keepKeys(p.xp, bundle.professions);
  p.journal = p.journal.filter((id) => id in bundle.items);
  if (p.quick) p.quick = { at: p.quick.at.map((id) => (id !== null && id in bundle.items ? id : null)), had: p.quick.had.filter((id) => id in bundle.items) };
  p.recipes = p.recipes.filter((id) => id in bundle.recipes);
  // a recipe everyone starts with that came with this version is known at once
  if (p.race !== '') {
    // a recipe behind a closed gate is not handed out: it comes the first load after its gate opens
    const fresh = startRecipes(bundle).filter((id) => !p.recipes.includes(id));
    if (fresh.length > 0) p.recipes = [...p.recipes, ...fresh].sort();
  }
  // a race whose outfit came with this version: a save that never held an outfit piece gets it once. The journal
  // is the save's record of every item the character held, and a sale or a drop never takes an entry out, so a
  // piece sold or dropped is not handed out again by the next release (the second finding of the #490 review).
  // (the pocket's tools are never granted here: they lie on the ground by the wake)
  if (p.race !== '') {
    for (const stack of bundle.races[p.race]!.outfit ?? []) {
      if ((p.bag[stack.item] ?? 0) > 0 || p.journal.includes(stack.item)) continue;
      p.bag[stack.item] = stack.qty;
      if (!p.journal.includes(stack.item)) p.journal = [...p.journal, stack.item].sort();
    }
  }
  p.tries = keepKeys(p.tries, bundle.recipes);
  p.restored = p.restored.filter((id) => id in bundle.restores);
  // a place half opened by work keeps what is gone; one thing at least still stands, so the last blow is always the player's own
  if (p.quarried) {
    const kept = Object.entries(p.quarried).flatMap(([id, [first, last]]): [string, [number, number]][] => {
      const stands = (bundle.restores[id]?.work?.stages.length ?? 0) - 1;
      if (stands < 1 || p.restored.includes(id)) return [];
      const head = Math.min(first, stands);
      return [[id, [head, Math.min(last, stands - head)]]];
    });
    if (kept.length > 0) p.quarried = Object.fromEntries(kept);
    else delete p.quarried;
  }
  p.camp = p.camp.filter((id) => id in bundle.camps);
  p.visited = p.visited.filter((id) => bundle.map.slots.some((s) => s.id === id));
  // a place that left the map is no place any more: it is neither seen nor counted (G63, G66)
  if (p.seen) p.seen = p.seen.filter((id) => placeName(bundle.map, id) !== undefined);
  if (p.explored) p.explored = p.explored.filter((id) => placeName(bundle.map, id) !== undefined);
  // what a searchable holds goes with it, and a row whose item left the content is dropped
  state.searched = Object.fromEntries(
    Object.entries(keepKeys(state.searched ?? {}, bundle.searchables)).map(([id, held]) => [id, { ...held, rows: held.rows.filter((item) => item in bundle.items) }]),
  );
  // the authored ground moved inside a larger map (gap M5): every saved tile moves with it, before the reach check below
  moveTiles(bundle, state);
  if (p.preyReturns) {
    const spots = new Set((bundle.map.creatures?.spots ?? []).map(preyKey));
    p.preyReturns = Object.fromEntries(Object.entries(p.preyReturns).filter(([key]) => spots.has(key)));
  }
  // a seat holds only while both its spots are spots of one kind today; else the animal goes home (public #930)
  if (p.preySeats) {
    const spots = new Set((bundle.map.creatures?.spots ?? []).map(preyKey));
    const kept = Object.entries(p.preySeats).filter(
      ([home, seat]) => home !== seat && spots.has(home) && spots.has(seat) && parsePreyKey(home)?.kind === parsePreyKey(seat)?.kind,
    );
    if (kept.length > 0) p.preySeats = Object.fromEntries(kept);
    else delete p.preySeats;
  }
  // a height layer may have walled the old tile off from every wake (G68): stand on the nearest tile a foot can reach, never a fall
  const stand = relocationOf(bundle, state);
  if (stand) p.at = stand;
  // a world that changed may have moved the hazards and the safe ground: nothing carries over
  p.outing = null;
  delete p.groundFinds;
  p.chase = null;
  p.fight ??= null;
  fitPile(bundle, state);
  // a crossing under way whose passage or drawn event left the content puts in at the jetty it left
  if (p.aboard && !bundle.passages[p.aboard.passage]?.events[p.aboard.event]) p.aboard = null;
  // the walking staff lies where the west bank's basket lay: a save that took the basket has had that spot, and gets no second pickup
  const took = state.nodes['core/bank-basket#0'];
  if (took) state.nodes['core/bank-staff#0'] ??= took;
  // a node a reaction makes appear keeps its state under its own id, as long as the reaction stays
  state.nodes = keepKeys(state.nodes, { ...bundle.instances, ...Object.fromEntries(appearSlots(bundle)) });
  // `ice_grip` moved from feet to the new gloves place. An older save keeps the piece worn,
  // in its new place, instead of having it silently removed by the fit check below.
  const oldIceGrip = p.worn.feet === undefined ? undefined : bundle.items[p.worn.feet];
  if (oldIceGrip?.wear?.slot === 'hands' && oldIceGrip.wear.trait === 'ice_grip' && p.worn.hands === undefined) {
    p.worn.hands = p.worn.feet;
    delete p.worn.feet;
  }
  // a worn item that is gone, or no longer fits its place, comes off
  fitWorn(bundle, state);
  // a torch burns on only in the hand, and only while its item is in the content
  const town = p.torchLit !== undefined && !kernelBefore(runningKernel, TOWN_TORCH_KERNEL) && isTownTile(bundle, p.at);
  if (p.worn.hand === BURNING_BRANCH && (town || (p.branchUntil ?? 0) <= now)) delete p.worn.hand;
  if (p.torchLit !== undefined && (town || p.worn.hand !== p.torchLit)) delete p.torchLit;
  if (p.torchLit !== BURNING_BRANCH) delete p.branchUntil;
  if (p.torches) {
    p.torches = p.torches.filter((torch) => torch.item in bundle.items);
    if (p.torches.length === 0) delete p.torches;
  }
  state.content = bundle.tag;
  state.kernel = runningKernel;
  return state;
}

/** A pile whose tile takes no fire in this content goes to the player's feet, so its logs are never shut away; a log that left the content is gone. The walk ended with the old content, so no log is a find at stake (`finds`). */
function fitPile(bundle: Bundle, state: State): void {
  const p = state.player;
  if (!p.pile) return;
  const pile = p.pile;
  const logs = pile.logs.filter((id) => id in bundle.items);
  const lie = pile.lie?.filter((_, index) => pile.logs[index]! in bundle.items);
  const at: [number, number] = [pile.at[0], pile.at[1]];
  delete p.pile;
  if (logs.length === 0) return;
  // asked from beside it: the player may stand on their own logs
  const why = noPileAt(bundle, { ...state, player: { ...p, ground: {} } }, at, [at[0] + 1, at[1]]);
  if (why === undefined) {
    p.pile = { at, logs, ...(lie && !isFireRing(bundle, at) && { lie }) };
    return;
  }
  const ground = ((p.ground ??= {})[groundKey(p.at)] ??= {});
  for (const id of logs) ground[id] = (ground[id] ?? 0) + 1;
}

/** A prey cooldown's key (`anchorId`: `<kind>@<x>,<y>`) read back, or undefined when it is not one. */
function parsePreyKey(key: string): { kind: string; x: number; y: number } | undefined {
  const m = /^(.+)@(\d+),(\d+)$/.exec(key);
  return m ? { kind: m[1]!, x: Number(m[2]), y: Number(m[3]) } : undefined;
}

/**
 * Where a tile of the frame just before stands now, under a map that carries `remap`: the previous frame's slots, by
 * id. A tile inside one of them (the smallest that holds it, ties by the list's order) lands on the same share of
 * today's slot of that id, counted in whole tiles: (x - old.x) * new.w / old.w, rounded down, from new.x. A tile in
 * none moves with the nearest of them (four-way distance to its edge, ties by the list's order): the same step from
 * that slot's edge, from where the edge lies today. Integer-only, so every machine carries a save the same way.
 */
export function remapTile(bundle: Bundle, at: readonly [number, number]): [number, number] {
  const map = bundle.map;
  return remapTileBetween(map.remap?.slots ?? [], map.slots, map.width, map.height, at);
}

type FrameSlot = { id: string; x: number; y: number; w: number; h: number };
type FrameStep = {
  frame: number;
  width: number;
  height: number;
  moved?: { dx: number; dy: number };
  remap?: { slots: readonly FrameSlot[] };
  slots?: readonly FrameSlot[];
};

/** The integer-only core of one remap, with that frame's own source slots, target slots and clamp. */
function remapTileBetween(
  fromSlots: readonly FrameSlot[],
  toSlots: readonly FrameSlot[],
  width: number,
  height: number,
  at: readonly [number, number],
): [number, number] {
  const targets = new Map(toSlots.map((s) => [s.id, s]));
  const pairs = fromSlots.flatMap((old) => {
    const now = targets.get(old.id);
    return now ? [{ old, now }] : [];
  });
  const clamp = (x: number, y: number): [number, number] => [Math.min(width - 1, Math.max(0, x)), Math.min(height - 1, Math.max(0, y))];
  if (pairs.length === 0) return clamp(at[0], at[1]);
  const [x, y] = at;
  let inside: (typeof pairs)[number] | undefined;
  for (const pair of pairs) {
    if (!inRect(x, y, pair.old)) continue;
    if (!inside || pair.old.w * pair.old.h < inside.old.w * inside.old.h) inside = pair;
  }
  // v lies inside the old slot here (a tile in it, or the nearest point of its edge), so the factor is never negative
  const share = (v: number, from: number, size: number, to: number, toSize: number): number => to + mulDiv(v - from, toSize, size);
  if (inside) {
    const { old, now } = inside;
    return clamp(share(x, old.x, old.w, now.x, now.w), share(y, old.y, old.h, now.y, now.h));
  }
  let near = pairs[0]!;
  let nearAt: [number, number] = [0, 0];
  let best = Infinity;
  for (const pair of pairs) {
    const ex = Math.min(pair.old.x + pair.old.w - 1, Math.max(pair.old.x, x));
    const ey = Math.min(pair.old.y + pair.old.h - 1, Math.max(pair.old.y, y));
    const d = Math.abs(x - ex) + Math.abs(y - ey);
    if (d < best) {
      best = d;
      near = pair;
      nearAt = [ex, ey];
    }
  }
  const { old, now } = near;
  return clamp(share(nearAt[0], old.x, old.w, now.x, now.w) + (x - nearAt[0]), share(nearAt[1], old.y, old.h, now.y, now.h) + (y - nearAt[1]));
}

/** The steps between frame `from` and today's map, in order; none for a state of today's frame, or of a later one (a server rolled back). A missing step is left out. */
function stepsSince(bundle: Bundle, from: number): FrameStep[] {
  const map = bundle.map;
  const frame = mapFrame(bundle);
  const own: FrameStep = { frame, width: map.width, height: map.height, moved: map.moved, remap: map.remap, slots: map.slots };
  // picked from the map's own steps, not by counting up from `from`: a save comes from a browser's storage, and any number may stand in it
  const earlier: FrameStep[] = (map.earlier ?? []).filter((step) => step.frame < frame).sort((a, b) => a.frame - b.frame);
  return [...earlier, own].filter((step) => step.frame > from && (step.moved || step.remap));
}

/** A tile one `moved` step on, before the edge of that step's frame is asked. */
function movedBy(step: FrameStep, at: readonly [number, number]): Tile {
  return [at[0] + (step.moved?.dx ?? 0), at[1] + (step.moved?.dy ?? 0)];
}

/** The tile held inside the step's frame. */
function heldIn(step: FrameStep, [x, y]: readonly [number, number]): Tile {
  return [Math.min(step.width - 1, Math.max(0, x)), Math.min(step.height - 1, Math.max(0, y))];
}

/** The action of one kind, and the fields of it that hold two whole numbers. */
type OfKind<A, K> = A extends { t: infer T } ? (K extends T ? A : never) : never;
type PairField<A> = { [F in keyof A]-?: NonNullable<A[F]> extends Tile ? F : never }[keyof A];

/**
 * What each pair of numbers of an action is: a `tile` of the map, the `way` a throw is aimed (a tile too, but only the direction to it is read, so
 * it may lie past the edge), or a `cell` of the bag. A new action, or a new pair in one, does not compile until it is named here.
 */
const PAIRS: { [K in Action['t']]: { [F in PairField<OfKind<Action, K>>]: 'tile' | 'way' | 'cell' } } = {
  start: {},
  carve: {},
  gather: { at: 'tile' },
  dig: { at: 'tile' },
  search: { at: 'tile' },
  sleep: { at: 'tile' },
  take: { at: 'tile' },
  set_snare: { tile: 'tile', at: 'tile' },
  check_snare: { tile: 'tile', at: 'tile' },
  craft: { at: 'tile' },
  eat: {},
  treat: { at: 'tile' },
  feed: { at: 'tile' },
  kindle: { fire: 'tile', at: 'tile' },
  lay: { tile: 'tile', at: 'tile' },
  unlay: { at: 'tile' },
  light: { at: 'tile' },
  buy: { at: 'tile' },
  sell: { at: 'tile' },
  restore: { at: 'tile' },
  build: { at: 'tile' },
  accept: { at: 'tile' },
  turnin: { at: 'tile' },
  visit: { at: 'tile' },
  learn: {},
  spend: {},
  learn_node: { at: 'tile' },
  equip: { at: 'tile' },
  unequip: { at: 'tile' },
  wear: {},
  unwear: {},
  drop: { at: 'tile' },
  arrange: { from: 'cell', to: 'cell' },
  sort: {},
  quick: {},
  pickup: { at: 'tile' },
  takepack: { at: 'tile' },
  takepackitem: { at: 'tile' },
  lift: { at: 'tile' },
  setdown: { at: 'tile' },
  push: { at: 'tile', target: 'tile' },
  throw: { at: 'tile', aim: 'way', stands: 'tile' },
  dress: { at: 'tile' },
  board: { at: 'tile' },
  sail: {},
  answer: {},
  move: { at: 'tile' },
  jump: { at: 'tile' },
};

/**
 * A log of played steps from map frame `from` (absent reads as 1), its tiles carried to today's as `moveTiles` carries a state's, so the steps play
 * again on the map that moved. Only a map moved whole (`moved`) keeps a log playable: with a `remap` between, or a tile the edge would hold back, or
 * a step that does not read, the answer is undefined, and the caller leaves the log as it was: the replay refuses it with its reason. Pure.
 */
export function carryLog(bundle: Bundle, from: number | undefined, log: OpeningUpload['log']): OpeningUpload['log'] | undefined {
  const steps = stepsSince(bundle, from ?? 1);
  if (steps.length === 0) return log;
  if (steps.some((step) => step.remap)) return undefined;
  const out: OpeningUpload['log'] = [];
  for (const entry of log) {
    // the log is read from a browser's storage: any shape may stand here
    const action = entry?.a as unknown as Record<string, unknown> | null | undefined;
    if (typeof action !== 'object' || action === null || typeof action.t !== 'string' || !Object.keys(PAIRS).includes(action.t)) return undefined;
    const carried = { ...action };
    for (const [field, what] of Object.entries(PAIRS[action.t as Action['t']])) {
      const pair = action[field];
      if (what === 'cell' || pair === undefined) continue;
      if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isSafeInteger)) return undefined;
      let tile = pair as Tile;
      for (const step of steps) {
        const next = movedBy(step, tile);
        const held = heldIn(step, next);
        if (what === 'tile' && (held[0] !== next[0] || held[1] !== next[1])) return undefined;
        tile = next;
      }
      carried[field] = tile;
    }
    out.push({ ...entry, a: carried as unknown as Action });
  }
  return out;
}

/**
 * A state of an earlier map frame has its tiles carried through every later frame into today's, once: the player, the
 * fire they kindled, the logs they laid, the torches that burn on the ground, the carcasses, the packs a fall left, the snares, the prey's cooldowns, the stones and what lies
 * dropped on the ground. Each step has its own clamp. Their tile functions are composed before the state is visited,
 * so piles that meet join only at their final tile. A missing step is an identity (the check keeps one from shipping).
 * The reach check after it puts the character on the nearest foot-reachable tile. The state then takes the map's
 * frame, so a later change of content never carries it again. A state of a later frame than the map's (a server rolled
 * back) is left as it is.
 */
function moveTiles(bundle: Bundle, state: State): void {
  const frame = mapFrame(bundle);
  if (frame <= 1) return;
  const from = state.frame ?? 1;
  if (from >= frame) return;
  const passed = stepsSince(bundle, from);
  state.frame = frame;
  if (passed.length === 0) return;
  const parts = passed.map((step) =>
    step.remap
      ? (at: [number, number]): [number, number] => remapTileBetween(step.remap!.slots, step.slots ?? [], step.width, step.height, at)
      : (at: [number, number]): [number, number] => heldIn(step, movedBy(step, at)),
  );
  const shift = (at: [number, number]): [number, number] => parts.reduce((tile, carry) => carry(tile), at);
  const hasRemap = passed.some((step) => step.remap !== undefined);
  const moved = passed.reduce((sum, step) => ({ dx: sum.dx + (step.moved?.dx ?? 0), dy: sum.dy + (step.moved?.dy ?? 0) }), { dx: 0, dy: 0 });
  const p = state.player;
  p.at = shift(p.at);
  if (p.own) p.own.at = shift(p.own.at);
  for (const place of p.burnt ?? []) place.at = shift(place.at);
  if (p.pile) p.pile.at = shift(p.pile.at);
  for (const torch of p.torches ?? []) torch.at = shift(torch.at);
  for (const carcass of p.carcasses ?? []) carcass.at = shift(carcass.at);
  for (const pack of p.packs ?? []) pack.at = shift(pack.at);
  for (const snare of p.snares ?? []) snare.at = shift(snare.at);
  if (p.preyReturns && !hasRemap) {
    const returns = p.preyReturns;
    p.preyReturns = {};
    // Use today's spots and their earlier coordinates to preserve their cooldowns.
    for (const spot of bundle.map.creatures?.spots ?? []) {
      const until = returns[preyKey({ ...spot, x: spot.x - moved.dx, y: spot.y - moved.dy })];
      if (until !== undefined) p.preyReturns[preyKey(spot)] = until;
    }
  } else if (p.preyReturns) {
    // A redrawn map's spots are new: carry every cooldown first; adaptState's one final pass keeps only spots of that kind today.
    const returns = p.preyReturns;
    p.preyReturns = {};
    for (const [key, until] of Object.entries(returns)) {
      const old = parsePreyKey(key);
      if (!old) continue;
      const [x, y] = shift([old.x, old.y]);
      const now = anchorId(old.kind, x, y);
      p.preyReturns[now] = Math.max(p.preyReturns[now] ?? 0, until);
    }
  }
  if (p.preySeats) {
    // a seat is carried like a cooldown: both of its spots move with the frame, and the filter in `adaptState` drops it if either is no spot today
    const seats = p.preySeats;
    p.preySeats = {};
    const carried = (key: string): string | undefined => {
      const old = parsePreyKey(key);
      if (!old) return undefined;
      const [x, y] = shift([old.x, old.y]);
      return anchorId(old.kind, x, y);
    };
    for (const [home, seat] of Object.entries(seats)) {
      const h = carried(home);
      const s = carried(seat);
      if (h && s) p.preySeats[h] = s;
    }
  }
  if (p.stones) {
    const placed: typeof p.stones.placed = {};
    for (const [key, pile] of Object.entries(p.stones.placed)) {
      const [x, y] = key.split(',').map(Number) as [number, number];
      const target = (placed[groundKey(shift([x, y]))] ??= {});
      for (const [kind, count] of Object.entries(pile)) target[kind] = (target[kind] ?? 0) + count;
    }
    p.stones.placed = placed;
    // a redrawn map's stone spots are a new list: an index emptied on the old one names some other spot now, so every spot lies full again
    if (hasRemap) p.stones.taken = {};
    for (const loan of p.stones.returns) {
      if (loan.key === '') continue;
      const [x, y] = loan.key.split(',').map(Number) as [number, number];
      loan.key = groundKey(shift([x, y]));
    }
  }
  if (p.ground) {
    const dropped: Record<string, Record<string, number>> = {};
    const huntGround: Record<string, HuntStock> = {};
    for (const [key, items] of Object.entries(p.ground)) {
      const [x, y] = key.split(',').map(Number) as [number, number];
      const key2 = groundKey(shift([x, y]));
      dropped[key2] = { ...dropped[key2] };
      for (const [item, qty] of Object.entries(items)) dropped[key2][item] = (dropped[key2][item] ?? 0) + qty;
      for (const [item, batches] of Object.entries(p.huntStock?.ground[key] ?? {})) {
        recordHuntBatches((huntGround[key2] ??= {}), item, batches);
      }
    }
    p.ground = dropped;
    if (p.groundWear) {
      const worn: Record<string, Record<string, number>> = {};
      for (const [key, items] of Object.entries(p.groundWear)) {
        const key2 = groundKey(shift(key.split(',').map(Number) as [number, number]));
        const target = (worn[key2] ??= {});
        for (const [item, spent] of Object.entries(items)) {
          const uses = bundle.items[item]?.tool?.uses;
          if (uses === undefined) continue;
          // two worn tools the map brought to one tile: their uses join as they do in the bag
          const joined = mergeWear(uses, target[item] ?? 0, spent);
          if (joined.spent) dropped[key2]![item]! -= 1;
          if (joined.wear > 0) target[item] = joined.wear;
          else delete target[item];
        }
        if (Object.keys(target).length === 0) delete worn[key2];
      }
      p.groundWear = worn;
    }
    if (p.huntStock) p.huntStock.ground = huntGround;
  }
}
