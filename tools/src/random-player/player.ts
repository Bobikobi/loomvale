/**
 * A player who plays the shipped content at random, through the kernel alone, with a seeded random and the rules a
 * live session holds to (`validateTravel`). It asks for things a hand could ask for where the character stands: it walks
 * tile by tile or in strides to what it wants, waits, works, trades, wears, drops, falls and goes on. A share of its asks
 * is odd on purpose (a wrong place, a wrong count, an id nobody has), so the refusals are walked too.
 *
 * `play` runs one seed and holds the world to `./rules` after every step. Same seed, same game. Two callers:
 * `kernel/test/random-player.test.ts` (a few seeds, on every run) and `cli.ts` (the long run, by hand).
 */
import {
  ATTRIBUTES,
  type Action,
  type Bundle,
  type Rect,
  type State,
  FULL_POWER,
  GAITS,
  OWN_FIRE,
  SNARE_ITEM,
  WEAR_SLOTS,
  appearSlots,
  bagGrid,
  burnsAsWood,
  campTile,
  carriedKind,
  exitRect,
  findSlot,
  gaitStepMs,
  isSafe,
  jumpTargets,
  keyTile,
  lastDusk,
  near,
  newState,
  nextLogAt,
  nightEnds,
  npcTile,
  offeredTo,
  placedAt,
  questSatisfied,
  questShut,
  recordAction,
  replay,
  seaNow,
  serialize,
  seatOf,
  snareGround,
  spotOpen,
  step,
  stepRuleFor,
  stoneSpots,
  walkableFor,
} from '@game/kernel';

import { type Fault, checkAccepted, checkAdapt, checkEnd, checkRefused, openPlaces } from './rules';

type Tile = [number, number];

/** A small seeded random: the same numbers on every machine. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let v = state;
    v = Math.imul(v ^ (v >>> 15), v | 1);
    v ^= v + Math.imul(v ^ (v >>> 7), v | 61);
    return ((v ^ (v >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export interface Entry {
  a: Action;
  tick: number;
  inactiveMs?: number;
}

export interface Played {
  seed: number;
  steps: number;
  accepted: number;
  state: State;
  /** every accepted action, in order: `replay` of it from a fresh world must land on `state` */
  log: Entry[];
  faults: Fault[];
  /** accepted and refused asks by action type: what the run really walked through */
  did: Record<string, { ok: number; refused: number }>;
  /** the refusals met, by the kernel's own words */
  words: Record<string, number>;
}

export interface PlayOptions {
  /** stop at the first fault (the test wants the first; the long run gathers) */
  stopAtFault?: boolean;
  /** puts on a gather or a dig what an old or a hostile client says of it (`said`, 0 to 4), for the kernel to set aside: the tests give it, no tool sends it. The walk draws `said` either way, so a seed walks the same with and without. */
  claim?: (a: Action, said: number) => Action;
}

/** Everything the walker can reach on foot from where the character stands, with the way back to it. */
interface Reach {
  from: Tile;
  prev: Map<number, number>;
  order: number[];
}

const W = 4096;
const code = (x: number, y: number): number => y * W + x;
const tile = (c: number): Tile => [c % W, Math.floor(c / W)];

/** `jumps`: count a jump as a way too, as a body that jumped up a ledge comes down again. */
export function reachOf(bundle: Bundle, state: State, jumps = false): Reach {
  const walkable = walkableFor(bundle);
  const open = stepRuleFor(bundle);
  const from: Tile = [state.player.at[0], state.player.at[1]];
  const prev = new Map<number, number>([[code(...from), -1]]);
  const order = [code(...from)];
  for (let i = 0; i < order.length; i++) {
    const [x, y] = tile(order[i]!);
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
      const next = code(x + dx, y + dy);
      if (x + dx < 0 || y + dy < 0 || prev.has(next) || !walkable(x + dx, y + dy, state.player) || !open(x, y, x + dx, y + dy)) continue;
      prev.set(next, code(x, y));
      order.push(next);
    }
    if (!jumps) continue;
    for (const { to } of jumpTargets(bundle, [x, y])) {
      const next = code(to[0], to[1]);
      if (prev.has(next) || !walkable(to[0], to[1], state.player)) continue;
      prev.set(next, code(x, y));
      order.push(next);
    }
  }
  return { from, prev, order };
}

function pathTo(reach: Reach, goal: (at: Tile) => boolean): Tile[] | undefined {
  for (const c of reach.order) {
    if (!goal(tile(c))) continue;
    const path: Tile[] = [];
    for (let k = c; k !== -1; k = reach.prev.get(k)!) path.push(tile(k));
    return path.reverse().slice(1);
  }
  return undefined;
}

/** What to ask for, and where to stand for it: beside `by` or inside `inside`, else right here; `then` is asked at once after it. A `vigil` keeps a fire through the coming night instead. */
type Want = { a: (at: Tile) => Action; by?: Rect; inside?: Rect; vigil?: true; then?: ((at: Tile) => Action)[] };

