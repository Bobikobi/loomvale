/** What a house leaves of each sound made outside: one field of the table, one answer, asked by everything that sounds. */
import { expect, test } from 'vitest';

import { INDOOR_CUTOFF, INDOOR_SHARE, Walls } from '../../src/audio/beds';
import { carried, DISTANCES, type DistanceId, HOUSE_NEAR, intoHouse, NO_PLACE, type SoundId } from '../../src/audio/distance';
import { heardBy } from '../../src/audio/heard';
import { NaturePlayer } from '../../src/audio/nature-player';
import { type NatureFrame, SUNRISE } from '../../src/audio/nature-schedule';
import type { Recordings } from '../../src/audio/recorded';
import { doorTileOf } from '../../src/room-doors';
import { loadBundle } from '../../../tools/test/helpers/world';

const rows = Object.entries(DISTANCES).map(([id, row]) => [id as DistanceId, row] as const);

test.each(rows)('%s: a house leaves of it what its row says', (id, row) => {
  const from = (tiles: number, owner: 'world' | 'other' | 'self' = 'world') => heardBy(id, { owner, tiles, dx: tiles / 2 }, true);
  const [rule] = row.inside;
  // on the roof or by the wall, and the farthest it is still heard outside
  const [close, far] = [Math.min(HOUSE_NEAR, row.gone / 2), row.gone - 0.5];
  for (const tiles of [close, far]) {
    const heard = rule === 'dull' || rule === 'same' || (rule === 'near' && tiles <= HOUSE_NEAR);
    const outside = heardBy(id, { owner: 'world', tiles, dx: tiles / 2 })!;
    const inside = from(tiles);
    expect(inside !== null, `${tiles} tiles off`).toBe(heard);
    expect(from(tiles, 'other')).toEqual(inside);
    // what she does herself in the room has no wall before it
    expect(from(tiles, 'self')).toEqual(outside);
    if (!inside) continue;
    expect(inside.pan).toBe(outside.pan);
    expect(inside.gain).toBeCloseTo(outside.gain * (rule === 'same' ? 1 : INDOOR_SHARE));
    if (rule !== 'same') expect(inside.lowpass).toBeLessThanOrEqual(INDOOR_CUTOFF);
  }
});

test('what lasts takes the way its row says: through the walls, shut out, or none between', () => {
  const node = () => ({ gain: { value: 0 }, frequency: { value: 0 }, connect: (to: unknown) => to });
  const out = node();
  const walls = new Walls({ createGain: node, createBiquadFilter: node, sampleRate: 48_000 } as unknown as BaseAudioContext, out as unknown as AudioNode);
  for (const id of [...Object.keys(DISTANCES), ...Object.keys(NO_PLACE)] as SoundId[]) {
    const into = intoHouse(id, Infinity);
    expect(walls.way(id), id).toBe(into === 'same' ? out : into === 'dull' ? walls.calls : walls.steady);
  }
});

/** What is told of the calls of one songbird, in a tree so many tiles from her, in twenty minutes of a morning: every level and highs. */
function bird(tiles: number, sheltered: (i: number) => boolean) {
  const told: { i: number; level: number; highs?: number; pan: number }[] = [];
  const param = () => ({ value: 0, setTargetAtTime() {} });
  const node = () => ({ gain: param(), pan: param(), frequency: param(), connect: (to: unknown) => to, disconnect() {} });
  const context = { currentTime: 0, sampleRate: 48_000, createGain: node, createStereoPanner: node, createBiquadFilter: node };
  let i = 0;
  const recordings = {
    voice: () => ({
      near() {},
      start: (_to: unknown, how: { gain: number; pan: number; lowpass?: number }) => {
        told.push({ i, level: how.gain, highs: how.lowpass, pan: how.pan });
        return { until: context.currentTime + 3, move: (now: { level: number; highs?: number; pan: number }) => told.push({ i, ...now }) };
      },
    }),
  };
  const player = new NaturePlayer(context as unknown as AudioContext, node() as unknown as AudioNode, undefined, recordings as unknown as Recordings);
  const nowhere = { distance: Infinity, pan: 0 };
  for (; i < 4_800; i += 1) {
    context.currentTime = i / 4;
    const frame: NatureFrame = { seed: 7, tick: i * 250, minute: SUNRISE + 30, sunrise: SUNRISE, cover: 0, meadow: nowhere, water: nowhere, grove: nowhere, trees: [{ x: 20, y: 10 }], at: [20.5 - tiles, 10.5], hunter: Infinity };
    player.update(frame, 0, 0, sheltered(i));
  }
  return told;
}

test('a songbird on the roof is heard in the house, dull and from its side; one farther off is not', () => {
  const roof = bird(3, () => true);
  expect(roof.length).toBeGreaterThan(0);
  for (const { level, highs, pan } of roof) {
    expect(level).toBeGreaterThan(0);
    expect(level).toBeLessThanOrEqual(INDOOR_SHARE * carried(DISTANCES.songbird, 3).level);
    expect(highs).toBeLessThanOrEqual(INDOOR_CUTOFF);
    expect(pan).toBeGreaterThan(0);
  }
  expect(bird(HOUSE_NEAR + 2, () => false).length).toBeGreaterThan(0);
  expect(bird(HOUSE_NEAR + 2, () => true)).toEqual([]);
});

test('a call under way goes dull as she steps in, and a far one falls silent', () => {
  const steps = (i: number) => i % 8 >= 4;
  for (const [tiles, inside] of [[3, INDOOR_SHARE], [HOUSE_NEAR + 2, 0]] as const) {
    const told = bird(tiles, steps);
    const levels = (sheltered: boolean) => new Set(told.filter(({ i }) => steps(i) === sheltered).map(({ level }) => Number(level.toFixed(6))));
    const [out] = levels(false);
    expect(levels(false).size).toBe(1);
    expect([...levels(true)]).toEqual([Number((out! * inside).toFixed(6))]);
  }
});

test('the roof and the walls of every house with a room lie within reach of its doorstep', () => {
  const b = loadBundle();
  let houses = 0;
  for (const [id, npc] of Object.entries(b.npcs)) {
    if (!npc.home) continue;
    const door = doorTileOf(b, id, () => undefined)!;
    const slot = b.map.slots.find((s) => s.x <= door[0] && door[0] < s.x + s.w && s.y <= door[1] && door[1] <= s.y + s.h);
    if (!slot) continue;
    houses += 1;
    for (const x of [slot.x, slot.x + slot.w]) for (const y of [slot.y, slot.y + slot.h]) expect(Math.hypot(x - door[0] - 0.5, y - door[1] - 1), `${id} ${x},${y}`).toBeLessThanOrEqual(HOUSE_NEAR);
  }
  expect(houses).toBeGreaterThan(0);
});
