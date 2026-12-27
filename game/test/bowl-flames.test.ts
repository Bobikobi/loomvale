import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import map from '../../content/core/map.json';
import kit from '../../content/kit/core/kit.json';
import { readPng } from '../../tools/src/pngcache';
import castScale from '../src/generated/cast-scale.json';
import { BOWL_FLAMES, burnBowl, flameScale, stepBowl, WET_KEY, wetSize } from '../src/bowl-flames';
import { CAMPFIRE_SPLIT, EFFECTS } from '../src/effects';
import { FIRE_ANSWER_LOOK } from '../src/fire-answer';

const KIT = resolve(__dirname, '../../content/kit/core');
const sprites = kit.kit.sprites as unknown as Record<string, { file: string; w: number; h: number; emitters?: { at: [number, number] }[] }>;
const entry = (ref: string) => sprites[ref.replace('core/base-kit:', '')]!;

/** A texture with Phaser's rule that matters here: the first frame added becomes the one shown when none is named. */
function texture(key: string, frames: Record<string, [number, number, number, number]>) {
  const all = new Map(Object.entries(frames).map(([name, [cutX, cutY, cutWidth, cutHeight]]) => [name, { name, sourceIndex: 0, cutX, cutY, cutWidth, cutHeight }]));
  const tex = {
    key,
    firstFrame: '__BASE',
    has: (n: string) => all.has(n),
    get: (n?: string | number) => all.get(String(n ?? tex.firstFrame))!,
    add(name: string, sourceIndex: number, cutX: number, cutY: number, cutWidth: number, cutHeight: number) {
      if (all.has(name)) throw new Error(`${name} twice`);
      all.set(name, { name, sourceIndex, cutX, cutY, cutWidth, cutHeight });
      if (tex.firstFrame === '__BASE') tex.firstFrame = name;
    },
  };
  return tex;
}
function sprite(tex: ReturnType<typeof texture>, x: number, y: number, scale: number, flipX = false) {
  const s = {
    texture: tex, frame: tex.get('__BASE') ?? tex.get(0), x, y, scaleX: scale, scaleY: scale, flipX, depth: 7, visible: true, originY: 1,
    setFrame(n: string) { s.frame = s.texture.get(n); return s; },
    setOrigin(_: number, oy: number) { s.originY = oy; return s; },
    setFlipX(f: boolean) { s.flipX = f; return s; },
    setScale(a: number, b: number) { s.scaleX = a; s.scaleY = b; return s; },
    setPosition(a: number, b: number) { s.x = a; s.y = b; return s; },
    setDepth(d: number) { s.depth = d; return s; },
    setVisible(v: boolean) { s.visible = v; return s; },
  };
  return s;
}
const [fw, fh] = EFFECTS.campfire.frame;
const sheet = () => texture(EFFECTS.campfire.texture, Object.fromEntries(Array.from({ length: EFFECTS.campfire.frames }, (_, i) => [i, [(i % 8) * fw, Math.floor(i / 8) * fh, fw, fh] as [number, number, number, number]])));
const C = 'core/base-kit:props/lantern_post_stone_c';
const lit = (flipX = false, seed = 5) => {
  const tex = texture(C, { __BASE: [0, 0, 64, 192] });
  const post = sprite(tex, 100, 200, 0.25, flipX);
  const flames = sheet();
  const drawn: number[][] = [];
  const all: Record<string, ReturnType<typeof texture>> = { [flames.key]: flames };
  const textures = {
    exists: (k: string) => k in all,
    get: (k: string) => ({ get: (n: number) => ({ ...all[k]!.get(n), source: { image: k } }) }),
    createCanvas: (k: string) => Object.assign((all[k] = texture(k, {})), {
      getContext: () => ({ drawImage: (_: unknown, ...at: number[]) => drawn.push(at) }),
      refresh: () => undefined,
      setFilter: () => undefined,
    }),
  };
  const made = Object.assign(sprite(flames, 0, 0, 1), { scene: { textures }, setTexture(k: string, n: string) { made.texture = all[k]!; made.frame = all[k]!.get(n); return made; } });
  const b = burnBowl(post as never, () => made as never, seed, true)!;
  return { drawn, all, tex, post, flames, b, flame: b.flame as unknown as ReturnType<typeof sprite> };
};