/** The wood a night at a fire of one's own takes beside the two logs that build it. */
const VIGIL_WOOD = 6;
const woodOf = (bundle: Bundle, s: State): string[] => Object.keys(s.player.bag).filter((id) => burnsAsWood(bundle, id)).sort();

export function play(bundle: Bundle, seed: number, steps: number, options: PlayOptions = {}): Played {
  const random = seeded(Math.imul(seed + 1, 0x9e3779b1));
  const int = (n: number): number => Math.floor(random() * n);
  const pick = <T>(xs: readonly T[]): T | undefined => (xs.length === 0 ? undefined : xs[int(xs.length)]);
  const races = Object.keys(bundle.races).sort();
  const out: Played = { seed, steps: 0, accepted: 0, state: newState(bundle, seed), log: [], faults: [], did: {}, words: {} };
  // one seed in three fidgets with its things, the others mostly work and so fill their bags
  const busyHands = seed % 3 === 0 ? 0.35 : 0.1;
  /** the last thing asked for found no room */
  let full = false;
  let places = new Set<string>();
  let last = '';

  /** One ask of the world, held to every rule. True when it was accepted. */
  const ask = (a: Action, tick: number, inactiveMs?: number): boolean => {
    const before = out.state;
    const text = last || serialize(before);
    out.steps += 1;
    const did = (out.did[a.t] ??= { ok: 0, refused: 0 });
    const note = (faults: Fault[]): void => {
      for (const f of faults) out.faults.push({ ...f, seed, step: out.steps, action: a, tick });
    };
    let r;
    try {
      r = step(bundle, before, a, tick, { validateTravel: true, ...(inactiveMs ? { inactiveMs } : {}) });
    } catch (err) {
      note([{ rule: 'throws', what: `the kernel threw instead of refusing: ${(err as Error).message}` }]);
      did.refused += 1;
      return false;
    }
    if (!r.ok) {
      did.refused += 1;
      const word = `${a.t}: ${r.error}`;
      out.words[word] = (out.words[word] ?? 0) + 1;
      full = /bag|heavy/.test(r.error);
      note(checkRefused(before, text));
      return false;
    }
    let now: string;
    try {
      now = serialize(r.state);
    } catch (err) {
      // a state no save can hold: told, and the game goes on from the one before it
      note([{ rule: 'numbers', what: `accepted into a state that cannot be written: ${(err as Error).message}` }]);
      return false;
    }
    did.ok += 1;
    if (a.t !== 'move') full = false;
    out.accepted += 1;
    note(checkAccepted(bundle, before, text, a, r.state, r.events, tick));
    out.log.push({ a: recordAction(bundle, a), tick, ...(inactiveMs ? { inactiveMs } : {}) });
    out.state = r.state;
    last = now;
    // a load of the save, now and then and after a thing was parted with: nothing changes
    if (out.accepted % 25 === 0 || a.t === 'drop' || a.t === 'sell') note(checkAdapt(bundle, r.state));
    return true;
  };
  const done = (): boolean => out.steps >= steps || (options.stopAtFault === true && out.faults.length > 0);
  const free = (): number => Math.max(out.state.tick, out.state.player.busyUntil);

  /** Wait for the dusk, kindle a fire of one's own just before it, and feed it whenever a log fits until the dawn after. */
  const vigil = (): void => {
    const day = bundle.params.day_length_ms;
    const stay = (tick: number): boolean => ask({ t: 'move', at: [out.state.player.at[0], out.state.player.at[1]] }, Math.max(tick, out.state.tick));
    const dusk = lastDusk(bundle, free() + 20_000) + day;
    if (!stay(dusk - 20_000)) return;
    const at = out.state.player.at;
    const fires = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]): Tile => [at[0] + dx!, at[1] + dy!]);
    if (!fires.some((fire) => ask({ t: 'kindle', fire, at: [at[0], at[1]] }, free()))) return;
    const falls = out.state.player.falls;
    for (let t = free(), dawn = nightEnds(bundle, dusk); t < dawn + 10_000 && !done() && out.state.player.falls === falls; t += 10_000) {
      if (nextLogAt(bundle, out.state, OWN_FIRE, t) <= t && woodOf(bundle, out.state).length > 0) ask({ t: 'feed', fire: OWN_FIRE, item: woodOf(bundle, out.state)[0]!, at: [at[0], at[1]] }, Math.max(t, free()));
      else stay(Math.max(t, free()));
    }
  };

  ask({ t: 'start', race: races[seed % races.length]!, name: seed % 2 ? '' : 'Walker', places: true }, 0);

  while (!done()) {
    const s = out.state;
    const p = s.player;
    // now and then a long wait, sometimes with the game shut: a night, a day or some days pass at one step
    if (random() < 0.02) {
      const ms = 1 + int(random() < 0.3 ? 5 * bundle.params.day_length_ms : idivHalf(bundle.params.day_length_ms));
      ask({ t: 'move', at: [p.at[0], p.at[1]] }, free() + ms, random() < 0.5 ? ms : undefined);
      continue;
    }
    if (p.aboard) {
      const now = seaNow(bundle, p.aboard);
      const a: Action = now?.open && random() < 0.7 ? { t: 'answer', choice: int(4) } : random() < 0.05 ? odd(bundle, s, random) : { t: 'sail' };
      if (!ask(a, free() + int(1500)) && a.t === 'answer') ask({ t: 'sail' }, free());
      continue;
    }
    if (random() < 0.04) {
      ask(odd(bundle, s, random), free() + int(800));
      continue;
    }
    const reach = reachOf(bundle, s);
    const roll = random();
    const want = full && roll < 0.6 ? makeRoom(bundle, s, random) : roll < busyHands ? onTheSpot(bundle, s, random) : roll < busyHands + 0.35 ? forTask(bundle, s, random) : toward(bundle, s, random, options.claim);
    if (!want) continue;
    if (want.by || want.inside) {
      const path = pathTo(reach, (at) => (want.inside ? at[0] >= want.inside.x && at[0] < want.inside.x + want.inside.w && at[1] >= want.inside.y && at[1] < want.inside.y + want.inside.h : near(at, want.by!)));
      if (!path) continue;
      const stride = pick([1, 4, 8, 12])!;
      const gait = carriedKind(bundle, s) === undefined ? pick(GAITS)! : 'walk';
      let falls = p.falls;
      for (let i = Math.min(stride, path.length) - 1; i >= 0 && i < path.length && !done(); ) {
        const st = out.state;
        const at = path[i]!;
        const d = Math.abs(at[0] - st.player.at[0]) + Math.abs(at[1] - st.player.at[1]);
        if (!ask({ t: 'move', at, gait }, st.tick + d * gaitStepMs(bundle, st, gait) + int(200))) break;
        if (out.state.player.falls !== falls) {
          falls = -1;
          break;
        }
        if (i === path.length - 1) break;
        i = Math.min(i + stride, path.length - 1);
      }
      if (falls === -1 || done()) continue;
    }
    const at = out.state.player.at;
    if (want.vigil) {
      vigil();
      continue;
    }
    const first = want.a([at[0], at[1]]);
    if (ask(first, free() + int(random() < 0.1 ? 60_000 : 1500))) {
      // a fire is stoked log after log, and a thing put down is often picked up again at once
      if (first.t === 'feed') for (let i = int(4); i > 0 && !done(); i--) ask(first, free() + int(500));
      if (first.t === 'drop' && random() < 0.5) ask({ t: 'pickup', item: first.item, at: [first.at[0], first.at[1]] }, free() + int(500));
    }
    for (const next of want.then ?? []) if (!done()) ask(next([out.state.player.at[0], out.state.player.at[1]]), free() + int(500));
    // the ground under every place a task needs stays open: a place reached once is never walled off for good
    if (out.steps % 40 < 2) {
      const ways = reachOf(bundle, out.state, true).prev;
      // what lies about can still be walked to, wherever the walker has got to since
      for (const key of Object.keys(out.state.player.ground ?? {})) {
        const [x, y] = keyTile(key);
        if (!ways.has(code(x, y))) out.faults.push({ rule: 'ground', what: `the things at ${key} cannot be walked to`, seed, step: out.steps, tick: out.state.tick });
      }
      const now = openPlaces(bundle, out.state, ways, code);
      if (out.state.player.town !== '' || places.size > 0) {
        for (const id of places) if (!now.has(id)) out.faults.push({ rule: 'way', what: `${id} could be walked to and no longer can`, seed, step: out.steps, tick: out.state.tick });
        places = new Set([...places].filter((id) => now.has(id)));
        for (const id of now) places.add(id);
      }
    }
  }

  // the same log from the same world lands on the same state, letter for letter, and so does the state through a save
  const again = replay(bundle, newState(bundle, seed), out.log, { validateTravel: true });
  if (again.error !== undefined) out.faults.push({ rule: 'replay', what: `the log stops at ${again.at}: ${again.error}`, seed, step: out.steps });
  else if (serialize(again.state) !== serialize(out.state)) out.faults.push({ rule: 'replay', what: 'the same log landed on another state', seed, step: out.steps });
  for (const f of checkEnd(bundle, out.state)) out.faults.push({ ...f, seed, step: out.steps });
  return out;
}

