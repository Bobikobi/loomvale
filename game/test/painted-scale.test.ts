import { describe, expect, test } from 'vitest';
import type { SpriteInfo } from '@game/kernel';

import overlay from '../src/generated/cast-scale.json';
import { uiOriginals } from '../src/cast-scale-ui';
import { castScaled, frameBoxShare } from '../src/painted-scale';
import { BODY_ART_PX } from '../src/contact';

const refs = Object.keys(overlay as Record<string, unknown>);

describe('the painted lands lay the cast\'s density over the bundle', () => {
  test('the overlay names the figure, the walk sheets, the creatures, the props and the fig tree', () => {
    for (const must of ['core/base-kit:chars/human_idle_front', 'core/base-kit:chars/human_down', 'core/base-kit:props/sign', 'core/base-kit:props/standing_stone', 'core/base-kit:props/tree_oak', 'core/base-kit:props/lantern_post', 'core/base-kit:props/dig_spot', 'core/base-kit:items/trowel', 'ceosisrael/base-kit:props/fig_tree']) {
      expect(refs.some((r) => r.endsWith(must.split(':')[1]!)), must).toBe(true);
    }
  });
  test('a clip keeps its native sheet, fit and anchor, and stands at the kit\'s factor by its density (06.12)', () => {
    const ref = refs.find((r) => r.endsWith('chars/human_idle_front'))!;
    const was = { url: 'kit/x/idle.png', w: 128, h: 128, frames: 17, density: 4, clip: { anchor: [64, 99], fit_permille: 698 } } as unknown as SpriteInfo;
    const out = castScaled({ [ref]: was, 'core/base-kit:tiles/grass': { url: 'kit/g.png', w: 64, h: 64, frames: 1, density: 4 } as SpriteInfo });
    const now = out[ref] as unknown as { url: string; density: number; clip: { fit_permille: number; anchor: number[] } };
    expect(now.url).toBe('kit/x/idle.png');
    expect(now.density).toBeCloseTo(4 / BODY_ART_PX, 12); // a person's body: the figure at 50 (16.12)
    expect(now.clip.fit_permille).toBe(698);
    expect(now.clip.anchor).toEqual([64, 99]);
    expect(out['core/base-kit:tiles/grass']).toEqual({ url: 'kit/g.png', w: 64, h: 64, frames: 1, density: 4 });
  });
  test('a figure\'s frame box is its factor times its fit of the box it had while the cast was reduced; a prop\'s is what it was', () => {
    const fig = refs.find((r) => r.endsWith('chars/human_idle_front'))!;
    const prop = refs.find((r) => r.endsWith('props/tree_oak'))!;
    castScaled({ [fig]: { url: '', w: 128, h: 128, frames: 17, density: 4, clip: { anchor: [64, 99], fit_permille: 698 } } as unknown as SpriteInfo, [prop]: { url: '', w: 128, h: 128, frames: 1, density: 4 } as SpriteInfo });
    expect(frameBoxShare(fig)).toBeCloseTo(0.698 * BODY_ART_PX, 12);
    expect(frameBoxShare(prop)).toBe(1);
    expect(frameBoxShare('core/base-kit:tiles/grass')).toBe(1);
  });
  test('the page keeps the entry as the bundle drew it, for its portraits and icons', () => {
    const ref = refs[0]!;
    const was = { url: 'kit/orig.png', w: 64, h: 64, frames: 1, density: 4 } as SpriteInfo;
    castScaled({ [ref]: was });
    expect(uiOriginals.get(ref)).toBe(was);
  });
  test('a sprite the bundle does not have is not added', () => {
    expect(Object.keys(castScaled({}))).toEqual([]);
  });
});
