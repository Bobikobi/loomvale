/**
 * A guest who played v0.1.22 meets the content and the kernel of `develop` (docs/releases/READINESS_0.1.23.md). The openings are
 * real ones: played by the kernel and on the content of the tag, kept in `fixtures/openings-0.1.22.json`.
 *
 * Two things are asked of each: the saved game (`adaptState`, all a live player of the demo has) and the opening log a sign-up hands
 * over (`takeOpening`), from a phone that did not reload since the release and from one that did. The openings that are lost today
 * are written down as measured losses with the server's exact answer: the change that mends one turns its line red, and flips it.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';

import { KERNEL_VERSION, adaptState, makeWalkable, npcTile, serialize, step, type Action, type Bundle, type OpeningUpload, type Seed, type State, type Tile } from '@game/kernel';

import { crossesReplayBreak, replayAccount, takeOpening, type LoggedAction } from '../src';
import { loadBundle } from '../../tools/test/helpers/world.js';

interface Run extends OpeningUpload {
  what: string;
  at?: Tile[];
}
type Name = 'plain' | 'maru' | 'maru-west' | 'old-side' | 'camp-fire' | 'own-flame' | 'ring';

const { runs, content } = JSON.parse(readFileSync(new URL('./fixtures/openings-0.1.22.json', import.meta.url), 'utf8')) as { runs: Record<Name, Run>; content: string };
const NAMES = Object.keys(runs) as Name[];
const ACCOUNT_SEED: Seed = [424242, 0x9e3779b9, 0x7f4a7c15, 0xf39cc060];

let now: Bundle;
beforeAll(() => {
  now = loadBundle();
});

const saved = (name: Name): State => JSON.parse(runs[name].state) as State;
const adapted = (name: Name): State => adaptState(now, saved(name))!;

/** What the sign-up answers: how the opening was kept, or why it was not. `reloaded`: the phone brought its save to the new version first. */
function answer(name: Name, reloaded: boolean): string {
  const { seed, log, state } = runs[name];
  const taken = takeOpening(now, { seed, log, state: reloaded ? serialize(adapted(name)) : state }, ACCOUNT_SEED, 0);
  return taken.kept ? `kept: ${taken.via}` : taken.problem;
}

test('the openings are of the kernel and the content of v0.1.22', () => {
  for (const name of NAMES) expect(saved(name), name).toMatchObject({ kernel: '0.53.0', content });
});

describe('the saved game of v0.1.22, brought to this version', () => {
  test.each(NAMES)('%s: nothing held is lost or paid twice, and a second reload changes nothing', (name) => {
    const [was, is] = [saved(name), adapted(name)];
    for (const key of ['bag', 'gold', 'boundGold', 'quests', 'solved', 'recipes', 'rep', 'xp', 'hp', 'worn', 'camp', 'restored', 'visited', 'fires', 'own', 'journal'] as const) {
      expect(is.player[key], key).toEqual(was.player[key]);
    }
    expect(is.nodes).toEqual(was.nodes);
    expect(is.kernel).toBe(KERNEL_VERSION);
    expect(serialize(adaptState(now, is)!)).toBe(serialize(is));
  });

  test.each(NAMES)('%s: the player stands on open ground and can step off it', (name) => {
    const state = adapted(name);
    const open = makeWalkable(now, true);
    const [x, y] = state.player.at;
    expect(open(x, y, state.player)).toBe(true);
    const steps = ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const)
      .map(([dx, dy]) => step(now, state, { t: 'move', at: [x + dx, y + dy] }, Math.max(state.tick, state.player.busyUntil) + 1000, { validateTravel: true }));
    expect(steps.some((s) => s.ok)).toBe(true);
  });

  test("a save on the tile Maru stands on now is moved off it, one tile away", () => {
    expect(npcTile(now, 'core/elder')).toEqual([12, 2]);
    expect(saved('old-side').player.at).toEqual([12, 2]);
    expect(adapted('old-side').player.at).toEqual([12, 1]);
  });

  test("the key Maru gave in v0.1.22 opens his desk, and a save without it is told the door is locked", () => {
    const search = (state: State): ReturnType<typeof step> => step(now, { ...state, player: { ...state.player, at: [13, 2] } }, { t: 'search', spot: 'core/maru-desk', at: [13, 2] }, state.tick + 60_000);
    expect(adapted('maru').player.bag['core/maru-house-key']).toBe(1);
    expect(search(adapted('maru')).ok).toBe(true);
    expect(search(adapted('plain'))).toEqual({ ok: false, error: 'The door is locked.' });
  });

  test('a finished task is not paid again', () => {
    const state = adapted('maru');
    for (const quest of ['core/three-fruits', 'core/a-coin-for-maru']) {
      for (const t of ['accept', 'turnin'] as const) expect(step(now, state, { t, quest, at: [13, 2] }, state.tick + 1000).ok, `${t} ${quest}`).toBe(false);
    }
  });
});