const idivHalf = (n: number): number => Math.floor(n / 2);

/** What the character can ask for without a walk. */
function onTheSpot(bundle: Bundle, s: State, random: () => number): Want | undefined {
  const int = (n: number): number => Math.floor(random() * n);
  const pick = <T>(xs: readonly T[]): T | undefined => (xs.length === 0 ? undefined : xs[int(xs.length)]);
  const p = s.player;
  const held = Object.keys(p.bag).sort();
  const item = pick(held);
  const here = (a: (at: Tile) => Action): Want => ({ a });
  const grid = bagGrid(bundle, s);
  switch (int(16)) {
    case 0: {
      const food = pick(held.filter((id) => bundle.items[id]?.food));
      return food === undefined ? undefined : here(() => ({ t: 'eat', item: food }));
    }
    case 1: {
      const scrap = pick(held.filter((id) => bundle.items[id]?.fragment));
      return scrap === undefined ? undefined : here(() => ({ t: 'learn', item: scrap }));
    }
    case 2:
    case 3: {
      const worn = pick(held.filter((id) => bundle.items[id]?.wear));
      return worn === undefined ? undefined : here(() => ({ t: 'wear', item: worn }));
    }
    case 4:
      return here(() => ({ t: 'unwear', slot: pick(WEAR_SLOTS)!, look: random() < 0.5 }));
    case 5:
    case 6: {
      // now and then a thing that carries something with it: a used tool, goods with a spoil clock, a piece of the outfit
      const outfit = new Set((bundle.races[p.race]?.outfit ?? []).map((k) => k.item));
      const marked = held.filter((id) => (p.wear[id] ?? 0) > 0 || p.huntStock?.bag[id] !== undefined || outfit.has(id));
      const thing = random() < 0.5 ? pick(marked) ?? item : item;
      if (thing === undefined) return undefined;
      const put = (at: Tile): Action => ({ t: 'drop', item: thing, qty: 1 + int(p.bag[thing]!), at });
      const slot = WEAR_SLOTS.find((k) => p.worn[k] === thing);
      return slot === undefined ? here(put) : { a: () => ({ t: 'unwear', slot }), then: [put] };
    }
    case 7: {
      const from = pick(p.layout ?? [])?.at;
      return from === undefined ? undefined : here(() => ({ t: 'arrange', from: [from[0], from[1]], to: [int(grid[0]), int(grid[1])] }));
    }
    case 8:
      return random() < 0.5 ? here(() => ({ t: 'sort' })) : here(() => ({ t: 'quick', place: int(8), item: item ?? null }));
    case 9:
      return here(() => ({ t: 'spend', attr: pick(ATTRIBUTES)! }));
    case 10:
    case 11: {
      if (carriedKind(bundle, s) !== undefined && random() < 0.5) return here((at) => ({ t: 'setdown', at }));
      return here((at) => ({ t: 'throw', at, aim: [at[0] + int(9) - 4, at[1] + int(9) - 4], power: bundle.params.stones.throw_min_power + int(FULL_POWER + 1 - bundle.params.stones.throw_min_power) }));
    }
    case 12: {
      const to = pick(jumpTargets(bundle, [p.at[0], p.at[1]]))?.to;
      return to === undefined ? undefined : here(() => ({ t: 'jump', at: [to[0], to[1]] }));
    }
    case 13:
      if (p.pile && int(2) === 0) return here((at) => (int(3) === 0 ? { t: 'unlay', at } : { t: 'light', at }));
      if ((p.bag['core/log'] ?? 0) > 0 && int(2) === 0) return here((at) => ({ t: 'lay', item: 'core/log', tile: p.pile?.at ?? [at[0] + int(3) - 1, at[1] + int(3) - 1], at }));
      return here((at) => ({ t: 'kindle', fire: [at[0] + int(3) - 1, at[1] + int(3) - 1], at }));
    case 14: {
      const fire: Tile = [p.at[0] + int(3) - 1, p.at[1] + int(3) - 1];
      return snareGround(bundle, s, fire) ? here((at) => ({ t: 'set_snare', tile: fire, at })) : undefined;
    }
    default:
      return p.name === '' ? here(() => ({ t: 'carve', name: 'Late Name' })) : undefined;
  }
}

