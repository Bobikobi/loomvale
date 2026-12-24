/**
 * Who fells an oak is seen while they do it (decisions/2026-12-24-axe-meets-the-trunk.md): the oak's crown stands before the figure, and the opening in it (game/src/see-chop.ts) holds the
 * body and both hands in every picture of the chop, from every side the crown covers, while the trunk stays whole. Read from the pictures as the painted land draws them, one art px a cell.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Kit } from '@game/schema';
import { describe, expect, test } from 'vitest';
import { FELL_NEARER, FELL_TREE, crownOver } from '../../game/src/clips';
import { BODY_ART_PX, GROUND_FIND, feetBelowAnchor } from '../../game/src/contact';
import { chopRound } from '../../game/src/see-chop';
import { buildCast } from '../src/kit/cast-scale';
import { REPO_ROOT } from '../src/load';
import { readPng } from '../src/pngcache';

const KIT = join(REPO_ROOT, 'content', 'kit', 'core');
const sprites = (JSON.parse(readFileSync(join(KIT, 'kit.json'), 'utf8')) as { kit: Kit }).kit.sprites;
const OAK = 'props/tree_oak';
const T = 16;
const ART = 4;
/** painted.ts SEE_LOCAL and FIG_REF_ROWS: the body the window is measured on, and its soft edge */
const SEE = { figW: 15, figH: 52, grow: 1, edge: 8.5 };
/** the work shows the clip's first second (one unit) */
const UNIT_MS = 1000;
const fells = Object.entries(sprites).filter(([, s]) => s.clip?.verb === 'fell');
const downOf = (race: string): string => `chars/${race.split('/')[1]}_down`;
const { overlay } = buildCast(Object.fromEntries([...new Set([OAK, GROUND_FIND.source, ...fells.flatMap(([n, s]) => [n, downOf(s.clip!.race)])])].map((name) => {
  const s = sprites[name]!;
  return [name, { url: s.file, w: s.w, h: s.h, density: s.density ?? 1, cols: s.cols, frames: s.frames ?? 1 }];
})), KIT);
const scaleOf = (name: string): number => 1 / overlay[name]!.density;

type Point = [x: number, y: number];
/** The opaque px of one frame of a sheet. */
function frameOf(name: string, f: number): Point[] {
  const s = sprites[name]!;
  const png = readPng(join(KIT, s.file));
  const cols = s.cols ?? Math.floor(png.width / s.w);
  const [x0, y0] = [(f % cols) * s.w, Math.floor(f / cols) * s.h];
  const out: Point[] = [];
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (png.data[((y0 + y) * png.width + x0 + x) * 4 + 3]! > 0) out.push([x, y]);
  return out;
}

const cell = (x: number, y: number): string => `${Math.floor(x * ART)},${Math.floor(y * ART)}`;
const oak = sprites[OAK]!;
const oakPng = readPng(join(KIT, oak.file));
/** the oak on tile (0, 0), by art px: true where it is the wood under its crown */
const tree = new Map<string, boolean>(frameOf(OAK, 0).map(([x, y]) => {
  const i = (y * oakPng.width + x) * 4;
  return [cell(T / 2 + (x + 0.5 - oak.w / 2) * scaleOf(OAK), T + (y + 0.5 - oak.h) * scaleOf(OAK)), y > oak.h * 0.66 && oakPng.data[i]! > oakPng.data[i + 1]!];
}));

/** the race's drawn height over the one the window was measured at (painted.ts figScale) */
function figK(race: string): number {
  const name = downOf(race);
  const rows = Array.from({ length: sprites[name]!.frames ?? 1 }, (_, f) => frameOf(name, f).map(([, y]) => y)).filter((ys) => ys.length > 0)
    .map((ys) => Math.max(...ys) - Math.min(...ys) + 1).sort((a, b) => a - b);
  return (rows[Math.floor(rows.length / 2)]! * scaleOf(name) * ART) / SEE.figH;
}

/** How open the oak is at (`dx`, `up`) from the sole: the body's own window and the round over it. */
function openAt(dx: number, up: number, k: number): number {
  const r = (SEE.figW * k) / 2 + SEE.grow;
  const half = (SEE.figH * k) / 2 + SEE.grow;
  const dy = (SEE.figH * k) / 2 - up;
  const d = Math.hypot(dx, Math.max(0, Math.abs(dy) - (half - r))) - r;
  return Math.max(d <= 0 ? 1 : d >= SEE.edge ? 0 : 1 - d / SEE.edge, chopRound(dx, dy, SEE.figH, k, SEE.edge));
}

