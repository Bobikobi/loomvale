/**
 * What must hold after every step of a game, whoever plays it. Read by the random player (`./player`) alone: a rule here
 * names what the kernel promises (AGENTS.md: whole numbers, one ledger, every gain has a source), never a balance number.
 */
import {
  type Action,
  type Bundle,
  type GameEvent,
  type State,
  WEAR_SLOTS,
  bagCapacity,
  bagUsed,
  campBuilt,
  campTile,
  carcassGoods,
  findSlot,
  awakeHuntTick,
  hpCap,
  loadMax,
  loadWeight,
  npcTile,
  offeredTo,
  placedAt,
  resourceOf,
  rewardItem,
  serialize,
  unplacedWith,
} from '@game/kernel';

export interface Fault {
  /** the rule that broke, one word */
  rule: string;
  what: string;
  seed?: number;
  step?: number;
  tick?: number;
  action?: Action;
}

type Counts = Record<string, number>;
const add = (to: Counts, id: string, n: number): void => void (to[id] = (to[id] ?? 0) + n);

/** Every unit the player owns, by item, wherever it lies: in the bag, on the ground, in a pack a fall left. */
export function owned(state: State): Counts {
  const all: Counts = {};
  const p = state.player;
  for (const box of [p.bag, ...Object.values(p.ground ?? {}), ...(p.packs ?? []).map((k) => k.items)]) for (const [id, n] of Object.entries(box)) add(all, id, n);
  return all;
}

/** The uses already taken from every unit of a tool the player owns, wherever it lies. */
function usesSpent(state: State, item: string): number {
  const p = state.player;
  let n = p.wear[item] ?? 0;
  for (const box of [...Object.values(p.groundWear ?? {}), ...(p.packs ?? []).map((k) => k.wear ?? {})]) n += box[item] ?? 0;
  return n;
}

/** The step was refused: nothing may have moved. */
export function checkRefused(before: State, text: string): Fault[] {
  return serialize(before) === text ? [] : [{ rule: 'refusal', what: 'a refused action changed the state' }];
}

/** The quests that ended in this step, with what each asked for and gives. */
function handedIn(bundle: Bundle, before: State, after: State): { gives: Counts; asks: Counts } {
  const gives: Counts = {};
  const asks: Counts = {};
  for (const [id, now] of Object.entries(after.player.quests)) {
    if (now !== 'done' || before.player.quests[id] === 'done') continue;
    const q = bundle.quests[id];
    for (const stack of q?.reward.items ?? []) add(gives, rewardItem(bundle, after.player.pocket, stack), stack.qty);
    for (const st of q?.giver ? q.steps : []) {
      if (st.kind === 'bring') add(asks, st.item, st.qty);
      if (st.kind === 'find') add(asks, st.item, 1);
    }
  }
  return { gives, asks };
}

/** The most units each item may gain by this action, by the action's own named source. */
function sources(bundle: Bundle, before: State, a: Action, after: State, events: readonly GameEvent[]): Counts {
  const may: Counts = {};
  switch (a.t) {
    case 'start':
      for (const s of bundle.races[after.player.race]?.outfit ?? []) add(may, s.item, s.qty);
      break;
    case 'gather':
      if (placedAt(bundle, a.node)) add(may, resourceOf(bundle, a.node)!.output, 1);
      break;
    case 'dig': {
      const inst = bundle.instances[a.spot];
      for (const f of (inst && bundle.treasures[inst.source]?.finds) ?? []) may[f.item] = 1;
      break;
    }
    case 'take':
      for (const row of before.searched[a.spot]?.rows ?? []) add(may, row, 1);
      break;
    case 'craft':
      for (const o of bundle.recipes[a.recipe]?.outputs ?? []) add(may, o.item, o.qty);
      break;
    case 'buy':
      add(may, a.item, a.qty);
      break;
    case 'lift':
      add(may, a.kind, 1);
      break;
    case 'dress': {
      const c = before.player.carcasses?.find((x) => x.id === a.carcass);
      if (c && events.some((e) => e.e === 'dress' && e.left === 0)) for (const g of carcassGoods(bundle, c, awakeHuntTick(before, after.tick))) add(may, g.item, g.qty);
      break;
    }
    case 'answer': {
      const boat = before.player.aboard;
      const met = events.some((e) => e.e === 'sea' && e.outcome === 'met');
      if (boat && met) for (const s of bundle.passages[boat.passage]?.events[boat.event]?.reward.items ?? []) add(may, s.item, s.qty);
      break;
    }
  }
  return may;
}

/** What a step may take away without a word: spent, sold, eaten, burned, thrown, or a clock that ran out. */
const SPENDS: ReadonlySet<Action['t']> = new Set(['eat', 'learn', 'feed', 'kindle', 'craft', 'restore', 'build', 'turnin', 'board', 'answer', 'sell', 'set_snare', 'throw']);