/** Something in the world worth a walk, drawn evenly over what there is to do, so every system is met. */
function toward(bundle: Bundle, s: State, random: () => number, claim: NonNullable<PlayOptions['claim']> = (a) => a): Want | undefined {
  const int = (n: number): number => Math.floor(random() * n);
  const pick = <T>(xs: readonly T[]): T | undefined => (xs.length === 0 ? undefined : xs[int(xs.length)]);
  const p = s.player;
  const cell = (t: readonly [number, number]): Rect => ({ x: t[0], y: t[1], w: 1, h: 1 });
  const instances = Object.entries(bundle.instances).sort(([a], [b]) => a.localeCompare(b));
  const held = Object.keys(p.bag).sort();
  switch (int(23)) {
    case 0:
    case 1:
    case 2:
    case 3: {
      const [id, inst] = pick(instances.filter(([k, i]) => i.kind === 'resource' && (s.nodes[k]?.readyAt ?? 0) <= s.tick)) ?? [];
      return id === undefined ? undefined : { by: cell([inst!.x, inst!.y]), a: (at) => claim({ t: 'gather', node: id, at }, int(5)) };
    }
    case 4:
    case 5: {
      const [id, inst] = pick(instances.filter(([k, i]) => i.kind === 'treasure' && spotOpen(bundle, s, k))) ?? [];
      return id === undefined ? undefined : { by: cell([inst!.x, inst!.y]), a: (at) => claim({ t: 'dig', spot: id, at }, int(5)) };
    }
    case 6: {
      const id = pick([...appearSlots(bundle).keys()].sort());
      const inst = id === undefined ? undefined : placedAt(bundle, id);
      return inst ? { by: cell([inst.x, inst.y]), a: (at) => ({ t: 'gather', node: id!, at }) } : undefined;
    }
    case 7: {
      const def = pick(Object.values(bundle.searchables).sort((a, b) => a.id.localeCompare(b.id)));
      const door = def?.place.home === undefined ? undefined : bundle.npcs[def.place.home]?.home?.door;
      const rect = door ? cell(door) : bundle.map.props.find((q) => q.id === def?.place.prop);
      if (!def || !rect) return undefined;
      const rows = s.searched[def.id]?.rows.length ?? 0;
      return { by: rect, a: (at) => (rows > 0 && random() < 0.7 ? { t: 'take', spot: def.id, ...(random() < 0.5 ? { row: int(rows) } : {}), at } : { t: 'search', spot: def.id, at }) };
    }
    case 8:
    case 9:
      return toMake(bundle, s, pick(p.recipes) ?? '', random);
    case 10:
      return toBuild(bundle, s, pick(Object.keys(bundle.camps).filter((id) => !p.camp.includes(id)).sort()), random);
    case 11:
    case 12: {
      const npc = pick(Object.values(bundle.npcs).filter((n) => n.shop).sort((a, b) => a.id.localeCompare(b.id)));
      const at = npc && npcTile(bundle, npc.id);
      if (!npc || !at) return undefined;
      if (random() < 0.4) {
        const offer = pick(bundle.shops[npc.shop!]!.sells);
        return offer ? { by: cell(at), a: (t) => ({ t: 'buy', npc: npc.id, item: offer.item, qty: 1 + int(2), at: t }) } : undefined;
      }
      const item = pick(held);
      return item === undefined ? undefined : { by: cell(at), a: (t) => ({ t: 'sell', npc: npc.id, item, qty: 1 + int(p.bag[item]!), at: t }) };
    }
    case 13:
    case 14:
    case 15: {
      const open = Object.values(bundle.quests)
        .filter((q) => q.giver && !questShut(q) && offeredTo(q, s) && p.quests[q.id] !== 'done')
        .filter((q) => (p.quests[q.id] === 'active' ? questSatisfied(bundle, s, q.id) : (q.requires ?? []).every((r) => p.quests[r] === 'done')))
        .sort((a, b) => a.id.localeCompare(b.id));
      const q = pick(open);
      const at = q && npcTile(bundle, q.giver!);
      return q && at ? { by: cell(at), a: (t) => (p.quests[q.id] === 'active' ? { t: 'turnin', quest: q.id, at: t } : { t: 'accept', quest: q.id, at: t }) } : undefined;
    }
    case 22: {
      const home = pick(Object.entries(bundle.npcs).filter(([, n]) => n.home?.bed).sort(([a], [b]) => a.localeCompare(b)));
      return home ? { by: cell(home[1].home!.door), a: (at) => ({ t: 'sleep', place: home[0], at }) } : undefined;
    }
    case 16: {
      const slot = pick(bundle.map.slots);
      return slot ? { inside: slot, a: (at) => ({ t: 'visit', slot: slot.id, at }) } : undefined;
    }
    case 17: {
      const fires = [...bundle.map.props.filter((q) => q.fire).map((q) => ({ id: q.id!, rect: q as Rect })), ...(p.own ? [{ id: OWN_FIRE, rect: cell(p.own.at) }] : [])];
      const fire = pick(fires);
      const wood = pick(held.filter((id) => burnsAsWood(bundle, id)));
      return fire && wood !== undefined ? { by: fire.rect, a: (at) => ({ t: 'feed', fire: fire.id, item: wood, at }) } : undefined;
    }
    case 18: {
      // what lies about: a pack, a pile, a carcass, a snare, a loose stone
      const packs = (p.packs ?? []).map((k): Want => ({ by: cell(k.at), a: (at) => (random() < 0.5 ? { t: 'takepack', pack: k.id, at } : { t: 'takepackitem', pack: k.id, index: int(3), at }) }));
      const piles = Object.entries(p.ground ?? {}).flatMap(([key, pile]) => Object.keys(pile).sort().map((item): Want => ({ inside: cell(keyTile(key)), a: (at) => ({ t: 'pickup', item, ...(random() < 0.5 ? { qty: 1 } : {}), at }) })));
      const carcasses = (p.carcasses ?? []).map((c): Want => ({ by: cell(c.at), a: (at) => ({ t: 'dress', carcass: c.id, at }) }));
      const snares = (p.snares ?? []).map((k): Want => ({ by: cell(k.at), a: (at) => ({ t: 'check_snare', tile: [k.at[0], k.at[1]], at }) }));
      return pick([...packs, ...piles, ...carcasses, ...snares]);
    }
    case 19: {
      const spot = pick(stoneSpots(bundle));
      if (!spot) return undefined;
      if (bundle.params.liftables[spot.kind]?.class !== 'push') return { inside: cell([spot.x, spot.y]), a: (at) => ({ t: 'lift', kind: spot.kind, at }) };
      return { by: cell([spot.x, spot.y]), a: (at) => ({ t: 'push', kind: spot.kind, target: [spot.x, spot.y], at }) };
    }
    case 20: {
      if (random() < 0.4) {
        const passage = pick(Object.values(bundle.passages).sort((a, b) => a.id.localeCompare(b.id)));
        const jetty = passage && exitRect(bundle, passage.from);
        return passage && jetty ? { by: jetty, a: (at) => ({ t: 'board', passage: passage.id, at }) } : undefined;
      }
      // small game, where it lives now: a stone in the hand first, a snare now and then
      if (random() < 0.3) return toGet(bundle, s, SNARE_ITEM, random);
      if (!p.bag[bundle.params.hunt.throw_item]) return toGet(bundle, s, bundle.params.hunt.throw_item, random);
      const prey = pick((bundle.map.creatures?.spots ?? []).flatMap((q, index) => (bundle.map.creatures!.kinds[q.kind]?.hunt?.size === 'small' ? [index] : [])));
      const seat = prey === undefined ? undefined : (seatOf(bundle, s, prey) ?? bundle.map.creatures!.spots[prey]);
      if (prey === undefined || !seat) return undefined;
      const least = bundle.params.stones.throw_min_power;
      return { inside: { x: seat.x - 2, y: seat.y - 2, w: 5, h: 5 }, a: (at) => ({ t: 'throw', at, aim: [seat.x, seat.y], prey, power: least + int(FULL_POWER + 1 - least) }) };
    }
    default: {
      if (!isSafe(bundle, s, p.at)) return undefined;
      const school = pick(Object.values(bundle.schools).sort((a, b) => a.id.localeCompare(b.id)));
      const node = pick(school?.nodes ?? []);
      if (!school || !node) return undefined;
      const known = pick(p.nodes ?? []);
      const roll = random();
      if (known !== undefined && roll < 0.3) return { a: (at) => ({ t: 'equip', node: known, slot: int(3), at }) };
      if (roll < 0.4) return { a: (at) => ({ t: 'unequip', slot: int(3), at }) };
      return { a: (at) => ({ t: 'learn_node', node: `${school.id}/${node.id}`, at }) };
    }
  }
}

