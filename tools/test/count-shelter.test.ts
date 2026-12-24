/**
 * A count, not a gate (public #2009, trial branch): how often a player sees an animal go to shelter from the rain inside her own picture. One hour of play in the
 * rain a seed, walking the valley's paths or standing at the camp, under the rain of today (one strength from noon to noon) and under the rain that moves (#2025:
 * one long spell or two short ones a day, its peak and its swell as that branch has them). Printed as `COUNT-A` lines.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import { RAIN_SPREAD_MS, RAIN_TRIAL, SHELTER_RAIN, type WildSense, hourOf, tagAt, wildShown, wildStep, wildWorld } from '@game/kernel';

import { airCard, spellsOf } from '../../game/src/air';
import { crownTiles } from '../../game/src/painted-wild';
import { SHELTER, writeShelter } from '../src/shelter-trees';
import { type Tile, type Valley, draws, hiddenAt, inPicture, valley, wayOf } from './helpers/picture.js';
import { loadBundle } from './helpers/world.js';
import { REPO_ROOT } from '../src/load';

const HOUR_MS = 3_600_000;
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
/** The rain of today as the air of #2025 has it: 0.65 of its scale. Both this and develop's whole 1 are over the 0.4 the animals mind. */
const FLAT = 650;
const CALM_MS = 10_000;

let v: Valley;
let trees: ReturnType<typeof crownTiles>;
let crowns: number[];
beforeAll(async () => {
  v = await valley(loadBundle());
  await writeShelter();
  const text = readFileSync(join(REPO_ROOT, SHELTER), 'utf8');
  for (const line of text.split('\n')) console.log(`FILE|${line}`);
  trees = crownTiles(JSON.parse(text), 'valley-v1', v.scene.cell, 1, 1, v.b.map.width);
  crowns = [...trees.keys()];
}, 120_000);
afterEach(() => { RAIN_TRIAL.spread = RAIN_SPREAD_MS; RAIN_TRIAL.out = 1; RAIN_TRIAL.all = false; RAIN_TRIAL.notice = 99; });