export function checkAccepted(bundle: Bundle, before: State, beforeText: string, a: Action, after: State, events: readonly GameEvent[], tick: number): Fault[] {
  const out: Fault[] = [];
  const fault = (rule: string, what: string): void => void out.push({ rule, what });
  const p = after.player;
  if (serialize(before) !== beforeText) fault('pure', 'the step changed the state it was given');
  if (after.tick !== tick) fault('clock', `the state stands at ${after.tick}, the step was at ${tick}`);

  // whole numbers, none below zero, every item one the content has
  negatives(after, 'state', fault);
  for (const id of Object.keys(owned(after))) if (!Object.hasOwn(bundle.items, id)) fault('items', `"${id}" is no item of the content`);
  for (const [where, box] of [['bag', p.bag], ...Object.entries(p.ground ?? {}), ...(p.packs ?? []).map((k) => [`pack ${k.id}`, k.items])] as [string, Counts][]) {
    for (const [id, n] of Object.entries(box)) if (!(n > 0)) fault('stacks', `${where} holds ${n} of ${id}`);
  }

  // one ledger
  if (p.gold + p.boundGold !== after.ledger.minted - after.ledger.burned) fault('gold', `${p.gold} + ${p.boundGold} is not ${after.ledger.minted} - ${after.ledger.burned}`);

  // the bag: its grid, its weight, what is worn is in it
  if (unplacedWith(bundle, after, {}) > 0 || bagUsed(bundle, after) > bagCapacity(bundle, after)) fault('bag', 'the bag holds more than its grid');
  if (loadWeight(bundle, after) > loadMax(bundle, after) && loadWeight(bundle, after) > loadWeight(bundle, before)) fault('weight', `carries ${loadWeight(bundle, after)} of ${loadMax(bundle, after)}`);
  for (const layer of [p.worn, p.looks]) {
    const worn: Counts = {};
    for (const slot of WEAR_SLOTS) if (layer[slot] !== undefined) add(worn, layer[slot]!, 1);
    for (const [id, n] of Object.entries(worn)) if (n > (p.bag[id] ?? 0)) fault('worn', `${id} is worn ${n} times, the bag has ${p.bag[id] ?? 0}`);
  }
  if (p.hp > hpCap(bundle, after)) fault('health', `${p.hp} of ${hpCap(bundle, after)}`);
  if (p.hp === 0) fault('health', 'the player stands with no health');

  // every unit that came has a named source, every unit that went has a named end
  const had = owned(before);
  const has = owned(after);
  const may = sources(bundle, before, a, after, events);
  const { gives, asks } = handedIn(bundle, before, after);
  const gone = new Set(events.flatMap((e) => (e.e === 'spoil' || e.e === 'tool_broke' ? [e.item] : [])));
  for (const pack of before.player.packs ?? []) if (pack.until <= tick || pack.batches) for (const id of Object.keys(pack.items)) gone.add(id);
  for (const stock of Object.values(before.player.huntStock?.ground ?? {})) for (const id of Object.keys(stock)) gone.add(id);
  for (const id of new Set([...Object.keys(had), ...Object.keys(has)])) {
    const d = (has[id] ?? 0) - (had[id] ?? 0);
    const allowed = (may[id] ?? 0) + (gives[id] ?? 0);
    if (d > allowed) fault('source', `${d} of ${id} came with ${a.t}, whose sources give ${allowed}`);
    if (d < 0 && !SPENDS.has(a.t) && !gone.has(id) && !asks[id] && bundle.params.liftables[id]?.class !== 'hand') fault('vanished', `${-d} of ${id} went with ${a.t}`);
    // a reward is given once: what it names is all there
    if (gives[id] && d !== gives[id]! - (asks[id] ?? 0) && a.t === 'turnin') fault('reward', `${gives[id]} of ${id} were promised, ${d + (asks[id] ?? 0)} came`);
    if (a.t === 'answer' && may[id] && d < may[id]!) fault('reward', `${may[id]} of ${id} were promised at sea, ${d} came`);
    // nothing but a new unit gives a tool uses back
    const uses = bundle.items[id]?.tool?.uses;
    if (uses !== undefined) {
      const left = (s: State, n: number): number => n * uses - usesSpent(s, id);
      const more = left(after, has[id] ?? 0) - left(before, had[id] ?? 0);
      if (more > Math.max(0, d) * uses) fault('mended', `${id} has ${more} more uses after ${a.t}`);
      if (usesSpent(after, id) > (has[id] ?? 0) * uses) fault('mended', `${id} has more uses taken than its units hold`);
    }
  }
  // what a reward finds no room for must be put down where she stands, never dropped from the count
  for (const e of events) if (e.e === 'bag_full' && (a.t === 'turnin' || a.t === 'answer') && !events.some((d) => d.e === 'drop' && d.item === e.item && d.qty === e.qty)) fault('reward', `${e.qty} of ${e.item} of a reward found no room and are gone`);

  // a task only goes forward
  const rank = (q: 'active' | 'done' | undefined): number => (q === undefined ? 0 : q === 'active' ? 1 : 2);
  for (const id of Object.keys(before.player.quests)) if (rank(p.quests[id]) < rank(before.player.quests[id])) fault('quest', `${id} went back`);
  // the numbers a player builds up never fall
  for (const [id, n] of Object.entries(before.player.xp)) if ((p.xp[id] ?? 0) < n) fault('experience', `${id} fell from ${n}`);
  return out;
}

