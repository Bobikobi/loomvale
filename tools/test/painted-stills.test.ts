import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EFFECTS } from '../../game/src/effects';
import { FlameOutline, flameWood } from '../../game/src/flame-outline';
import { BEATS_AT_START, FADES_LEFT, FLAMES_AGAIN, LIT_SO_FAR, NOTE_FADES, holds, meanOf, notTaken, solidOn } from '../src/painted-stills';
import { knownHolds } from '../src/pixel-compare';
import { byPage, dayFor, MAX_STILLS, minuteOf, pageQuery, readSize, readStills } from '../src/still-list';

const one = { name: 'noon', at: [18, 3], hour: '13:00' };

describe('the list of scenes', () => {
  it('fills in a clear, still day', () => {
    expect(readStills([one])).toEqual([{ ...one, sky: 'clear', cloud: 0, light: 'none', fire: undefined, hearths: [], camp: [], restored: [], race: 'human', wake: 'west-bank', facing: 'down', done: false, bag: [], carry: false, switches: [], hold: [], moving: false }]);
  });
  it.each([
    ['no list', {}, /array/],
    ['an empty list', [], /at least one/],
    ['too many', Array.from({ length: MAX_STILLS + 1 }, (_, i) => ({ ...one, name: `s${i}` })), /at most/],
    ['a name that is a path', [{ ...one, name: '../x' }], /name/],
    ['a name twice', [one, one], /twice/],
    ['half a tile', [{ ...one, at: [18.5, 3] }], /tile/],
    ['an hour past midnight', [{ ...one, hour: '24:00' }], /HH:MM/],
    ['a day before the first', [{ ...one, day: -1 }], /day/],
    ['a sky the game has not', [{ ...one, sky: 'snow' }], /sky/],
    ['a misspelt field', [{ ...one, lihgt: 'torch' }], /lihgt/],
    ['a camp piece with no owner', [{ ...one, camp: ['campfire'] }], /camp/],
    ['a word the tool sets itself', [{ ...one, switches: ['sky=rain'] }], /not a trial's switch/],
    ['a switch that smuggles a second word', [{ ...one, switches: ['racefx=2&hold=fog'] }], /switches/],
    ['a way nobody faces', [{ ...one, facing: 'north' }], /facing/],
    ['a race nobody is', [{ ...one, race: 'dwarf' }], /race/],
    ['a fire of the map with no owner', [{ ...one, hearths: ['town-fire'] }], /hearths/],
    ['a lever with a query in it', [{ ...one, hold: ['a&b'] }], /levers/],
  ])('refuses %s', (_, list, why) => {
    expect(() => readStills(list)).toThrow(why);
  });
  it('refuses a lever the game does not know, when it is told which it does', () => {
    expect(() => readStills([{ ...one, hold: ['nosuch'] }], new Set(['wind']))).toThrow(/nosuch/);
  });
  it('takes a film of the moving land, and fills in its pace and its lead', () => {
    const moving = { ...one, moving: true, fire: [18, 6] };
    expect(readStills([{ ...moving, film: { seconds: 20, out: 3 } }])[0]!.film).toEqual({ seconds: 20, fps: 12, lead: 5, out: 3 });
    expect(() => readStills([{ ...one, film: { seconds: 20 } }])).toThrow(/moving/);
    expect(() => readStills([{ ...one, moving: true, film: { seconds: 20, out: 3 } }])).toThrow(/ends a fire/);
    expect(() => readStills([{ ...moving, film: { seconds: 0 } }])).toThrow(/film/);
    expect(() => readStills([{ ...moving, film: { seconds: 5, fps: 8 } }])).toThrow(/film/);
    expect(() => readStills([{ ...moving, film: { seconds: 5, out: 5 } }])).toThrow(/inside the film/);
    expect(() => readStills([{ ...moving, film: { seconds: 5, speed: 2 } }])).toThrow(/film/);
  });
  it('takes a body off the middle of its tile, and no other tile', () => {
    expect(readStills([{ ...one, body: [18.31, 3.81] }])[0]!.body).toEqual([18.31, 3.81]);
    expect(readStills([{ ...one, inside: { house: 'core/elder', cell: [12, 7] } }])[0]!.inside).toEqual({ house: 'core/elder', cell: [12, 7], strike: 0 });
    expect(() => readStills([{ ...one, inside: { house: 'core/elder', cell: [12, 7], strike: 2 } }])).toThrow(/inside/);
    expect(() => readStills([{ ...one, inside: { house: 'core/eldr', cell: [12, 7] } }])).toThrow(/no painted house/);
    expect(() => readStills([{ ...one, inside: { house: 'core/elder', cell: [0, 0] } }])).toThrow(/nobody can stand/);
    expect(() => readStills([{ ...one, body: [19.2, 3.5] }])).toThrow(/inside the tile/);
    expect(() => readStills([{ ...one, body: [18.5] }])).toThrow(/inside the tile/);
  });
  it('reads every list the repository holds', () => {
    const dir = join(import.meta.dirname, '../stills/scenes');
    for (const f of readdirSync(dir)) expect(readStills(JSON.parse(readFileSync(join(dir, f), 'utf8')), knownHolds()).length).toBeGreaterThan(0);
  });
});

describe('the pages', () => {
  it('shares one page between scenes that differ in place, hour, sky, lantern and fire', () => {
    const list = readStills([one, { ...one, name: 'b', light: 'torch' }, { ...one, name: 'c', at: [13, 11], hour: '22:30', sky: 'rain', light: 'lantern', fire: [13, 14] }]);
    expect([...byPage(list).values()].map((g) => g.map((s) => s.name))).toEqual([['noon', 'c'], ['b']]);
  });
  it('holds the clock always, and the wind and water unless the scene moves', () => {
    expect(pageQuery(readStills([one])[0]!)).toContain('hold=air,clock,fog,water,wind');
    expect(pageQuery(readStills([{ ...one, moving: true, hold: ['nowalls'] }])[0]!)).toContain('hold=clock,nowalls');
  });
  it('reads an hour and a size', () => {
    expect(minuteOf('22:30')).toBe(1350);
    expect(readSize('1920x1080')).toEqual({ width: 1920, height: 1080 });
    expect(readSize('1920')).toBeUndefined();
  });
});

describe('a light that holds', () => {
  const calmAt = (means: number[]) => means.findIndex((m, i) => i > 1 && holds(means.slice(0, i), m) && holds(means.slice(0, i - 1), means[i - 1]!));
  it('is one that stands or flickers, and not one that eases in', () => {
    expect(holds([], 20)).toBe(false);
    expect(calmAt([20, 20.02, 20.01])).toBe(2);
    expect(calmAt([20, 20.6, 20.2, 20.4])).toBe(3);
    expect(calmAt([20, 21, 22, 23, 24, 25])).toBe(-1);
  });
});

describe('what a page shows', () => {
  const scene = readStills([{ ...one, sky: 'rain', light: 'lantern' }])[0]!;
  const facts = { minute: 780, lit: 779, night: 0, rain: 1, light: true, pools: ['lamp'], camp: [], gone: [], restored: [], race: 'core/human', facing: 'down', sheet: 'core/base-kit:chars/human_idle_front', hp: 10, chase: null, overcast: true, cloud: 0, day: 0, evening: 'calm', fires: ['own'], at: [18, 3] as [number, number], body: [18.5, 3.5] as [number, number], zoom: 4, corner: [0, 0] as [number, number] };
  it('says when her body is not where the scene put it', () => {
    const off = readStills([{ ...one, sky: 'rain', light: 'lantern', body: [18.31, 3.81] }])[0]!;
    expect(notTaken(off, { ...facts, body: [18.31, 3.81] })).toBeUndefined();
    expect(notTaken(off, facts)).toMatch(/her body is at/);
  });
  it('is the scene, or the reason it is not', () => {
    expect(notTaken(scene, facts)).toBeUndefined();
    expect(notTaken(scene, { ...facts, lit: 700 })).toMatch(/light minute/);
    expect(notTaken(scene, { ...facts, rain: 0.4 })).toMatch(/rain/);
    expect(notTaken(scene, { ...facts, light: false })).toMatch(/does not burn/);
    expect(notTaken(scene, { ...facts, at: [17, 3] })).toMatch(/17,3/);
    expect(notTaken(scene, { ...facts, restored: ['core/arch-way'] })).toMatch(/restored is core\/arch-way/);
    expect(notTaken(scene, { ...facts, race: 'core/elf' })).toBe('she is core/elf');
    expect(notTaken({ ...scene, carry: true }, facts)).toBe('she shows core/base-kit:chars/human_idle_front');
    expect(notTaken({ ...scene, carry: true }, { ...facts, sheet: 'core/base-kit:chars/human_carry_front' })).toBeUndefined();
    expect(notTaken(scene, { ...facts, sheet: 'core/base-kit:chars/human_carry_front' })).toMatch(/human_carry_front/);
    expect(notTaken(scene, { ...facts, cloud: 2 })).toMatch(/clouds weigh 2/);
    expect(notTaken({ ...scene, day: 3 }, facts)).toBe('the day is 0, not 3');
    const fog = readStills([{ ...one, sky: 'fog', light: 'lantern' }])[0]!;
    expect(notTaken(fog, { ...facts, rain: 0 })).toBeUndefined();
    expect(notTaken(fog, { ...facts, rain: 0, overcast: false })).toMatch(/not overcast/);
    expect(readStills([{ ...one, fire: [13, 14], logs: 2 }])[0]!.logs).toBe(2);
    expect(() => readStills([{ ...one, logs: 2 }])).toThrow('the wood of `fire`');
    expect(() => readStills([{ ...one, fire: [13, 14], logs: 0 }])).toThrow('0.1 to 10');
    const fires = readStills([{ ...one, sky: 'rain', light: 'lantern', fire: [13, 14], hearths: ['core/town-fire'] }])[0]!;
    expect(notTaken(fires, facts)).toBe('no fire burns at core/town-fire');
    expect(notTaken(fires, { ...facts, fires: ['own', 'core/town-fire'] })).toBeUndefined();
    expect(notTaken(scene, { ...facts, camp: ['core/campfire'] })).toMatch(/core\/campfire/);
  });
  it('takes an evening on day 1 when the scene names no day, so the scene before it does not choose its sunset', () => {
    expect(['17:30', '18:30', '19:30', '20:00'].map((hour) => dayFor({ hour }))).toEqual([undefined, 1, 1, undefined]);
    expect(dayFor({ hour: '18:30', day: 4 })).toBe(4);
  });
  it('counts an hour over midnight as near', () => {
    expect(notTaken(readStills([{ ...one, hour: '00:01' }])[0]!, { ...facts, minute: 1438, lit: 1439, rain: 0, light: false })).toBeUndefined();
  });
  it('has a mean', () => {
    expect(meanOf(new Uint8Array(400).fill(30))).toBe(30);
  });
});

describe('a still is not a matter of the moment', () => {
  const data = (key: string, start: number, state = 'playing') => [{ key, start, targetIndex: 0, isPendingRender: () => state === 'pending', isDelayed: () => state === 'delayed' }];
  /** The page's world with one marker beating from 0.3 to 0.6, caught at `alpha`, two beats that have not begun, and a list to add to. */
  const page = (alpha: number) => {
    const marker = { alpha };
    const later = { alpha: 0.55 };
    const delayed = { alpha: 0.8 };
    const tweens: object[] = [
      { isInfinite: true, isPlaying: () => true, targets: [marker], data: data('alpha', 0.3) },
      // a beat that has not begun knows no first value yet: Phaser holds 0 there
      { isInfinite: true, isPlaying: () => true, targets: [later], data: data('alpha', 0, 'pending') },
      { isInfinite: true, isPlaying: () => true, targets: [delayed], data: data('alpha', 0, 'delayed') },
    ];
    const window = { __game: { world: { tweens: { getTweens: () => tweens } } } };
    const run = (js: string): unknown => new Function('window', `return ${js}`)(window);
    return { run, tweens, marker, later, delayed };
  };
  it("shows an empty camp slot's marker the same, whenever it is caught (the pair of 23.12: the chest and the stones, half there in one, nearly gone in the other)", () => {
    for (const caught of [0.58, 0.31]) {
      const p = page(caught);
      p.run(BEATS_AT_START);
      expect(p.marker.alpha).toBe(0.3);
      expect(p.later.alpha).toBe(0.55);
      expect(p.delayed.alpha).toBe(0.8);
    }
  });
  it('waits for a fade the scene began with, and not for a beat, a bird that crosses or an eye that opens later', () => {
    const p = page(0.4);
    let on = true;
    p.tweens.push({ isInfinite: false, isPlaying: () => on, targets: [{}], data: data('alpha', 1) });
    p.tweens.push({ isInfinite: false, isPlaying: () => true, targets: [{}], data: data('x', 0) });
    p.run(NOTE_FADES);
    p.tweens.push({ isInfinite: false, isPlaying: () => true, targets: [{}], data: data('alpha', 0) });
    expect(p.run(FADES_LEFT)).toBe(1);
    on = false;
    expect(p.run(FADES_LEFT)).toBe(0);
  });
});

describe('a flame under a held clock', () => {
  it('is drawn anew once its fire has grown into the scene, by the hour the clock is held at', () => {
    const air = { heat: 0.5, wind: 0, rain: 0, flare: 0, strength: 0.45, wild: 1, burnt: 0 };
    const outline = new FlameOutline(329);
    const [width, height] = EFFECTS.campfire.frame;
    const wood = flameWood([new Uint8ClampedArray(width * height * 4)]);
    const step = (): boolean => outline.step(500_000, air, wood, 0, () => {});
    expect(step()).toBe(true);
    const low = outline.bytes.slice();
    air.strength = 1.4;
    expect(step()).toBe(false);
    const window = { __game: { world: { fires: new Map<string, object>([['own', { wild: { picture: { outline } } }], ['hearth', {}]]), ringFires: new Map() } } };
    expect(new Function('window', `return ${FLAMES_AGAIN}`)(window)).toBe(1);
    expect(step()).toBe(true);
    const lit = (bytes: Uint8ClampedArray): number => bytes.reduce((n, v, i) => n + Number(i % 4 === 3 && v > 0), 0);
    expect(lit(outline.bytes)).toBeGreaterThan(1.5 * lit(low));
  });
});

describe('a scene on a tile a prop holds', () => {
  const window = { __game: { bundle: { map: { props: [{ x: 12, y: 5, w: 1, h: 1, solid: true }, { x: 20, y: 5, w: 2, h: 1 }] } } } };
  it.each([[[12, 5], true], [[11, 5], false], [[21, 5], false]] as const)('knows whether %j is held by a solid prop: %s', (at, held) => {
    expect(new Function('window', `return ${solidOn(at)}`)(window)).toBe(held);
  });
});

describe('the night light on the pieces', () => {
  const read = (pool: unknown, size: number): unknown =>
    new Function('window', `return ${LIT_SO_FAR}`)({ __game: { world: { pool } }, __painted: { pieceMapsOf: { size } } });
  it('moves while a piece is read or waits for its turn, and holds when none does', () => {
    const early = read({ counters: { steadyWait: 40 } }, 12);
    expect(read({ counters: { steadyWait: 40 } }, 14)).not.toBe(early);
    expect(read({ counters: { steadyWait: 61 } }, 12)).not.toBe(early);
    expect(read({ counters: { steadyWait: 40 } }, 12)).toBe(early);
    // the pieces behind her wait for ever while she breathes: with their light on they hold no picture up
    expect(read({ counters: { steadyWait: 90, steadyDark: 7 } }, 12)).toBe(read({ counters: { steadyWait: 40, steadyDark: 7 } }, 12));
    expect(read({ counters: { steadyWait: 40, steadyDark: 8 } }, 12)).not.toBe(read({ counters: { steadyWait: 40, steadyDark: 7 } }, 12));
  });
  it('is nothing where no pool was made', () => expect(read(undefined, 0)).toBe(''));
  it('reads what the game still has', () => {
    const src = (f: string) => readFileSync(join(import.meta.dirname, '../../game/src', f), 'utf8');
    expect(src('painted.ts')).toContain('pieceMapsOf = new Map');
    expect(src('painted-pool.ts')).toMatch(/counters = \{[^}]*steadyWait: 0/);
    expect(src('painted-pool.ts')).toContain('this.counters.steadyWait++');
    expect(src('scenes/world.ts')).toMatch(/pool: PaintedPool/);
  });
});