const ease = (x: number, a: number, b: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The rain in thousandths at a tick of a run of rain days, as #2025 plans it: spellsOf with its peak (0.3 up, most of them light) and its swell of a quarter up and down. */
function moving(seed: number): (tick: number) => number {
  const card = airCard(v.b.map.cards!.find((c) => c.id === 'valley-floor')!);
  const D = v.b.params.day_length_ms;
  const hour = D / 24;
  const days = new Map<number, { first: number; onset: number; end: number; body: number; peak: number; phase: number }[]>();
  const plan = (day: number) => {
    const r = draws(seed * 1000 + day);
    const draw = Math.floor(r() * 4294967296);
    return spellsOf({ word: 'rain', draw }, card, D).map((s) => ({
      first: s.first, onset: s.onset, body: s.body, end: s.first + s.onset + s.body, phase: r() * 2 * Math.PI,
      peak: s.charged ? 1000 : 300 + 700 * Math.min(1, Math.max(0, (s.peak - 550) / 450)) ** 1.5,
    }));
  };
  return (tick) => {
    const day = Math.floor(tick / D);
    if (!days.has(day)) days.set(day, plan(day));
    const at = tick - day * D;
    let rain = 0;
    for (const s of days.get(day)!) {
      if (at <= s.first || at >= s.end) continue;
      rain = Math.max(rain, s.peak * ease(at, s.first, s.first + s.onset) * (1 - ease(at, s.end - 0.75 * hour, s.end)) * (0.75 + 0.25 * Math.sin((4 * Math.PI * (at - s.first)) / s.body + s.phase)));
    }
    return Math.round(rain);
  };
}

/** The tiles her walk goes to: every bend of the map's paths and rounds she can stand on and reach from the camp. */
function places(camp: Tile): Tile[] {
  const plan = v.b.map.plan!;
  const seen = new Set<string>();
  const out: Tile[] = [];
  for (const line of [...(plan.paths ?? []), ...(plan.routes ?? [])]) {
    for (const [x, y] of line.via as Tile[]) {
      if (seen.has(`${x},${y}`) || !v.open(x, y) || !wayOf(v.open, camp, [x, y])) continue;
      seen.add(`${x},${y}`);
      out.push([x, y]);
    }
  }
  return out;
}

function campTile(): Tile {
  // the camp's slot is 12,12 5 x 4: the free tile nearest its middle
  let best: Tile | undefined;
  for (let y = 11; y <= 17; y++) for (let x = 11; x <= 18; x++) if (v.open(x, y) && (!best || Math.hypot(x - 14, y - 14) < Math.hypot(best[0] - 14, best[1] - 14))) best = [x, y];
  return best!;
}

interface Went { kind: string; spot: number; min: number; hour: number; steps: number; arrived: boolean; fright: boolean }
interface Hour { went: Went[]; all: number; allCalm: number; outs: number; rainMin: number; hardMin: number; spells: number; atTreeMin: number; tiles: number; secs: number; calmSecs: number; anySecs: number }

/** One hour of play: every way of an animal to its tree, and of those what her picture held. */
function hourOfRain(seed: number, model: 'flat' | 'moving' | 'dry', place: 'walk' | 'camp'): Hour {
  const { b } = v;
  const r = draws(seed);
  const start = b.params.day_length_ms * (10 * seed) + Math.floor(r() * b.params.day_length_ms);
  const rainAt = model === 'dry' ? () => 0 : model === 'flat' ? () => FLAT : moving(seed);
  const s = structuredClone(v.start);
  const world = wildWorld(b, v.shut, undefined, crowns);
  const camp = campTile();
  const goals = places(camp);
  s.player.at = [...camp];
  let way: Tile[] = [];
  let due = 0;
  let sense: WildSense = { face: [0, 1], gait: 'still', asleep: false };
  const last = new Map<number, { at: string; cover: string; fright: number; trip?: Went; atTree: boolean }>();
  const out: Hour = { went: [], all: 0, allCalm: 0, outs: 0, rainMin: 0, hardMin: 0, spells: 0, atTreeMin: 0, tiles: 0, secs: 0, calmSecs: 0, anySecs: 0 };
  let hard = false;
  for (let ms = -20_000; ms <= HOUR_MS; ms += 100) {
    const tick = start + ms;
    // twenty dry seconds first, so the animals live before the rain comes on them
    const rain = ms <= 0 ? 0 : rainAt(tick);
    if (place === 'walk' && ms >= due) {
      if (way.length === 0) {
        way = wayOf(v.open, s.player.at as Tile, goals[Math.floor(r() * goals.length)]!) ?? [];
        due = ms + 4000; // a stop at each place
        sense = { ...sense, gait: 'still' };
      } else {
        const to = way.shift()!;
        sense = { face: [to[0] - s.player.at[0], to[1] - s.player.at[1]], gait: 'walk', asleep: false };
        s.player.at = to;
        due = ms + b.params.walk_step_ms;
        out.tiles++;
      }
    }
    wildStep(b, world, s, { ...sense, rain }, tick);
    if (ms > 0 && rain > 0) out.rainMin += 100 / 60_000;
    if (rain >= SHELTER_RAIN) out.hardMin += 100 / 60_000;
    if (rain >= SHELTER_RAIN && !hard) { hard = true; out.spells++; }
    if (rain === 0) hard = false;
    const mid = v.middle(s.player.at as Tile);
    let treeSeen = false;
    // the seconds of the hard rain, or of a dry hour, and those with an animal in her picture that is not running or watching her
    const counts = ms > 0 && ms % 1000 === 0 && (model === 'dry' || !!world.rain?.on);
    let [any, calm] = [false, false];
    for (const a of world.animals) {
      const c = a.c;
      const at = c.at.join();
      const cover = c.cover ? c.cover.join() : '';
      const was = last.get(a.spot) ?? { at, cover: '', fright: -1e9, atTree: false };
      if (c.state === 'ALERT' || c.state === 'FLEE') was.fright = ms;
      if (!a.stepped) { last.set(a.spot, { ...was, at, cover: '', atTree: false }); continue; }
      const shown = wildShown(a);
      const up = c.state === 'ROOST' ? 1.2 : 0.5;
      const prev = was.at.split(',').map(Number) as Tile;
      if (cover && !was.cover && cover !== was.at) was.trip = { kind: a.kind.slice(5), spot: a.spot, min: +(ms / 60_000).toFixed(1), hour: hourOf(b, tick), steps: 0, arrived: false, fright: ms - was.fright < CALM_MS };
      const t = was.trip;
      if (t) {
        if (at !== was.at && shown && inPicture(mid, prev, up) && inPicture(mid, c.at as Tile, up)) t.steps++;
        if (ms - was.fright < CALM_MS) t.fright = true;
        if (!cover || cover === at) {
          if (cover) { out.all++; if (!t.fright) out.allCalm++; }
          t.arrived = !!cover && inPicture(mid, c.at as Tile, up);
          if (t.steps > 0) out.went.push(t);
          delete was.trip;
        }
      }
      // it leaves its tree because the rain is over
      if (was.atTree && !cover && world.rain && !world.rain.on && ms - was.fright > CALM_MS && inPicture(mid, prev, up)) out.outs++;
      const atTree = !!cover && cover === at;
      if (atTree && shown && ms % 1000 === 0 && ms > 0 && c.state !== 'ALERT' && inPicture(mid, c.at as Tile, up)) treeSeen = true;
      if (counts && shown && c.state !== 'ROOST' && a.kind !== 'core/trout' && inPicture(mid, c.at as Tile, up) && (atTree || hiddenAt(v, a.kind, c.at as Tile) <= 0.35)) {
        any = true;
        if (c.state !== 'ALERT' && c.state !== 'FLEE') calm = true;
      }
      last.set(a.spot, { ...was, at, cover, atTree });
    }
    if (treeSeen) out.atTreeMin += 1 / 60;
    if (counts) { out.secs++; if (any) out.anySecs++; if (calm) out.calmSecs++; }
  }
  return out;
}

const sum = (l: readonly number[]): number => l.reduce((p, c) => p + c, 0);
function report(name: string, seeds: readonly number[], model: 'flat' | 'moving' | 'dry', place: 'walk' | 'camp'): number {
  const hours = seeds.map((q) => hourOfRain(q, model, place));
  const seen = hours.map((h) => h.went.filter((t) => t.arrived).length);
  const calm = hours.map((h) => h.went.filter((t) => t.arrived && !t.fright).length);
  const part = hours.map((h) => h.went.filter((t) => !t.fright).length);
  const rain = sum(hours.map((h) => h.rainMin));
  const kinds: Record<string, number> = {};
  for (const h of hours) for (const t of h.went) if (t.arrived && !t.fright) kinds[t.kind] = (kinds[t.kind] ?? 0) + 1;
  const per10 = (l: readonly number[]): number => rain ? +((10 * sum(l)) / rain).toFixed(2) : 0;
  console.log(`COUNT-A ${JSON.stringify({
    name, model, place, seeds, rainMinutes: +rain.toFixed(0), hardMinutes: +sum(hours.map((h) => h.hardMin)).toFixed(0), spells: sum(hours.map((h) => h.spells)),
    reachedATreeInHerPicture: seen, notRunning: calm, per10RainMinutes: per10(seen), per10NotRunning: per10(calm), per10NotRunningPartOfTheWay: per10(part), kinds,
    everywhere: sum(hours.map((h) => h.all)), everywhereNotRunning: sum(hours.map((h) => h.allCalm)), leftATreeInHerPicture: sum(hours.map((h) => h.outs)),
    minutesADeerOrHareStandsAtItsTreeSeen: +sum(hours.map((h) => h.atTreeMin)).toFixed(1), tilesWalked: sum(hours.map((h) => h.tiles)),
    shareOfTimeAnAnimalIsInHerPicture: +(sum(hours.map((h) => h.anySecs)) / Math.max(1, sum(hours.map((h) => h.secs)))).toFixed(3), shareWithACalmOne: +(sum(hours.map((h) => h.calmSecs)) / Math.max(1, sum(hours.map((h) => h.secs)))).toFixed(3),
    minutesOfFirstTen: hours[0]!.went.slice(0, 10).map((t) => [t.kind, t.min, t.hour, t.steps, t.arrived, t.fright]),
  })}`);
  return sum(calm);
}

describe('how often an animal goes to shelter inside her picture', () => {
  for (const place of ['walk', 'camp'] as const) {
    test(`a dry hour, ${place}`, () => { expect(report('dry', SEEDS, 'dry', place)).toBeGreaterThanOrEqual(0); }, 900_000);
  }
  test.each([['grove', 99], ['all', 99], ['all', 4], ['all', 3], ['all', 2], ['grove', 3]] as const)('%s trees, noticed from %i tiles', (which, notice) => {
    RAIN_TRIAL.all = which === 'all';
    RAIN_TRIAL.notice = notice;
    for (const place of ['walk', 'camp'] as const) expect(report(`${which} trees notice ${notice}`, SEEDS, 'moving', place)).toBeGreaterThanOrEqual(0);
  }, 900_000);
  test.each(['grove', 'all'] as const)('who has a tree: %s', (which) => {
    RAIN_TRIAL.all = which === 'all';
    const { b } = v;
    const housed = new Map<number, string>();
    const left = new Map<number, string>();
    for (const at of [[20, 14], [4, 10], [31, 8]] as const) {
      const s = structuredClone(v.start);
      s.player.at = [at[0], at[1]];
      const world = wildWorld(b, v.shut, undefined, crowns);
      for (let ms = 1_100_000; ms < 1_160_000; ms += b.params.wild.tick_ms) wildStep(b, world, s, { face: [0, 1], gait: 'still', asleep: true, rain: SHELTER_RAIN }, ms);
      for (const a of world.animals) if (a.stepped) (a.c.cover ? housed : left).set(a.spot, a.kind);
    }
    const count = (m: Map<number, string>): Record<string, number> => { const o: Record<string, number> = {}; for (const [spot, k] of m) if (m === housed || !housed.has(spot)) o[k] = (o[k] ?? 0) + 1; return o; };
    console.log(`WHO ${JSON.stringify({ which, trees: crowns.length, grove: crowns.filter((i) => tagAt(b.map, i % b.map.width, Math.floor(i / b.map.width)) === 'grove').length, housed: count(housed), none: count(left) })}`);
    expect(housed.size).toBeGreaterThan(0);
  });
});
