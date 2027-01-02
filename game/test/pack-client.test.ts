/**
 * A fall's box, the 3D door's legacy prompt, and the classic scene's individual pickups.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type State, newState, packsAt, step } from '@game/kernel';
import { fallLines } from '../src/ui/ui';
import { describe as describeEvent } from '../src/text';
import { dropMotion, scatterPack } from '../src/pack-scatter';
import { PackLayer } from '../src/scenes/packs';
import { T } from '../src/config';
import { packAt } from '../src/targets';
import { loadBundle } from '../../tools/test/helpers/world';

let b: Bundle;
beforeAll(() => {
  b = loadBundle();
});

function started(): State {
  const r = step(b, newState(b, 922), { t: 'start', race: 'core/human', name: 'Eye' }, 0);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

describe('the box after a fall', () => {
  test('says "You died." and, when the outing left a pack, "Your pack lies where you died."', () => {
    const lines = fallLines(b as never, 'core/town-square', [{ item: 'core/berry', qty: 2 }]);
    expect(lines[0]).toBe('You died.');
    expect(lines).toContain('Your pack lies where you died.');
    expect(lines.join(' ')).not.toContain('gone');
    expect(lines.join(' ')).not.toContain('dark');
  });

  test('says there was nothing to lose, and names no pack, when the outing brought nothing', () => {
    const lines = fallLines(b as never, 'core/town-square', []);
    expect(lines[0]).toBe('You died.');
    expect(lines.join(' ')).not.toContain('pack');
    expect(lines.join(' ')).toContain('nothing is lost');
  });

  test('has no em dash (the game\'s text rule)', () => {
    for (const lost of [[], [{ item: 'core/berry', qty: 1 }]]) expect(fallLines(b as never, 'core/town-square', lost).join(' ')).not.toContain('—');
  });
});

describe('the 3D door target that takes the pack', () => {
  /** A state with one pack lying on a tile beside the player, laid at tick 1000. */
  function withPack(): { s: State; tile: [number, number]; stand: [number, number]; until: number } {
    const s = started();
    const tile: [number, number] = [s.player.at[0] + 1, s.player.at[1]];
    const until = 1000 + b.params.day_length_ms;
    s.player.packs = [{ id: 4, at: tile, items: { 'core/berry': 2 }, until }];
    return { s, tile, stand: [s.player.at[0], s.player.at[1]], until };
  }

  test('"Take your pack" on the pack\'s tile, and nowhere else, while its day lasts', () => {
    const { s, tile, stand, until } = withPack();
    expect(packAt(s, 2000, stand, tile)).toMatchObject({ label: 'Take your pack', tile, action: { t: 'takepack', pack: 4, at: stand } });
    expect(packAt(s, 2000, stand, stand)).toBeUndefined();
    // the tick its day is over it is not offered, and the kernel does not draw it either
    expect(packAt(s, until - 1, stand, tile)).toBeDefined();
    expect(packAt(s, until, stand, tile)).toBeUndefined();
    expect(packsAt(s, until)).toHaveLength(0);
  });

  test('its action is one the kernel allows: the berries go into the bag and the pack is gone', () => {
    const { s, tile, stand } = withPack();
    const target = packAt(s, 2000, stand, tile)!;
    const r = step(b, s, target.action, 2000);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.player.bag['core/berry']).toBe((s.player.bag['core/berry'] ?? 0) + 2);
    expect(r.state.player.packs).toBeUndefined();
  });
});

