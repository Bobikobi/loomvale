import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type * as Phaser from 'phaser';
import { describe, expect, test } from 'vitest';

import { readPng } from '../../tools/src/pngcache';
import type { RoomSheet } from '../src/house-room';
import { COVER_DEPTH } from '../src/room-air';
import { burning, hearthAt, woodAt } from '../src/room-burn';
import { roomHour } from '../src/room-hours';
import { LAMP_LIT, type LitFrame, RoomLit, flamesLaid, glowTint, lampUp, lowShade } from '../src/room-lit';
import { GLOW_DEPTH, SHADE_DEPTH, STRIKE_DEPTH } from '../src/room-shade';

const d = JSON.parse(readFileSync(join(__dirname, '..', 'painted', 'rooms', 'maru-house.json'), 'utf8')) as RoomSheet;
type Said = (name: string, value: unknown) => void;
interface Quad { programManager: { programs: Record<string, { vao: unknown }> }; vertexBufferLayout: { buffer: unknown } }
interface Drawn { renderNode: Quad | null; frame: string; x: number; y: number; depth: number; blend: number; alpha: number; visible: boolean; tintTopLeft: number; config?: { setupUniforms(set: Said): void } }

function build(sheet: RoomSheet = d, tall = Math.max(...Object.values(d.formed!.frames).map(([, y, , h]) => y + h)) + 1, byDoor = true) {
  const made: Drawn[] = [];
  const thing = (frame: string, x: number, y: number, config?: Drawn['config']): Drawn => {
    const it: Record<string, unknown> & Drawn = { frame, x, y, depth: 0, blend: 0, alpha: 1, visible: true, tintTopLeft: 0xffffff, renderNode: config ? { programManager: { programs: {} }, vertexBufferLayout: { buffer: {} } } : null, ...(config && { config }) };
    const say = (key: string, as = key) => (v: unknown) => { it[as] = v; return it; };
    Object.assign(it, { setOrigin: () => it, setDisplaySize: () => it, setDepth: say('depth'), setBlendMode: say('blend'), setAlpha: say('alpha'), setVisible: say('visible'), setTint: say('tint', 'tintTopLeft'), setY: say('y') });
    made.push(it);
    return it;
  };
  const texture = { key: 'light', source: [{ width: 1024, height: tall }], setFilter: () => undefined, has: () => false, add: () => undefined };
  let close = (): void => undefined;
  const vaos: unknown[] = [];
  const freed: unknown[] = [];
  const scene = {
    events: { once: (_name: string, run: () => void) => void (close = run) },
    renderer: { glVAOWrappers: vaos, glWrapper: { updateVAO: () => undefined }, deleteBuffer: (b: unknown) => void freed.push(b) },
    textures: { exists: () => true, get: () => texture },
    add: { image: (x: number, y: number, _k: string, frame: string) => thing(frame, x, y), shader: (c: { name: string; setupUniforms(set: Said): void }, x: number, y: number) => thing(c.name, x, y, c) },
  };
  const lit = RoomLit.make(scene as unknown as Phaser.Scene, sheet, 17, { multiply: 2, add: 1, normal: 0 }, byDoor)!;
  const frame = (f: Partial<LitFrame>): LitFrame => ({ time: 9000, minute: 1260, night: 1, dark: 1, flash: 0, motion: true, ...f });
  const told = (it: Drawn): Record<string, unknown> => { const out: Record<string, unknown> = {}; it.config!.setupUniforms((k, v) => { out[k] = ArrayBuffer.isView(v) ? [...(v as Float32Array)] : v; }); return out; };
  return { made, lit, frame, told, vaos, freed, close: () => close(), of: (f: string) => made.filter((p) => p.frame.startsWith(f)) };
}

