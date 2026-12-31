import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ Textures: { FilterMode: { NEAREST: 1, LINEAR: 0 } } }));
import valleyOpenings from '../painted/valley-v1.openings.json';
import valleyPieces from '../painted/valley-v1.pieces.json';
import maru from '../painted/rooms/maru-house.json';
import pell from '../painted/rooms/pell-shop.json';
import { dawnOf, lightRowsOf } from '../src/painted-table';
import { PaintedWindows } from '../src/painted-windows';
import { paintedWindows } from '../src/window-glow';
import { type Pane, paneInk, panePoints } from '../src/room-window';
import { HEARTH_FADE, HOUSE_NIGHT, houseHash, houseLit, houseMinutes, houseRanks, houseSmoke, houseWindowLights, nightAt, poolAt } from '../src/light';

// fake piece ids: 12 hex, as the land's pieces are named
const ids = Array.from({ length: 600 }, (_, i) => ((i * 2654435761) >>> 0).toString(16).padStart(12, '0').slice(-12));
const share = (minute: number, seed = 7): number => ids.filter((id) => houseLit(id, minute, seed) === 1).length / ids.length;

describe('a house lights by night on its own schedule (L13)', () => {
  it('is the same house lit for every player: the same id and seed give the same minutes', () => {
    for (const id of ids.slice(0, 20)) expect(houseMinutes(id, 7)).toEqual(houseMinutes(id, 7));
    expect(ids.some((id) => JSON.stringify(houseMinutes(id, 7)) !== JSON.stringify(houseMinutes(id, 8)))).toBe(true);
  });

  it('keeps a village profile: every house lit until 22:27, about three in ten at 01:00', () => {
    for (const m of [18 * 60 + 2, 20 * 60, 22 * 60 + 27]) expect(share(m)).toBe(1);
    expect(share(60)).toBeGreaterThan(0.22);
    expect(share(60)).toBeLessThan(0.4);
  });

  it('lights every house from sunset within the hour, and none by day', () => {
    for (const m of [6 * 60, 12 * 60, 16 * 60 + 59]) expect(ids.every((id) => houseLit(id, m, 7) === 0)).toBe(true);
    expect(ids.every((id) => houseMinutes(id, 7).on >= HOUSE_NIGHT.lit && houseMinutes(id, 7).on < HOUSE_NIGHT.lit + HOUSE_NIGHT.litSpread)).toBe(true);
  });

  it('has every window dark by the night`s end', () => {
    for (let m = HOUSE_NIGHT.dawn; m < HOUSE_NIGHT.lit; m += 7) expect(ids.every((id) => houseLit(id, m, 7) === 0)).toBe(true);
    expect(ids.every((id) => houseLit(id, HOUSE_NIGHT.dawn - 1, 7) === 0)).toBe(true);
  });

  it('lights some houses again after midnight, each spell inside the night', () => {
    const again = ids.map((id) => houseMinutes(id, 7).again).filter((a) => a !== undefined);
    expect(again.length / ids.length).toBeGreaterThan(0.2);
    expect(again.length / ids.length).toBeLessThan(0.4);
    for (const [a, b] of again) {
      expect(a).toBeGreaterThanOrEqual(1440);
      expect(b).toBeLessThanOrEqual(1440 + HOUSE_NIGHT.dawn);
      expect(b - a).toBeGreaterThanOrEqual(HOUSE_NIGHT.spellMin);
    }
  });

  it('fades over minutes, never a flicker: one minute moves a house by a third at most, and it goes out once before any spell', () => {
    for (const id of ids.slice(0, 80)) {
      let last = houseLit(id, HOUSE_NIGHT.lit - 1, 7);
      let rises = 0;
      for (let k = 0; k <= 13 * 60; k += 1) {
        const v = houseLit(id, HOUSE_NIGHT.lit + k, 7);
        expect(Math.abs(v - last)).toBeLessThanOrEqual(1 / HOUSE_NIGHT.fade + 1e-9);
        if (v > last && last === 0) rises += 1;
        last = v;
      }
      expect(rises).toBe(houseMinutes(id, 7).again ? 2 : 1);
    }
  });

  it('holds the profile on a land of a few houses: each goes out in its own slice of the night (houseRanks)', () => {
    for (const n of [6, 8, 12]) {
      let late = 0;
      for (let seed = 1; seed <= 40; seed += 1) {
        const land = ids.slice(seed * 7, seed * 7 + n);
        const ranks = houseRanks(land, seed);
        const lit = (m: number): number => land.filter((id) => houseLit(id, m, seed, ranks.get(id)) === 1).length / n;
        expect(lit(22 * 60 + 27)).toBe(1);
        // the first slice is over: one house is dark, the others are not
        expect(lit(HOUSE_NIGHT.outFrom + Math.ceil(HOUSE_NIGHT.outSpread / n))).toBeLessThan(1);
        // at 01:00 the slices still lit and the spells after midnight (drawn house by house, so one land may have a few at once)
        expect(lit(60)).toBeLessThanOrEqual(0.75);
        late += lit(60) / 40;
        expect(lit(HOUSE_NIGHT.dawn)).toBe(0);
      }
      expect(late).toBeGreaterThanOrEqual(0.22);
      expect(late).toBeLessThanOrEqual(0.4);
    }
  });

  it("gives the valley's 8 houses all lit at 22:27 and 3 of them at 01:00", () => {
    const valley = ['6a15227aab4d', '6d8881128304', '6ea03173f25e', '90b2a96f0fb8', '9d202702e029', 'a7d128923c96', 'b57970513831', 'c5cffaa0109c'];
    const seed = houseHash('valley-v1', 0);
    const ranks = houseRanks(valley, seed);
    const lit = (m: number): number => valley.filter((id) => houseLit(id, m, seed, ranks.get(id)) === 1).length;
    expect(lit(22 * 60 + 27)).toBe(8);
    expect(lit(60)).toBe(3);
    expect(valley.some((id) => houseMinutes(id, seed, ranks.get(id)).again)).toBe(true);
  });

  describe("a house's chimney", () => {
    const valley = ['6a15227aab4d', '6d8881128304', '6ea03173f25e', '90b2a96f0fb8', '9d202702e029', 'a7d128923c96', 'b57970513831', 'c5cffaa0109c'];
    const seed = houseHash('valley-v1', 0);
    const ranks = houseRanks(valley, seed);
    const dawn = 390;
    const smoke = (id: string, m: number): number => houseSmoke(id, m, seed, ranks.get(id), dawn);
    const out = (id: string): number => houseMinutes(id, seed, ranks.get(id), dawn).out;

    it('smokes in full by day and at dusk, until its own windows go out', () => {
      for (const id of valley) for (const m of [dawn + HEARTH_FADE, 12 * 60, 17 * 60, 19 * 60, 22 * 60 + 27, out(id)]) expect(smoke(id, m), `${id} at ${m}`).toBe(1);
    });

    it('thins from that minute and is out for the rest of the night, a window lit again or not', () => {
      expect(valley.some((id) => houseMinutes(id, seed, ranks.get(id), dawn).again)).toBe(true);
      for (const id of valley) {
        expect(smoke(id, out(id) + HEARTH_FADE / 2)).toBeCloseTo(0.5);
        for (let m = out(id) + HEARTH_FADE; m <= 1440 + dawn; m += 1) expect(smoke(id, m), `${id} at ${m}`).toBe(0);
      }
    });

    it("rises again from the land's dawn, and never jumps", () => {
      for (const id of valley) {
        expect(smoke(id, dawn + HEARTH_FADE / 2)).toBeCloseTo(0.5);
        for (let m = 0; m < 1440; m += 1) expect(Math.abs(smoke(id, m + 1) - smoke(id, m)), `${id} at ${m}`).toBeLessThanOrEqual(1 / HEARTH_FADE + 1e-9);
      }
    });
  });

  it("lights a window's pool at its house's share, none for a dark house or out of view", () => {
    const view = { x: 0, y: 0, width: 400, height: 300 };
    const [a, b] = ids;
    const win = [
      { x: 100, y: 100, head: 20, house: a! },
      { x: 5000, y: 100, head: 20, house: a! },
      { x: 120, y: 100, head: 20, house: b! },
    ];
    expect(houseWindowLights(win, 12 * 60, view, 7)).toEqual([]);
    const at = 20 * 60;
    const lights = houseWindowLights(win, at, view, 7);
    expect(lights.every((l) => l.kind === 'window' && l.x < 400 && l.share > 0 && l.share <= 1)).toBe(true);
    expect(lights.map((l) => l.x)).toEqual([100, 120].filter((x) => houseLit(x === 100 ? a! : b!, at, 7) > 0));
  });

  it("puts the last window out when the land's light table turns to day, and follows it when it moves", () => {
    const night = [0.17, 0.2, 0.4];
    const rows = (day: number): { minute: number; amb: number[] }[] => [
      { minute: 0, amb: night },
      { minute: 180, amb: night },
      { minute: 330, amb: night },
      { minute: day, amb: [0.64, 0.64, 0.7] },
      { minute: 780, amb: [0.62, 0.63, 0.66] },
      { minute: 1230, amb: night },
    ];
    expect(dawnOf(rows(390))).toBe(390);
    expect(dawnOf([{ minute: 0, amb: night }])).toBeUndefined();
    expect(dawnOf(lightRowsOf({ id: 'valley-v1' }))).toBe(390);
    // out of order rows are read by minute; a rise at midnight (00:00 a little above an evening row) is no dawn
    expect(dawnOf([...rows(390)].reverse())).toBe(390);
    expect(dawnOf([{ minute: 0, amb: [0.2, 0.22, 0.42] }, { minute: 600, amb: [0.2, 0.22, 0.42] }, { minute: 1300, amb: night }])).toBeUndefined();
    for (const dawn of [390, 260]) {
      const at = dawnOf(rows(dawn))!;
      for (const id of ids.slice(0, 200)) {
        expect(houseLit(id, at, 7, undefined, at)).toBe(0);
        const again = houseMinutes(id, 7, undefined, at).again;
        if (again) expect(again[1]).toBeLessThanOrEqual(1440 + at - HOUSE_NIGHT.fade);
        // a house fades out before the dawn, never cut at it
        expect(houseLit(id, 1440 + at - 1, 7, undefined, at)).toBeLessThan(0.34);
      }
    }
  });
});

