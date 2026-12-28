/** The halo of a thing on the ground (src/ground-halo.ts): a band that hugs the outline, as strong as she is near and as far as she sees the thing. */
import { describe, expect, test, vi } from 'vitest';

vi.mock('phaser', () => ({}));
const { GroundHalos, HALO, HaloPlants, coverPoints, liftShare, tintOf, haloStrength, howFar, mistSeen, nearness, throughShare } = await import('../src/ground-halo');
const { haloBand } = await import('../src/halo-picture');

const N = 31;
const block = (): Uint8Array => Uint8Array.from({ length: N * N }, (_, k) => (Math.abs((k % N) - 15) <= 2 && Math.abs(Math.floor(k / N) - 15) <= 2 ? 1 : 0));
/** her at the middle of tile 5,5 */
const her = { x: 5.5, y: 5.5 };
const at = (dx: number, dy = 0): { x: number; y: number } => ({ x: her.x + dx, y: her.y + dy });
const sky = (night = 0, level = 0, mist = false) => ({ night, mist, levelAt: () => level, now: 0 });

describe('the band', () => {
  const band = haloBand(block(), N, N, 9);
  const at15 = (x: number): number => band[15 * N + x]!;

  test('it is strongest against the outline and falls to nothing at its far edge', () => {
    expect(at15(18)).toBe(255);
    for (let x = 19; x <= 26; x++) expect(at15(x)).toBeLessThan(at15(x - 1));
    expect(at15(26)).toBeGreaterThan(0);
    expect(at15(27)).toBe(0);
  });

  test('it is empty on the thing itself', () => {
    expect([at15(15), at15(17), band[13 * N + 13]]).toEqual([0, 0, 0]);
  });

  test('it follows the outline on every side and is no disc', () => {
    expect([at15(8), band[8 * N + 15], band[22 * N + 15]]).toEqual([at15(22), at15(22), at15(22)]);
    // past a corner it is farther, so weaker, than past a side at the same step
    expect(band[22 * N + 22]!).toBeLessThan(at15(22));
  });
});

describe('the strength', () => {
  test('full where the key takes the thing, none from three tiles on, one falling curve between', () => {
    expect([0, 1, Math.SQRT2].map(nearness)).toEqual([1, 1, 1]);
    expect([HALO.gone, 4].map(nearness)).toEqual([0, 0]);
    expect(nearness(2)).toBeGreaterThan(nearness(2.5));
    expect(nearness(2.5)).toBeGreaterThan(0);
  });

  test('near by day it shows, far it does not', () => {
    expect(haloStrength(at(1), her, sky())).toBe(1);
    expect(haloStrength(at(3.5), her, sky())).toBe(0);
  });

  test('the mist takes it away: north of her, where the clear round her is shortest, it is all but gone inside two tiles', () => {
    expect(mistSeen(1, 0)).toBe(1);
    expect(mistSeen(0, -2.1)).toBe(0);
    expect(haloStrength(at(0, -1.9), her, sky(0, 0, true))).toBeLessThan(0.2);
    expect(haloStrength(at(1.9), her, sky(0, 0, true))).toBeGreaterThan(0.5);
    expect(haloStrength(at(0, -1.9), her, sky())).toBeGreaterThan(0.7);
  });

  test('by night a thing within her reach is marked in every direction, weaker where no light falls, whole under a fire', () => {
    const round: [number, number][] = [[1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4]];
    for (const [dx, dy] of round) expect(haloStrength(at(dx, dy), her, sky(1, 0))).toBeCloseTo(HALO.dark, 5);
    expect(haloStrength(at(1), her, sky(1, HALO.seen))).toBe(1);
    expect(haloStrength(at(1), her, { ...sky(1, 0), anyAt: () => HALO.seen })).toBe(1);
    expect(haloStrength(at(1), her, sky(0.5, 0))).toBeCloseTo(0.5 + 0.5 * HALO.dark, 5);
  });

  test('farther than her reach the light decides: her own, and no fire', () => {
    expect(haloStrength(at(2), her, sky(1, 0))).toBe(0);
    expect(haloStrength(at(2), her, { ...sky(1, 0), anyAt: () => 1 })).toBe(0);
    expect(haloStrength(at(2), her, sky(1, HALO.seen))).toBeGreaterThan(0.5);
  });

  test('a dropped thing is as near as its picture or its pack, whichever is nearer', () => {
    expect(haloStrength(at(2.9), her, sky(), at(1))).toBe(1);
    expect(haloStrength(at(1), her, sky(), at(2.9))).toBe(1);
    expect(haloStrength(at(2.9), her, sky(), at(3))).toBeLessThan(0.1);
  });
});

