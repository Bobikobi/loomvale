/** Thunder is heard while the heaviest rain falls, outside and in a house, on a small speaker: every take at every distance it may be drawn for. The numbers of the files are `measure-thunder.ts`'s, the levels the game's own. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

import { RAINS } from '../../src/audio/rain';
import { THUNDER_REACH, THUNDER_TAKES, throughWalls } from '../../src/audio/thunder';
import { at, ends, files, reachHeard, tone, top, wrong } from './thunder-ear';

test('each file was measured as it is now', () => {
  for (const { file } of [...THUNDER_TAKES, ...RAINS]) {
    expect(files[file]?.sha256, `${file}: run game/test/audio/measure-thunder.ts`).toBe(createHash('sha256').update(readFileSync(at(`../../public/${file}`))).digest('hex'));
  }
});

test('no take clips at full volume, in its loudest strike', () => {
  for (const take of THUNDER_TAKES) {
    expect(files[take.file]!.tone, `${take.file}: run game/test/audio/measure-thunder.ts`).toBe(tone(take));
    expect(top(take), take.file).toBeLessThan(1);
  }
  expect(top({ ...THUNDER_TAKES[0]!, gain: 2 * THUNDER_TAKES[0]!.gain })).toBeGreaterThan(1);
});

describe.each([['outside', false], ['in the house', true]] as const)('%s', (_where, house) => {
  test('every take is heard over the heaviest rain, at every distance it is drawn for', () => {
    expect(THUNDER_TAKES.flatMap((take) => THUNDER_REACH.filter((reach) => take.weight[reach]).flatMap((reach) => wrong(take, reach, house)))).toEqual([]);
  });

  test('the nearer the strike, the louder its thunder stands, reach by reach', () => {
    const reaches = THUNDER_REACH.map((reach) => reachHeard(reach, house));
    console.info(THUNDER_REACH.map((reach, i) => `${reach} ${reaches[i]!.over.toFixed(1)} dB over the rain, loud ${reaches[i]!.loud.toFixed(1)}`).join('; '));
    reaches.slice(1).forEach((farther, i) => {
      expect(reaches[i]!.over, THUNDER_REACH[i]).toBeGreaterThan(farther.over + 0.5);
      expect(reaches[i]!.loud, THUNDER_REACH[i]).toBeGreaterThan(farther.loud + 0.5);
    });
  });

  test('a take that drowns is refused', () => {
    const far = THUNDER_TAKES.find(({ weight }) => weight.far)!;
    expect(wrong({ ...far, gain: far.gain / 8 }, 'far', house)).toHaveLength(2);
  });
});

test('through a wall a nearer strike keeps more of its level and of its highs, and none is as bright as outside', () => {
  const walls = THUNDER_REACH.map((reach) => throughWalls(ends(reach)[0]!));
  walls.slice(1).forEach((farther, i) => {
    expect(walls[i]!.share).toBeGreaterThan(farther.share);
    expect(walls[i]!.cutoff).toBeGreaterThanOrEqual(farther.cutoff);
  });
  expect(walls[0]!.cutoff).toBeGreaterThan(2 * walls.at(-1)!.cutoff);
  expect(walls[0]!.share).toBeLessThan(1);
});
