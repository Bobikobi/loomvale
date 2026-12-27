/** Thunder is heard while the heaviest rain falls, outside and in a house, on a small speaker: every take at every distance it may be drawn for. The numbers of the files are `measure-thunder.ts`'s, the levels the game's own. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

import { RAINS } from '../../src/audio/rain';
import { THUNDER_REACH, THUNDER_TAKES } from '../../src/audio/thunder';
import { at, files, wrong } from './thunder-ear';

test('each file was measured as it is now', () => {
  for (const { file } of [...THUNDER_TAKES, ...RAINS]) {
    expect(files[file]?.sha256, `${file}: run game/test/audio/measure-thunder.ts`).toBe(createHash('sha256').update(readFileSync(at(`../../public/${file}`))).digest('hex'));
  }
});

describe.each([['outside', false], ['in the house', true]] as const)('%s', (_where, house) => {
  test('every take is heard over the heaviest rain, at every distance it is drawn for', () => {
    expect(THUNDER_TAKES.flatMap((take) => THUNDER_REACH.filter((reach) => take.weight[reach]).flatMap((reach) => wrong(take, reach, house)))).toEqual([]);
  });

  test('a take that drowns is refused', () => {
    const far = THUNDER_TAKES.find(({ weight }) => weight.far)!;
    expect(wrong({ ...far, gain: far.gain / 8 }, 'far', house)).toHaveLength(2);
  });
});