describe("the valley's windows light one by one at dusk and go out one by one at night (public #1521)", () => {
  type Openings = Parameters<typeof paintedWindows>[0];
  const pieces = valleyPieces.pieces as Record<string, string>;
  const objects = Object.keys(pieces).map((i) => ({ i: Number(i), x0: 0, y0: 0, fy: 100 }));
  const list = paintedWindows(valleyOpenings.openings as unknown as Openings, (i) => pieces[String(i)], objects, [0, 0]);
  const houses = [...new Set(list.map((w) => w.house))];
  const clock = (m: number): string => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

  /** The land's own panes, stepped as the scene steps them; each house's panes that show at a minute, by the alpha they are drawn at. */
  function land(): (minute: number) => Map<string, number[]> {
    const sprite = { visible: true, texture: { key: 'piece' }, depth: 0 };
    const windows = new PaintedWindows({} as never, list, objects.map(() => sprite as never), houseHash('valley-v1', 0), dawnOf(lightRowsOf({ id: 'valley-v1' }))!);
    const drawn = windows.entries.map((e) => {
      const pane = { shown: false, alpha: 0, setVisible(v: boolean) { pane.shown = v; return pane; }, setAlpha(a: number) { pane.alpha = a; return pane; }, setDepth: () => pane };
      Object.assign(e, { built: 'piece', img: pane }); // already cut from the piece, so a step only shows or hides it
      return { house: e.win.house, pane };
    });
    return (minute) => {
      windows.step(minute % 1440);
      return new Map(houses.map((h) => [h, drawn.filter((d) => d.house === h).map((d) => (d.pane.shown ? d.pane.alpha : 0))]));
    };
  }

  it('cuts the storm panes one a frame while the storm gathers, before any is lit, and shows none without a storm', () => {
    const sprite = { visible: true, texture: { key: 'piece' }, depth: 0 };
    const windows = new PaintedWindows({} as never, list, objects.map(() => sprite as never), houseHash('valley-v1', 0), dawnOf(lightRowsOf({ id: 'valley-v1' }))!);
    const image = () => {
      const o = { shown: false, alpha: 0, setVisible(v: boolean) { o.shown = v; return o; }, setAlpha(a: number) { o.alpha = a; return o; }, setDepth: () => o };
      return o;
    };
    let cut = 0;
    Object.assign(windows, {
      rebuild(e: { built: string; img?: unknown }, key: string) { cut++; e.built = key; e.img = image(); },
      addStorm(e: { storm?: unknown }) { cut++; e.storm = image(); },
    });
    const storms = () => windows.entries.map((e) => e.storm as unknown as ReturnType<typeof image> | undefined);
    windows.step(12 * 60);
    expect(cut).toBe(0);
    for (let k = 1; k <= 2 * list.length; k++) {
      windows.step(12 * 60, true, 0, 0.1);
      expect(cut).toBe(k);
    }
    expect(storms().some((s) => !s || s.shown)).toBe(false);
    // the first dark frame makes nothing
    windows.step(12 * 60, true, 0.5, 0.5);
    expect(cut).toBe(2 * list.length);
    expect(storms().every((s) => s!.shown && s!.alpha === 0.5)).toBe(true);
    // one image a window, and none once the storm is over
    expect(windows.entries.some((e) => (e.img as unknown as ReturnType<typeof image>).shown)).toBe(false);
    windows.step(12 * 60);
    expect(storms().some((s) => s!.shown)).toBe(false);
  });

  it('gives the lamps their storm glass one a frame, in a storm she wakes into too, and takes it off with the storm', () => {
    const sprite = { visible: true, texture: { key: 'piece' }, depth: 0 };
    const windows = new PaintedWindows({} as never, [], [], houseHash('valley-v1', 0), dawnOf(lightRowsOf({ id: 'valley-v1' }))!);
    windows.addHeads([1, 2, 3].map((obj) => ({ obj, w: 20, h: 60, box: [-1, 4, 8, 9], at: [3, 8] })), [undefined, sprite, sprite, sprite] as never);
    expect(windows.heads.map((h) => h.box)).toEqual([[0, 4, 7, 13], [0, 4, 7, 13], [0, 4, 7, 13]]);
    let cut = 0;
    Object.assign(windows, {
      cutHead(e: { built: string; storm?: unknown }, key: string) {
        cut++;
        e.built = key;
        const o = { shown: false, alpha: 1, setVisible(v: boolean) { o.shown = v; return o; }, setAlpha(v: number) { o.alpha = v; return o; }, setDepth: () => o };
        e.storm = o;
      },
    });
    const shown = () => windows.heads.filter((h) => (h.storm as unknown as { shown: boolean } | undefined)?.shown).length;
    windows.step(23 * 60);
    expect(cut).toBe(0);
    for (const n of [1, 2, 3, 3]) {
      windows.step(12 * 60, true, 1, 1);
      expect([cut, shown()]).toEqual([n, n]);
    }
    windows.step(12 * 60);
    expect(shown()).toBe(0);
    windows.step(23 * 60);
    expect(shown()).toBe(0);
  });

  /** The minute each house first shows as `lit` says, from one minute to another, in the order it happens. */
  function turns(from: number, to: number, lit: boolean): [string, number][] {
    const at = land();
    const out = new Map<string, number>();
    for (let m = from; m <= to; m += 1) for (const [h, alphas] of at(m)) if (!out.has(h) && alphas.every((a) => a > 0 === lit)) out.set(h, m);
    return [...out];
  }

  // a house's minute comes from its piece's id, so two may meet in one minute when the art is cut again; three are houses lighting together
  const oneByOne = (list: [string, number][]): void => {
    expect(list.map(([h]) => h).sort()).toEqual([...houses].sort());
    for (const [, m] of list) expect(list.filter(([, n]) => n === m).length, `houses that turn at ${clock(m)}`).toBeLessThanOrEqual(2);
  };

  it('has windows on eight houses, all dark by day', () => {
    expect(houses.length).toBeGreaterThanOrEqual(8);
    for (const m of [7 * 60, 12 * 60, 17 * 60]) expect([...land()(m).values()].flat().every((a) => a === 0), clock(m)).toBe(true);
  });

  it('lights each house at its own minute of the dusk, all of them by a little after 18:00', () => {
    const on = turns(17 * 60, 18 * 60 + 5, true);
    oneByOne(on);
    expect(on.at(-1)![1] - on[0]![1]).toBeGreaterThan(30);
  });

  it('puts each house out at its own minute of the night, over hours', () => {
    const out = turns(20 * 60, 26 * 60 + 5, false);
    oneByOne(out);
    expect(out[0]![1]).toBeGreaterThanOrEqual(HOUSE_NIGHT.outFrom);
    expect(out.at(-1)![1] - out[0]![1]).toBeGreaterThan(2.5 * 60);
  });

  it('has a long evening with every house fully lit, 18:02 to 22:27, whatever the seed', () => {
    const at = land();
    for (let m = 18 * 60 + 2; m <= 22 * 60 + 27; m += 1) for (const [h, alphas] of at(m)) for (const a of alphas) expect(a, `${h} at ${clock(m)}`).toBeCloseTo(poolAt(m, 'window'), 9);
    const short: string[] = [];
    for (let seed = 0; seed < 200; seed += 1) {
      const ranks = houseRanks(houses, seed);
      for (let m = 18 * 60 + 2; m <= 22 * 60 + 27; m += 5) for (const h of houses) if (houseLit(h, m, seed, ranks.get(h)) !== 1) short.push(`seed ${seed}: ${h} at ${clock(m)}`);
      for (const h of houses) if (houseLit(h, 22 * 60 + 27, seed, ranks.get(h)) !== 1) short.push(`seed ${seed}: ${h} at 22:27`);
    }
    expect(short).toEqual([]);
  });

  it('never lights more than 8 houses and 12 windows at once, the spells after midnight included: the load the speed guard knows', () => {
    const at = land();
    let most = [0, 0];
    for (let m = 17 * 60; m < 41 * 60; m += 1) {
      const lit = [...at(m).values()].map((alphas) => alphas.filter((a) => a > 0).length).filter((n) => n > 0);
      most = [Math.max(most[0]!, lit.length), Math.max(most[1]!, lit.reduce((a, n) => a + n, 0))];
    }
    expect(most).toEqual([8, 12]);
  });

  it('keeps the same order every night and for every player', () => {
    expect(turns(17 * 60, 18 * 60 + 5, true)).toEqual(turns(17 * 60, 18 * 60 + 5, true));
    expect(turns(20 * 60, 26 * 60 + 5, false)).toEqual(turns(20 * 60, 26 * 60 + 5, false));
  });
});

