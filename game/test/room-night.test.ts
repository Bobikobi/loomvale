/** The figure in a room stands and walks by its sheet's own rule, and a night in the cellar's bed is dark before the day's summary opens. */
import type { Bundle, SpriteInfo } from '@game/kernel';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { app } from '../src/app';
import { RoomScene } from '../src/scenes/room';
import { UI } from '../src/ui/ui';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, { get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub, apply: () => stub });
  const known = { default: stub, Scene: class {}, GameObjects: { Sprite: class {} }, BlendModes: { ADD: 1 }, Loader: { Events: { COMPLETE: 'complete' } } };
  return new Proxy(known as Record<string | symbol, unknown>, { get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub), has: () => true });
});
const shown: (number | undefined)[] = [];
vi.mock('../src/kitart', async (real) => ({ ...(await real<object>()), retex: (_s: unknown, _k: string, frame?: number) => void shown.push(frame) }));
const opened = vi.fn(() => new Promise<void>(() => undefined));
vi.mock('../src/ui/panels', async (real) => ({ ...(await real<object>()), openDaySummary: () => opened() }));
vi.mock('@game/kernel', async (real) => ({ ...(await real<object>()), isSafe: () => true, walkStepMs: () => 364 }));

afterEach(() => { delete app.session; delete app.world; shown.length = 0; opened.mockClear(); });

/** The room's figure on a sheet of `frames` pictures; `stride`: each pose is walked for 8 art px and the last frame stands. */
function figure(frames: number, stride: boolean) {
  const info = { url: '', w: 16, h: 16, frames, density: 4, ...(stride ? { stride: { travel_mpx: 8000, anchor: [8, 16] } } : {}) } as SpriteInfo;
  const body = { walked: 0, moving: false, frame() { /* the test moves it */ } };
  const room = Object.assign(Object.create(RoomScene.prototype) as object, {
    b: { sprites: { walk: info } } as unknown as Bundle, world: { playerFrame: () => ({ key: 'walk', flip: false }) }, textures: { exists: () => false },
    player: { setFlipX() {}, setOrigin() {} }, body, facing: 'up', look: 'up', drawBody() {}, canControl: () => false, atDoor: () => false, facesCounter: () => false,
  }) as unknown as { faceFrame(): void; walk(s: unknown, delta: number): void };
  const at = (walked: number) => { body.walked = walked; body.moving = true; room.walk({ state: {} }, 16); return shown.at(-1); };
  return { room, at };
}

describe('the figure in a room', () => {
  test('stands in the standing pose: the last of a stride sheet, the middle of an older one', () => {
    figure(9, true).room.faceFrame();
    figure(3, false).room.faceFrame();
    expect(shown).toEqual([8, 1]);
  });

  test('walks every pose of a stride sheet by the ground covered, and never the standing one', () => {
    const { at } = figure(9, true);
    expect([0, 8, 16, 24, 32, 40, 48, 56, 64].map(at)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 0]);
  });
});

test("the day's summary waits while the night in the bed passes, and opens once the room is lit", () => {
  const ui = Object.assign(Object.create(UI.prototype) as object, { morning: { day: { n: 1 }, dawn: { e: 'dawn' } }, morningOpen: false, layers: [], titleOpen: false }) as unknown as { tellMorning(): void };
  const room = { sleeping: true };
  Object.assign(app, { session: { started: true, state: { player: { at: [0, 0] } } }, world: { room } });
  ui.tellMorning();
  expect(opened).not.toHaveBeenCalled();
  room.sleeping = false;
  ui.tellMorning();
  expect(opened).toHaveBeenCalledTimes(1);
});