type Side = 'left' | 'right' | 'down' | 'up';
/** The figure on the tile it fells from, by its facing: every picture of the unit as art px from the sole, with what the oak covers. */
function chop(name: string, facing: Side) {
  const s = sprites[name]!;
  const clip = s.clip!;
  const side = facing === 'left' || facing === 'right';
  const [along, high] = (side ? FELL_NEARER[clip.race] : undefined) ?? [0, 0];
  const body = scaleOf(name) * ((clip.fit_permille ?? 1000) / 1000);
  const bottom = Math.max(...frameOf(name, 0).map(([, y]) => y));
  const foot = clip.anchor[1] - feetBelowAnchor(bottom, clip.anchor[1]) * (1 / BODY_ART_PX - 1);
  const base = side ? T - high : facing === 'down' ? 0 : 2 * T;
  const cx = side ? 1.5 * T - along : T / 2;
  const sole = (base + (bottom + 1 - foot) * body) * ART;
  const place = ([px, py]: readonly [number, number]): { dx: number; up: number; at: string } => {
    const x = (px + 0.5 - s.w / 2) * body * (facing === 'right' ? -1 : 1);
    const y = base + (py + 0.5 - foot) * body;
    return { dx: x * ART, up: sole - y * ART, at: cell((facing === 'right' ? T - cx : cx) + x, y) };
  };
  const frames = [];
  for (let f = 0; f < (s.frames ?? 1) && f * clip.frame_ms < UNIT_MS; f++) {
    const px = frameOf(name, f).map(place);
    const top = Math.max(...px.map((p) => p.up));
    const hand = clip.hand?.[f];
    frames.push({ covered: px.filter((p) => tree.has(p.at)), head: px.filter((p) => p.up > top - 16), hand: hand ? place(hand) : undefined });
  }
  return { frames, sole, mid: (facing === 'right' ? T - cx : cx) * ART };
}

const SIDES: Readonly<Record<string, readonly Side[]>> = { left: ['left', 'right'], front: ['down'], back: ['up'] };
/** a crown that takes this share of the head's px in the middle picture of the chop hides who chops */
const HIDES = 0.5;

describe('who fells an oak is seen while they do it', () => {
  test('the oak is read whole, its wood too', () => {
    expect(tree.size).toBeGreaterThan(5000);
    expect([...tree.values()].filter(Boolean).length).toBeGreaterThan(200);
  });
  for (const [name, s] of fells) for (const facing of SIDES[s.clip!.view]!) {
    const { race } = s.clip!;
    test(`${name}, facing ${facing}: the crown opens where it hides the head, and nowhere else`, { timeout: 60_000 }, () => {
      const { frames, sole, mid } = chop(name, facing);
      const shares = frames.map(({ head }) => head.filter((p) => tree.has(p.at)).length / head.length).sort((a, b) => a - b);
      const opens = crownOver(FELL_TREE, race, facing);
      // from below she stands before the tree: whatever of it her picture reaches lies behind her
      if (facing !== 'up') expect(shares[Math.floor(shares.length / 2)]! > HIDES, `the middle share ${shares[Math.floor(shares.length / 2)]}`).toBe(opens);
      if (!opens) return;
      const k = figK(race);
      frames.forEach(({ covered, hand }, f) => {
        const lost = covered.filter((p) => openAt(p.dx, p.up, k) < 0.5).length;
        expect(lost / Math.max(1, covered.length), `picture ${f}: the share of the figure still under leaves`).toBeLessThan(0.03);
        if (hand && tree.has(hand.at)) expect(openAt(hand.dx, hand.up, k), `picture ${f}: the hand`).toBeGreaterThan(0.85);
      });
      const wood = [...tree].filter(([, w]) => w).map(([at]) => at.split(',').map(Number) as Point).map(([x, y]) => openAt(x + 0.5 - mid, sole - y - 0.5, k));
      expect(wood.reduce((a, b) => a + b, 0) / wood.length, 'the share of the trunk that is lost').toBeLessThan(0.08);
    });
  }
});
