/**
 * One sky for all (DECISIONS 2026-12-23) at the sign-up and in the books. An opening begun before the world had one sky was played under the phone's
 * own weather, and a mushroom of a rain day is refused on a clear one: so the log is replayed under the weather it was played in, whether the phone
 * brought its game to this version before it signed up or not, and the account's proof plays it the same way.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { ONE_SKY_KERNEL, adaptState, appearSlots, appears, dayOf, firstSky, newState, publicState, serialize, weatherOf, weatherOn, widenSeed, type Bundle, type OpeningUpload, type Seed, type State } from '@game/kernel';

import { REPLAY_BREAKS, checkAccount, crossesReplayBreak, replayAccount, replayOpening, takeOpening, type AccountBooks, type Handover, type LoggedAction } from '../src';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { LocalPhone, STARTS, playOpening } from './support/phone.js';

const SECRET_SEED: Seed = [424242, 0x9e3779b9, 0x7f4a7c15, 0xf39cc060];
let b: Bundle;
/** a phone's key whose own first day is a rain day; the world's first day is clear */
let rainy: Seed;

beforeAll(() => {
  // the valley's rain mushrooms, open to a hand with no basket and no level, so an opening reaches them
  b = structuredClone(loadBundle());
  const node = (b.reactions['core/mushrooms-after-rain']!.then as { appear: { level?: number; tool?: string } }).appear;
  node.level = 1;
  delete node.tool;
  rainy = Array.from({ length: 50 }, (_, n) => widenSeed(n + 1)).find((seed) => weatherOf(seed, b.map.id, 0) === 'rain')!;
});

/** What an earlier version left on the phone: the state without the sky's number, under its own kernel. */
function asOld(state: State): State {
  const { sky: _sky, ...rest } = structuredClone(state);
  return { ...rest, kernel: '0.59.0' };
}

/** An opening of kernel 0.59.0: every day under the phone's own weather, and a mushroom of the rain among what it took. */
async function oldOpening(): Promise<{ phone: LocalPhone; upload: OpeningUpload }> {
  const phone = new LocalPhone(b, rainy);
  phone.state = { ...phone.state, sky: firstSky(b, 60 * 60 * 1000) };
  await playOpening(phone, STARTS[0]);
  const slot = [...appearSlots(b).values()].find((s) => appears(b, phone.state, s.id, phone.state.tick));
  if (!slot) throw new Error('no mushroom stands in the rain');
  await phone.walkNear({ x: slot.x, y: slot.y, w: 1, h: 1 });
  await phone.act({ t: 'gather', node: slot.id, at: phone.state.player.at });
  expect(phone.state.player.bag['core/mushroom']).toBeGreaterThan(0);
  expect(dayOf(b, phone.state.tick)).toBe(0);
  return { phone, upload: { ...phone.upload(), state: serialize(asOld(phone.state)) } };
}

function kept(handover: Handover): Extract<Handover, { kept: true }> {
  if (!handover.kept) throw new Error(`The opening was not kept: ${handover.problem}`);
  return handover;
}

const booksOf = (h: Extract<Handover, { kept: true }>): AccountBooks => ({ seed: SECRET_SEED, log: [{ seq: 1, action: h.opening, tick: h.tick }], state: h.record.state, ledger: h.gold });

