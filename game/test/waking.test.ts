import { describe, expect, test } from 'vitest';

import { newState, step } from '@game/kernel';

import { activeQuests } from '../src/text';
import { loadBundle, seedFor } from '../../tools/test/helpers/world';

const bundle = loadBundle();
const POCKETS = ['core/west-bank', 'core/slid-bank', 'core/north-meadow'];

describe('the waking box (OPENING_REVIEW criterion 7)', () => {
  test.each(POCKETS)('%s wakes in one box of two lines of at most 80 characters, the first on the mist', (id) => {
    const lines = bundle.pockets[id]!.intro!;
    expect(lines).toHaveLength(2);
    expect(lines.every((l) => l.length <= 80)).toBe(true);
    expect(lines[0]).toContain('mist');
  });

  /** The place's own task, the one its two lines speak of. */
  const OWN: Record<string, string> = { 'core/west-bank': 'core/first-pickings', 'core/slid-bank': 'core/buried-axe', 'core/north-meadow': 'core/glint-by-the-bridge' };

  test.each(POCKETS)("%s: the task the waking words name is first, the first fire after it", (id) => {
    const r = step(bundle, newState(bundle, seedFor(bundle, id)), { t: 'start', race: 'core/elf', name: 'Tess' }, 0);
    if (!r.ok) throw new Error(r.error);
    expect(activeQuests(bundle, r.state).slice(0, 2)).toEqual([OWN[id], 'core/first-fire']);
  });

  test.each(POCKETS)('%s has the first fire in the tracker from the wake', (id) => {
    const r = step(bundle, newState(bundle, seedFor(bundle, id)), { t: 'start', race: 'core/elf', name: 'Tess' }, 0);
    if (!r.ok) throw new Error(r.error);
    expect(activeQuests(bundle, r.state)).toContain('core/first-fire');
  });
});