describe('a house whose windows follow the one who lives there (public #2009)', () => {
  const house = 'aaaaaaaaaaaa';
  const win = { house, obj: 0, piece: 0, box: [0, 0, 8, 8] as const, lamp: { x: 50, y: 50, head: 10 } };
  const land = () => new PaintedWindows({} as never, [win, { ...win, house: 'bbbbbbbbbbbb' }], [{ visible: true, texture: { key: 'p' } } as never], 7, 390);
  const view = { x: 0, y: 0, width: 100, height: 100 };
  const NIGHT = 21 * 60;

  it('is dark when it is told so, pane and pool, and the house beside it keeps its own minutes', () => {
    const w = land();
    expect(w.shareOf(house, NIGHT)).toBe(1);
    w.follow(house, 0, NIGHT, true);
    expect(w.shareOf(house, NIGHT)).toBe(0);
    expect(w.shareOf('bbbbbbbbbbbb', NIGHT)).toBe(1);
    expect(houseWindowLights(w.lamps(), NIGHT, view, 7, 390)).toHaveLength(1);
  });

  it('is lit when it is told so, past the hour it would have gone dark at', () => {
    const w = land();
    w.follow(house, 1, 4 * 60 + 30, true);
    expect(w.shareOf(house, 4 * 60 + 30)).toBe(1);
  });

  it('fades to it in the steps of a house, never at a stroke, and goes back to its own minutes', () => {
    const w = land();
    const seen = [0, 0, 0].map(() => {
      w.follow(house, 0, NIGHT, false);
      return w.shareOf(house, NIGHT);
    });
    expect(seen.map((v) => Math.round(v * 3))).toEqual([2, 1, 0]);
    const back = [0, 0, 0].map(() => {
      w.follow(house, undefined, NIGHT, false);
      return w.shareOf(house, NIGHT);
    });
    expect(back.map((v) => Math.round(v * 3))).toEqual([1, 2, 3]);
    expect(w.own.has(house)).toBe(false);
  });
});