/** The way to one unit of an item now: a node or a dig that gives it, a recipe that makes it, else the stall. */
function toGet(bundle: Bundle, s: State, item: string, random: () => number, depth = 0): Want | undefined {
  const pick = <T>(xs: readonly T[]): T | undefined => (xs.length === 0 ? undefined : xs[Math.floor(random() * xs.length)]);
  const p = s.player;
  const cell = (t: readonly [number, number]): Rect => ({ x: t[0], y: t[1], w: 1, h: 1 });
  const has = (kind: string): boolean => Object.keys(p.bag).some((id) => bundle.items[id]?.tool?.kind === kind);
  const stall = (id: string): Want | undefined => {
    const npc = Object.values(bundle.npcs).find((n) => n.shop && bundle.shops[n.shop]!.sells.some((o) => o.item === id));
    const at = npc && npcTile(bundle, npc.id);
    if (!npc || !at) return undefined;
    const price = bundle.shops[npc.shop!]!.sells.find((o) => o.item === id)!.price_mg;
    // short of the price: sell something first
    const goods = pick(Object.keys(p.bag).filter((k) => bundle.values[k] !== undefined && !bundle.items[k]?.tool).sort());
    if (p.gold + p.boundGold < price) return goods === undefined ? undefined : { by: cell(at), a: (t) => ({ t: 'sell', npc: npc.id, item: goods, qty: p.bag[goods]!, at: t }) };
    return { by: cell(at), a: (t) => ({ t: 'buy', npc: npc.id, item: id, qty: 1, at: t }) };
  };
  const tooled = (kind: string | undefined, want: Want): Want | undefined => {
    if (kind === undefined || has(kind)) return want;
    const tool = Object.values(bundle.items).filter((i) => i.tool?.kind === kind).map((i) => i.id).sort();
    if (depth > 2) return undefined;
    return pick(tool.map((id) => toGet(bundle, s, id, random, depth + 1)).filter((w) => w !== undefined));
  };
  const ways: Want[] = [];
  for (const [id, inst] of Object.entries(bundle.instances).sort(([a], [b]) => a.localeCompare(b))) {
    if ((s.nodes[id]?.readyAt ?? 0) > s.tick) continue;
    if (inst.kind === 'resource') {
      const r = bundle.resources[inst.source]!;
      const want = r.output === item ? tooled(r.tool, { by: cell([inst.x, inst.y]), a: (at) => ({ t: 'gather', node: id, at }) }) : undefined;
      if (want) ways.push(want);
    } else if (spotOpen(bundle, s, id) && bundle.treasures[inst.source]!.finds.some((f) => f.item === item)) {
      const want = tooled(bundle.treasures[inst.source]!.tool, { by: cell([inst.x, inst.y]), a: (at) => ({ t: 'dig', spot: id, at }) });
      if (want) ways.push(want);
    }
  }
  if (ways.length > 0) return pick(ways);
  if (depth < 3) for (const id of p.recipes) if (bundle.recipes[id]?.outputs.some((o) => o.item === item)) return toMake(bundle, s, id, random, depth + 1);
  return stall(item);
}

