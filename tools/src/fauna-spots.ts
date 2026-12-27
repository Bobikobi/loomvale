/**
 * The valley's animal spots as data, laid by a script so they can be laid again (public #963, HUNTING section 8).
 *
 * `map.creatures.spots` is where each animal lives. The hand-placed spots stay as they are; this adds more of each kind
 * (`PLAN`) at the tiles that give a walker along the map's paths and rounds the most animals inside the phone screen and its
 * near ring, ambient and huntable each up to `WANT` (the study's 3 to 4 of each), one spot at a time, a kind in turn.
 * Every rule a spot must meet is the check's own (`tools/src/wild.ts`): habitat tile, 12 tiles from a town square for a
 * kind that avoids the town, not on safe ground, a drinker within its roam of water, a burrower with a bolt hole, no node
 * on the tile, one anchor of a kind a tile. A hunted kind never has more spots than its cap, `cap_per_1000` of its habitat.
 *
 * The spots it laid are listed in `tools/src/fauna-spots.lock.json`. A run takes those spots out of the map first and lays
 * them again, so the result depends on the hand spots and the ground only, and a run on the same content changes nothing.
 * After the map changes under it (a merge of develop), run it again rather than merging spots by hand:
 *
 *   pnpm fauna:spots            lay the spots, write the map and the lock
 *   pnpm fauna:spots --check    exit 1 when the map's generated spots are not what a run would lay
 *
 * Only the spots are written. Order is kept: hand spots first, laid ones after, so a spot's index never moves.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { type Bundle, appearSlots, boltCandidates, distanceTo, idiv, isSafeGround, staticSolid, tagAt } from '@game/kernel';

import { paintedTopRows } from '../../game/src/map-shift';
import { runCheck } from './check.js';
import { TOWN_SQUARE_CLEAR } from './wild.js';
import { walkOf } from './fauna-count.js';

const MAP_FILE = new URL('../../content/core/map.json', import.meta.url);
const LOCK_FILE = new URL('./fauna-spots.lock.json', import.meta.url);

/** How many of each kind the valley holds in all (the hand spots count), and the least gap between two of a kind, in tiles. */
export const PLAN: readonly { kind: string; total: number; gap: number }[] = [
  { kind: 'core/sparrow', total: 10, gap: 4 },
  { kind: 'core/crow', total: 9, gap: 4 },
  { kind: 'core/trout', total: 7, gap: 3 },
  { kind: 'core/hare', total: 24, gap: 4 },
  { kind: 'core/roe', total: 14, gap: 6 },
];

/** The phone screen with its near ring (844 x 390 px at 64 px a tile is 13 by 6 tiles, and 8 more on every side), half sides. */
const HW = 14;
const HH = 11;
/** What a window should hold, ambient and huntable each. */
const WANT = { ambient: 4, huntable: 4 } as const;

export interface Spot { kind: string; x: number; y: number }
interface Lock { spots: Spot[] }

const key = (s: Spot) => `${s.kind}@${s.x},${s.y}`;

