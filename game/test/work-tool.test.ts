import { newState, step, walkableFor, type Bundle, type Tile } from '@game/kernel';
import * as Phaser from 'phaser';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { assemble } from '../../tools/src/assemble';
import { readBoard } from '../../tools/src/board';
import { loadAll } from '../../tools/src/load';
import { app } from '../src/app';
import { ClipPlayer, clipFor, toolHandAt, toolPlacement, type ClipSprites } from '../src/clips';
import { WorldScene } from '../src/scenes/world';
import { PaintedThreads } from '../src/painted-threads';
import { LONGEST_FRAME_MS, Session } from '../src/session';
import { SignBoards } from '../src/sign-boards';
import { openBag } from '../src/ui/panels';
import { UI } from '../src/ui/ui';
import { nextUnit } from '../src/work';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, {
    get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub,
    apply: () => stub,
  });
  return new Proxy({ default: stub, BlendModes: { NORMAL: 0 } } as Record<string | symbol, unknown>, {
    get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub),
    has: () => true,
  });
});
vi.mock('../src/painted-scale', () => ({ groundFit: () => 1, spriteFit: () => 1, castFactor: new Map() }));
vi.mock('../src/ui/panels', async (original) => ({ ...await original<typeof import('../src/ui/panels')>(), openBag: vi.fn() }));

let base: Bundle | undefined;
const bundle = () => (base ??= assemble(loadAll().files, readBoard()).bundle!);

const key = 'test/kit:chars/fell_left';
const sprites: ClipSprites = {
  [key]: {
    url: '', w: 32, h: 32, frames: 2, density: 1,
    clip: {
      race: 'core/human', view: 'left', verb: 'fell', anchor: [16, 32], frame_ms: 100,
      hand: [[8, 12], [16, 20]], hand_tool: [[170, 'behind'], [-170, 'front']],
    },
  },
};
const found = clipFor(sprites, 'fell', 'core/human', 'left')!;

