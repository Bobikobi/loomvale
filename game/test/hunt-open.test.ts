/**
 * Faults that were found and not mended, because the answer changes what a player sees, reads or keeps: each waits for a decision.
 * `it.fails` holds the fault as it stands: the test turns red on the day it is mended, and then loses its `.fails`.
 */
import type { Bundle } from '@game/kernel';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { RemoteSession, WireGap, type Wire } from '../src/remote';
import { openGame, openPage, page } from './helpers/hunt-page';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, {
    get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub,
    apply: () => stub,
  });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, { get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub), has: () => true });
});
vi.mock('../src/painted-scale', () => ({ groundFit: () => 1, castFactor: new Map() }));
vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));
vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));

let bundle: Bundle;
beforeAll(() => { bundle = loadBundle(); });
beforeEach(() => { vi.useFakeTimers(); openPage(); });
afterEach(() => { delete app.session; delete app.world; delete app.painted; vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it.fails('a dropped line says so on the screen', async () => {
  const { ui, session } = openGame(bundle, false);
  const wire = { post: async (path: string) => { if (path === '/session') return { state: session.state, version: 1, appears: [] }; throw new WireGap('gone'); }, get: async () => { throw new WireGap('gone'); } };
  const remote = await RemoteSession.join(bundle, wire as unknown as Wire, null);
  ui.worldReady();
  ui.begin(remote);
  remote.report([remote.pos[0] + 1, remote.pos[1]], true, 'walk', true);
  await vi.advanceTimersByTimeAsync(5_000);
  if (!remote.paused) return; // the drop did not happen: this test then turns red
  expect(page.root.textContent).toMatch(/connection/i);
});
