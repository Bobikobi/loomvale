import { expect, test, vi } from 'vitest';

import { app } from '../src/app';
import { PaintedMount } from '../src/painted';
import { PaintedBlades } from '../src/painted-blades';
import type { SeatRequest } from '../src/painted-seat-bake';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : stub), apply: () => stub });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? stub)), has: () => true });
});

test('a stump takes its cached contact shade on the turn frame and bakes a missing shade after the pause', () => {
  const ref = 'core/base-kit:props/tree_oak';
  const stump = 'core/base-kit:props/oak_stump';
  const draw = (key: string) => ({
    texture: { key }, frame: { texture: { key }, name: '__BASE', cutHeight: 2 },
  });
  const img = { active: true, x: 0, y: 0, ...draw(ref) };
  const tree = { id: 'oak', ref, stump, x: 0, y: 0, img };
  const shadeImage = { setOrigin: () => shadeImage, setScale: () => shadeImage, setFlipX: () => shadeImage,
    setRotation: () => shadeImage, setDepth: () => shadeImage, setBlendMode: () => shadeImage,
    setTint: () => shadeImage, setVisible: () => shadeImage, setData: () => shadeImage,
  };
  const shade = vi.fn((_key: string) => shadeImage);
  const time = { now: 5000 };
  const cached = new Set<string>([`painted:log-seat:${stump}|__BASE`]);
  const world = { time, player: { texture: { key: 'player' } }, nodes: new Map([[tree.id, img]]), noCast: new Set(), textures: { exists: (key: string) => cached.has(key) }, add: { image: (_x: number, _y: number, key: string) => shade(key) } };
  const makeSeat = vi.fn();
  const maskOf = vi.fn(() => ({ w: 2, h: 2, d: new Uint8Array(4) }));
  const seats = new Map();
  const blades = Object.assign(Object.create(PaintedBlades.prototype) as object, {
    world, seats, maskOf, makeSeat,
  });
  const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
    world, blades, trees: new Map([[tree.id, tree]]), bark: { had: (key: string) => key, stepCarried: () => false },
    stumps: new Set(), uncoloured: new Set(), hold: new Set(), seated: new Map(), rootTop: new Map([[stump, 0]]),
    kitTrees: [img], treeByImage: new Map([[img, tree]]), turnedStumps: [], onStone: () => false, herSpot: () => img, seatsAt: time.now,
  }) as unknown as PaintedMount;
  const step = (mount as unknown as { stepKitTrees(): void }).stepKitTrees.bind(mount);
  const old = app.painted;
  app.painted = mount;
  try {
    const turn = (key: string): void => {
      Object.assign(img, draw(mount.nodeSkin(tree.id, key, img.x, img.y)));
      step();
    };
    turn(stump);
    expect(shade).toHaveBeenCalledExactlyOnceWith(`painted:log-seat:${stump}|__BASE`);
    expect(makeSeat).not.toHaveBeenCalled();
    expect(maskOf).not.toHaveBeenCalled();

    // Repeat the fall with a cold cache.
    cached.clear();
    seats.clear();
    turn(ref);
    turn(stump);
    time.now += 999;
    step();
    expect(shade).toHaveBeenCalledTimes(1);
    expect(makeSeat).not.toHaveBeenCalled();
    time.now++;
    step();
    expect(makeSeat).toHaveBeenCalledTimes(1);
    expect(shade).toHaveBeenCalledTimes(2);
  } finally {
    app.painted = old;
  }
});

function spriteSeatRig(value?: string) {
  const postMessage = vi.fn<(request: SeatRequest, transfer?: Transferable[]) => void>();
  const has = vi.fn(() => false);
  const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
    seatsEnabled: true, tiles: {}, hold: { has }, baseMode: true,
    world: { textures: {} }, bakeWorker: { postMessage }, x0: 0, y0: 0,
    scene: { width: 120, height: 120 }, bundle: { sprites: {}, resources: {} }, seatSequence: 0,
    seatsOfSprite: new WeakMap(), seatWaiting: new Map(), seatSprites: new Map(),
    seatArt: new Map(), seatUpdates: new Set(), seatsOfPiece: new Map([[1, {}]]), treeByPiece: new Map(),
  }) as unknown as PaintedMount;
  const getData = vi.fn((key: string) => key === value ? 'round' : undefined);
  const sprite = {
    x: 10, y: 10, originX: 0, originY: 0, displayWidth: 5, displayHeight: 5,
    rotation: 0, flipX: false, active: true, texture: { key: 'rock' },
    frame: { name: '__BASE', cutWidth: 20, cutHeight: 20, source: { image: {} } },
    once: vi.fn(), getData,
  };
  return { mount, sprite, getData, has, postMessage, image: sprite as unknown as Parameters<PaintedMount['seatSprite']>[0] };
}