describe('held work tool', () => {
  test('holds the point and the lean of the frame that shows, so the tool stays in the drawn fist', () => {
    const first = { point: [8, 12], angle: 170, layer: 'behind' };
    const second = { point: [16, 20], angle: -170, layer: 'front' };
    for (const at of [0, 50, 99]) expect(toolHandAt(found, at, false)).toEqual(first);
    for (const at of [100, 150, 900]) expect(toolHandAt(found, at, false)).toEqual(second);
    for (const at of [100, 150, 199]) expect(toolHandAt(found, at, true)).toEqual(second);
    expect(toolHandAt(found, 200, true)).toEqual(first);
  });

  test('mirrors the point and the lean with the drawn body and orders the two layers', () => {
    const body = { x: 100, y: 200, frame: { realWidth: 32, realHeight: 32 }, scaleX: 2, scaleY: 2, originX: 0.25, originY: 1, flipX: false, depth: 10 };
    const behind = toolHandAt(found, 50, true)!;
    const left = toolPlacement(body, behind, 20);
    expect(left).toMatchObject({ x: 100, y: 160, angle: 150, mirror: 1 });
    expect(left.depth).toBeLessThan(10);
    const rightClip = clipFor(sprites, 'fell', 'core/human', 'right')!;
    const right = toolPlacement({ ...body, flipX: rightClip.flip }, behind, 20);
    expect(right).toMatchObject({ x: 132, y: 160, angle: -150, mirror: -1 });
    expect(right.depth).toBe(left.depth);
    const front = toolPlacement(body, toolHandAt(found, 100, true)!, 20);
    expect(front.depth).toBeGreaterThan(10);
  });

  test('ordinary hand points and bare-handed work leave the overlay empty', () => {
    const player = new ClipPlayer();
    const { handTool: _, ...plain } = found;
    player.start(plain, 1000, 250, false, 'core/axe');
    expect(player.frameAt(1100)).toEqual({ found: plain, frame: 1 });
    player.start(found, 1000, 250);
    expect(player.frameAt(1100)).toEqual({ found, frame: 1 });
  });

  test('action cutoff, interruption and replacement clear the tool immediately', () => {
    const player = new ClipPlayer();
    player.start(found, 1000, 250, false, 'core/axe');
    expect(player.frameAt(1249)).toMatchObject({ frame: 0, tool: { item: 'core/axe' } });
    expect(player.frameAt(1250)).toBeUndefined();

    player.start(found, 1300, 250, false, 'core/axe');
    expect(player.frameAt(1350)?.tool?.hand.point).toEqual([8, 12]);
    player.stop();
    expect(player.frameAt(1350)).toBeUndefined();

    player.start(found, 1400, 250, false, 'core/axe');
    player.start(found, 1430);
    expect(player.frameAt(1430)).toEqual({ found, frame: 0 });
  });

  test('a piece that is over keeps its last picture and the tool while the next one is asked for, and nothing without a tool does', () => {
    const player = new ClipPlayer();
    player.start(found, 1000, 200, false, 'core/axe');
    expect(player.frameAt(1150)).toMatchObject({ frame: 1 });
    for (const at of [1200, 1900]) expect(player.frameAt(at, at, true)).toMatchObject({ frame: 1, tool: { item: 'core/axe', hand: { point: [16, 20] } } });
    player.start(found, 1900, 200, false, 'core/axe');
    expect(player.frameAt(1900)).toMatchObject({ frame: 0, tool: { hand: { point: [8, 12] } } });
    expect(player.frameAt(2100)).toBeUndefined();
    player.start(found, 3000, 200);
    expect(player.frameAt(3150)).toMatchObject({ frame: 1 });
    expect(player.frameAt(3200, 3200, true)).toBeUndefined();
  });

  test('a bite laid over the work ends on the work’s last picture, tool in hand, when the piece ran out under it and the next is asked for', () => {
    const player = new ClipPlayer();
    player.start(found, 1000, 200, false, 'core/axe');
    const { handTool: _, ...bite } = found;
    player.cover({ ...bite, key: 'test/kit:chars/hit_left' }, 1050);
    expect(player.frameAt(1100, 1100, true)?.tool).toBeUndefined();
    for (const at of [9000, 9500]) expect(player.frameAt(at, at, true)).toMatchObject({ found, frame: 1, tool: { item: 'core/axe', hand: { point: [16, 20] } } });
    expect(player.covering).toBe(false);
    expect(player.frameAt(9600)).toBeUndefined();
  });

  test('the next work unit carries the kernel reply’s tool, including the tool that wore out', async () => {
    const b = bundle();
    const start = step(b, newState(b, 7), { t: 'start', race: 'core/human', name: 'Tester' }, 0);
    if (!start.ok) throw new Error(start.error);
    const s = start.state;
    const [node, inst] = Object.entries(b.instances).find(([, entry]) => entry.source === 'core/river-stones')!;
    const around: Tile[] = [[inst.x + 1, inst.y], [inst.x, inst.y + 1], [inst.x - 1, inst.y], [inst.x, inst.y - 1]];
    const at = around.find(([x, y]) => walkableFor(b, true)(x, y, s.player))!;
    s.player.at = at;
    s.player.bag = {};
    const action = { t: 'gather', node, at } as const;
    const bare = step(b, s, action, 1000);
    if (!bare.ok) throw new Error(bare.error);
    expect(bare.events.find((e) => e.e === 'busy')).not.toHaveProperty('tool');

    const hammer = 'core/hammerstone';
    s.player.bag[hammer] = 1;
    s.player.wear[hammer] = b.items[hammer]!.tool!.uses! - 1;
    const worked = step(b, s, action, 1000);
    if (!worked.ok) throw new Error(worked.error);
    expect(worked.events).toContainEqual({ e: 'tool_broke', item: hammer });
    expect(worked.state.player.bag[hammer]).toBeUndefined();
    expect(await nextUnit({ ready: () => true, act: () => worked }, action, false)).toMatchObject({ kind: 'go', tool: hammer });
    expect(b.sprites[b.items[hammer]!.sprite]?.grip?.point).toHaveLength(2);
  });
});

