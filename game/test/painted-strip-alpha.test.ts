import { afterEach, describe, expect, it, vi } from 'vitest';
import { PaintedMount } from '../src/painted';
import { OccIndex } from '../src/painted-occlude';
import { sheetAlpha } from '../src/sheet-alpha';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

function sprite(key: string, x: number) {
  const source = { image: { key, width: 16, height: 20 } };
  const frame = { source, cutX: 0, cutY: 0, cutWidth: 16, cutHeight: 20 };
  const texture = { key, getFrameNames: () => ['0'], get: () => frame };
  return { texture, frame, x, y: 25, originX: 0.5, originY: 1, scaleX: 1, scaleY: 1, displayWidth: 16, displayHeight: 20, depth: 25, flipX: false, visible: true };
}

function fakeScene() {
  const player = sprite('painted:figure', 50);
  const lynx = sprite('painted:lynx-idle-down', 50);
  const bush = sprite('core/base-kit:props/bush_berry', 90);
  const contact = sprite('painted:contact-6-1', 50);
  const list = [player, lynx, { ...lynx, x: 49 }, bush, sprite('fx-smoke', 50), sprite('senses-glint', 50), contact];
  const unit = { x: 0, y: 0, w: 512, h: 512 };
  const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
    occ: new OccIndex({ format: 1, scene: 'test', rects: [[180, 80, 40, 32, 129]] }, [unit]),
    origin: [0, 0],
    world: { player, children: { list } },
    contact,
    actorKeys: new Map(),
    actorAsks: new WeakMap(),
    stripWant: new Set(),
    stripAsk: new Set(),
    stripImgs: new Map(),
    unitImgs: new Map(),
    boxes: new Map(),
    boxQueue: [],
    boxQueued: new Set(),
    boxDraining: false,
  });
  const pending: (() => void)[] = [];
  const reads: string[] = [];
  vi.stubGlobal('requestIdleCallback', (cb: () => void) => pending.push(cb));
  vi.stubGlobal('document', {
    createElement: () => ({
      getContext: () => {
        let key: string;
        return {
          drawImage: (image: { key: string }) => { key = image.key; },
          getImageData: (_x: number, _y: number, w: number, h: number) => {
            reads.push(key);
            return { data: new Uint8ClampedArray(w * h * 4).fill(255) };
          },
        };
      },
    }),
  });
  return {
    bush, lynx, pending, reads,
    step: () => (mount as unknown as { stepStrips(): void }).stepStrips(),
    asked: (o: ReturnType<typeof sprite>) => { list.splice(0, list.length, o); (mount as unknown as { stepStrips(): void }).stepStrips(); return mount.stripWant.size; },
    queued: () => mount.boxQueue.map((tex: { key: string }) => tex.key),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('painted strips sheet readback', () => {
  it('reads the figure immediately and queues each sheet requested by a strip once', () => {
    const { pending, reads, step, queued } = fakeScene();
    step();
    if (process.env['TRACE_STRIP_ALPHA'] === '1') console.log(JSON.stringify({ immediate: reads, queued: queued() }));
    expect(reads).toEqual(['painted:figure']);
    expect(queued()).toEqual(['painted:lynx-idle-down']);
    expect(pending).toHaveLength(1);
    pending.shift()!();
    expect(reads).toEqual(['painted:figure', 'painted:lynx-idle-down']);
    expect(pending).toHaveLength(0);
    step();
    expect(queued()).toEqual([]);
  });

  it('registers a sheet later when its object moves behind a strip', () => {
    const { bush, pending, reads, step, queued } = fakeScene();
    step();
    bush.x = 50;
    step();
    expect(queued()).toEqual(['painted:lynx-idle-down', 'core/base-kit:props/bush_berry']);
    pending.shift()!();
    expect(reads).toEqual(['painted:figure', 'painted:lynx-idle-down']);
    expect(pending).toHaveLength(1);
    pending.shift()!();
    expect(reads).toEqual(['painted:figure', 'painted:lynx-idle-down', 'core/base-kit:props/bush_berry']);
    expect(pending).toHaveLength(0);
  });

  it('uses alpha the shadow pass has already read without queuing or reading it again', () => {
    const { lynx, pending, reads, step, queued } = fakeScene();
    sheetAlpha(lynx.frame.source.image as unknown as CanvasImageSource);
    step();
    expect(reads).toEqual(['painted:lynx-idle-down', 'painted:figure']);
    expect(queued()).toEqual([]);
    expect(pending).toHaveLength(0);
  });
});

/** a bush drawn as a mesh is the painting's own piece: read as an actor, the meshes of one town view had 324 strips of the walls drawn, about 93 draws a frame (#1767) */
describe('who asks for the walls\' strips', () => {
  it('a body does; a bush of the painting does not, as its sprite or as its mesh', () => {
    const { asked } = fakeScene();
    expect(asked(sprite('painted:lynx-idle-down', 50))).toBe(1);
    expect(asked(sprite('painted:wind@0,0', 50))).toBe(0);
    expect(asked(sprite('painted:clumpmesh@0,0', 50))).toBe(0);
  });
});
