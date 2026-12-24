/**
 * A figure that stops stays on its spot: in every view the lowest drawn foot of a gait's sheet stands within 2 art px of the standing figure's feet (DECISIONS 2026-12-23).
 * A front or back gait whose planted foot goes down or up the screen with the ground (`ON_THE_GROUND`) has no one lowest foot to compare: there the standing row lies inside that foot's
 * path, and a jog's head stays near the standing head (DECISIONS 2026-12-24).
 * Until 23.12 the human's jog and slow walk named their sole as the ground point where his idle, run and sneak name a row over the feet, so he dropped about 13 art px at each stop.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GAITS, type PublicState } from '@game/kernel';
import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';

import { type ClipSprite, type ClipSprites, gaitPose } from '../../game/src/clips';
import { BODY_ART_PX, bottomRow, feetBelowAnchor } from '../../game/src/contact';
import { BASE_FRAME, restSheet } from '../../game/src/figure-base';
import type { Dir } from '../../game/src/input';
import { loadBundle } from './helpers/world';

const KIT = join(import.meta.dirname, '../../content/kit/core');
const PREFIX = 'core/base-kit:';
/** The look seat's bar: how far the lowest foot of a gait may stand from the standing foot's line, art px. */
const BAR = 2;
/** The front and back gaits whose planted foot moves with the ground. A sheet joins with its drawing; every other one keeps BAR. */
const ON_THE_GROUND = new Set(['human_jog_front', 'human_jog_back', 'human_run_front'].map((n) => `core/base-kit:chars/${n}`));
/** How far the top of a jogging head may be from the standing head's, art px. */
const HEAD_BAR = 3;
const bundle = loadBundle();
const sprites = bundle.sprites as unknown as ClipSprites;

const read = new Map<string, number[]>();
/** The lowest opaque row of each cell of a sheet. */
function soles(key: string, info: ClipSprite): number[] {
  let rows = read.get(key);
  if (!rows) {
    const png = PNG.sync.read(readFileSync(join(KIT, `${key.slice(PREFIX.length)}.png`)));
    rows = Array.from({ length: info.frames }, (_, f) => bottomRow(f, info.w, info.h, (g, x, y) => png.data[(y * png.width + g * info.w + x) * 4 + 3] ?? 0));
    read.set(key, rows);
  }
  return rows;
}

/** How far under the body's ground point the lowest drawn foot stands on a painted land, art px (kitart.ts footOrigin: the smaller body's origin is lifted by its standing rows). */
function drop(key: string, anchor?: number, frame?: number): number {
  const info = sprites[key]!;
  const clip = info.clip!;
  const point = anchor ?? clip.anchor[1];
  const rows = soles(key, info);
  const lift = feetBelowAnchor(clip.sole ?? rows[Math.min(BASE_FRAME, rows.length - 1)]!, point) * (1 / BODY_ART_PX - 1);
  return (feetBelowAnchor(frame === undefined ? Math.max(...rows) : rows[frame]!, point) + lift) * ((clip.fit_permille ?? 1000) / 1000) * BODY_ART_PX;
}

/** The first opaque row of each cell of a sheet. */
function tops(key: string): number[] {
  const info = sprites[key]!;
  const png = PNG.sync.read(readFileSync(join(KIT, `${key.slice(PREFIX.length)}.png`)));
  const solid = (f: number, y: number) => Array.from({ length: info.w }, (_, x) => x).some((x) => (png.data[(y * png.width + f * info.w + x) * 4 + 3] ?? 0) > 127);
  return Array.from({ length: info.frames }, (_, f) => Array.from({ length: info.h }, (_, y) => y).find((y) => solid(f, y))!);
}

/** What a gait on the ground breaks against a standing sheet: the foot's path must cross the standing row, and a jog's head stay within HEAD_BAR of the standing head. */
function offTheGround(key: string, take: string, anchor?: number): string[] {
  const info = sprites[key]!;
  const point = anchor ?? info.clip!.anchor[1];
  const path = soles(key, info).map((_, f) => drop(key, point, f));
  const rest = drop(take);
  const out: string[] = [];
  if (rest < Math.min(...path) || rest > Math.max(...path)) out.push(`${key}: ${take} stands at ${rest.toFixed(1)}, outside its foot's path ${Math.min(...path).toFixed(1)} to ${Math.max(...path).toFixed(1)}`);
  if (info.clip!.verb === 'jog') {
    // a head's height over the ground point, art px, on the scale and the lift its feet are drawn with
    const head = (k: string, at: number) => tops(k).map((y, f) => drop(k, at, f) + (y - soles(k, sprites[k]!)[f]!) * ((sprites[k]!.clip!.fit_permille ?? 1000) / 1000) * BODY_ART_PX);
    const stand = head(take, sprites[take]!.clip!.anchor[1])[0]!;
    const by = Math.max(...head(key, point).map((y) => Math.abs(y - stand)));
    if (by > HEAD_BAR) out.push(`${key}: its head is ${by.toFixed(1)} art px off ${take}`);
  }
  return out;
}

