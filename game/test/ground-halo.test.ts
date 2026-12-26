/** The halo of a thing on the ground (src/ground-halo.ts): a band that hugs the outline, as strong as she is near and as far as she sees the thing. */
import { describe, expect, test, vi } from 'vitest';

vi.mock('phaser', () => ({}));
const { GroundHalos, HALO, coverPoints, haloBand, haloStrength, howFar, mistSeen, nearness, throughShare } = await import('../src/ground-halo');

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

  test('in the dark outside her light there is none, and in it there is', () => {
    expect(haloStrength(at(1), her, sky(1, 0))).toBe(0);
    expect(haloStrength(at(1), her, sky(1, HALO.seen))).toBe(1);
    expect(haloStrength(at(1), her, sky(0.5, 0))).toBeCloseTo(0.5, 5);
  });

  test('a dropped thing is as near as its picture or its pack, whichever is nearer', () => {
    expect(haloStrength(at(2.9), her, sky(), at(1))).toBe(1);
    expect(haloStrength(at(1), her, sky(), at(2.9))).toBe(1);
    expect(haloStrength(at(2.9), her, sky(), at(3))).toBeLessThan(0.1);
  });
});

describe('behind a tree', () => {
  test('the halo shows through the leaves only when she is close, and never whole', () => {
    expect(throughShare(1)).toBe(HALO.through);
    expect(HALO.through).toBeLessThan(1);
    expect(throughShare(HALO.full + HALO.leaves)).toBe(0);
    expect(throughShare(3.5)).toBe(0);
    expect(howFar(at(2.9), her, at(1))).toBeCloseTo(1, 5);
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
    expect([made.length, asks]).toEqual([2, 1]);
    run(1);
    // the second thing's halo and each one's second image
    expect([made.length, asks]).toEqual([4, 2]);
    const over = (): number[] => [made[1]!.alpha, made[3]!.alpha];
    expect(over().every((a) => a > 0)).toBe(true);
    expect(made[1]!.depth).toBeCloseTo(40.01, 5);
    run(20);
    expect(asks).toBe(2);
    tree = undefined;
    run(30);
    expect(over()).toEqual([0, 0]);
    expect(made[0]!.alpha).toBeGreaterThan(0);
    tree = oak;
    run(30);
    expect(over().every((a) => a > 0)).toBe(true);
    expect(made.length).toBe(4);
    // by night the halo itself lies over her light's pool, and a hidden thing gets the share alone there
    const night = (frames: number): void => {
      for (let i = 0; i < frames; i++) halos.frame(things, her, { ...sky(1, 1), now: (now += 20), cover: () => tree });
    };
    night(1);
    expect(made[0]!.depth).toBeGreaterThan(9600);
    expect(made[0]!.depth).toBeLessThan(9600.5);
    expect(made[0]!.alpha).toBeCloseTo(HALO.alpha * HALO.through, 1);
    expect(over()).toEqual([0, 0]);
    tree = undefined;
    night(30);
    expect(made[0]!.alpha).toBeCloseTo(HALO.alpha, 1);
    run(1);
    expect(made[0]!.depth).toBeCloseTo(2.95, 5);
    // a wall or a stone lets nothing through, by day or lifted
    tree = { depth: 40, leaves: false };
    run(60);
    expect(over()).toEqual([0, 0]);
    night(1);
    expect(made[0]!.alpha).toBe(0);
    vi.unstubAllGlobals();
  });

  test('lifted, a halo waits for its first answer, and a thing just behind her is not lifted', () => {
    vi.stubGlobal('document', { documentElement: {} });
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '#ffffff' }));
    const made: ReturnType<typeof picture>[] = [];
    const scene = { textures: { exists: () => true }, add: { image: () => (made.push(picture(0, 0)), made.at(-1)!) } };
    const halos = new GroundHalos(scene as unknown as ConstructorParameters<typeof GroundHalos>[0]);
    const thing = (x: number, y: number) => {
      const image = picture(x * 16, y * 16);
      image.alpha = 1;
      return { image: image as unknown as Parameters<typeof halos.frame>[0][number]['image'] };
    };
    // two tiles and more off by day, a thing is laid and not asked about
    const two = [thing(her.x + 2.2, her.y), thing(her.x - 2.2, her.y)];
    let now = 0;
    const run = (things: typeof two, night: number): void => halos.frame(things, her, { ...sky(night, 1), now: (now += 20), cover: () => undefined });
    for (let i = 0; i < 33; i++) run(two, 0);
    run(two, 1);
    // by night one is asked a frame: the other stays dark until its turn
    expect([made[0]!.alpha > 0, made[1]!.alpha]).toEqual([true, 0]);
    run(two, 1);
    expect(made[1]!.alpha).toBeGreaterThan(0);
    const behind = [thing(her.x, her.y - 1)];
    run(behind, 1);
    expect(made.at(-1)!.depth).toBeCloseTo(2.95, 5);
    vi.unstubAllGlobals();
  });
});
