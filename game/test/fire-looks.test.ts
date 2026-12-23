import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FIRE_LOOKS } from '../src/fires';

const ROOT = resolve(__dirname, '../..');
const read = (p: string) => JSON.parse(readFileSync(resolve(ROOT, p), 'utf8'));
const sprites = read('content/kit/core/kit.json').kit.sprites as Record<string, { h: number }>;
const props = read('content/core/map.json').map.props as { sprite: string; fire?: boolean; id?: string }[];
const inKit = (ref: string) => sprites[ref.replace('core/base-kit:', '')];

describe('a fire drawn as its own piece (FIRE_LOOKS)', () => {
  it('names only pictures the kit holds', () => {
    for (const [cold, look] of Object.entries(FIRE_LOOKS)) for (const ref of [cold, look.base, ...look.flames]) expect(inKit(ref), ref).toBeDefined();
  });

  it('keeps one frame size for its flames, so a swap moves nothing', () => {
    for (const look of Object.values(FIRE_LOOKS)) expect(new Set(look.flames.map((f) => inKit(f)!.h)).size).toBe(1);
  });

  it('stands in the town as a fire of its own id', () => {
    const town = props.find((p) => p.id === 'core/town-fire');
    expect(town?.fire).toBe(true);
    expect(FIRE_LOOKS[town!.sprite]).toBeDefined();
  });
});