/** Every number in the state is whole and none is below zero (a tile, a clock, a count alike); the last answer aboard starts at -1. */
function negatives(v: unknown, path: string, fault: (rule: string, what: string) => void): void {
  if (typeof v === 'number') {
    if (!Number.isSafeInteger(v) || (v < 0 && !path.endsWith('.answeredAt'))) fault('numbers', `${path} is ${v}`);
  } else if (typeof v === 'object' && v !== null) for (const [k, x] of Object.entries(v)) negatives(x, `${path}.${k}`, fault);
}

/** The places an open or coming task sends the player to, that can be walked to now (`reach` holds the tiles, `code` its key). */
export function openPlaces(bundle: Bundle, state: State, reach: ReadonlyMap<number, number>, code: (x: number, y: number) => number): Set<string> {
  const out = new Set<string>();
  const at = (id: string, x: number, y: number, w = 1, h = 1): void => {
    for (let j = y - 1; j <= y + h; j++) for (let i = x - 1; i <= x + w; i++) if (i >= 0 && j >= 0 && reach.has(code(i, j))) return void out.add(id);
  };
  for (const id of Object.keys(bundle.npcs)) {
    const t = npcTile(bundle, id);
    if (t) at(id, t[0], t[1]);
  }
  for (const q of Object.values(bundle.quests)) {
    if (!offeredTo(q, state)) continue;
    for (const st of q.steps) {
      const slot = st.kind === 'visit' ? st.slot : st.kind === 'riddle' && st.answer.kind === 'visit' ? st.answer.slot : undefined;
      const s = slot === undefined ? undefined : findSlot(bundle.map, slot);
      if (s) at(s.id, s.x, s.y, s.w, s.h);
      const camp = st.kind === 'build' ? bundle.camps[st.camp] : undefined;
      const t = camp && campTile(bundle, camp.slot);
      if (camp && t) at(camp.id, t[0], t[1]);
    }
  }
  for (const [id, inst] of Object.entries(bundle.instances)) at(id, inst.x, inst.y);
  return out;
}

/** Items that can be had again and again: gathered, dug for good, searched, sold by a trader, or made from such. */
export function lastingItems(bundle: Bundle): Set<string> {
  const got = new Set<string>();
  for (const inst of Object.values(bundle.instances)) {
    if (inst.kind === 'resource') got.add(bundle.resources[inst.source]!.output);
    else {
      const t = bundle.treasures[inst.source]!;
      if (t.pocket === undefined) for (const f of t.finds) got.add(f.item);
    }
  }
  for (const s of Object.values(bundle.searchables)) for (const r of s.rows) got.add(r.item);
  for (const n of Object.values(bundle.npcs)) for (const o of (n.shop && bundle.shops[n.shop]?.sells) || []) got.add(o.item);
  for (let grew = true; grew; ) {
    grew = false;
    for (const r of Object.values(bundle.recipes)) {
      if (!r.inputs.every((i) => got.has(i.item))) continue;
      for (const o of r.outputs) if (!got.has(o.item)) grew = !!got.add(o.item);
    }
  }
  return got;
}

/** At the end of a run: every open task can still end, and every task still to come can still be taken. */
export function checkEnd(bundle: Bundle, state: State): Fault[] {
  const out: Fault[] = [];
  const p = state.player;
  const lasting = lastingItems(bundle);
  const waits = (id: string, seen: readonly string[] = []): string | undefined => {
    const q = bundle.quests[id];
    if (!q || seen.includes(id)) return `${id} is no task that can be taken`;
    if (p.quests[id] === 'done') return undefined;
    if (!offeredTo(q, state)) return `${id} is offered to nobody here`;
    if (p.quests[id] === undefined) {
      if (q.shut_until !== undefined) return `${id} is shut`;
      for (const r of q.requires ?? []) {
        const why = waits(r, [...seen, id]);
        if (why) return why;
      }
    }
    for (const st of q.steps) {
      if (st.kind === 'bring' || st.kind === 'find') {
        const met = !q.giver && st.kind === 'find' && p.journal.includes(st.item);
        const once = Object.entries(bundle.instances).some(([k, i]) => {
          const t = i.kind === 'treasure' ? bundle.treasures[i.source] : undefined;
          return t?.pocket === p.pocket && t.finds.some((f) => f.item === st.item) && !state.nodes[k]?.draws;
        });
        if (!met && !once && !lasting.has(st.item) && (p.bag[st.item] ?? 0) < 1) return `${id} asks for ${st.item}, which cannot be had any more`;
      }
      if (st.kind === 'build' && !bundle.camps[st.camp] && !campBuilt(bundle, state, st.camp)) return `${id} asks for ${st.camp}`;
      if (st.kind === 'make' && !bundle.recipes[st.recipe]) return `${id} asks for ${st.recipe}`;
    }
    return undefined;
  };
  for (const id of Object.keys(p.quests)) {
    if (p.quests[id] !== 'active') continue;
    const why = waits(id);
    if (why) out.push({ rule: 'endless', what: why });
  }
  return out;
}