describe('the finds on the ground', () => {
  function layer(): PackLayer {
    const image = (x: number, y: number, key: string) => ({
      x, y, visible: true, alpha: 1, rotation: 0, originX: 0.5, originY: 0.5,
      depth: 0, displayWidth: 0, displayHeight: 0, texture: { key }, setData() { return this; }, setScale() { return this; }, setOrigin() { return this; },
      setPosition(x: number, y: number) { this.x = x; this.y = y; return this; },
      setRotation(rotation: number) { this.rotation = rotation; return this; },
      setDisplaySize(w: number, h: number) { this.displayWidth = w; this.displayHeight = h; return this; },
      setDepth(depth: number) { this.depth = depth; return this; }, setVisible() { return this; }, destroy() {},
    });
    return new PackLayer({ add: { image } } as never, b);
  }

  test('a tap takes one of five items and the other four stay put until tapped', () => {
    let s = started();
    const at = s.player.at;
    s.player.bag = {};
    s.player.packs = [{ id: 4, at, items: { 'core/berry': 4, 'core/stone': 1 }, until: b.params.day_length_ms }];
    const shown = layer();
    shown.refresh(s, 2000);
    const original = shown.items;
    expect(original).toHaveLength(5);
    const [first] = original;
    const distant: [number, number] = [at[0] + 2, at[1]];
    expect(shown.tap(first!.x, first!.y, 2000, distant)).toBeUndefined();
    expect(original.map((drop) => drop.item).sort()).toEqual(['core/berry', 'core/berry', 'core/berry', 'core/berry', 'core/stone']);
    for (const [i, drop] of original.entries()) {
      const action = shown.tap(drop.x, drop.y, 2000, at)!;
      expect(action).toMatchObject({ t: 'takepackitem', pack: 4, index: drop.index });
      const r = step(b, s, action, 2000);
      if (!r.ok) throw new Error(r.error);
      s = r.state;
      shown.refresh(s, 2000);
      expect(shown.items).toEqual(original.slice(i + 1));
    }
    expect(s.player.packs).toBeUndefined();
    expect(s.player.bag).toMatchObject({ 'core/berry': 4, 'core/stone': 1 });
  });

  test('taps use a large drop’s radius at the current drawn middle', () => {
    const s = started();
    const at = s.player.at;
    s.player.packs = [{ id: 4, at, items: { 'core/berry': 1 }, until: b.params.day_length_ms }];
    const shown = layer();
    shown.refresh(s, 0);
    const drop = shown.items[0]!;
    const picture = shown.lyingAt(drop.pack, drop.index)!.image!;
    Object.assign(drop, { size: 1 });
    picture.setDisplaySize(T / 4, T / 4).setPosition((drop.x + 0.5) * T, drop.y * T);
    expect(shown.tap(drop.x + 1.1, drop.y, 0, at)?.index).toBe(drop.index);
  });

  test('different pack ids give different layouts of separated finds on open tiles within three tiles', () => {
    const from: [number, number] = [10, 10];
    const open = (x: number, y: number) => x !== 9 && y !== 11;
    for (const count of [5, 64]) {
      const spots = scatterPack(4, from, count, open);
      expect(spots).toHaveLength(count);
      expect(scatterPack(4, from, count, open)).toEqual(spots);
      expect(scatterPack(5, from, count, open)).not.toEqual(spots);
      for (const [i, spot] of spots.entries()) {
        expect(open(Math.floor(spot.x), Math.floor(spot.y))).toBe(true);
        const distance = Math.hypot(spot.x - 10.5, spot.y - 10.5);
        expect(distance).toBeGreaterThanOrEqual(1);
        expect(distance).toBeLessThanOrEqual(3);
        for (const other of spots.slice(i + 1)) {
          expect(Math.max(Math.abs(other.x - spot.x), Math.abs(other.y - spot.y))).toBeGreaterThanOrEqual(spot.size);
        }
      }
    }
  });

  test('the fountain leaves the body, touches, bounces and comes to rest within one second', () => {
    const from: [number, number] = [10, 10];
    for (const spot of scatterPack(4, from, 5, () => true)) {
      const motion = dropMotion(from, spot);
      expect(motion.at(0)).toMatchObject({ x: 10.5, y: 10.5, done: false });
      expect(motion.at(motion.touchMs)).toMatchObject({ lift: 0, touched: true });
      expect(motion.at(motion.touchMs + 40).lift).toBeGreaterThan(0);
      expect(motion.at(1000)).toMatchObject({ x: spot.x, y: spot.y, lift: 0, done: true });
    }
  });

  test('only a live burst puts a find in flight, and it plays once per pack', () => {
    const s = started();
    const at = s.player.at;
    s.player.packs = [{ id: 4, at, items: { 'core/berry': 1 }, until: b.params.day_length_ms }];
    const shown = layer();
    shown.refresh(s, 0);
    const [drop] = shown.items;
    const tap = () => shown.tap(drop!.x, drop!.y, 1000, at);
    expect(tap()?.index).toBe(0);
    shown.burst(4, 0);
    expect(tap()).toBeUndefined();
    shown.frame(1000);
    expect(tap()?.index).toBe(0);
    shown.burst(4, 1000);
    expect(tap()?.index).toBe(0);
  });
});

describe('the toast of taking the pack', () => {
  test('lists what came back, and says so when nothing was fit to keep', () => {
    const s = started();
    const full = describeEvent(b, s, { e: 'unpack', pack: 1, items: [{ item: 'core/berry', qty: 2 }] });
    expect(full?.text).toMatch(/^You take your pack: \+2 /);
    expect(full?.tone).toBe('good');
    expect(describeEvent(b, s, { e: 'unpack', pack: 1, items: [] })?.tone).toBe('info');
    const single = describeEvent(b, s, { e: 'unpack', pack: 1, index: 4, items: [{ item: 'core/berry', qty: 1 }] });
    expect(single?.text).toMatch(/^\+1 /);
    expect(single?.icon).toBe(b.items['core/berry']?.sprite);
    expect(describeEvent(b, s, { e: 'unpack', pack: 1, index: 4, items: [] })?.text).toBe('That find spoiled.');
  });
});
