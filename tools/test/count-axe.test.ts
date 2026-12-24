/**
 * Two counts, not gates (public #2009, trial branch).
 * `COUNT-B`: 30 trees spread over the valley are felled, each by a player who walks up to it: at how many does an animal in her own picture answer the axe before it
 * would have answered her. Every felling is run twice, the same steps with the axe and without it, and only what the axe changed counts.
 * `STAND`: where she stands at the side of a tree near one edge of a picture and a hare or a deer, whole and in the open near the other edge, stays calm for 12 s
 * without the axe and lifts its head after the first blow with it.
 */
import { beforeAll, describe, expect, test } from 'vitest';
import { type WildSense, type WildWorld, wildBlow, wildNoise, wildShown, wildStep, wildWorld } from '@game/kernel';

import { type Tile, type Valley, HALF, draws, hiddenAt, inPicture, valley, wayOf } from './helpers/picture.js';
import { loadBundle } from './helpers/world.js';

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
/** The beat of a felling as the film's step log has it: the first blow 0.3 s after she starts, one every 0.85 s, the trunk down 2.95 s after she starts. */
const FIRST = 300;
const EVERY = 850;
const LAST = 2700;
const DOWN = 2950;
const AFTER = 6000;
const SCARED = new Set(['ALERT', 'FLEE']);
const SIDES: readonly Tile[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

let v: Valley;
beforeAll(async () => { v = await valley(loadBundle()); }, 120_000);

/** The noise of the felling of `tree` begun at `from`, for the pulse at `ms`. */
function axe(world: WildWorld, tree: Tile, from: number, ms: number, tick: number): void {
  const at = ms - from;
  if (at >= FIRST && at <= LAST && (at - FIRST) % EVERY < 100) wildBlow(v.b, world, tree, tick);
  if (at >= DOWN && at < DOWN + 100) wildNoise(world, tree, tick);
}

/** Thirty of the trees, each the farthest from those already taken, and a way of 12 to 16 tiles up to a free side of each. */
function spread(n: number): { id: string; at: Tile; sides: Tile[] }[] {
  const free = v.trees.filter((t) => t.id.startsWith('core/oak-trees')).map((t) => ({ ...t, sides: SIDES.map(([dx, dy]): Tile => [t.at[0] + dx, t.at[1] + dy]).filter(([x, y]) => v.open(x, y)) })).filter((t) => t.sides.length > 0);
  const out = [free[0]!];
  while (out.length < Math.min(n, free.length)) {
    let best = free[0]!;
    let far = -1;
    for (const t of free) { const d = Math.min(...out.map((o) => Math.hypot(o.at[0] - t.at[0], o.at[1] - t.at[1]))); if (d > far) { far = d; best = t; } }
    out.push(best);
  }
  return out;
}

interface Seen { spot: number; kind: string; calm: boolean; shown: boolean; in: boolean; from: number; far: number; alert?: number; flee?: number; at?: Tile; hid?: number; inThen?: boolean }

/** She comes up the way, starts to work at once and stays; what every animal does from the moment she starts. */
function felling(tree: Tile, stand: Tile, way: readonly Tile[], tick0: number, withAxe: boolean): Map<number, Seen> {
  const { b } = v;
  const s = structuredClone(v.start);
  const world = wildWorld(b, v.shut);
  s.player.at = [...way[0]!];
  const mid = v.middle(stand);
  const step = b.params.walk_step_ms;
  const settle = 15_000;
  const begin = settle + (way.length - 1) * step + 200;
  const seen = new Map<number, Seen>();
  let sense: WildSense = { face: [0, 1], gait: 'still', asleep: false };
  for (let ms = 0; ms <= begin + DOWN + AFTER; ms += 100) {
    const i = Math.min(way.length - 1, Math.max(0, Math.floor((ms - settle) / step) + 1));
    if (ms >= settle && i > 0) {
      const to = way[i]!;
      const from = way[i - 1]!;
      s.player.at = [...to];
      const there = ms >= settle + (way.length - 1) * step;
      sense = there ? { face: [tree[0] - stand[0], tree[1] - stand[1]], gait: 'still', asleep: false } : { face: [to[0] - from[0], to[1] - from[1]], gait: 'walk', asleep: false };
    }
    if (withAxe) axe(world, tree, begin, ms, tick0 + ms);
    wildStep(b, world, s, sense, tick0 + ms);
    if (ms < begin) continue;
    for (const a of world.animals) {
      if (!a.stepped || a.kind === 'core/trout') continue;
      const c = a.c;
      const at: Tile = [c.at[0], c.at[1]];
      let q = seen.get(a.spot);
      if (!q) seen.set(a.spot, (q = { spot: a.spot, kind: a.kind, calm: !SCARED.has(c.state) && c.state !== 'SLEEP', shown: wildShown(a), in: inPicture(mid, at), from: Math.hypot(at[0] - stand[0], at[1] - stand[1]), far: 0 }));
      const t = ms - begin;
      if (c.state === 'ALERT' && q.alert === undefined) q.alert = t;
      if (c.state === 'FLEE' && q.flee === undefined) q.flee = t;
      if (SCARED.has(c.state) && q.at === undefined) { q.at = at; q.hid = hiddenAt(v, a.kind, at); q.inThen = wildShown(a) && inPicture(mid, at); q.far = Math.hypot(at[0] - stand[0], at[1] - stand[1]); }
    }
  }
  return seen;
}

const first = (q: Seen | undefined): number => Math.min(q?.alert ?? Infinity, q?.flee ?? Infinity);

/** The valley with every animal noticing her from at most this many tiles (its `sight`), the fish as they are. */
function noticing(b: Valley['b'], most: number): Valley['b'] {
  const out = structuredClone(b);
  for (const [id, k] of Object.entries(out.map.creatures!.kinds)) if (id !== 'core/trout' && k.behaviour) (k.behaviour as { sight: number }).sight = Math.min(k.behaviour.sight, most);
  return out;
}

describe('how often an animal in her picture answers the axe', () => {
  // the fish are left out: under water, they are no answer a player reads
  test.each([99, 5, 4, 3])('the oaks, ten seeds, noticed from at most %i tiles', (most) => {
    const whole = v;
    if (most < 99) v = { ...whole, b: noticing(whole.b, most) };
    const trees = spread(30);
    const perSeed: Record<string, number[]> = { answered: [], answeredInTheOpen: [], ranAtTheTrunkOnly: [], calmOneInPicture: [], answeredAnywhere: [] };
    const kinds: Record<string, number> = {};
    const far: number[] = [];
    const lines: string[] = [];
    let trials = 0;
    for (const seed of SEEDS) {
      const r = draws(seed);
      const n = { answered: 0, answeredInTheOpen: 0, ranAtTheTrunkOnly: 0, calmOneInPicture: 0, answeredAnywhere: 0 };
      for (const tree of trees) {
        const minute = 480 + Math.floor(r() * 600); // 8:00 to 18:00
        const stand = tree.sides[Math.floor(r() * tree.sides.length)]!;
        let way: Tile[] | undefined;
        for (let i = 0; i < 400 && !way; i++) {
          const from: Tile = [1 + Math.floor(r() * (v.b.map.width - 2)), 1 + Math.floor(r() * (v.b.map.height - 2))];
          const d = Math.hypot(from[0] - stand[0], from[1] - stand[1]);
          if (d < 9 || d > 16 || !v.open(...from)) continue;
          const w = wayOf(v.open, from, stand);
          if (w && w.length >= 10 && w.length <= 24) way = [from, ...w];
        }
        if (!way) continue;
        trials++;
        const day = v.b.params.day_length_ms;
        const tick0 = seed * day + Math.round(((((minute - 720) % 1440) + 1440) % 1440) / 1440 * day);
        const without = felling(tree.at, stand, way, tick0, false);
        const withAxe = felling(tree.at, stand, way, tick0, true);
        const flag = { answered: false, open: false, trunk: false, calm: false, any: false };
        for (const q of withAxe.values()) {
          const o = without.get(q.spot);
          if (q.calm && q.shown && q.in) flag.calm = true;
          const earlier = q.calm && first(q) < first(o) && first(q) >= FIRST;
          if (earlier) { flag.any = true; far.push(+q.far.toFixed(1)); }
          if (earlier && q.inThen) {
            flag.answered = true;
            kinds[q.kind.slice(5)] = (kinds[q.kind.slice(5)] ?? 0) + 1;
            if (q.hid! <= 0.35) flag.open = true;
            if (lines.length < 14) lines.push(`seed ${seed} ${tree.id} from ${stand} ${minute} min: ${q.kind.slice(5)}#${q.spot} ${q.from.toFixed(1)} tiles, ${first(q)} ms (without ${first(o)}) hidden ${q.hid!.toFixed(2)}`);
          }
          // one that watched her already and stays, but runs when the trunk comes down
          if (!q.calm && q.shown && q.in && (q.flee ?? Infinity) >= DOWN && (q.flee ?? Infinity) < (o?.flee ?? Infinity)) flag.trunk = true;
        }
        if (flag.answered) n.answered++;
        if (flag.open) n.answeredInTheOpen++;
        if (!flag.answered && flag.trunk) n.ranAtTheTrunkOnly++;
        if (flag.calm) n.calmOneInPicture++;
        if (flag.any) n.answeredAnywhere++;
      }
      for (const [k, c] of Object.entries(n)) perSeed[k]!.push(c);
    }
    const share = Object.fromEntries(Object.entries(perSeed).map(([k, l]) => [k, `${((100 * l.reduce((p, c) => p + c, 0)) / trials).toFixed(1)}%`]));
    far.sort((p, c) => p - c);
    const at = (q: number) => far[Math.floor(q * (far.length - 1))];
    console.log(`COUNT-B ${JSON.stringify({ noticedFrom: most, trees: trees.length, ofTreesInTheValley: v.trees.length, kindsOfTree: [...new Set(v.trees.map((t) => t.id.split('#')[0]))], seeds: SEEDS, trials, perSeed, share, kinds, tilesFromHerOfAllThatAnswered: { n: far.length, p10: at(0.1), median: at(0.5), p90: at(0.9) } })}`);
    for (const l of lines) console.log(`COUNT-B e.g. ${l}`);
    v = whole;
    expect(trials).toBeGreaterThan(100);
  }, 1_200_000);
});

/** The picture that holds all these bodies whole, if one does: the feet of each with its height in tiles, and room at the edges. */
function frame(bodies: readonly { at: Tile; high: number }[]): { mid: Tile; slack: number } | undefined {
  const x0 = Math.min(...bodies.map((q) => q.at[0])) + 0.5 - 0.7;
  const x1 = Math.max(...bodies.map((q) => q.at[0])) + 0.5 + 0.7;
  const y0 = Math.min(...bodies.map((q) => q.at[1] + 1 - q.high)) - 0.15;
  const y1 = Math.max(...bodies.map((q) => q.at[1] + 1)) + 0.2;
  if (x1 - x0 > 2 * HALF.w || y1 - y0 > 2 * HALF.h) return undefined;
  const mid: Tile = [(x0 + x1) / 2, (y0 + y1) / 2];
  const [wide, high] = [v.scene.width / 64, v.scene.height / 64];
  const held: Tile = [Math.max(1 + HALF.w, Math.min(1 + wide - HALF.w, mid[0])), Math.max(1 + HALF.h, Math.min(1 + high - HALF.h, mid[1]))];
  if (x0 < held[0] - HALF.w - 0.01 || x1 > held[0] + HALF.w + 0.01 || y0 < held[1] - HALF.h - 0.01 || y1 > held[1] + HALF.h + 0.01) return undefined;
  return { mid: held, slack: Math.min(2 * HALF.w - (x1 - x0), 2 * HALF.h - (y1 - y0)) };
}

describe.skip('the last search of a stand for the film', () => {
  test('she at the side of a tree near one edge, a hare or a deer calm near the other', () => {
    const { b } = v;
    const HER = 1.6;
    const CALM = 12_000;
    interface Row { tree: string; at: Tile; stand: Tile; minute: number; wait: number; who: string; apart: number; hid: number; mid: Tile; slack: number; lifts: number; runs?: number; herHid: number; birds: string[]; others: string[]; path: Tile[] }
    const rows: Row[] = [];
    let trials = 0;
    let calmOnly = 0;
    const run = (stand: Tile, tree: Tile, tick0: number, wait: number, withAxe: boolean) => {
      const s = structuredClone(v.start);
      const world = wildWorld(b, v.shut);
      s.player.at = [...stand];
      const face: Tile = [tree[0] - stand[0], tree[1] - stand[1]];
      const log = new Map<number, { ms: number; state: string; at: Tile; shown: boolean }[]>();
      for (let ms = 0; ms <= wait + CALM; ms += 100) {
        if (withAxe) axe(world, tree, wait, ms, tick0 + ms);
        wildStep(b, world, s, { face, gait: 'still', asleep: false }, tick0 + ms);
        for (const a of world.animals) {
          if (!a.stepped) continue;
          let l = log.get(a.spot);
          if (!l) log.set(a.spot, (l = []));
          const z = l[l.length - 1];
          const shown = wildShown(a);
          if (!z || z.state !== a.c.state || z.at[0] !== a.c.at[0] || z.at[1] !== a.c.at[1] || z.shown !== shown) l.push({ ms: ms - wait, state: a.c.state, at: [a.c.at[0], a.c.at[1]], shown });
        }
      }
      return { log, kinds: new Map(world.animals.map((a) => [a.spot, a.kind])) };
    };
    // what an animal did from `from` on, its state at that moment first
    const since = <T extends { ms: number }>(l: readonly T[], from: number): T[] => { let i = l.findIndex((q) => q.ms > from); if (i < 0) i = l.length; return l.slice(Math.max(0, i - 1)); };
    for (const tree of v.trees) for (const dx of [-1, 1]) {
      const stand: Tile = [tree.at[0] + dx, tree.at[1]];
      if (!v.open(...stand)) continue;
      const herHid = v.hidden((stand[0] + 0.5) * 64, (stand[1] + 1) * 64, 26, 96);
      if (herHid > 0.2) continue;
      for (let minute = 420; minute <= 1080; minute += 20) for (const wait of [2000, 8000, 15_000]) {
        trials++;
        const tick0 = Math.round((((minute - 720) % 1440) + 1440) % 1440 / 1440 * b.params.day_length_ms);
        const dry = run(stand, tree.at, tick0, wait, false);
        // the opening is held still for 1.5 s before she starts, so calm is asked of that too
        const calm = [...dry.log].filter(([spot, l]) => {
          const kind = dry.kinds.get(spot)!;
          const from = since(l, -1500);
          return (kind === 'core/roe' || kind === 'core/hare') && from.length > 0 && from[0]!.ms <= -1500 && from.every((q) => q.shown && !SCARED.has(q.state) && q.state !== 'SLEEP');
        });
        if (!calm.length) continue;
        let wet: ReturnType<typeof run> | undefined;
        for (const [spot, l] of calm) {
          const kind = dry.kinds.get(spot)!;
          const high = kind === 'core/roe' ? 1 : 0.5;
          const path = since(l, -1500).map((q) => q.at);
          const fit = frame([{ at: stand, high: HER }, { at: tree.at, high: 1 }, ...path.map((at) => ({ at, high }))]);
          if (!fit) continue;
          calmOnly++;
          wet ??= run(stand, tree.at, tick0, wait, true);
          const w = since(wet.log.get(spot) ?? [], FIRST - 1);
          const lift = w.find((q) => q.ms >= FIRST && SCARED.has(q.state));
          if (!lift || lift.state !== 'ALERT' || lift.ms > DOWN) continue;
          const hid = Math.max(...[...path, lift.at].map((at) => hiddenAt(v, kind, at)));
          if (hid > 0.25) continue;
          const others: string[] = [];
          const birds: string[] = [];
          for (const [o, m] of dry.log) {
            if (o === spot) continue;
            const here = since(m, 0);
            const k = dry.kinds.get(o)!;
            if (!here.length || !here[0]!.shown || !inPicture(fit.mid, here[0]!.at) || k === 'core/trout') continue;
            const quiet = here.every((q) => q.shown && !SCARED.has(q.state));
            const told = `${k.slice(5)}#${o} ${here[0]!.at} ${quiet ? 'calm' : 'not calm'} hidden ${hiddenAt(v, k, here[0]!.at).toFixed(2)}`;
            (k === 'core/sparrow' || k === 'core/crow' ? birds : others).push(told);
          }
          rows.push({
            tree: tree.id, at: tree.at, stand, minute, wait, who: `${kind.slice(5)}#${spot}`, apart: +Math.hypot(lift.at[0] - stand[0], lift.at[1] - stand[1]).toFixed(1), hid: +hid.toFixed(2), herHid: +herHid.toFixed(2),
            mid: [+fit.mid[0].toFixed(2), +fit.mid[1].toFixed(2)], slack: +fit.slack.toFixed(2), lifts: lift.ms, runs: w.find((q) => q.state === 'FLEE')?.ms, birds, others, path: path.slice(0, 8),
          });
        }
      }
    }
    const scared = (r: Row): number => [...r.birds, ...r.others].filter((q) => q.includes('not calm')).length;
    rows.sort((p, c) => scared(p) - scared(c) || (c.runs === undefined ? 0 : 1) - (p.runs === undefined ? 0 : 1) || p.hid - c.hid || c.birds.length - p.birds.length || c.slack - p.slack);
    console.log(`STAND ${JSON.stringify({ trials, calmAndInOnePicture: calmOnly, liftsAtTheBlowInTheOpen: rows.length, places: new Set(rows.map((r) => `${r.stand} ${r.who}`)).size })}`);
    const told = new Set<string>();
    for (const r of rows) {
      const key = `${r.stand} ${r.who}`;
      if (told.has(key)) continue;
      told.add(key);
      console.log(`STAND ${JSON.stringify({ ...r, momentsHere: rows.filter((q) => `${q.stand} ${q.who}` === key).length })}`);
      if (told.size >= 20) break;
    }
    expect(trials).toBeGreaterThan(0);
  }, 1_800_000);
});