test('a matching built kit pose skips the worker and a moved pose keeps the content id', async () => {
  const { mount, sprite, image, getData, postMessage } = spriteSeatRig();
  const id = 'sprite:resource:map-rock#0';
  getData.mockImplementation((key) => key === 'seatId' ? id : undefined);
  mount.builtSeats = {
    files: {}, bounds: {},
    kit: { [id]: { source: {
      id, kind: 'rock', art: 'sprite:rock:__BASE', x: 40, y: 40, w: 20, h: 20, sx: 0, sy: 0, sw: 20, sh: 20,
      flip: false, movable: true, rest: 'round', keepFrame: false,
      placement: 'sprite:rock:__BASE:40,40,20,20,0,0,0,0,round,1,0',
      kitTint: 'sprite:rock:__BASE:40,40,20,20,0,0,0,0,round,1,0',
    } } },
  };
  const bitmap = vi.fn(async () => ({}));
  vi.stubGlobal('createImageBitmap', bitmap);
  try {
    mount.seatSprite(image);
    expect(bitmap).not.toHaveBeenCalled();
    expect(postMessage).not.toHaveBeenCalled();
    sprite.x++;
    mount.seatSprite(image);
    await Promise.resolve();
    await Promise.resolve();
    const changes = postMessage.mock.calls.flatMap(([msg]) => 'seatChange' in msg ? [msg.seatChange] : []);
    expect(changes).toMatchObject([{ id, off: false, source: { id, x: 44 } }]);
  } finally {
    vi.unstubAllGlobals();
  }
});

test('caster seat queries reuse the availability checked at setup', () => {
  const { mount, has } = spriteSeatRig();
  const tree = { name: 'woods-tree' } as Parameters<PaintedMount['spriteHasSeat']>[0];
  vi.stubGlobal('Worker', class {});
  vi.stubGlobal('OffscreenCanvas', class {});
  vi.stubGlobal('createImageBitmap', vi.fn());
  try {
    expect(mount.spriteHasSeat(tree)).toBe(true);
    expect(mount.pieceHasSeat(1)).toBe(true);
    expect(has).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

test('stationary sprite refreshes skip reading the source and building placement strings', async () => {
  const { mount, sprite, image, getData, postMessage } = spriteSeatRig();
  const key = vi.spyOn(String.prototype, 'replace');
  const textureKeyReads = () => key.mock.calls.filter(([pattern]) => String(pattern) === '/^seat[\\da-f]+:/').length;
  vi.stubGlobal('Worker', class {});
  vi.stubGlobal('OffscreenCanvas', class {});
  vi.stubGlobal('createImageBitmap', async () => ({}));
  try {
    mount.seatSprite(image);
    await Promise.resolve();
    await Promise.resolve();
    const calls = textureKeyReads();
    const dataReads = getData.mock.calls.length;
    expect(calls).toBe(1);
    mount.seatSprite(image);
    mount.seatSprite(image);
    expect(textureKeyReads()).toBe(calls);
    expect(getData).toHaveBeenCalledTimes(dataReads);
    const outside = { ...sprite, x: 300 } as unknown as typeof image;
    mount.seatSprite(outside);
    expect(textureKeyReads()).toBe(calls);
    expect(postMessage.mock.calls.filter(([msg]) => 'seatChange' in msg)).toHaveLength(1);
  } finally {
    key.mockRestore();
    vi.unstubAllGlobals();
  }
});

test('a kit prop that takes a cut of the painting is seated by the cut, not by the kit picture it was made with', async () => {
  const { mount, sprite, image, postMessage } = spriteSeatRig();
  vi.stubGlobal('Worker', class {});
  vi.stubGlobal('OffscreenCanvas', class {});
  vi.stubGlobal('createImageBitmap', async () => ({}));
  try {
    sprite.texture = { key: 'core/base-kit:props/rubble' };
    mount.seatSprite(image);
    const wear = (mount as unknown as { wearCut(o: typeof image): boolean }).wearCut.bind(mount);
    expect(wear(image), 'a land with no cuts').toBe(false);
    Object.assign(mount, { cuts: { dress: (o: typeof sprite) => {
      o.texture = { key: 'cut10:core/base-kit:props/rubble' };
      o.displayWidth = 3;
      return true;
    } } });
    expect(wear(image)).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    const seated = postMessage.mock.calls.flatMap(([msg]) => 'seatChange' in msg && msg.seatChange.source ? [msg.seatChange.source] : []);
    expect(seated).toHaveLength(1);
    expect(seated[0]).toMatchObject({ art: 'sprite:cut10:core/base-kit:props/rubble:__BASE', kind: 'rubble', w: 12 });
  } finally {
    vi.unstubAllGlobals();
  }
});

test.each(['lain', 'seatGroundOnly'])('keeps the original art for a pick-up (%s) and still seats its ground', async (marker) => {
  const { mount, image, postMessage } = spriteSeatRig(marker);
  vi.stubGlobal('Worker', class {});
  vi.stubGlobal('OffscreenCanvas', class {});
  vi.stubGlobal('createImageBitmap', async () => ({}));
  try {
    mount.seatSprite(image);
    await Promise.resolve();
    await Promise.resolve();
    const request = postMessage.mock.calls.find(([msg]) => 'seatChange' in msg)?.[0];
    const source = request && 'seatChange' in request ? request.seatChange.source : undefined;
    expect(source).toMatchObject({ movable: true, art: 'sprite:rock:__BASE' });
    expect(source?.kitTint).toBeUndefined();
    expect(mount.spriteHasSeat(image)).toBe(true);
    mount.seatSprite(image, false);
    expect(postMessage).toHaveBeenLastCalledWith({ seatChange: { id: source?.id, off: true, forget: false } });
  } finally {
    vi.unstubAllGlobals();
  }
});