const density = (ref: string) => (castScale as Record<string, { density: number }>)[ref]!.density;

describe('the fire in a stone fire bowl', () => {
  it('burns in every stone bowl the map stands, and in no other lamp', () => {
    const lamps = new Set(map.map.props.map((p) => p.sprite).filter((s) => s.includes('lantern_post_stone')));
    expect([...lamps].sort()).toEqual(Object.keys(BOWL_FLAMES).sort());
  });

  it('keeps the whole bowl and takes away only what stands over its back rim: the drawn flame', () => {
    for (const [ref, at] of Object.entries(BOWL_FLAMES)) {
      const { file, w } = entry(ref);
      const { data } = readPng(join(KIT, file));
      let stone = 0;
      let flame = 0;
      for (let y = 0; y < at.rim; y++) for (let x = 0; x < w; x++) {
        const [r, g, b, a] = data.subarray((y * w + x) * 4, (y * w + x) * 4 + 4) as unknown as [number, number, number, number];
        if (!a) continue;
        if (r > 150 && r > b + 60) flame++;
        else if (g > 0) stone++;
      }
      expect(flame, ref).toBeGreaterThan(50);
      expect(stone / flame, ref).toBeLessThan(0.1);
      expect(at.foot).toBeGreaterThan(at.rim);
    }
  });

  it('stands the loop on the coals: over the bowl at its middle, at the size set for the bowls, in front of it by a hair', () => {
    const { post, flame } = lit();
    expect(flame.scaleX).toBe(flameScale(post.scaleX));
    expect(flame.x).toBe(100 + 2 * 0.25);
    expect(flame.y).toBe(200 - (192 - 86) * 0.25);
    expect(flame.depth).toBeGreaterThan(post.depth);
    expect(flame.depth - post.depth).toBeLessThan(0.1);
    expect(lit(true).flame.x).toBe(100 - 2 * 0.25);
  });

  it('fills most of the bowl\'s mouth at its widest, and never stands wider than it', () => {
    const { data, width } = readPng(resolve(__dirname, '../public', EFFECTS.campfire.url));
    let widest = 0;
    for (let n = 0; n < EFFECTS.campfire.frames; n++) for (let y = CAMPFIRE_SPLIT.row - 10; y < CAMPFIRE_SPLIT.row; y++) {
      const xs = Array.from({ length: fw }, (_, x) => x).filter((x) => data[((Math.floor(n / 8) * fh + y) * width + (n % 8) * fw + x) * 4 + 3]);
      widest = Math.max(widest, xs[xs.length - 1]! - xs[0]! + 1);
    }
    for (const [ref, at] of Object.entries(BOWL_FLAMES)) {
      const { file, w } = entry(ref);
      const pic = readPng(join(KIT, file)).data;
      const row = Array.from({ length: w }, (_, x) => x).filter((x) => pic[(at.foot * w + x) * 4 + 3]);
      const share = (widest * flameScale(1 / density(ref)) * density(ref)) / (row[row.length - 1]! - row[0]! + 1);
      expect(share, ref).toBeGreaterThan(0.65);
      expect(share, ref).toBeLessThan(1);
    }
  });

  it('draws every pixel of the flame two screen pixels wide at the full view, in each bowl of the painted valley', () => {
    for (const ref of Object.keys(BOWL_FLAMES)) expect(flameScale(1 / density(ref)) * 12, ref).toBeCloseTo(2, 9);
    // the pixel valley draws the bowls on the world's own grid, and the flame with them
    expect(flameScale(0.25)).toBe(0.25);
  });

  it('shows the flame without the logs, and leaves the picture whole for whoever asks for it next', () => {
    const { tex, post, flames, flame } = lit();
    expect(post.frame).toMatchObject({ cutY: 75, cutHeight: 192 - 75 });
    expect(flame.frame).toMatchObject({ cutHeight: CAMPFIRE_SPLIT.row, cutWidth: fw });
    expect(tex.get().cutHeight).toBe(192);
    expect(flames.firstFrame).toBe('__BASE');
    // the land built again on the same textures
    expect(() => burnBowl(sprite(tex, 0, 0, 0.25) as never, () => sprite(flames, 0, 0, 1) as never, 1, true)).not.toThrow();
  });

  it('goes forward through the whole loop, two bowls apart, and is hidden with its post', () => {
    const { b, flame, post } = lit();
    const seen = Array.from({ length: EFFECTS.campfire.frames }, (_, i) => (stepBowl(b, i * EFFECTS.campfire.ms, true, 0), flame.frame.name));
    expect(new Set(seen).size).toBe(EFFECTS.campfire.frames);
    expect(lit(false, 400).b.phase).not.toBe(b.phase);
    post.setVisible(false);
    stepBowl(b, 0, true, 0);
    expect(flame.visible).toBe(false);
  });

  it('leaves every other piece, and a bowl without the loop\'s sheet, as it is drawn', () => {
    const tex = texture('core/base-kit:props/lantern_post', { __BASE: [0, 0, 64, 192] });
    expect(burnBowl(sprite(tex, 0, 0, 1) as never, () => { throw new Error('asked'); }, 1, true)).toBeUndefined();
    const bowl = sprite(texture(C, { __BASE: [0, 0, 64, 192] }), 0, 0, 1);
    expect(burnBowl(bowl as never, () => undefined, 1, true)).toBeUndefined();
    expect(bowl.frame.cutHeight).toBe(192);
  });

  it('gives the whole picture back when motion is turned off in play, and burns again when it is on', () => {
    const { b, flame, post } = lit();
    stepBowl(b, 100, false, 0);
    expect(flame.visible).toBe(false);
    expect(post.frame.cutHeight).toBe(192);
    stepBowl(b, 200, true, 0);
    expect(flame.visible).toBe(true);
    expect(post.frame.cutHeight).toBe(192 - 75);
  });

  it('never changes the post while it burns, and wears the sheet the night pool passes over: a body or a cover that beats draws the whole pool again on every frame (#1307)', () => {
    const { b, flame, post } = lit();
    const still = post.frame;
    for (let t = 0; t < 2000; t += 16) {
      stepBowl(b, t, true, 0);
      expect(post.frame).toBe(still);
    }
    expect(flame.texture.key).toBe(EFFECTS.campfire.texture);
  });

  it('is pressed down by rain by half of the camp fire\'s answer, a whole row at a time, on the same foot and middle', () => {
    const { b, flame, drawn, all } = lit();
    const row = CAMPFIRE_SPLIT.row;
    const lostAt = (t: number, rain: number) => (stepBowl(b, t, true, rain), flame.texture.key === WET_KEY ? Number(flame.frame.name.split('-')[1]) : 0);
    expect(lostAt(16, 0)).toBe(0);
    expect(all[WET_KEY], 'a dry day bakes nothing').toBeUndefined();
    const lost: number[] = [];
    for (let t = 32; t < 32 + 2 * FIRE_ANSWER_LOOK.easeMs; t += 16) {
      lost.push(lostAt(t, 1));
      // the cell is the dry flame's size, so the sprite and its copy over the night never change size
      expect([flame.frame.cutWidth, flame.frame.cutHeight]).toEqual([fw, row]);
    }
    const full = lost[lost.length - 1]!;
    expect(full).toBe(Math.round((row * FIRE_ANSWER_LOOK.rainHeight) / 2));
    expect(wetSize(full)).toEqual({ w: 38, h: 32 });
    lost.reduce((a, c) => (expect(c - a === 0 || c - a === 1).toBe(true), c), 0);
    // baked once, a cell for each frame at each height, standing on the cell's foot and at its middle
    expect(drawn).toHaveLength(full * EFFECTS.campfire.frames);
    for (const [, , , , x, y, w, h] of drawn as [number, number, number, number, number, number, number, number][]) {
      expect((y + h) % row).toBe(0);
      expect((x + w / 2) % fw).toBe(fw / 2);
      expect(h).toBeLessThan(row);
    }
    // the pool passes over a thing whose sheet is the scene's `fx-`; and when the rain is gone it is the dry loop again
    expect(WET_KEY.startsWith('fx-')).toBe(true);
    expect(lostAt(5000, 0)).toBe(0);
    expect(flame.texture.key).toBe(EFFECTS.campfire.texture);
  });

  it('answers a light rain by less than a heavy one', () => {
    const at = (rain: number) => { const { b, flame } = lit(); stepBowl(b, 5000, true, rain); return flame.frame.name; };
    expect(at(0.5)).toMatch(/^wet-4-/);
    expect(at(1)).toMatch(/^wet-8-/);
  });
});
