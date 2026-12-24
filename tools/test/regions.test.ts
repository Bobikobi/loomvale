/**
 * The region cards (issue 581): every region of FIRST_MAP's table has a card on the map, with one weather
 * look and one sound bed, and every card a region names exists.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Bundle } from '@game/kernel';
import { validateFile } from '@game/schema';
import { runCheck } from '../src/check';
import { REPO_ROOT } from '../src/load';
import { FIRST_MAP_FILE, checkRegions, firstMapRegions } from '../src/regions';

let base: Bundle;

beforeAll(() => {
  const found = runCheck().assembled.bundle;
  if (!found) throw new Error('Content did not assemble into a bundle.');
  base = found;
});

const text = (b: Bundle, regions?: string[]): string => checkRegions(b, {}, regions).map((i) => i.message).join('\n');

describe('region cards', () => {
  it('reads the six regions of the first map from its table', () => {
    const regions = firstMapRegions(readFileSync(join(REPO_ROOT, FIRST_MAP_FILE), 'utf8'));
    expect(regions).toHaveLength(6);
    expect(regions[0]).toBe('Valley floor');
  });

  it('the shipped map has a card for every region and passes', () => {
    expect(checkRegions(base, {})).toEqual([]);
    expect(base.map.card).toBe('valley-floor');
  });

  it('names a region of the table with no card', () => {
    const b = structuredClone(base);
    b.map.cards = b.map.cards!.filter((c) => c.id !== 'elf-wood');
    expect(text(b)).toContain('the region "North: elf wood" of docs/design/FIRST_MAP.md has no card');
  });

  it('names a card that no region of the table carries', () => {
    expect(text(base, ['Valley floor'])).toContain('names no region of docs/design/FIRST_MAP.md');
  });

  it('refuses a card name that the map does not declare', () => {
    const b = structuredClone(base);
    b.map.card = 'nowhere';
    b.map.regions = [{ id: 'coast', x: 0, y: 0, w: 2, h: 2, card: 'nowhere-else' }];
    expect(text(b)).toContain('names the card "nowhere"');
    expect(text(b)).toContain('the region "coast" names the card "nowhere-else"');
  });

  it('refuses a dial the base card leaves out, and lets another region leave out all of them', () => {
    const b = structuredClone(base);
    const valley = b.map.cards!.find((c) => c.id === b.map.card)!;
    expect(b.map.cards!.some((c) => c.air === undefined)).toBe(true);
    delete valley.air!.spell!.gather;
    delete valley.air!.moon;
    expect(text(b)).toBe('the card "valley-floor" is the base of every region\'s air and leaves out moon.lift, spell.gather');
  });

  it('refuses a longest time under the shortest one, and dials with no base card', () => {
    const b = structuredClone(base);
    b.map.cards!.find((c) => c.id !== b.map.card)!.air = { spell: { dry_max: 2000 } };
    expect(text(b)).toBe('dry_max 2000 is under dry_min 3000');
    delete b.map.card;
    expect(text(b)).toContain('names no card of its own to be the base');
  });

  it('the schema refuses a dial it does not know and one out of its range', () => {
    const file = JSON.parse(readFileSync(join(REPO_ROOT, 'content/core/map.json'), 'utf8')) as { map: { cards: { air: { fog: Record<string, number> } }[] } };
    const issues = (): string => JSON.stringify(validateFile(file));
    expect(issues()).toBe('[]');
    file.map.cards[0]!.air.fog = { floor: 1001 };
    expect(issues()).toContain('air/fog/floor');
    file.map.cards[0]!.air.fog = { floor: 350, snow: 1 };
    expect(issues()).toContain('snow');
  });

  it('refuses rain and fog that leave no clear days', () => {
    const b = structuredClone(base);
    b.map.cards![0]!.weather = { rain: 5000, fog: 5000 };
    expect(text(b)).toBe('');
    b.map.cards![0]!.weather = { rain: 5000, fog: 5001 };
    expect(text(b)).toContain('pass the 10000 basis points');
  });
});
