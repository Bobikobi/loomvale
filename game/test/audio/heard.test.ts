/** Which effects are heard and how loud (docs/design/SOUND.md sections 1.3 and 1.4). */
import { describe, expect, test } from 'vitest';

import {
  gapAllows,
  hearing,
  planBatch,
  type Cue,
} from '../../src/audio/heard';
import { DISTANCES, carried, sideOf } from '../../src/audio/distance';

const names = (cues: Cue[]) => cues.map((c) => ('jingle' in c ? `jingle:${c.jingle}` : c.sfx));

describe('the batch rule', () => {
  test('a batch with a jingle plays that jingle alone', () => {
    expect(names(planBatch([{ sfx: 'pluck' }, { sfx: 'pickup' }, { sfx: 'perfect' }, { jingle: 'quest' }]))).toEqual(['jingle:quest']);
  });

  test('of two jingles the level wins, and a rare find wins over a task done', () => {
    // the pick of 25 s in the measured opening: six cues in 0.7 s
    const pick: Cue[] = [{ sfx: 'pluck' }, { sfx: 'pickup' }, { sfx: 'perfect' }, { jingle: 'found' }, { jingle: 'level' }, { jingle: 'quest' }];
    expect(names(planBatch(pick))).toEqual(['jingle:level']);
    // the riddle of the measured opening: solved and the task done in one step
    expect(names(planBatch([{ jingle: 'quest' }, { jingle: 'found' }]))).toEqual(['jingle:found']);
  });

  test('without a jingle, two small cues speak, by rank', () => {
    expect(names(planBatch([{ sfx: 'pickup' }, { sfx: 'perfect' }, { sfx: 'coin' }, { sfx: 'ui' }]))).toEqual(['coin', 'ui']);
  });

  test('the journal takes the pickup\'s place, so a first-of-kind item plays one sound', () => {
    expect(names(planBatch([{ sfx: 'pickup' }, { sfx: 'journal' }]))).toEqual(['journal']);
    expect(names(planBatch([{ sfx: 'pickup' }, { sfx: 'journal' }, { sfx: 'perfect' }]))).toEqual(['journal', 'perfect']);
  });

  test('danger speaks before what was earned', () => {
    expect(names(planBatch([{ sfx: 'pickup' }, { sfx: 'coin' }, { sfx: 'growl' }]))).toEqual(['growl', 'coin']);
  });

  test('a lone cue and an empty batch pass as they are', () => {
    expect(names(planBatch([{ sfx: 'pluck', detune: -400 }]))).toEqual(['pluck']);
    expect(planBatch([])).toEqual([]);
  });

  test('a cue keeps its own gain, pitch and place', () => {
    const cue: Cue = { sfx: 'growl', gain: 0.5, detune: 10, heard: { owner: 'world', tiles: 8 } };
    expect(planBatch([cue])).toEqual([cue]);
  });
});

describe('the gap of a repeated cause', () => {
  test('wings sound once in 1.5 s', () => {
    expect(gapAllows('wings', 1_000, undefined)).toBe(true);
    expect(gapAllows('wings', 2_499, 1_000)).toBe(false);
    expect(gapAllows('wings', 2_500, 1_000)).toBe(true);
  });

  test('an effect with no gap always sounds', () => {
    expect(gapAllows('dig', 1_001, 1_000)).toBe(true);
  });
});

describe('how an effect is heard', () => {
  test('the player\'s own cause beside them is whole, with no filter', () => {
    expect(hearing('thud')).toEqual({ gain: 1 });
    expect(hearing('coin', { owner: 'self' })).toEqual({ gain: 1 });
  });

  test('its row in the distance table says how far it carries, and a caller may name another', () => {
    const { level, highs } = carried(DISTANCES.work, 8);
    expect(hearing('strike', { owner: 'world', tiles: 8, dx: -8 })).toEqual({ gain: level, lowpass: highs, pan: sideOf(-8, 8, DISTANCES.work.whole) });
    expect(hearing('thud', { owner: 'world', tiles: 11 })).not.toBeNull();
    expect(hearing('thud', { owner: 'world', tiles: 11, as: 'landing' })).toBeNull();
  });

  test('a sound of no place is whole at any distance', () => {
    expect(hearing('ui', { tiles: 50, dx: 50 })).toEqual({ gain: 1 });
  });

  test('another player\'s chop is an axe like any other; their coin is not heard', () => {
    for (const tiles of [0, 3, 10, 23]) expect(hearing('strike', { owner: 'other', tiles })).toEqual(hearing('strike', { owner: 'self', tiles }));
    expect(hearing('strike', { owner: 'other', tiles: DISTANCES.work.gone })).toBeNull();
    for (const id of ['coin', 'pickup', 'journal'] as const) expect(hearing(id, { owner: 'other', tiles: 0 })).toBeNull();
  });

  test('in a house nothing of the world is heard, however loud, and her own sounds are whole', () => {
    for (const id of ['howl', 'bell', 'treehit', 'strike', 'step'] as const) for (const owner of ['world', 'other'] as const) expect(hearing(id, { owner, tiles: 0 }, true), id).toBeNull();
    expect(hearing('latch', {}, true)).toEqual({ gain: 1 });
  });
});
