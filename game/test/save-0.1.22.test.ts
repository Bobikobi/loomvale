/** A browser that holds a save of v0.1.22 opens this version (docs/releases/READINESS_0.1.23.md): the game's own `Session.restore`. */
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';

import type { Bundle, State } from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { SAVE_KEY } from '../src/config';
import { Session } from '../src/session';

const { runs, content } = JSON.parse(readFileSync(new URL('../../server/test/fixtures/openings-0.1.22.json', import.meta.url), 'utf8')) as {
  content: string;
  runs: Record<string, { seed: unknown; log: unknown[]; state: string }>;
};

let bundle: Bundle;
beforeAll(() => {
  bundle = loadBundle();
  app.bundle = bundle;
});
beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => void values.set(k, v), removeItem: (k: string) => void values.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

test.each(Object.keys(runs))('%s: the game goes on with its things and its place, and the opening log is still there to hand over', (name) => {
  const { seed, log, state: text } = runs[name]!;
  const was = JSON.parse(text) as State;
  localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 2, kernel: '0.53.0', content, tick: was.tick, state: text, pos: was.player.at, facing: 'down', tail: [], opening: { seed, log } }));
  const session = Session.restore(bundle, true)!;
  expect(session.adapted).toBe(true);
  expect(session.state.player.bag).toEqual(was.player.bag);
  expect(session.state.player.gold).toBe(was.player.gold);
  expect(session.state.player.quests).toEqual(was.player.quests);
  // only one who stood where something stands now is moved, to the next tile: Maru (12,2), a fig since 23.12 (4,12)
  const moved: Record<string, [number, number]> = { '12,2': [12, 1], '4,12': [3, 12] };
  expect(session.pos).toEqual(moved[was.player.at.join()] ?? was.player.at);
  expect(session.openingUpload()).toMatchObject({ seed, log });
});