describe('behind a tree', () => {
  test('the halo shows through the leaves only when she is close, and never whole', () => {
    expect(throughShare(1, 0)).toBe(HALO.through);
    expect(HALO.through).toBeLessThan(1);
    expect(throughShare(HALO.full + HALO.leaves, 0)).toBe(0);
    expect([throughShare(3.5, 0), throughShare(3.5, 1)]).toEqual([0, 0]);
    expect(howFar(at(2.9), her, at(1))).toBeCloseTo(1, 5);
  });

  test('it is weaker through the leaves by night, and gets there evenly with the dark', () => {
    expect([throughShare(1, 0), throughShare(1, 1)]).toEqual([0.55, expect.closeTo(0.34, 9)]);
    let last = throughShare(1, 0);
    for (let night = 0.01; night <= 1; night += 0.01) {
      const now = throughShare(1, night);
      expect(now).toBeLessThanOrEqual(last);
      expect(last - now).toBeLessThan(0.01);
      last = now;
    }
  });

  test('the tree is asked about the middle of the picture', () => {
    const pts = coverPoints(100, 50, 20, 8);
    expect(pts).toHaveLength(15);
    expect([Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0]))]).toEqual([94, 106]);
    expect([Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))]).toEqual([48, 52]);
  });
});

describe('the second halo over a tree', () => {
  /** a picture as the halos read and set one */
  const picture = (x: number, y: number) => {
    const p = {
      x, y, depth: 3, alpha: 0, rotation: 0, visible: true, displayWidth: 16, texture: { key: 'lain:a' }, frame: { name: 0 },
      once: () => p,
      setScale: () => p,
      setTint: () => p,
      destroy: () => {},
      setRotation: () => p,
      setAlpha: (a: number) => ((p.alpha = a), p),
      setDepth: (d: number) => ((p.depth = d), p),
      setPosition: () => p,
      displayHeight: 16,
    };
    return p;
  };

  test('it goes out when the tree is felled and comes back when one stands again, asked at most twice a second and once a frame', () => {
    vi.stubGlobal('document', { documentElement: {} });
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '#ffffff' }));
    const made: ReturnType<typeof picture>[] = [];
    const scene = { textures: { exists: () => true }, add: { image: () => (made.push(picture(0, 0)), made.at(-1)!) } };
    const halos = new GroundHalos(scene as unknown as ConstructorParameters<typeof GroundHalos>[0]);
    const things = [1, 2].map(() => {
      const image = picture((her.x + 1) * 16, her.y * 16);
      image.alpha = 1;
      return { image: image as unknown as Parameters<typeof halos.frame>[0][number]['image'] };
    });
    const oak = { depth: 40, leaves: true };
    let tree: { depth: number; leaves: boolean } | undefined = oak;
    let asks = 0;
    let now = 0;
    const run = (frames: number): void => {
      for (let i = 0; i < frames; i++) halos.frame(things, her, { ...sky(), now: (now += 20), cover: () => (asks++, tree) });
    };
    run(31);
    expect([made.length, asks]).toEqual([1, 1]);
    run(1);
    // the second thing's halo, and the first one's second image by the answer of the frame before
    expect([made.length, asks]).toEqual([3, 2]);
    run(1);
    expect([made.length, asks]).toEqual([4, 2]);
    const over = (): number[] => [made[1]!.alpha, made[3]!.alpha];
    expect(over().every((a) => a > 0)).toBe(true);
    expect(made[1]!.depth).toBeCloseTo(40.01, 5);
    run(19);
    expect(asks).toBe(2);
    tree = undefined;
    run(30);
    expect(over()).toEqual([0, 0]);
    expect(made[0]!.alpha).toBeGreaterThan(0);
    tree = oak;
    run(30);
    expect(over().every((a) => a > 0)).toBe(true);
    expect(made.length).toBe(4);
    // by night a hidden thing's share moves over her light's pool; an open thing's whole halo does
    const night = (frames: number): void => {
      for (let i = 0; i < frames; i++) halos.frame(things, her, { ...sky(1, 1), now: (now += 20), cover: () => tree });
    };
    night(1);
    expect(made[1]!.depth).toBeGreaterThan(9600);
    expect(made[1]!.depth).toBeLessThan(9600.5);
    // a layer's strength moves by 1/32
    expect(Math.abs(made[1]!.alpha - HALO.alpha * HALO.throughNight)).toBeLessThanOrEqual(1 / 64);
    tree = undefined;
    night(30);
    expect([made[0]!.alpha, made[1]!.depth > 9600]).toEqual([0, true]);
    // in plain sight the dark takes nothing from it
    expect(Math.abs(made[1]!.alpha - HALO.alpha)).toBeLessThanOrEqual(1 / 64);
    run(1);
    expect([made[0]!.alpha > 0, made[1]!.alpha]).toEqual([true, 0]);
    // a wall or a stone lets nothing through, by day or by night
    tree = { depth: 40, leaves: false };
    run(60);
    expect(over()).toEqual([0, 0]);
    night(1);
    expect(over()).toEqual([0, 0]);
    vi.unstubAllGlobals();
  });

  test("while a body's picture is being read the last answer holds, and it is asked again soon", () => {
    vi.stubGlobal('document', { documentElement: {} });
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '#ffffff' }));
    const made: ReturnType<typeof picture>[] = [];
    const scene = { textures: { exists: () => true }, add: { image: () => (made.push(picture(0, 0)), made.at(-1)!) } };
    const halos = new GroundHalos(scene as unknown as ConstructorParameters<typeof GroundHalos>[0]);
    const image = picture((her.x + 1) * 16, her.y * 16);
    image.alpha = 1;
    let answer: { depth: number; leaves: boolean } | 'unread' | undefined = 'unread';
    let asks = 0;
    let now = 0;
    const night = (frames: number): void => {
      for (let i = 0; i < frames; i++) halos.frame([{ image: image as never }], her, { ...sky(1, 1), now: (now += 20), cover: () => (asks++, answer) });
    };
    // no answer yet: not over the pool; asked every 50 ms
    night(37);
    expect([asks, made.length, halos.open(image as never, her)]).toEqual([3, 1, 0]);
    answer = undefined;
    night(4);
    expect(made[1]!.alpha).toBeGreaterThan(0);
    // then a wolf's first step: the halo keeps the answer it has
    answer = 'unread';
    night(30);
    expect(made[1]!.alpha).toBeGreaterThan(0);
    answer = { depth: 40, leaves: false };
    night(4);
    expect(made[1]!.alpha).toBe(0);
    // it walks past, every second pose a new one: the halo stays out, and is back once when the body is gone
    const seen: boolean[] = [];
    for (let k = 0; k < 60; k++) {
      answer = k >= 40 ? undefined : k % 2 ? 'unread' : { depth: 40, leaves: false };
      night(5);
      seen.push(made[1]!.alpha > 0);
    }
    expect([seen.slice(0, 40).includes(true), seen.filter((on, k) => k > 0 && on !== seen[k - 1]).length, seen.at(-1)]).toEqual([false, 1, true]);
    vi.unstubAllGlobals();
  });

  test('the frame that lists the plants asks nothing, the next ask has a true answer, and a thing beside her from the start gets its halo', () => {
    vi.stubGlobal('document', { documentElement: {} });
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '#ffffff' }));
    const made: ReturnType<typeof picture>[] = [];
    const scene = { textures: { exists: () => true }, add: { image: () => (made.push(picture(0, 0)), made.at(-1)!) } };
    const halos = new GroundHalos(scene as unknown as ConstructorParameters<typeof GroundHalos>[0]);
    const image = picture((her.x + 1) * 16, her.y * 16);
    image.alpha = 1;
    const plants = new HaloPlants<{ depth: number }>();
    const nodes = new Map([['oak', { depth: 40 }], ['rock', { depth: 50 }]]);
    const did: string[] = [];
    let now = 0;
    // as world.ts asks it
    const cover = () => {
      if (plants.relist(nodes, (id) => id !== 'rock')) return did.push('list'), 'unread' as const;
      did.push('ask');
      return plants.list[0] && { depth: plants.list[0].depth, leaves: true };
    };
    const run = (frames: number): void => {
      for (let i = 0; i < frames; i++) halos.frame([{ image: image as never }], her, { ...sky(1, 1), now: (now += 20), cover });
    };
    run(31);
    expect([did, made.length]).toEqual([['list'], 1]);
    run(3);
    expect(did).toEqual(['list', 'ask']);
    run(1);
    expect(Math.abs(made[1]!.alpha - HALO.alpha * HALO.throughNight)).toBeLessThanOrEqual(1 / 64);
    expect([plants.has(nodes.get('oak')), plants.has(nodes.get('rock'))]).toEqual([true, false]);
    // kept until a node is added; the halo holds its answer while they are listed again
    run(60);
    expect(did.filter((d) => d === 'list')).toHaveLength(1);
    nodes.set('pine', { depth: 60 });
    run(30);
    expect([did.filter((d) => d === 'list').length, plants.list.length, made[1]!.alpha > 0]).toEqual([2, 2, true]);
    vi.unstubAllGlobals();
  });

  test('by night a halo stays under the pool until it has been asked about', () => {
    vi.stubGlobal('document', { documentElement: {} });
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '#ffffff' }));
    const made: ReturnType<typeof picture>[] = [];
    const scene = { textures: { exists: () => true }, add: { image: () => (made.push(picture(0, 0)), made.at(-1)!) } };
    const halos = new GroundHalos(scene as unknown as ConstructorParameters<typeof GroundHalos>[0]);
    // two tiles and more off by day, a thing is laid and not asked about
    const two = [her.x + 2.2, her.x - 2.2].map((x) => {
      const image = picture(x * 16, her.y * 16);
      image.alpha = 1;
      return { image: image as unknown as Parameters<typeof halos.frame>[0][number]['image'] };
    });
    let now = 0;
    const run = (night: number): void => halos.frame(two, her, { ...sky(night, 1), now: (now += 20), cover: () => undefined });
    for (let i = 0; i < 33; i++) run(0);
    run(1);
    expect(made).toHaveLength(2);
    run(1);
    // one is asked a frame, and shows its answer in the next: the other stays where it was until its turn
    expect(made).toHaveLength(3);
    run(1);
    expect(made).toHaveLength(4);
    vi.unstubAllGlobals();
  });

  test('things whose question stays open do not keep the last one from being asked', () => {
    vi.stubGlobal('document', { documentElement: {} });
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '#ffffff' }));
    const scene = { textures: { exists: () => true }, add: { image: () => picture(0, 0) } };
    const halos = new GroundHalos(scene as unknown as ConstructorParameters<typeof GroundHalos>[0]);
    const things = Array.from({ length: 6 }, () => {
      const image = picture((her.x + 1) * 16, her.y * 16);
      image.alpha = 1;
      return { image: image as unknown as Parameters<typeof halos.frame>[0][number]['image'] };
    });
    const asks = things.map(() => 0);
    for (let i = 0; i < 60; i++) halos.frame(things, her, { ...sky(1, 1), now: i * 20, cover: (image) => (asks[things.findIndex((t) => t.image === image)]!++, 'unread') });
    expect(Math.max(...asks) - Math.min(...asks)).toBeLessThan(2);
    vi.unstubAllGlobals();
  });

  test('walking past a thing by night, the halo passes over and under without a jump', () => {
    let last = liftShare({ x: her.x - 1.5, y: her.y - 0.1 }, her, 1);
    let least = last;
    for (let dx = -1.5; dx <= 1.5; dx += 0.05) {
      const now = liftShare({ x: her.x + dx, y: her.y - 0.1 }, her, 1);
      expect(Math.abs(now - last)).toBeLessThan(0.3);
      least = Math.min(least, (last = now));
    }
    expect([least, last]).toEqual([0, 1]);
    // a tile north or south of her body's point her picture does not reach it
    expect([liftShare({ x: her.x, y: her.y + 1 }, her, 1), liftShare({ x: her.x, y: her.y - 1 }, her, 1)]).toEqual([1, 1]);
    expect(liftShare({ x: her.x + 1, y: her.y }, her, 0)).toBe(0);
  });

  test('an ink is read in either length, as the build writes it', () => {
    expect([tintOf(' #5af'), tintOf('#55aaff'), tintOf('#86ff9e'), tintOf(''), tintOf('rgb(1,2,3)')]).toEqual([0x55aaff, 0x55aaff, 0x86ff9e, 0xffffff, 0xffffff]);
  });

  test('by night a thing her picture covers wears none, and by day it wears its own under her', () => {
    vi.stubGlobal('document', { documentElement: {} });
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '#ffffff' }));
    const made: ReturnType<typeof picture>[] = [];
    const scene = { textures: { exists: () => true }, add: { image: () => (made.push(picture(0, 0)), made.at(-1)!) } };
    const halos = new GroundHalos(scene as unknown as ConstructorParameters<typeof GroundHalos>[0]);
    const image = picture(her.x * 16, her.y * 16);
    image.alpha = 1;
    const things = [{ image: image as unknown as Parameters<typeof halos.frame>[0][number]['image'] }];
    let now = 0;
    const run = (night: number): void => {
      for (let i = 0; i < 40; i++) halos.frame(things, her, { ...sky(night, 1), now: (now += 20), cover: () => undefined });
    };
    run(0);
    expect(made[0]!.alpha).toBeCloseTo(HALO.alpha, 1);
    run(1);
    expect(made.map((m) => m.alpha)).toEqual(made.map(() => 0));
    vi.unstubAllGlobals();
  });
});