describe('a room lit by its flames', () => {
  test('in one frame a flame, its glow, its shades and its haze are as strong as each other', () => {
    const { lit, frame, of, told } = build();
    for (const time of [9000, 9016, 12_345, 20_500]) {
      lit.step(frame({ time }));
      const candles = of('room-alive').slice(-2).map((p) => told(p));
      candles.forEach((c, i) => {
        const light = (c.uBurn as number[])[0]!;
        expect(of(`glow:candle${i}`)[0]!.alpha).toBeCloseTo(light, 6);
        expect(of(`shade:candle${i}`).every((p) => Math.abs(p.alpha - light) < 1e-6)).toBe(true);
        expect((told(of('room-air')[0]!)['uFlame[0]'] as number[])[4 * (2 + i) + 2]).toBeCloseTo(light, 6);
      });
      expect(of('glow:fire')[0]!.alpha).toBe(lit.hearth.light);
    }
  });

  test('nothing is made after it is built, and the dark stays as it is while the flames move', () => {
    const { lit, frame, made, of } = build();
    const all = made.length;
    const dark = new Set<number>();
    for (let i = 0; i < 600; i++) { lit.step(frame({ time: 9000 + i * 16.7 })); dark.add(of('dark')[0]!.alpha); }
    expect(made).toHaveLength(all);
    expect([...dark]).toEqual([1]);
  });

  test('all shades lie under people, then all glows, then the air, its specks last and under a strike', () => {
    const { of, made } = build();
    for (const s of of('shade:')) expect(s.depth).toBeGreaterThan(COVER_DEPTH);
    expect(Math.max(...of('shade:').map((p) => p.depth))).toBeLessThan(SHADE_DEPTH);
    expect(of('glow:').every((p) => p.depth === GLOW_DEPTH && p.blend === 17)).toBe(true);
    expect(of('room-air')[0]!.depth).toBeGreaterThan(GLOW_DEPTH);
    expect(of('speck').length).toBeLessThanOrEqual(40);
    expect(Math.max(...made.map((p) => p.depth))).toBeLessThan(STRIKE_DEPTH);
  });

  test('by day no glow, no dark and no shade of a flame is drawn, and the things still touch the floor', () => {
    const { lit, frame, of } = build();
    lit.step(frame({ night: 0, dark: 0, minute: 780 }));
    expect([...of('glow:'), ...of('dark'), ...of('shade:fire'), ...of('shade:candle')].some((p) => p.visible)).toBe(false);
    expect(of('shade:touch').every((p) => p.visible)).toBe(true);
  });

  test('the things lit by their form lie under their own shades and under people, each with its flame, and by day not at all', () => {
    const { lit, frame, of } = build();
    expect(of('form:').map((p) => p.frame).sort()).toEqual(Object.keys(d.formed!.frames).sort());
    for (const f of of('form:')) {
      const on = f.frame.split('/')[0]!.split('@')[1];
      const shade = of('shade:').filter((s) => s.frame.split('@')[1] === on);
      expect(f.depth).toBeGreaterThan(COVER_DEPTH);
      if (shade.length) expect(f.depth).toBeLessThan(Math.min(...shade.map((s) => s.depth)));
      expect(f.depth).toBeLessThan(SHADE_DEPTH);
    }
    lit.step(frame({}));
    for (const f of of('form:fire')) expect(f.alpha).toBeCloseTo(0.7 + 0.3 * lit.hearth.light, 6);
    lit.step(frame({ night: 0, dark: 0, minute: 780 }));
    expect(of('form:').some((p) => p.visible)).toBe(false);
  });

  test('a sheet of an older file than its rows has no such things, and the room is lit all the same', () => {
    const { lit, of } = build(d, 473);
    expect(lit).toBeDefined();
    expect(of('form:')).toHaveLength(0);
  });

  test('a low fire throws the soft shades in place of the sharp ones', () => {
    const { lit, frame, of } = build();
    lit.step(frame({ minute: 1260 }));
    expect([of('shade:fire:low')[0]!.visible, of('shade:fire:left')[0]!.visible]).toEqual([false, true]);
    lit.step(frame({ minute: 240 }));
    expect(of('shade:fire:low')[0]!.alpha).toBeGreaterThan(of('shade:fire:left')[0]!.alpha);
    expect([lowShade(1), lowShade(0.3)]).toEqual([0, 1]);
    expect(glowTint(1)).toBe(0xffffff);
  });

  test('without motion it is one still picture', () => {
    const { lit, frame, made, told } = build();
    const all = () => made.map((p) => [p.x, p.y, p.alpha, p.visible, p.config && told(p)]);
    lit.step(frame({ time: 1000, motion: false }));
    const was = all();
    lit.step(frame({ time: 77_000, motion: false }));
    expect(all()).toEqual(was);
  });

  test('rows of an older file, kept by a browser, leave the room lit as the others: its door still opens', () => {
    for (const gone of ['dark', 'before', 'noise']) {
      const { [gone]: _, ...frames } = d.light!.frames;
      expect(build({ ...d, light: { ...d.light!, frames } }).lit, gone).toBeUndefined();
    }
  });

  test('a storm by day leaves the floor darker than a clear day, however high the lamps are', () => {
    const painted = readPng(join(__dirname, '..', 'painted', 'rooms', 'maru-house.png'));
    const light = readPng(join(__dirname, '..', 'painted', 'rooms', 'maru-house.light.png'));
    // a picture of the file at a place of the room, which it is laid on at twice its size: its colour as far as it covers
    const at = (name: string, x: number, y: number, c: number): number => {
      const [fx, fy, w, h, atX, atY] = d.light!.frames[name]!;
      const [u, v] = [Math.floor((x - atX) / 2), Math.floor((y - atY) / 2)];
      if (u < 0 || v < 0 || u >= w || v >= h) return 0;
      const i = 4 * ((fy + v) * light.width + fx + u);
      return (light.data[i + c]! * light.data[i + 3]!) / 255 ** 2;
    };
    const veil = (x: number, y: number): number => light.data[4 * ((d.light!.frames.dark![1] + Math.floor(y / 2)) * light.width + d.light!.frames.dark![0] + Math.floor(x / 2)) + 3]! / 255;
    const glows = Object.keys(d.light!.frames).filter((n) => n.startsWith('glow:'));
    // every flame at its fullest and no shade of a thing counted, so the room is never brighter than this
    const floor = (dark: number, laid: number): number => {
      const all: number[] = [];
      for (let y = d.light!.wall; y < d.size[1] - 1; y += 3) for (let x = 0; x < d.size[0] - 1; x += 3) {
        let [now, day] = [0, 0];
        [0.2126, 0.7152, 0.0722].forEach((part, c) => {
          const own = part * painted.data[4 * ((d.room[1] + y) * painted.width + d.room[0] + x) + c]!;
          day += own;
          now += glows.reduce((v, n) => v * (1 + laid * at(n, x, y, c)), own * (1 - dark * veil(x, y) + dark * at('dark', x, y, c)));
        });
        if (day > 0) all.push(now / day);
      }
      return all.sort((a, b) => a - b)[all.length >> 1]!;
    };
    expect(floor(0.4, flamesLaid(0.4, 1))).toBeLessThan(1);
    // laid by the lamps alone, as it was
    expect(floor(0.4, 1)).toBeGreaterThan(1);
  });

  test('no step shows at dusk or at dawn: between two minutes nothing in the room comes or goes at once, and a full night is as it was', () => {
    const { lit, frame, made } = build();
    let was: number[] | undefined;
    // a minute of the clock is 1/120 of the dark
    for (let i = 0; i <= 120; i++) {
      const dark = i / 120;
      lit.step(frame({ dark, night: flamesLaid(dark, dark), minute: 1140 + i, look: roomHour(1080, { x: 0, y: 60, w: 240, h: 120 }, { x: 100, y: 40 }, 1, dark) }));
      const now = made.map((p) => (p.visible ? p.alpha : 0));
      if (was) expect(Math.max(...now.map((v, k) => Math.abs(v - was![k]!))), `${dark}`).toBeLessThan(0.04);
      was = now;
    }
    expect([flamesLaid(LAMP_LIT, LAMP_LIT), lampUp(0.5 + 1e-9)]).toEqual([0, 1]);
    for (const dark of [0.6, 0.775, 1]) expect(flamesLaid(dark, dark)).toBe(dark);
  });

  test('the street door blows on the flames, and the way up from the cellar does not', () => {
    const gusts = (byDoor: boolean): number => {
      const { lit, frame, of, told } = build(d, undefined, byDoor);
      let most = 0;
      for (let time = 9000; time < 12_000; time += 50) {
        lit.step(frame({ time }));
        most = Math.max(most, told(of('room-air')[0]!).uGust as number);
        if (!byDoor) expect({ ...lit.hearth }).toEqual(hearthAt(burning(), time, woodAt(d.fire.open!.wood, 1260), true));
      }
      return most;
    };
    expect(gusts(true)).toBeGreaterThan(0.5);
    expect(gusts(false)).toBe(0);
  });

  test('what the engine made for its small programs goes with the visit, and nobody else’s does', () => {
    const { made, vaos, freed, close } = build();
    const shaders = made.filter((p) => p.config);
    expect(shaders).toHaveLength(5);
    const other = {};
    vaos.push(other);
    const buffers = shaders.map((p) => p.renderNode!.vertexBufferLayout.buffer);
    let gone = 0;
    for (const p of shaders) {
      const vao = { destroy: () => gone++ };
      vaos.push(vao);
      p.renderNode!.programManager.programs.drawn = { vao };
    }
    // the engine destroys the shaders first
    for (const p of shaders) p.renderNode = null;
    close();
    expect(vaos).toEqual([other]);
    expect(gone).toBe(5);
    expect(new Set(freed)).toEqual(new Set(buffers));
  });
});