describe('an opening begun before the world had one sky', () => {
  test('its mushroom of a rain day is kept, and the account is under the sky of all from then on', async () => {
    const { phone, upload } = await oldOpening();
    const taken = kept(takeOpening(b, upload, SECRET_SEED, 0));
    expect(taken.via).toBe('break');
    expect(taken.record.state.player.bag).toEqual(phone.state.player.bag);
    expect(taken.opening.sky).toBe(-1);
    // the account's own key says nothing of the weather, not even of the day the sign-up falls in
    const state = taken.record.state;
    for (let day = 0; day < 30; day++) expect(weatherOn(b, state, 0, 0, day)).toBe(weatherOn(b, { seed: rainy }, 0, 0, day));
    expect(checkAccount(b, booksOf(taken))).toEqual([]);
  });

  test('so is that of a phone that brought its game to this version first, and a log that goes on into the next day plays there under the world\'s sky', async () => {
    const { phone, upload } = await oldOpening();
    const brought = adaptState(b, asOld(phone.state))!;
    const reloaded = kept(takeOpening(b, { ...upload, state: serialize(brought) }, SECRET_SEED, 0));
    expect(reloaded.via).not.toBe('break');
    expect(checkAccount(b, booksOf(reloaded))).toEqual([]);
    // the next day, under the world's sky
    phone.state = brought;
    await phone.act({ t: 'move', at: brought.player.at }, b.params.day_length_ms + 1000);
    const on = replayOpening(b, phone.upload());
    expect(on).toMatchObject({ sky: -1, state: { sky: -1, tick: phone.state.tick } });
    expect(weatherOn(b, (on as { state: State }).state, 0, 0, 1)).toBe(weatherOn(b, { seed: rainy }, 0, 0, 0));
  });

  test('and that of a phone that stood idle into another day and was opened again there: the day it is opened on keeps its weather', async () => {
    const { phone, upload } = await oldOpening();
    const brought = adaptState(b, asOld(phone.state), 2 * b.params.day_length_ms)!;
    expect(brought.sky).toBe(-3);
    expect(weatherOn(b, brought, 0, 0, 2)).toBe(weatherOf(rainy, b.map.id, 2));
    const taken = kept(takeOpening(b, { ...upload, state: serialize(brought) }, SECRET_SEED, 0));
    expect(taken.opening.sky).toBe(-3);
    expect(checkAccount(b, booksOf(taken))).toEqual([]);
  });

  test('without the number the same log is refused, so the number is what keeps it', async () => {
    const { upload } = await oldOpening();
    const claims = (over: object): Handover => takeOpening(b, { ...upload, state: JSON.stringify({ ...(JSON.parse(upload.state) as State), kernel: ONE_SKY_KERNEL, ...over }) }, SECRET_SEED, 0);
    // a number no such phone can hold reads as none: a sky ahead of the world's, a part of a day, a text
    for (const sky of [undefined, 0, 1, 7, -1.5, '-1', null]) expect(claims({ sky }), String(sky)).toMatchObject({ kept: false, problem: expect.stringMatching(/does not play/) });
    const taken = kept(takeOpening(b, upload, SECRET_SEED, 0));
    const { sky: _sky, ...row } = taken.opening;
    expect(checkAccount(b, { ...booksOf(taken), log: [{ seq: 1, action: row, tick: taken.tick }] }).join()).toMatch(/does not play again/);
    expect(checkAccount(b, { ...booksOf(taken), log: [{ seq: 1, action: { ...row, sky: 'x' }, tick: taken.tick }] }).join()).toMatch(/a sky that is no number/);
  });

  test('a new opening says nothing of a sky, and its row neither', async () => {
    const phone = new LocalPhone(b, rainy);
    await playOpening(phone, STARTS[0]);
    const taken = kept(takeOpening(b, phone.upload(), SECRET_SEED, 0));
    expect('sky' in taken.opening || 'sky' in taken.record.state).toBe(false);
  });
});

test('an account of an earlier kernel crosses with a row that holds its state, and its proof goes on from there', async () => {
  const { phone } = await oldOpening();
  const old = { ...asOld(phone.state), seed: SECRET_SEED };
  expect(crossesReplayBreak(old.kernel, newState(b, SECRET_SEED).kernel)).toBe(true);
  expect(REPLAY_BREAKS).toContain(ONE_SKY_KERNEL);
  const state = adaptState(b, old)!;
  const { seed: _seed, ...held } = { ...state, player: { ...state.player, name: '' } };
  const log: LoggedAction[] = [
    { seq: 1, tick: 0, action: { kind: 'opening', seed: rainy, log: phone.log } },
    { seq: 2, tick: state.tick, action: { kind: 'adapt', from: old.content, to: b.tag, fromKernel: old.kernel, toKernel: state.kernel, state: held } },
  ];
  const played = replayAccount(b, SECRET_SEED, log);
  expect(played.ok && serialize(played.replay.state)).toBe(serialize(state));
  expect(publicState(state)).not.toHaveProperty('seed');
});
