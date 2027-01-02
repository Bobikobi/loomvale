/**
 * The see-through window looks for the body on the screen. Its points came from the race's own walk sheet: another drawing than the one shown, on one leg in its first pose, its head beside the shown one,
 * so a crown over the whole face covered half of the points and the window stayed shut. The scene's own `readBody` takes them from the drawing the figure stands in the way it faces, whatever it does there.
 */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { app } from '../src/app';
import { PaintedMount } from '../src/painted';

// painted.ts extends Phaser classes at load; none of them runs here
vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const SIZE = 30;
/** Where the body, 6 px wide, starts in each frame of a sheet. */
const SHEETS: Record<string, number[]> = { walk: [0, 0, 18], other: [0, 0, 6], front: [12, 0], left: [6, 0], chop: [24, 24] };
const sprites = { walk: { frames: 3, stride: { travel: 1 } }, other: { frames: 3, stride: { travel: 1 } }, front: { frames: 2 }, left: { frames: 2 }, chop: { frames: 2 } };
let reads = 0;

beforeEach(() => {
  reads = 0;
  (app as { bundle?: unknown }).bundle = { sprites };
  vi.stubGlobal('window', { location: { search: '' } });
  vi.stubGlobal('document', {
    createElement: () => {
      let from = 0;
      return {
        getContext: () => ({
          drawImage: (key: string, x: number) => { from = SHEETS[key]![x / SIZE]!; },
          getImageData: () => {
            reads++;
            const data = new Uint8ClampedArray(SIZE * SIZE * 4);
            for (let y = 0; y < SIZE; y++) for (let x = from; x < from + 6; x++) data[(y * SIZE + x) * 4 + 3] = 255;
            return { data };
          },
        }),
      };
    },
  });
});
afterEach(() => { vi.unstubAllGlobals(); delete (app as { bundle?: unknown }).bundle; });

const texture = (key: string) => ({ key, getSourceImage: () => key, get: (n: number) => ({ cutX: n * SIZE, cutY: 0, cutWidth: SIZE, cutHeight: SIZE }) });

/** A scene whose figure faces `session.facing`; `stands` are the drawings it stands in. */
function scene(stands: Record<string, string>, look = 0) {
  const session = { facing: 'down', state: { player: { race: 'r', look } } };
  const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
    figPts: [], figTop: 0, shareOf: { key: '', k: 1 }, bodies: new Map(), bodyFor: { sheet: '', facing: '' }, bundle: { races: { r: { sprite: 'walk', sprite_alt: 'other' } }, sprites }, session,
    world: { textures: { exists: (k: string) => k in SHEETS, get: texture }, restStand: () => (stands[session.facing] ? { key: stands[session.facing] } : undefined) },
  }) as unknown as { figPts: [number, number][]; readBody(p: unknown): void };
  /** the middle of the points across, sheet px from the frame's middle, while `playing` is on the screen */
  const middle = (playing: string): number => {
    mount.readBody({ texture: texture(playing) });
    const across = mount.figPts.map(([x]) => x);
    return Math.sign(Math.round((Math.min(...across) + Math.max(...across)) * 10)) || 0;
  };
  return { session, middle };
}

test('the points are those of the drawing the figure stands in, the way it faces, and each drawing is read once', () => {
  const { session, middle } = scene({ down: 'front', left: 'left' });
  expect(middle('front')).toBe(0);
  // at work the body is still looked for where it stands
  expect(middle('chop')).toBe(0);
  session.facing = 'left';
  expect(middle('left')).toBe(-1);
  session.facing = 'down';
  expect(middle('front')).toBe(0);
  expect(reads).toBe(2);
});

test('a look without a drawing of its own to stand in gives the pose its walk sheet rests in, the last of a stride', () => {
  expect(scene({}).middle('walk')).toBe(1);
  // the race's other look has a walk sheet of its own
  expect(scene({}, 1).middle('other')).toBe(-1);
});

test('a stand that comes late takes over from the walk sheet, with the same sheet still playing', () => {
  const stands: Record<string, string> = {};
  const { middle } = scene(stands);
  expect(middle('walk')).toBe(1);
  stands.down = 'front';
  expect(middle('walk')).toBe(0);
});