/** A bag with no room: something is eaten, sold or put down. */
function makeRoom(bundle: Bundle, s: State, random: () => number): Want | undefined {
  const loose = Object.keys(s.player.bag).filter((id) => !bundle.items[id]?.wear && !bundle.items[id]?.tool && !burnsAsWood(bundle, id)).sort();
  const item = loose[Math.floor(random() * loose.length)];
  if (item === undefined) return undefined;
  const qty = s.player.bag[item]!;
  const npc = Object.values(bundle.npcs).find((n) => n.shop);
  const at = npc && npcTile(bundle, npc.id);
  if (npc && at && bundle.values[item] !== undefined) return { by: { x: at[0], y: at[1], w: 1, h: 1 }, a: (t) => ({ t: 'sell', npc: npc.id, item, qty, at: t }) };
  return { a: (t) => ({ t: 'drop', item, qty, at: t }) };
}

function toMake(bundle: Bundle, s: State, recipe: string, random: () => number, depth = 0): Want | undefined {
  const r = bundle.recipes[recipe];
  const missing = r?.inputs.find((i) => (s.player.bag[i.item] ?? 0) < i.qty);
  if (!r) return undefined;
  if (missing) return depth > 3 ? undefined : toGet(bundle, s, missing.item, random, depth + 1);
  const camp = Object.values(bundle.camps).find((c) => c.provides === r.station && s.player.camp.includes(c.id));
  if (!camp) return toBuild(bundle, s, Object.values(bundle.camps).find((c) => c.provides === r.station)?.id, random);
  const at = campTile(bundle, camp.slot);
  return at ? { by: { x: at[0], y: at[1], w: 1, h: 1 }, a: (t) => ({ t: 'craft', recipe, at: t }) } : undefined;
}

