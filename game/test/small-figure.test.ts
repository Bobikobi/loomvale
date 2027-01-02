/** The three small figures: off unless the address asks, their sheets in the human's places, the paces the land's own. */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Bundle } from '@game/kernel';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { REPO_ROOT } from '../../tools/src/load';
import { loadBundle } from '../../tools/test/helpers/world';
import { FIGURES, SHEETS } from '../src/small-figure';

const real = loadBundle();
const page = (): Bundle => ({ ...real, sprites: { ...real.sprites } }) as Bundle;
const HOME = resolve(REPO_ROOT, 'game/public/small');
const WHO = Object.keys(FIGURES) as (keyof typeof FIGURES)[];
const named = Object.entries(SHEETS).flatMap(([move, { frames, sides }]) => sides.map((side) => ({ file: `${move}-${side}.png`, frames })));
// putting a figure in turns the slow walk to its own sheet for the whole page
afterEach(() => vi.resetModules());

describe('the small figures', () => {
  it('change nothing unless the address asks for one', async () => {
    const { putSmall } = await import('../src/small-figure');
    const b = page();
    expect(putSmall(b, '')).toBe(false);
    expect(putSmall(b, '?small=0')).toBe(false);
    expect(b.sprites).toEqual(real.sprites);
    expect(b.params).toBe(real.params);
  });

  it.each(WHO)('%s: every named sheet is there in its own cell, and no other', (who) => {
    expect(readdirSync(resolve(HOME, who)).sort()).toEqual(named.map((n) => n.file).sort());
    const { cell } = FIGURES[who];
    for (const { file, frames } of named) {
      const png = readFileSync(resolve(HOME, who, file));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], file).toEqual([cell * Math.min(12, frames), cell * Math.ceil(frames / 12)]);
    }
  });

  it.each(WHO)('%s walks, works and stands from every side, at the paces the land has', async (who) => {
    const clips = await import('../src/clips');
    const { putSmall } = await import('../src/small-figure');
    const { poseSheet } = await import('../src/walking');
    const b = page();
    expect(putSmall(b, `?small=${who}`)).toBe(true);
    expect(b.params).toBe(real.params);
    const race = 'core/human';
    const urlOf = (found: { key: string } | undefined): string | undefined => found && b.sprites[found.key]?.url;
    const files = new Set(named.map((n) => `small/${who}/${n.file}`));
    for (const dir of ['down', 'left', 'right', 'up'] as const) {
      for (const verb of ['idle', 'jog', 'slow_walk', 'run', 'sneak', 'quarry', 'fell'] as const) expect(files).toContain(urlOf(clips.clipFor(b.sprites, verb, race, dir)));
      expect(clips.clipFor(b.sprites, 'throw', race, dir)).toBeUndefined();
      expect(clips.gaitPose(b.sprites, 'slow_walk', race, dir, 0)?.key).toContain('slow_walk');
      expect(clips.gaitPose(b.sprites, 'walk', race, dir, 0)?.key).toContain('jog');
    }
    for (const [dir, look, view, flip] of [
      ['left', 'down_left', 'down_left', false], ['right', 'down_right', 'down_left', true],
      ['left', 'up_left', 'up_left', false], ['up', 'up_right', 'up_left', true],
    ] as const) {
      expect(clips.gaitPose(b.sprites, 'slow_walk', race, dir, 0, undefined, undefined, look)).toMatchObject({ key: `small:slow_walk_${view}`, flip });
      expect(clips.clipFor(b.sprites, 'fell', race, dir, 0, undefined, look)).toMatchObject({ key: `small:fell_${view}`, flip });
    }
    // what stands in: the down-left blow from the front
    expect(urlOf(clips.clipFor(b.sprites, 'fell', race, 'down'))).toBe(`small/${who}/fell-downleft.png`);
    expect(urlOf(clips.clipFor(b.sprites, 'idle', race, 'left', 0, undefined, 'up_left'))).toBe(`small/${who}/stand-upleft.png`);
    // the kit's knockdown keeps its name, and a diagonal stand is the figure's own
    const stem = 'core/base-kit:chars/human_down';
    expect(b.sprites[`${stem}_left`]?.url).toBe(real.sprites[`${stem}_left`]?.url);
    expect(poseSheet(b.sprites, stem, 'walk', 'right', 'down_right')).toEqual({ key: 'small:stand_down_left', flip: true });
    expect(poseSheet(b.sprites, stem, 'walk', 'left', 'up_left')).toEqual({ key: 'small:stand_up_left', flip: false });
    // another race keeps its own clips
    expect(clips.clipFor(b.sprites, 'throw', 'core/elf', 'left')?.key).toBe(clips.clipFor(real.sprites, 'throw', 'core/elf', 'left')?.key);
  });
});