/** Run the real work, clip and bag entry points with Phaser sprites standing in for the renderer. */
async function quarry() {
  const b = bundle();
  const item = 'core/hammerstone';
  const ref = b.items[item]!.sprite;
  const clipKey = 'test/kit:chars/quarry_left';
  const sheet = sprites[key]!;
  const fixture = { ...b, sprites: { ...b.sprites,
    [clipKey]: { ...sheet, clip: { ...sheet.clip!, verb: 'quarry', frame_ms: 200, hand_tool: [[20, 'front'], [100, 'behind']] } },
    [ref]: { ...b.sprites[ref]!, w: 16, h: 16, density: 1, grip: { point: [3, 6], rest_deg: 20 } },
  } } as Bundle;
  vi.stubGlobal('window', { location: { search: '' } });
  const doc = { hidden: false };
  vi.stubGlobal('document', doc);
  const s = Session.fresh(fixture, 7);
  const start = s.act({ t: 'start', race: 'core/human', name: 'Tester' });
  if (!start.ok) throw new Error(start.error);
  const [node, inst] = Object.entries(b.instances).find(([, entry]) => entry.source === 'core/river-stones' &&
    walkableFor(b, true)(entry.x - 1, entry.y, s.state.player))!;
  s.pos = s.state.player.at = [inst.x - 1, inst.y];
  s.state.player.bag = { [item]: 1 };
  s.tick = 1000;

  const children: Phaser.GameObjects.Sprite[] = [];
  const time = { now: 5000 };
  const body = { x: 20, y: 30, depth: 30, visible: true, flipX: false, originX: 0.25, originY: 1,
    scaleX: 1, scaleY: 1, alpha: 1, lighting: false, tint: 0xffffff, frame: { realWidth: 32, realHeight: 32 } };
  const alpha = { alpha: new Uint8Array(16 * 16), w: 16, h: 16 };
  const world = Object.assign(Object.create(WorldScene.prototype) as Pick<WorldScene, 'startWork' | 'dropWork' | 'working'> & {
    drawClip(now: number): void;
    workTick(session: Session): void;
    coversOf(player: typeof body, bounds: { x: number; y: number; right: number; bottom: number }): unknown[];
  }, {
    b: fixture, session: s, auto: null, figure: new ClipPlayer(), body: { moving: false }, player: body, time,
    children: { list: children },
    signBoards: new SignBoards(), coverNear: new Map(), coverMade: new WeakMap(), coverCounts: { calls: 0, made: 0, kept: 0, checked: 0, wrong: 0, relists: 0, scanned: 0, nearRead: 0, same: 0, sameKey: 0, listed: 0, touched: 0, checkedNear: 0 }, nearRecs: new WeakMap(), gatherNo: 0, inGather: false, oldCovers: false, opened: [], openPieces: [], frameAlpha: { of: () => alpha, askNear: () => {} },
    held: new Set(), nodes: new Map(), digs: new Map(),
    workFrame: vi.fn(), faceFrame: vi.fn(), blow: vi.fn(),
    showPlayer: vi.fn((_key: string, _frame: number, flip: boolean) => { body.flipX = flip; }),
    textures: { exists: (key: string) => key in fixture.sprites },
  });
  const picture = new Phaser.GameObjects.Sprite(world as unknown as Phaser.Scene, 0, 0, ref);
  const data = new Map<string, unknown>();
  const depth = vi.fn((n: number) => Object.assign(picture, { depth: n }));
  Object.assign(picture, {
    texture: { key: ref }, frame: { name: '0' }, displayWidth: 16, displayHeight: 16, blendMode: 0, active: true, data,
    getData: (key: string) => data.get(key), setData: (key: string, value: unknown) => { data.set(key, value); return picture; },
    setDepth: depth,
    setScale: (scaleX: number, scaleY = scaleX) => Object.assign(picture, { scaleX, scaleY }),
    setOrigin: (originX: number, originY: number) => Object.assign(picture, { originX, originY }),
    setPosition: (x: number, y: number) => Object.assign(picture, { x, y }),
    setAngle: (angle: number) => Object.assign(picture, { angle, rotation: angle * Math.PI / 180 }),
    setAlpha: (alpha: number) => Object.assign(picture, { alpha }),
    setVisible: (visible: boolean) => Object.assign(picture, { visible }),
    setLighting: () => picture, setTint: () => picture,
  });
  Object.assign(world, { add: { sprite: () => { children.push(picture); return picture; } } });
  const ui = Object.create(UI.prototype) as UI;
  Object.assign(ui, { layers: [], titleOpen: false });
  Object.assign(app, { bundle: fixture, controls: { direction: () => null }, session: s, world, ui });
  await world.startWork(node);
  expect(s.facing).toBe('right');
  expect(picture).toMatchObject({ visible: true, texture: { key: ref }, originX: 3 / 16, originY: 6 / 16, scaleX: -1 });
  return { world, ui, s, doc, time, body, picture, depth, clipKey };
}

afterEach(() => {
  for (const key of ['bundle', 'controls', 'session', 'world', 'ui'] as const) delete (app as Partial<typeof app>)[key];
  vi.unstubAllGlobals();
});