function toBuild(bundle: Bundle, s: State, id: string | undefined, random: () => number): Want | undefined {
  const camp = bundle.camps[id ?? ''];
  if (!camp) return undefined;
  if (camp.upgrades !== undefined && !s.player.camp.includes(camp.upgrades)) return toBuild(bundle, s, camp.upgrades, random);
  const missing = camp.inputs.find((i) => (s.player.bag[i.item] ?? 0) < i.qty);
  if (missing) return toGet(bundle, s, missing.item, random);
  const at = campTile(bundle, camp.slot);
  if (!at) return undefined;
  const spare = Object.keys(s.player.bag).filter((id) => s.player.bag[id]! > (camp.inputs.find((i) => i.item === id)?.qty ?? 0)).sort();
  const walk = walkableFor(bundle);
  const beside = ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const).map(([dx, dy]): Tile => [at[0] + dx, at[1] + dy]).filter(([x, y]) => walk(x, y, s.player));
  // now and then something is left on the part's own tile first: it must not be shut in by the build
  if (spare.length > 0 && beside.length > 0 && random() < 0.5) {
    const item = spare[Math.floor(random() * spare.length)]!;
    const off = beside[Math.floor(random() * beside.length)]!;
    return { inside: { x: at[0], y: at[1], w: 1, h: 1 }, a: (t) => ({ t: 'drop', item, qty: 1, at: t }), then: [() => ({ t: 'move', at: off }), (t) => ({ t: 'build', camp: camp.id, at: t })] };
  }
  return { by: { x: at[0], y: at[1], w: 1, h: 1 }, a: (t) => ({ t: 'build', camp: camp.id, at: t }) };
}

