/**
 * A search, not a gate (public #2009, trial branch): where the rain film is taken. She stands anywhere open; the picture (10 x 5.6 tiles) is set on the animals. Wanted in one picture: a deer, a hare, a crow and a sparrow,
 * calm from 1.5 s before the first drop, each seen all its way to its tree and there with nothing much before it, all away again after the last drop, and no two setting off in the same picture. Printed as `RAIN-STAND` lines.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { wildShown, wildStep, wildWorld } from '@game/kernel';

import { crownTiles } from '../../game/src/painted-wild';
import { REPO_ROOT } from '../src/load';
import { type CrownsFile, pieceCover, setCovers } from '../src/node-crowns';
import { SHELTER, hiddenAt as hiddenAtFoot } from '../src/shelter-trees';
import { HALF, type Tile, hiddenAt, inPicture, valley } from './helpers/picture.js';
import { loadBundle } from './helpers/world.js';

const WAIT = 15_000;
const RAIN = 62_000;
const DRY = 60_000;
const OPENING = 1500;
const KINDS = ['core/roe', 'core/hare', 'core/crow', 'core/sparrow'];
const SCARED = new Set(['ALERT', 'FLEE', 'SLEEP']);

test('a place where a deer, a hare, a crow and a sparrow go to their trees in one picture', async () => {
  const v = await valley(loadBundle());
  const { b } = v;
  const file = JSON.parse(readFileSync(join(REPO_ROOT, SHELTER), 'utf8')) as { trees: { cell: Tile; stand: Tile; piece: string }[] };
  const crowns = [...crownTiles(file, 'valley-v1', v.scene.cell, 1, 1, b.map.width).keys()];
  const shapes = JSON.parse(readFileSync(join(REPO_ROOT, 'game/painted/valley-v1.crowns.json'), 'utf8')) as CrownsFile;
  const covers = [...shapes.pieces.map(pieceCover), ...setCovers(b)];
  const treeOf = new Map(file.trees.map((t) => [`${t.cell[0] + 1},${t.cell[1] + 1}`, { ...t, hid: hiddenAtFoot(t.stand, covers).share }]));
  const day = b.params.day_length_ms;

  interface Cast { spot: number; kind: string; off: number; there: number; back: number; path: Tile[]; tree: Tile; piece: string; hidStart: number; hidTree: number; steps: number }
  const run = (stand: Tile, tick0: number, rains: boolean) => {
    const s = structuredClone(v.start);
    s.player.at = [...stand];
    const world = wildWorld(b, v.shut, undefined, crowns);
    const log = new Map<number, { scared: boolean; off?: number; there?: number; back?: number; cover?: string; path: Tile[] }>();
    const last = RAIN + DRY;
    for (let ms = -WAIT; ms <= last; ms += b.params.wild.tick_ms) {
      const rain = rains && ms >= 0 && ms < RAIN ? 1000 : 0;
      wildStep(b, world, s, { face: [0, 1], gait: 'still', asleep: false, rain }, tick0 + WAIT + ms);
      if (ms < -OPENING) continue;
      for (const a of world.animals) {
        if (!KINDS.includes(a.kind)) continue;
        const l = log.get(a.spot) ?? { scared: false, path: [] };
        log.set(a.spot, l);
        if (!a.stepped || SCARED.has(a.c.state) || (!wildShown(a) && !a.c.cover)) l.scared = true;
        const at: Tile = [a.c.at[0], a.c.at[1]];
        const z = l.path.at(-1);
        if (l.there === undefined && (!z || z[0] !== at[0] || z[1] !== at[1])) l.path.push(at);
        if (a.c.cover) {
          l.off ??= ms;
          l.cover ??= a.c.cover.join();
          if (l.cover !== a.c.cover.join()) l.scared = true; // it changed its tree on the way: not a clean film
          if (l.there === undefined && a.c.cover.join() === at.join()) l.there = ms;
        } else if (l.off !== undefined) l.back ??= ms;
      }
    }
    return { log, kinds: new Map(world.animals.map((a) => [a.spot, a.kind])) };
  };

  const stands: Tile[] = [];
  for (let y = 4; y < b.map.height - 2; y += 6) for (let x = 4; x < b.map.width - 2; x += 6) {
    let best: Tile | undefined;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (v.open(x + dx, y + dy) && (!best || Math.hypot(dx, dy) < Math.hypot(best[0] - x, best[1] - y))) best = [x + dx, y + dy];
    if (best) stands.push(best);
  }
  interface Row { stand: Tile; minute: number; look: Tile; kinds: number; together: number; hid: number; cast: Cast[]; herInIt: boolean }
  const rows: Row[] = [];
  const most = new Map<string, number>();
  for (const stand of stands) for (let minute = 420; minute <= 1080; minute += 20) {
    const tick0 = Math.round((((minute + 720) % 1440) / 1440) * day);
    const { log, kinds } = run(stand, tick0, true);
    const able: Cast[] = [];
    const offs: { at: Tile; off: number; spot: number }[] = [];
    for (const [spot, l] of log) {
      if (l.off !== undefined) offs.push({ at: l.path[0]!, off: l.off, spot });
      if (l.scared || l.off === undefined || l.off < 0 || l.there === undefined || l.back === undefined || l.back < RAIN) continue;
      const kind = kinds.get(spot)!;
      const tree = treeOf.get(l.cover!)!;
      const way = l.path;
      const steps = way.length - 1;
      if (steps < 1) continue;
      const tile = l.cover!.split(',').map(Number) as Tile;
      const under = kind === 'core/roe' || kind === 'core/hare';
      const hidStart = hiddenAt(v, kind, way[0]!);
      if (hidStart > 0.3) continue;
      able.push({ spot, kind, off: l.off, there: l.there, back: l.back, path: way, tree: tile, piece: tree.piece, hidStart: +hidStart.toFixed(2), hidTree: under ? +tree.hid.toFixed(2) : 0, steps });
    }
    let best: Row | undefined;
    for (let my = 1 + HALF.h; my <= 1 + v.scene.height / 64 - HALF.h; my += 0.5) for (let mx = 1 + HALF.w; mx <= 1 + v.scene.width / 64 - HALF.w; mx += 0.5) {
      // the way in the picture, half a tile off its edges, and the crown a bird goes into
      const inside = (c: Cast): boolean => c.path.every((t) => Math.abs(t[0] + 0.5 - mx) <= HALF.w - 0.5 && inPicture([mx, my + 0.2], t, c.kind === 'core/roe' ? 1 : 0.5)) && (c.kind === 'core/roe' || c.kind === 'core/hare' || inPicture([mx, my], c.tree, 1.8));
      const here = able.filter(inside);
      const cast = KINDS.flatMap((k) => here.filter((c) => c.kind === k).sort((p, q) => p.hidTree + p.hidStart - q.hidTree - q.hidStart || q.steps - p.steps).slice(0, 1));
      if (cast.length < 2) continue;
      const seen = offs.filter((o) => inPicture([mx, my], o.at));
      const together = seen.filter((o) => seen.some((q) => q !== o && q.off === o.off)).length;
      const row: Row = { stand, minute, look: [mx, +my.toFixed(2)], kinds: cast.length, together, hid: +cast.reduce((p, c) => p + c.hidStart + c.hidTree, 0).toFixed(2), cast, herInIt: inPicture([mx, my], stand, 1.5) };
      if (!best || row.kinds > best.kinds || (row.kinds === best.kinds && (row.together < best.together || (row.together === best.together && row.hid < best.hid)))) best = row;
    }
    if (best) { rows.push(best); most.set(String(best.kinds), (most.get(String(best.kinds)) ?? 0) + 1); }
  }
  rows.sort((p, q) => q.kinds - p.kinds || p.together - q.together || p.hid - q.hid);
  console.log(`RAIN-STAND ${JSON.stringify({ stands: stands.length, moments: rows.length, kindsInOnePicture: Object.fromEntries(most) })}`);
  let told = 0;
  const seen = new Set<string>();
  for (const r of rows) {
    const key = `${r.look} ${r.cast.map((c) => c.spot).join()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // the same stand with no rain: the cast stays calm to the end of both films
    const dry = run(r.stand, Math.round((((r.minute + 720) % 1440) / 1440) * day), false);
    const calm = r.cast.every((c) => !dry.log.get(c.spot)!.scared);
    console.log(`RAIN-STAND ${JSON.stringify({ ...r, calmWithoutRain: calm })}`);
    if (++told >= 24) break;
  }
  expect(rows.length).toBeGreaterThan(0);
}, 1_800_000);