const races = Object.keys(bundle.races);
const DIRS: Dir[] = ['down', 'left', 'right', 'up'];

describe('a figure that stops stays on its spot', () => {
  for (const race of races) {
    const state = { player: { race, look: 0, worn: {} } } as unknown as PublicState;
    test(`${race}: the lowest foot of every gait stands within ${BAR} art px of the standing feet, in every view`, () => {
      const off: string[] = [];
      for (const dir of DIRS) {
        const stand = restSheet(bundle, state, dir, '', (k) => k in sprites);
        // every take of the idle, and the sheet the figure rests on
        const clip = stand && sprites[stand.key]?.clip;
        if (!clip) {
          off.push(`${dir}: no standing sheet with a ground point`);
          continue;
        }
        const takes = Object.keys(sprites).filter((k) => k === stand.key || (clip.verb === 'idle' && sprites[k]!.clip?.verb === 'idle' && sprites[k]!.clip!.race === race && sprites[k]!.clip!.view === clip.view));
        for (const gait of GAITS) {
          const pose = gaitPose(sprites, gait, race, dir, 0);
          if (!pose) {
            off.push(`${gait} ${dir}: no pose to read`);
            continue;
          }
          for (const take of takes) {
            if (ON_THE_GROUND.has(pose.key)) {
              off.push(...offTheGround(pose.key, take).map((why) => `${gait} ${dir}: ${why}`));
              continue;
            }
            const by = drop(pose.key) - drop(take);
            if (Math.abs(by) > BAR) off.push(`${gait} ${dir}: ${pose.key} stands ${by.toFixed(1)} art px off ${take}`);
          }
        }
      }
      expect(off).toEqual([]);
    });
  }

  test(`every other move starts within ${BAR} art px of the standing feet, and no race's feet change rows on a turn from front to side by more`, () => {
    const off: string[] = [];
    let seen = 0;
    for (const race of races) {
      const state = { player: { race, look: 0, worn: {} } } as unknown as PublicState;
      const rest = (dir: Dir): number => drop(restSheet(bundle, state, dir, '', (k) => k in sprites)!.key);
      for (const dir of DIRS) if (Math.abs(rest(dir) - rest('down')) > BAR) off.push(`${race} stands ${(rest(dir) - rest('down')).toFixed(1)} art px off its front view when turned ${dir}`);
      for (const [key, { clip }] of Object.entries(sprites)) {
        if (clip?.race !== race || !key.startsWith(PREFIX)) continue;
        seen++;
        if (ON_THE_GROUND.has(key)) continue; // its first frame is a foot that lands ahead of her, not under her: held by its path above
        const by = drop(key, undefined, 0) - rest(({ front: 'down', back: 'up', left: 'left' } as Record<string, Dir>)[clip.view]!);
        if (Math.abs(by) > BAR) off.push(`${key} starts ${by.toFixed(1)} art px off the standing feet`);
      }
    }
    expect(seen).toBeGreaterThan(150);
    expect(off).toEqual([]);
  });

  test('a sheet on the ground is a front or back gait whose foot does travel, 5 art px or more', () => {
    for (const key of ON_THE_GROUND) {
      const info = sprites[key]!;
      expect(['front', 'back'], key).toContain(info.clip!.view);
      const rows = soles(key, info);
      // the row the game stands her on is her idle's own
      const idle = key.replace(/_(jog|run)_/, '_idle_');
      expect(info.clip!.sole, key).toBe(soles(idle, sprites[idle]!)[BASE_FRAME]);
      expect((Math.max(...rows) - Math.min(...rows)) * BODY_ART_PX, key).toBeGreaterThanOrEqual(5);
    }
  });

  test('the bar sees the fault of 23.12: a jog whose ground point is its sole', () => {
    const idle = `${PREFIX}chars/human_idle_front`;
    expect(drop(idle) - drop(`${PREFIX}chars/human_jog_left`, 118)).toBeGreaterThan(8);
    // and on a sheet on the ground both of its lines see it: the foot's path and the head
    expect(offTheGround(`${PREFIX}chars/human_jog_front`, idle)).toEqual([]);
    expect(offTheGround(`${PREFIX}chars/human_jog_front`, idle, 118)).toHaveLength(2);
  });
});