/** A small fixed mix of a tile and a kind, so equal gains break the same way on every run and no side of the map is favoured. */
function jitter(kind: string, x: number, y: number): number {
  let h = 2166136261;
  for (const c of `${kind}|${x}|${y}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h % 997;
}

function waterWithin(b: Bundle, x: number, y: number, roam: number): boolean {
  for (let ty = Math.max(0, y - roam); ty <= Math.min(b.map.height - 1, y + roam); ty++) {
    for (let tx = Math.max(0, x - roam); tx <= Math.min(b.map.width - 1, x + roam); tx++) {
      const tag = tagAt(b.map, tx, ty);
      if ((tag === 'water' || tag === 'riverbank') && (tx - x) ** 2 + (ty - y) ** 2 <= roam * roam) return true;
    }
  }
  return false;
}

/** The spots a run lays on this bundle, given the hand spots it already holds. */
export function lay(b: Bundle, hand: Spot[]): Spot[] {
  const map = b.map;
  const kinds = map.creatures!.kinds;
  const solid = staticSolid(map);
  const squares = map.slots.filter((s) => s.kind === 'area' && s.tag === 'town');
  const nodes = new Set<string>();
  for (const inst of Object.values(b.instances)) nodes.add(`${inst.x},${inst.y}`);
  for (const slot of appearSlots(b).values()) nodes.add(`${slot.x},${slot.y}`);
  const taken = new Set(hand.map((s) => `${s.x},${s.y}`));

  // the walk: each tile of every path and round, once
  const seen = new Set<string>();
  const walk: [number, number][] = [];
  for (const line of walkOf(b)) for (const t of line) if (!seen.has(`${t[0]},${t[1]}`)) { seen.add(`${t[0]},${t[1]}`); walk.push(t); }

  // the animals of each group inside each walk tile's frame, hand spots first
  const near = (s: Spot, w: [number, number]) => Math.abs(s.x - w[0]) <= HW && Math.abs(s.y - w[1]) <= HH;
  const groupOf = (kind: string): 'ambient' | 'huntable' => (kinds[kind]!.hunt ? 'huntable' : 'ambient');
  const count = { ambient: new Array<number>(walk.length).fill(0), huntable: new Array<number>(walk.length).fill(0) };
  const add = (s: Spot) => walk.forEach((w, i) => { if (near(s, w)) count[groupOf(s.kind)][i]! += 1; });
  for (const s of hand) if (kinds[s.kind]?.behaviour) add(s);

  const cap = (kind: string): number => {
    const h = kinds[kind]!.hunt;
    if (!h) return Number.POSITIVE_INFINITY;
    const tags: readonly string[] = kinds[kind]!.behaviour!.habitat;
    let tiles = 0;
    for (let y = paintedTopRows(map); y < map.height; y++) for (let x = 0; x < map.width; x++) if (tags.includes(tagAt(map, x, y) ?? '')) tiles += 1;
    return idiv(h.spawn.cap_per_1000 * tiles, 1000);
  };

  const candidates = (kind: string): Spot[] => {
    const k = kinds[kind]!;
    const be = k.behaviour!;
    const out: Spot[] = [];
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const tag = tagAt(map, x, y);
        if (tag === undefined || !(be.habitat as readonly string[]).includes(tag)) continue;
        if (taken.has(`${x},${y}`) || nodes.has(`${x},${y}`)) continue;
        const treeBird = be.flight === 'fly' && k.perch === 'tree';
        if (be.flight !== 'swim' && !treeBird && solid[y * map.width + x] === 1) continue;
        if (be.town !== 'town_kind') {
          if (squares.some((q) => distanceTo([x, y], q) <= TOWN_SQUARE_CLEAR)) continue;
          if (isSafeGround(b, [x, y], true)) continue;
        }
        if (be.drinks && !waterWithin(b, x, y, be.roam)) continue;
        if (be.flight === 'burrow' && be.sleeps === 'den' && boltCandidates(b, [x, y], be.habitat).length === 0) continue;
        out.push({ kind, x, y });
      }
    }
    return out;
  };

  const have = (kind: string) => hand.filter((s) => s.kind === kind).length;
  const placed: Spot[] = [];
  const pool = new Map(PLAN.map((p) => [p.kind, candidates(p.kind)] as const));
  const room = new Map(PLAN.map((p) => [p.kind, Math.max(0, Math.min(p.total, cap(p.kind)) - have(p.kind))] as const));

  // a kind in turn, so no kind takes the best tiles before the others have chosen
  for (let more = true; more; ) {
    more = false;
    for (const { kind, gap } of PLAN) {
      if ((room.get(kind) ?? 0) <= 0) continue;
      const g = groupOf(kind);
      let best: { s: Spot; score: number } | undefined;
      for (const c of pool.get(kind)!) {
        if (taken.has(`${c.x},${c.y}`)) continue;
        if (hand.concat(placed).some((o) => o.kind === kind && Math.max(Math.abs(o.x - c.x), Math.abs(o.y - c.y)) < gap)) continue;
        let gain = 0;
        walk.forEach((w, i) => { if (near(c, w) && count[g][i]! < WANT[g]) gain += 1; });
        const score = gain * 1000 + jitter(kind, c.x, c.y);
        if (!best || score > best.score) best = { s: c, score };
      }
      if (!best) { room.set(kind, 0); continue; }
      placed.push(best.s);
      taken.add(`${best.s.x},${best.s.y}`);
      add(best.s);
      room.set(kind, room.get(kind)! - 1);
      more = true;
    }
  }
  return placed;
}

function main(): void {
  const check = process.argv.includes('--check');
  const file = JSON.parse(readFileSync(MAP_FILE, 'utf8')) as { map: { creatures: { spots: Spot[] } } };
  const lock = JSON.parse(readFileSync(LOCK_FILE, 'utf8')) as Lock;
  const laid = new Set(lock.spots.map(key));
  const all = file.map.creatures.spots;
  const hand = all.filter((s) => !laid.has(key(s)));

  const bundle = runCheck().assembled.bundle;
  if (!bundle) throw new Error('Content did not assemble into a bundle.');
  const placed = lay(bundle, hand);
  const next = [...hand, ...placed.map((s) => ({ kind: s.kind, x: s.x, y: s.y }))];

  const same = JSON.stringify(next) === JSON.stringify(all.map((s) => ({ kind: s.kind, x: s.x, y: s.y }))) && all.every((s) => Object.keys(s).length === 3);
  const perKind = PLAN.map((p) => `${p.kind.slice(5)} ${next.filter((s) => s.kind === p.kind).length}`).join(', ');
  if (check) {
    console.log(same ? `fauna spots: as a run lays them (${next.length}: ${perKind})` : 'fauna spots: the map differs from what `pnpm fauna:spots` lays; run it and commit');
    process.exit(same ? 0 : 1);
  }
  file.map.creatures.spots = next;
  writeFileSync(MAP_FILE, `${JSON.stringify(file, null, 2)}\n`);
  writeFileSync(LOCK_FILE, `${JSON.stringify({ spots: placed } satisfies Lock, null, 2)}\n`);
  console.log(`fauna spots: ${hand.length} by hand, ${placed.length} laid (${next.length}: ${perKind})`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
