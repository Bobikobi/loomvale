/**
 * Faults that were found and not mended, because the answer changes what a player sees, reads or keeps: each waits for a decision.
 * `it.fails` holds the fault as it stands: the test turns red on the day it is mended, and then loses its `.fails`.
 */
import type { Bundle } from '@game/kernel';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { PaintedMount } from '../src/painted';
import { RemoteSession, WireGap, type Wire } from '../src/remote';
import { WorldScene } from '../src/scenes/world';
import { Session } from '../src/session';
import { offerSignup } from '../src/ui/signup';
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

it.fails('a tab shown again does not write its old game over the one played on in another tab', () => {
  const { session: old } = openGame(bundle);
  old.save();
  const other = Session.restore(bundle)!;
  for (let i = 0; i < 600; i++) other.advance(100);
  other.save();
  for (let i = 0; i < 60; i++) old.advance(100); // the first tab, looked at for six seconds
  expect(Session.restore(bundle)!.tick).toBeGreaterThanOrEqual(other.tick);
});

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

it.fails('a sign-in link the server refused is not said to be on its way', async () => {
  vi.stubEnv('VITE_GAME_SERVER', 'http://server');
  vi.stubGlobal('fetch', async () => new Response('{"error":"Too many"}', { status: 429 }));
  const { ui } = openGame(bundle);
  offerSignup(ui);
  page.press('Send me a link');
  await vi.advanceTimersByTimeAsync(0);
  expect(page.root.textContent).not.toContain('a link is on its way');
});

it.fails('the form after a sign-in has a button that leaves it, as the box before it does', () => {
  vi.stubEnv('VITE_GAME_SERVER', 'http://server');
  (page.win.location as { hash: string }).hash = '#signin=signup';
  const { ui } = openGame(bundle);
  offerSignup(ui);
  if (!page.buttons().includes('Make my account')) return;
  expect(page.buttons().some((b) => /close|not now|back/i.test(b))).toBe(true);
});

it.fails('one notch of the wheel brings the painted land closer', () => {
  Object.assign(page.win, { devicePixelRatio: 1 });
  app.painted = { zoom: () => 12 } as unknown as NonNullable<typeof app.painted>;
  const cam = { zoom: 12, setZoom(z: number) { cam.zoom = z; } };
  const world = Object.assign(Object.create(WorldScene.prototype) as object, {
    time: { now: 10_000 }, wheel: 0, wheelAt: 0, stoneHeld: false, scale: { width: 1920, height: 1080 }, cameras: { main: cam },
    tweens: { add: (t: { targets: { z: number }; z: number; onComplete(): void }) => { t.targets.z = t.z; t.onComplete(); } },
  }) as unknown as { onWheel(dy: number): void; wheel: number };
  world.onWheel(-100);
  if (world.wheel !== 1) return;
  expect(cam.zoom).toBeGreaterThan(12);
});

it.fails('a piece of painted ground can be drawn again after the graphics context was lost', () => {
  const picture = () => { const p = { width: 8, height: 8, closed: false, close() { p.closed = true; } }; return p; };
  const [flipped, plain] = [picture(), picture()];
  // the engine keeps what it uploaded as the texture's `pixels`, and uploads it again when the context comes back
  let pixels: ReturnType<typeof picture> | undefined;
  const textures = { exists: () => false, addImage: (_key: string, image: ReturnType<typeof picture>) => { pixels = image; return { source: [{ image }] }; } };
  const land = Object.assign(Object.create(PaintedMount.prototype) as object, { world: { textures }, hold: new Set(), litSince: undefined, layUnit() {} }) as unknown as { uploadUnit(...a: unknown[]): void };
  land.uploadUnit('painted:ground@0,0', [flipped, plain], { name: 'ground' }, {});
  if (!pixels) return;
  expect(pixels.closed).toBe(false);
});
