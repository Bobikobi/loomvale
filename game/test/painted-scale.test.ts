import { describe, expect, test } from 'vitest';
import type { SpriteInfo } from '@game/kernel';

import overlay from '../src/generated/cast-scale.json';
import { uiOriginals } from '../src/cast-scale-ui';
import { castScaled } from '../src/painted-scale';

const refs = Object.keys(overlay as Record<string, unknown>);

describe('the painted lands lay the reduced cast over the bundle', () => {
  test('the overlay names the figure, the walk sheets, the creatures, the props and the fig bush', () => {
    for (const must of ['core/base-kit:chars/human_idle_front', 'core/base-kit:chars/human_down', 'core/base-kit:props/sign', 'core/base-kit:props/standing_stone', 'core/base-kit:props/tree_oak', 'core/base-kit:props/lantern_post', 'core/base-kit:props/dig_spot', 'core/base-kit:items/trowel', 'ceosisrael/base-kit:props/fig_bush']) {
      expect(refs.some((r) => r.endsWith(must.split(':')[1]!)), must).toBe(true);
    }
  });
  test('a clip is shown one sheet pixel to one art pixel afterwards, on a reduced sheet under kit/cast', () => {
    const ref = refs.find((r) => r.endsWith('chars/human_idle_front'))!;
    const was = { url: 'kit/x/idle.png', w: 128, h: 128, frames: 17, density: 4, clip: { anchor: [64, 99], fit_permille: 698 } } as unknown as SpriteInfo;
    const out = castScaled({ [ref]: was, 'core/base-kit:tiles/grass': { url: 'kit/g.png', w: 64, h: 64, frames: 1, density: 4 } as SpriteInfo });
    const now = out[ref] as unknown as { url: string; clip: { fit_permille: number; anchor: number[] } };
    expect(now.url.startsWith('kit/cast/')).toBe(true);
    expect(now.clip.fit_permille).toBe(1000);
    expect(now.clip.anchor).toEqual([64, 99]);
    expect(out['core/base-kit:tiles/grass']!.url).toBe('kit/g.png');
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