/** The next thing an open task asks for, or a task to take or to hand in: what keeps a random life moving forward. */
function forTask(bundle: Bundle, s: State, random: () => number): Want | undefined {
  const pick = <T>(xs: readonly T[]): T | undefined => (xs.length === 0 ? undefined : xs[Math.floor(random() * xs.length)]);
  const p = s.player;
  const q = pick(
    Object.values(bundle.quests)
      .filter((k) => offeredTo(k, s) && p.quests[k.id] !== 'done' && !(p.quests[k.id] === undefined && questShut(k)) && (p.quests[k.id] === 'active' || (k.giver !== undefined && (k.requires ?? []).every((r) => p.quests[r] === 'done'))))
      .sort((a, b) => a.id.localeCompare(b.id)),
  );
  if (!q) return undefined;
  const giver = q.giver === undefined ? undefined : npcTile(bundle, q.giver);
  const by = giver && { x: giver[0], y: giver[1], w: 1, h: 1 };
  if (by && p.quests[q.id] === undefined) return { by, a: (at) => ({ t: 'accept', quest: q.id, at }) };
  if (by && questSatisfied(bundle, s, q.id)) return { by, a: (at) => ({ t: 'turnin', quest: q.id, at }) };
  const st = pick(q.steps);
  switch (st?.kind) {
    case 'bring':
    case 'find':
      return toGet(bundle, s, st.item, random);
    case 'make':
      return toMake(bundle, s, st.recipe, random);
    case 'build':
      return toBuild(bundle, s, st.camp, random);
    case 'visit': {
      const slot = findSlot(bundle.map, st.slot);
      return slot && { inside: slot, a: (at) => ({ t: 'visit', slot: slot.id, at }) };
    }
    case 'riddle': {
      const a = st.answer;
      if (a.kind === 'visit') {
        const slot = findSlot(bundle.map, a.slot);
        return slot && { inside: slot, a: (at) => ({ t: 'visit', slot: slot.id, at }) };
      }
      const find = bundle.treasures[a.treasure]?.finds[0]?.item;
      return find === undefined ? undefined : toGet(bundle, s, find, random);
    }
    case 'tend': {
      const wood = woodOf(bundle, s).reduce((n, id) => n + p.bag[id]!, 0);
      if ((p.bag['core/log'] ?? 0) < 2) return toGet(bundle, s, 'core/log', random);
      if (wood < VIGIL_WOOD + 2) return toMake(bundle, s, 'core/split-log', random) ?? toGet(bundle, s, 'core/log', random);
      const [x, y] = [Math.floor(random() * bundle.map.width), Math.floor(random() * bundle.map.height)];
      return { inside: { x: x - 2, y: y - 2, w: 5, h: 5 }, vigil: true, a: (at) => ({ t: 'kindle', fire: [at[0] + 1, at[1]], at }) };
    }
    default:
      return undefined;
  }
}

/** Ids no content has, two of them words every JavaScript object answers to. */
const STRANGE = ['core/nothing', '', 'constructor', '__proto__', 'toString'] as const;

/** An ask no good client makes: every one of them must be refused, or do exactly what the same ask does with good words. */
export function odd(bundle: Bundle, s: State, random: () => number): Action {
  const int = (n: number): number => Math.floor(random() * n);
  const id = STRANGE[int(STRANGE.length)]!;
  const at: Tile = random() < 0.7 ? [s.player.at[0], s.player.at[1]] : [int(bundle.map.width + 8) - 4, int(bundle.map.height + 8) - 4];
  const qty = [0, -1, 1, 100, 2][int(5)]!;
  const npc = Object.keys(bundle.npcs).sort().find((k) => bundle.npcs[k]!.shop) ?? id;
  const asks: Action[] = [
    { t: 'start', race: id, name: 'Again' },
    { t: 'gather', node: id, at },
    { t: 'dig', spot: id, at },
    { t: 'search', spot: id, at },
    { t: 'take', spot: id, at },
    { t: 'craft', recipe: id, at },
    { t: 'eat', item: id },
    { t: 'treat', npc: id, at },
    { t: 'treat', npc, at },
    { t: 'feed', fire: id, item: id, at },
    { t: 'kindle', fire: at, at },
    { t: 'lay', item: id, tile: at, at },
    { t: 'buy', npc: id, item: id, qty, at },
    { t: 'buy', npc, item: id, qty, at },
    { t: 'sell', npc: id, item: id, qty, at },
    { t: 'sell', npc, item: id, qty, at },
    { t: 'restore', restore: id, at },
    { t: 'build', camp: id, at },
    { t: 'accept', quest: id, at },
    { t: 'turnin', quest: id, at },
    { t: 'visit', slot: id, at },
    { t: 'learn', item: id },
    { t: 'wear', item: id },
    { t: 'drop', item: id, qty, at },
    { t: 'pickup', item: id, at },
    { t: 'takepack', pack: qty, at },
    { t: 'takepackitem', pack: qty, index: qty, at },
    { t: 'lift', kind: id, at },
    { t: 'push', kind: id, at, target: [at[0] + 1, at[1]] },
    { t: 'throw', kind: id, at, aim: [at[0] + 2, at[1]] },
    { t: 'dress', carcass: qty, at },
    { t: 'board', passage: id, at },
    { t: 'learn_node', node: id, at },
    { t: 'equip', node: id, slot: qty, at },
    { t: 'unequip', slot: qty, at },
    { t: 'arrange', from: at, to: [qty, qty] },
    { t: 'quick', place: qty, item: id },
    { t: 'move', at: [at[0] + int(40) - 20, at[1] + int(40) - 20] },
    { t: 'jump', at: [at[0] + int(5) - 2, at[1] + int(5) - 2] },
  ];
  return asks[int(asks.length)]!;
}
