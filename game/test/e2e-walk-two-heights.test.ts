/**
 * The walk of the browser tests (`game/e2e/walk.ts`), its page code included, on the painted valley with the game's own walk: the two reds of the night of 28.12.
 * On an open tile of two heights the game tells her tile a few px after her body enters it; and between two waters the way round is a few px wider than her foot.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { type Bundle, makeWalkable, newState, step } from '@game/kernel';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import type { Page } from '../e2e/cdp';
import { FreeWalk } from '../e2e/walk';
import { type BodyGround, bodyGroundOf } from '../src/body-ground';
import { type Foot, footOf, kitFeetOf } from '../src/kit-feet';
import { LIGHT_STEP_MS } from '../src/route-run';
import { ART_PX, type Disc, type Open, Walker, boxRoute, canEnter } from '../src/walking';
import { valley, valleyLand } from './helpers/valley-jumps';

const whole: Bundle = valley;
const FRAME = 16;
const feet = new Map<string, Foot | undefined>();
function read(ref: string): Foot | undefined {
  if (!feet.has(ref)) {
    const info = whole.sprites[ref]!;
    const [, creator, , ...file] = info.url.split('/');
    const { width, data } = readPng(join(CONTENT_DIR, 'kit', creator!, ...file));
    const frame = new Uint8Array(info.w * info.h * 4);
    for (let y = 0; y < info.h; y++) frame.set(data.subarray(y * width * 4, (y * width + info.w) * 4), y * info.w * 4);
    feet.set(ref, footOf(frame, info.w, info.h, 4 / info.density));
  }
  return feet.get(ref);
}

const started = step(whole, newState(whole, 5), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!started.ok) throw new Error(started.error);
const { state } = started;
const walkable = makeWalkable(whole, true);
const ground = bodyGroundOf(whole, walkable);
const nodeAt = new Map(Object.entries(whole.instances).filter(([, i]) => i.kind === 'resource').map(([id, i]) => [`${i.x},${i.y}`, id] as [string, string]));
const land = valleyLand();
const lines = new Set<Disc>();
for (let y = 0; y < whole.map.height; y += 3) for (let x = 0; x < whole.map.width; x += 3) for (const d of land.near((x + 0.5) * ART_PX, (y + 0.5) * ART_PX)) lines.add(d);
const FOOTED: readonly string[] = JSON.parse(readFileSync(join(CONTENT_DIR, '../game/painted/valley-v1.rests.json'), 'utf8')).feet;
const discs = [...lines, ...kitFeetOf(whole, read, {}, FOOTED)({ state, tick: 0, pos: [0, 0] } as never)];

/** The game's page: her body walks the held keys a frame at a time and the session has her where the scene tells it. `shown`: the body's ground the walk's page code reads. */
function gamePage(start: readonly [number, number], at: readonly [number, number], shown: BodyGround | undefined = ground) {
  const held = new Set<string>();
  const body = new Walker();
  [body.x, body.y] = start;
  const session = { state, tick: 0, pos: [...at] as [number, number], facing: 'down', paused: false, pauses: [], busy: false };
  const canWalk = (s: typeof session, x: number, y: number, from?: readonly [number, number]): boolean => canEnter(whole, walkable, nodeAt, s as never, x, y, from, true);
  const open: Open = (x, y, from) => ground.open((nx, ny, by) => canWalk(session, nx, ny, by), x, y, from);
  const near = (): Disc[] => discs.filter((d) => Math.abs(d.x - body.x) < 2 * ART_PX && Math.abs(d.y - body.y) < 2 * ART_PX);
  const frame = (): void => {
    const [dx, dy] = [Number(held.has('ArrowRight')) - Number(held.has('ArrowLeft')), Number(held.has('ArrowDown')) - Number(held.has('ArrowUp'))];
    if (dx === 0 && dy === 0) return;
    const from = body.tile();
    const entered = body.frame([dx, dy], FRAME, LIGHT_STEP_MS, open, near());
    const tiles = [from, ...entered].some(([x, y]) => ground.beside(x, y)) ? ground.told(body.x, body.y, session.pos) : entered;
    for (const [x, y] of tiles) session.pos = [x, y];
  };
  const window: Record<string, unknown> = {
    __game: { session, ui: { blocking: false }, controls: {}, world: { body, bodyGround: shown, kitFeet: () => discs, canWalk, canControl: () => true } },
    dispatchEvent: (e: { type: string; code: string }) => void held.delete(e.code),
  };
  const context = vm.createContext({
    window, performance, document: { querySelectorAll: () => [] },
    KeyboardEvent: class { constructor(readonly type: string, init: { code: string }) { Object.assign(this, init); } },
    requestAnimationFrame: (f: () => void) => setTimeout(f, FRAME),
  });
  const beat = setInterval(frame, FRAME);
  const page = {
    eval: async (expr: string) => vm.runInContext(expr, context) as unknown,
    key: async (code: string, type: 'keyDown' | 'keyUp') => void (type === 'keyUp' ? held.delete(code) : held.add(code)),
  } as unknown as Page;
  return { page, body, session, end: () => clearInterval(beat) };
}

async function walkTo(world: ReturnType<typeof gamePage>, tile: readonly [number, number]): Promise<string> {
  const walked = new FreeWalk(world.page, false).holdTo(tile, 'the tile').then(() => 'walked', (e: Error) => e.message);
  await vi.advanceTimersByTimeAsync(12_000);
  world.end();
  return walked;
}

afterEach(() => vi.useRealTimers());

describe('a step onto an open tile of two heights', () => {
  test.each([3.3, 3.5, 3.7])('from 3,8 down to 3,9 at x %f the walk ends where the game tells her on 3,9', async (x) => {
    vi.useFakeTimers();
    const world = gamePage([x * ART_PX, 8.5 * ART_PX], [3, 8]);
    expect(await walkTo(world, [3, 9])).toBe('walked');
    expect(world.body.tile()).toEqual([3, 9]);
    expect(world.session.pos).toEqual([3, 9]);
  });

  test('let go on the first px of the tile, as it was, she is still told on 3,8: the case can fail', async () => {
    vi.useFakeTimers();
    const world = gamePage([3.5 * ART_PX, 8.5 * ART_PX], [3, 8], { ...ground, beside: () => undefined });
    expect(await walkTo(world, [3, 9])).toBe('walked');
    expect(world.body.tile()).toEqual([3, 9]);
    expect(world.session.pos).toEqual([3, 8]);
  });
});

describe('from the neck between the shore and the pool at 10,26', () => {
  test('the first grid misses the way round from where the night stood, and has it 4 px beside', () => {
    const within = (x: number, y: number): boolean => canEnter(whole, walkable, nodeAt, { state, tick: 0, pos: [10, 26] } as never, x, y, undefined, true);
    const near = discs.filter((d) => Math.hypot(d.x - 667.7, d.y - 1712.1) < 500);
    expect(boxRoute([667.7, 1712.1], { tile: [10, 25] }, within, near, 4)).toBeUndefined();
    expect(boxRoute([669, 1716], { tile: [10, 25] }, within, near, 4)).toBeDefined();
  });

  test('the walk goes round by the steps and ends on 10,25', async () => {
    vi.useFakeTimers();
    const world = gamePage([667.7, 1712.1], [10, 26]);
    expect(await walkTo(world, [10, 25])).toBe('walked');
    expect(world.session.pos).toEqual([10, 25]);
  }, 30_000);
});
