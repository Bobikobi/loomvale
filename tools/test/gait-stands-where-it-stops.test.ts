/**
 * A figure that stops stays on its spot: in every view the lowest drawn foot of a gait's sheet stands within 2 art px of the standing figure's feet (DECISIONS 2026-12-23).
 * Until 23.12 the human's jog and slow walk named their sole as the ground point where his idle, run and sneak name a row over the feet, so he dropped about 13 art px at each stop.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GAITS, type PublicState } from '@game/kernel';
import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';

import { type ClipSprite, type ClipSprites, gaitPose } from '../../game/src/clips';
import { BODY_ART_PX, bottomRow, feetBelowAnchor } from '../../game/src/contact';
import { restSheet } from '../../game/src/figure-base';
import type { Dir } from '../../game/src/input';
import { loadBundle } from './helpers/world';

const KIT = join(import.meta.dirname, '../../content/kit/core');
const PREFIX = 'core/base-kit:';
/** The look seat's bar: how far the lowest foot of a gait may stand from the standing foot's line, art px. */
const BAR = 2;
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
  const lift = feetBelowAnchor(rows[0]!, point) * (1 / BODY_ART_PX - 1);
  return (feetBelowAnchor(frame === undefined ? Math.max(...rows) : rows[frame]!, point) + lift) * ((clip.fit_permille ?? 1000) / 1000) * BODY_ART_PX;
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
        const by = drop(key, undefined, 0) - rest(({ front: 'down', back: 'up', left: 'left' } as Record<string, Dir>)[clip.view]!);
        if (Math.abs(by) > BAR) off.push(`${key} starts ${by.toFixed(1)} art px off the standing feet`);
      }
    }
    expect(seen).toBeGreaterThan(150);
    expect(off).toEqual([]);
  });

  test('the bar sees the fault of 23.12: a jog whose ground point is its sole', () => {
    const jog = `${PREFIX}chars/human_jog_front`;
    const idle = `${PREFIX}chars/human_idle_front`;
    expect(drop(idle) - drop(jog, 118)).toBeGreaterThan(10);
  });
});