describe('street lights seen through a room window', () => {
  const ids = ['own', 'west', 'east', 'behind'];
  const scene = [
    { i: 0, x0: 0, y0: 0, fy: 0 },
    { i: 1, x0: -24, y0: 60, fy: 80 },
    { i: 2, x0: 48, y0: 120, fy: 140 },
    { i: 3, x0: 0, y0: -80, fy: -60 },
  ];
  const list = paintedWindows(Object.fromEntries(ids.map((id) => [id, [{ kind: 'window', box: [0, 0, 4, 4] }]])), (i) => ids[i], scene, [0, 0]);
  const street = new PaintedWindows({} as never, list, scene.map(() => ({}) as never), 7, HOUSE_NIGHT.dawn);

  it.each([maru, pell])('keeps the nearest lights in the lower glass of $id, clear of every bar', ({ window }) => {
    const panes = window.panes as unknown as Pane[];
    const lights = street.lamps();
    const points = panePoints(lights[0]!, 's', 'own', lights, [{ x: 4, y: 18 }, { x: 8, y: 20 }], panes);
    expect(points.map((p) => p.house)).toEqual([undefined, 'west', 'east']);
    expect(points[1]!.x).toBeLessThan(points[0]!.x);
    expect(points[0]!.x).toBeLessThan(points[2]!.x);
    expect(points[2]!.y).toBeLessThan(points[1]!.y);
    expect(points[2]!.w).toBeLessThan(points[0]!.w);
    const pixels = points.flatMap(({ x, y, w }) => Array.from({ length: w }, (_, i) => [x + i, y] as const));
    expect(new Set(pixels.map(([x, y]) => `${x},${y}`)).size).toBe(pixels.length);
    for (const [x, y] of pixels) {
      expect(panes.some(([px, py, w, h]) => py > 0 && x > px && x < px + w - 1 && y > py && y < py + h - 1)).toBe(true);
    }
    expect(panePoints(lights[0]!, 's', 'own', [lights[0]!, lights[3]!], [], panes)).toEqual([]);
  });

  it('shows each street share in the evening through its own last minute, including an owner and a storm', () => {
    const o = { minute: 12 * 60, night: 0, light: 1, rain: 0, fog: 0, mist: 0 };
    const ink = (house: string, minute: number, storm = 0, fog = 0) =>
      paneInk({ ...o, minute, night: nightAt(minute), fog, gloom: storm }, undefined, street.shareOf(house, minute, true, storm), false).alpha;
    expect(ink('west', o.minute)).toBe(0);
    expect(ink('west', o.minute, 1)).toBe(1);
    expect(ink('west', 21 * 60)).toBe(1);
    expect(ink('west', 21 * 60, 0, 1)).toBe(0);
    const ranks = houseRanks(ids, 7);
    const ends = ['west', 'east'].map((house) => houseMinutes(house, 7, ranks.get(house)).out);
    expect(ends[0]).not.toBe(ends[1]);
    for (const [i, house] of ['west', 'east'].entries()) {
      const out = ends[i]!;
      expect(ink(house, out - 1)).toBe(street.shareOf(house, out - 1));
      expect(ink(house, out - 1)).toBeGreaterThan(0);
      expect(ink(house, out)).toBe(0);
    }
    street.follow('west', 0.5, 21 * 60, true);
    expect(ink('west', 21 * 60)).toBe(0.5);
  });
});

it('keeps a street light warm when the room gives back more than a channel can hold', () => {
  const night = { minute: 21 * 60, night: 1, light: 1, rain: 0, fog: 0, mist: 0 };
  const plain = paneInk(night, undefined, 1, false).tint;
  const back = paneInk(night, [0.5, 0.5, 0.5], 1, false).tint;
  const share = (c: number): number => ((c >> 8) & 255) / (c >> 16);
  expect(share(back)).toBeCloseTo(share(plain), 2);
});