test('a resumed quarry clip shows the selected tool at the work tick, then the bag drops it immediately', async () => {
  const { world, ui, s, doc, time, picture, clipKey } = await quarry();
  const gap = 4000;
  const start = s.tick;
  expect(gap).toBeGreaterThan(s.state.player.busyUntil - start);
  doc.hidden = true;
  s.advance(gap);
  expect(s.tick).toBe(start);
  doc.hidden = false;
  time.now += gap;
  s.advance(gap);
  expect(s.tick).toBe(start + LONGEST_FRAME_MS);
  expect(s.state.player.busyUntil - s.tick).toBeGreaterThanOrEqual(250);
  world.workTick(s);
  world.drawClip(time.now);
  expect(world.showPlayer).toHaveBeenLastCalledWith(clipKey, 1, true);
  expect(picture).toMatchObject({ visible: true, x: 28, y: 18, angle: -80 });

  vi.mocked(openBag).mockImplementationOnce(() => expect(picture.visible).toBe(false));
  expect(ui.handle('bag')).toBe(true);
  expect(openBag).toHaveBeenCalledWith(ui);
  expect(world.working).toBe(false);
  expect(picture.visible).toBe(false);
});

test('the grass passes by a tool in the hand, and still counts the same tool standing in the meadow', async () => {
  const { picture } = await quarry();
  /** what the grass sorts its threads against, of the sprites on the land */
  const sorted = (...list: unknown[]): number[] => {
    const grass = Object.assign(Object.create(PaintedThreads.prototype) as object, {
      world: { cameras: { main: { worldView: { x: 0, y: 0, right: 480, bottom: 270 } } }, children: { list } },
      host: { people: () => [], mask: () => null }, art: 4, x: 0, y: 0, reads: 0, slots: [], statics: [], lies: [], staticSig: '',
      looks: new WeakMap(), standing: new Map(),
    }) as unknown as { statics: { depth: number }[]; lookRound(frame: { logs: [] }): Generator<void, void> };
    for (const _ of grass.lookRound({ logs: [] }));
    return grass.statics.map((s) => s.depth);
  };
  const frame = { name: '0', cutWidth: 16, cutHeight: 16 };
  const seen = { scene: {}, frame, alpha: 1, isCropped: false, flipX: false, getBounds: () => ({ x: 20, y: 10, right: 36, bottom: 26, width: 16, height: 16 }) };
  Object.assign(picture, seen);
  const standing = { ...picture, ...seen, data: new Map(), depth: 40 };
  expect(sorted(standing)).toEqual([40]);
  expect(sorted(standing, picture)).toEqual([40]);
});

test('the tool stays in the hand between two pieces, and leaves it when the work ends', async () => {
  const { world, s, time, picture, clipKey } = await quarry();
  let answer!: (r: { ok: false; error: string }) => void;
  Object.assign(s, { act: () => new Promise((done) => { answer = done; }) });
  Object.assign(world, { ready: () => true, refreshNodes: vi.fn() });
  Object.assign(app.ui, { toast: vi.fn() });
  while (s.tick < s.state.player.busyUntil) s.advance(16);
  world.workTick(s);
  world.drawClip(time.now);
  expect(world.working).toBe(true);
  expect(world.showPlayer).toHaveBeenLastCalledWith(clipKey, expect.any(Number), true);
  expect(picture.visible).toBe(true);
  answer({ ok: false, error: 'Nothing is left here.' });
  await vi.waitFor(() => expect(world.working).toBe(false));
  expect(picture.visible).toBe(false);
});

test('a level front-layer tool is excluded from pool covers even as it moves', async () => {
  const { world, body, picture } = await quarry();
  const bounds = { x: 0, y: 0, right: 64, bottom: 64 };
  expect(picture.depth).toBeGreaterThan(body.depth);
  expect(Math.abs(picture.rotation)).toBe(0);
  // A second sprite at the same pose still covers the body, proving the tool's exclusion is by identity.
  const ordinary = Object.assign(Object.create(Object.getPrototypeOf(picture)) as typeof picture, picture, { texture: { key: 'test/bush' } });
  world.children.list.push(ordinary);
  const cover = [expect.objectContaining({ key: expect.stringMatching(/^test\/bush#/) })];
  expect(world.coversOf(body, bounds)).toEqual(cover);
  picture.x += 1;
  expect(world.coversOf(body, bounds)).toEqual(cover);
});

test('drawing another frame at the same tool depth does not queue another depth sort', async () => {
  const { world, time, s, body, depth } = await quarry();
  expect(depth).toHaveBeenCalledTimes(1);
  s.advance(16);
  world.drawClip(time.now + 16);
  expect(depth).toHaveBeenCalledTimes(1);
  body.depth += 1;
  s.advance(16);
  world.drawClip(time.now + 32);
  expect(depth).toHaveBeenCalledTimes(2);
});