describe('the opening log of v0.1.22, handed over at a sign-up on this version', () => {
  test.each<[Name, string, string]>([
    ['plain', 'kept: break', 'kept: adapt'],
    ['maru-west', 'kept: break', 'kept: same'],
    ['ring', 'kept: break', 'kept: same'],
  ])('%s is kept', (name, before, after) => {
    expect(answer(name, false)).toBe(before);
    expect(answer(name, true)).toBe(after);
  });

  // Maru stands at 12,2 since #1638 and stood at 13,2; no list names an NPC that moved, as `map.moved_nodes` names a node
  test('measured loss: every talk with Maru from the first tile beside him on the shortest walk, 14,3, is too far from his new place', () => {
    expect(runs.maru.at).toEqual([[14, 3], [14, 3], [14, 3], [14, 3]]);
    const first = runs.maru.log.findIndex(({ a }) => a.t === 'accept');
    for (const reloaded of [false, true]) expect(answer('maru', reloaded)).toBe(`step ${first} does not play: That is too far away.`);
  });

  test('measured loss: a walk over 12,2, open ground until Maru moved there', () => {
    const last = runs['old-side'].log.length - 1;
    for (const reloaded of [false, true]) expect(answer('old-side', reloaded)).toBe(`step ${last} does not play: You cannot stand there.`);
  });

  // `map.moved_nodes` is read by `gather` alone: the logs' new place refuses a fire that was lit there
  test('measured loss: a fire lit on 5,12, where a moved node lies now', () => {
    const last = runs['camp-fire'].log.length - 1;
    for (const reloaded of [false, true]) expect(answer('camp-fire', reloaded)).toBe(`step ${last} does not play: A fire has no place here.`);
  });

  test('a stay on their own flame: kept with the health the new rule leaves, and lost once the phone reloaded', () => {
    expect(answer('own-flame', false)).toBe('kept: break');
    const { seed, log, state } = runs['own-flame'];
    const kept = takeOpening(now, { seed, log, state }, ACCOUNT_SEED, 0).record.state.player;
    expect(kept.hp).toBeGreaterThan(0);
    expect(kept.hp).toBeLessThan(saved('own-flame').player.hp);
    expect(kept.bag).toEqual(saved('own-flame').player.bag);
    // measured loss: the reloaded copy names today's kernel, so the replay break no longer speaks for it
    expect(answer('own-flame', true)).toBe("the replay does not land on the phone's state");
  });
});

describe('an account of v0.1.22 on this version', () => {
  test.each(NAMES)('%s: the crossing row restarts the proof, so no lost step reaches it', (name) => {
    expect(crossesReplayBreak('0.53.0', KERNEL_VERSION)).toBe(true);
    const { seed: _seed, ...rest } = saved(name);
    const log: LoggedAction[] = [
      { seq: 1, tick: 0, action: { kind: 'opening', seed: runs[name].seed, log: runs[name].log } },
      { seq: 2, tick: rest.tick, action: { kind: 'adapt', from: content, to: now.tag, state: { ...rest, player: { ...rest.player, name: '' } } } },
    ];
    const played = replayAccount(now, ACCOUNT_SEED, log);
    expect(played.ok, played.ok ? '' : played.problem).toBe(true);
    if (played.ok) expect(played.replay.state.player.bag).toEqual(saved(name).player.bag);
  });
});

describe('a client of v0.1.22 on a server of this version', () => {
  const live = (action: Action): ReturnType<typeof step> => {
    const state = adapted('maru');
    return step(now, state, action, state.tick + 60_000, { validateTravel: true });
  };
  test("the old client's reach of Maru is refused in plain words and changes nothing", () => {
    expect(live({ t: 'move', at: [12, 2] })).toEqual({ ok: false, error: 'You cannot stand there.' });
    const open = adapted('maru');
    delete open.player.quests['core/three-fruits'];
    expect(step(now, open, { t: 'accept', quest: 'core/three-fruits', at: [14, 3] }, open.tick + 60_000)).toEqual({ ok: false, error: 'That is too far away.' });
  });
});
