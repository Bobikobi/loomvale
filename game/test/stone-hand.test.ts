/**
 * STONE HAND (public #793): the stone a figure throws or pushes leaves the drawn hand, not the middle of the tile. The hand is data
 * beside each clip (`clip.hand`, a point a frame in sheet pixels); these tests hold the data to what the sheets draw and the numbers
 * to the pure functions the world uses. No renderer.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { REPO_ROOT } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { handAt, handHiddenAt, handWorld } from '../src/clips';
import { THROW_RELEASE_MS, flightMs, stoneMotion, type Throw, LAUNCH_TURN } from '../src/stone-art';

type Clip = { race: string; view: string; verb: string; frame_ms: number; anchor: [number, number]; fit_permille?: number; hand?: [number, number][]; hand_hidden?: number[] };
type Sprite = { file: string; w: number; h: number; frames: number; clip?: Clip };
const KIT = join(REPO_ROOT, 'content', 'kit', 'core');
const sprites = (JSON.parse(readFileSync(join(KIT, 'kit.json'), 'utf8')) as { kit: { sprites: Record<string, Sprite> } }).kit.sprites;
const RACES = ['human', 'elf', 'skeleton'];
const VIEWS = ['front', 'left', 'back'];
/** The throw's cells whose hand comes forward and opens after the fifth frame, by how many frames of the clip hold the thing; the rest let go at frame 4. The push lets go at frame 2. */
const LATE: Readonly<Record<string, number>> = { 'human left': 6, 'elf back': 6, 'elf left': 7, 'skeleton left': 6, 'skeleton back': 6 };

const cell = (race: string, verb: string, view: string): Sprite => sprites[`chars/${race}_${verb}_${view}`]!;

const PICTURE_MS = 1000 / 60;
const ART_PX = 64;
const sides = [
  { view: 'front', flip: false, aim: [0, 1] },
  { view: 'back', flip: false, aim: [0, -1] },
  { view: 'left', flip: false, aim: [-1, 0] },
  { view: 'left', flip: true, aim: [1, 0] },
] as const;

function torchSample(race: string, side: (typeof sides)[number], range = 3, roll = 2) {
  const { w, h, clip } = cell(race, 'throw', side.view);
  const found = clip!;
  const release = (found.hand!.length - 1) * found.frame_ms;
  const scale = (found.fit_permille ?? 1000) / (1000 * ART_PX);
  const fig = { x: 5.5, y: 5.5, originX: found.anchor[0] / w, originY: found.anchor[1] / h, scaleX: scale, scaleY: scale, w, h, flip: side.flip };
  const drawn = (t: number) => handWorld(fig, handAt(found, t)!);
  const drawnFrame = (frame: number) => handWorld(fig, found.hand![frame]!);
  const hand = drawn(release);
  const previous = drawn(release - found.frame_ms);
  const torchLaunch = [hand.x - previous.x, hand.y - previous.y] as const;
  const [dx, dy] = side.aim;
  const shot: Throw = {
    from: [5, 5], touch: [5 + dx * range, 5 + dy * range], at: [5 + dx * (range + roll), 5 + dy * (range + roll)],
    size: 'small', ms: flightMs(1000, 'throw', release), restTurn: Math.PI / 2,
    hand: { x: hand.x, y: fig.y, lift: fig.y - hand.y },
  };
  const flight = stoneMotion({ ...shot, torchLaunch });
  const original = stoneMotion(shot);
  const onScreen = (t: number) => {
    const pose = flight.at(t);
    return { x: pose.x, y: pose.y - pose.lift };
  };
  return { drawn, drawnFrame, frameMs: found.frame_ms, release, hand, torchLaunch, flight, original, onScreen };
}

describe('the torch release at 60 pictures a second', () => {
  test('it stays on the drawn hand through release and goes on with the hand, never further aside than the launch may turn', () => {
    let maxGap = 0;
    let worstCosine = 1;
    let widest = 0;
    for (const race of RACES) for (const side of sides) {
      const { drawn, drawnFrame, frameMs, release, hand, torchLaunch: [dx, dy], flight, onScreen } = torchSample(race, side);
      const firstAir = Math.ceil(release / PICTURE_MS);
      // The stretched pose contains the last hand step. Measure any added jump against that pose.
      for (let picture = 0; picture <= firstAir; picture++) {
        const grip = drawnFrame(Math.floor(picture * PICTURE_MS / frameMs));
        const torch = picture < firstAir ? drawn(picture * PICTURE_MS) : onScreen(0);
        maxGap = Math.max(maxGap, Math.hypot(torch.x - grip.x, torch.y - grip.y) * ART_PX);
      }
      const touch = onScreen(flight.touchMs);
      const chord = [touch.x - hand.x, touch.y - hand.y] as const;
      let previous = hand;
      for (let picture = 1; picture <= 6; picture++) {
        const next = onScreen(picture * PICTURE_MS);
        const x = next.x - previous.x;
        const y = next.y - previous.y;
        const cosine = (ax: number, ay: number): number => Math.max(-1, Math.min(1, (x * ax + y * ay) / (Math.hypot(x, y) * Math.hypot(ax, ay))));
        const aside = Math.acos(cosine(chord[0], chord[1]));
        widest = Math.max(widest, aside);
        // a hand already going the thing's way is followed exactly
        if (aside < LAUNCH_TURN - 0.01) worstCosine = Math.min(worstCosine, cosine(dx, dy));
        previous = next;
      }
    }
    expect(maxGap).toBeLessThanOrEqual(0.5);
    expect(worstCosine).toBeGreaterThan(0.999);
    expect(widest).toBeLessThan(LAUNCH_TURN + 0.01);
  });

  test('the launch takes no step larger than its flight speed permits and keeps the first touch and rest', () => {
    let largestOverrun = -Infinity;
    for (const race of RACES) for (const side of sides) for (const [range, roll] of [[3, 2], [1, 0], [0, 0]] as const) {
      const { hand, flight, original, onScreen } = torchSample(race, side, range, roll);
      const touch = original.at(original.touchMs);
      const stride = Math.hypot(touch.x - hand.x, touch.y - hand.y) * PICTURE_MS / flight.touchMs;
      for (let picture = 1; picture <= 6; picture++) {
        const a = onScreen((picture - 1) * PICTURE_MS);
        const b = onScreen(picture * PICTURE_MS);
        largestOverrun = Math.max(largestOverrun, (Math.hypot(b.x - a.x, b.y - a.y) - stride) * ART_PX);
      }
      expect(flight.touchMs).toBe(original.touchMs);
      expect(flight.at(flight.touchMs)).toEqual(touch);
      const almost = onScreen(flight.touchMs - 0.001);
      expect(Math.hypot(almost.x - touch.x, almost.y - touch.y) * ART_PX).toBeLessThan(0.01);
      expect(flight.at(flight.ms)).toEqual(original.at(original.ms));
    }
    expect(largestOverrun).toBeLessThanOrEqual(0.5);
  });
});

describe('the hand points are data beside the clips', () => {
  test('every throw and push clip names its hand up to its release frame, and every carry clip names the stone in its hands', () => {
    for (const race of RACES) {
      for (const view of VIEWS) {
        const throwing = cell(race, 'throw', view).clip!.hand;
        const pushing = cell(race, 'push', view).clip!.hand;
        const carrying = cell(race, 'carry', view);
        expect(throwing, `${race} throw ${view}`).toHaveLength(LATE[`${race} ${view}`] ?? 5);
        expect(pushing, `${race} push ${view}`).toHaveLength(3);
        expect(carrying.clip!.hand, `${race} carry ${view}`).toHaveLength(carrying.frames);
      }
    }
  });

  test('seen from the side, a thing leaves the hand in front of the head', () => {
    for (const race of RACES) {
      const { w, clip } = cell(race, 'throw', 'left');
      expect(clip!.hand!.at(-1)![0], race).toBeLessThan(w / 2 - 16);
    }
  });

  test('a thing comes down at one moment after the throw began, whoever throws it', () => {
    for (const race of RACES) for (const view of VIEWS) {
      const { clip } = cell(race, 'throw', view);
      const release = (clip!.hand!.length - 1) * clip!.frame_ms;
      expect(release + flightMs(1000, 'throw', release), `${race} throw ${view}`).toBe(THROW_RELEASE_MS.throw + 1000);
    }
    expect(flightMs(1000, 'throw', 0)).toBe(1000);
  });

  test('every point is inside its frame', () => {
    for (const [name, s] of Object.entries(sprites)) {
      for (const [x, y] of s.clip?.hand ?? []) {
        expect(x >= 0 && x < s.w && y >= 0 && y < s.h, `${name}: ${x},${y} in ${s.w} x ${s.h}`).toBe(true);
      }
    }
  });

  test('a throwing hand lies on the drawn figure in every frame its body does not hide it in', () => {
    for (const race of RACES) {
      for (const view of VIEWS) {
        const { file, w, clip } = cell(race, 'throw', view);
        const png = readPng(join(KIT, file));
        const hidden = clip!.hand_hidden ?? [];
        const off = clip!.hand!.flatMap(([x, y], frame) => {
          let near = false;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) near ||= png.data[((y + dy) * png.width + frame * w + x + dx) * 4 + 3]! > 0;
          return near || hidden.includes(frame) ? [] : [frame];
        });
        expect(off, `${race} throw ${view}`).toEqual([]);
        // the hand that opens is always seen: a thing never leaves a hidden hand
        expect(hidden, `${race} throw ${view}`).not.toContain(clip!.hand!.length - 1);
      }
    }
  });

  test('the push begins where the carry left the stone: its first point is the carry\'s standing point in the push sheet\'s own frame', () => {
    for (const race of RACES) {
      for (const view of VIEWS) {
        const carry = cell(race, 'carry', view);
        const push = cell(race, 'push', view);
        const last = carry.clip!.hand![carry.frames - 1]!;
        const [ax, ay] = carry.clip!.anchor;
        const [bx, by] = push.clip!.anchor;
        expect(push.clip!.hand![0], `${race} ${view}`).toEqual([last[0] - ax + bx, last[1] - ay + by]);
      }
    }
  });
});

describe('the hand stands where its frame draws it', () => {
  const found = { frame_ms: 100, hand: [[0, 0], [10, 20], [30, 20]] as const };
  test('through a whole frame it is that frame\'s point, after the last it stays', () => {
    expect(handAt(found, 0)).toEqual([0, 0]);
    expect(handAt(found, 99)).toEqual([0, 0]);
    expect(handAt(found, 100)).toEqual([10, 20]);
    expect(handAt(found, 199)).toEqual([10, 20]);
    expect(handAt(found, 200)).toEqual([30, 20]);
    expect(handAt(found, 9999)).toEqual([30, 20]);
  });
  test('the body hides it through the whole of a hidden frame and in no other', () => {
    const behind = { frame_ms: 100, handHidden: [1] };
    expect([0, 99, 100, 199, 200].map((ms) => handHiddenAt(behind, ms))).toEqual([false, false, true, true, false]);
    expect(handHiddenAt({ frame_ms: 100 }, 100)).toBe(false);
  });
  test('a clip with no hand, or not begun, has none', () => {
    expect(handAt({ frame_ms: 100 }, 10)).toBeUndefined();
    expect(handAt(found, -1)).toBeUndefined();
  });
});

describe('a point of the frame in the world', () => {
  const fig = { x: 100, y: 50, originX: 0.5, originY: 0.8, scaleX: 0.25, scaleY: 0.25, w: 128, h: 128, flip: false };
  test('the origin is the point that stands where the figure stands', () => {
    expect(handWorld(fig, [64, 102.4])).toEqual({ x: 100, y: 50 });
  });
  test('right of the origin is right, and a figure drawn flipped has it on the left', () => {
    expect(handWorld(fig, [96, 102.4]).x).toBeCloseTo(108);
    expect(handWorld({ ...fig, flip: true }, [96, 102.4]).x).toBeCloseTo(92);
    expect(handWorld(fig, [64, 70.4]).y).toBeCloseTo(42);
  });
});

describe('a stone leaves the hand', () => {
  const base = { size: 'large' as const, from: [5, 5] as [number, number], touch: [9, 5] as [number, number], at: [10, 5] as [number, number], ms: 700 };
  test('it starts at the hand, in the air at the hand\'s height, and the flight is the same from there on', () => {
    const m = stoneMotion({ ...base, hand: { x: 5.3, y: 5.9, lift: 0.8 } });
    const start = m.at(0);
    expect([start.x, start.y, start.lift]).toEqual([5.3, 5.9, 0.8]);
    expect(m.at(m.touchMs).x).toBeCloseTo(9.5);
    expect(m.at(m.touchMs).lift).toBeCloseTo(0);
    expect(m.at(700).done).toBe(true);
  });
  test('with no hand it leaves the middle of the tile as before', () => {
    const start = stoneMotion(base).at(0);
    expect([start.x, start.y]).toEqual([5.5, 5.5]);
    expect(start.shrink).toBe(1);
  });
  test('a stone drawn small in the hand grows to its own size by the middle of the air, with no pop at the release', () => {
    const m = stoneMotion({ ...base, hand: { x: 5.5, y: 5.5, lift: 0.8, share: 0.5 } });
    expect(m.at(0).shrink).toBeCloseTo(0.5);
    expect(m.at(m.touchMs / 2).shrink).toBeCloseTo(1);
    expect(m.at(m.touchMs - 1).shrink).toBe(1);
  });
  test('a stone in the hand with no share is its own size all the way: an object keeps its size (#874)', () => {
    const m = stoneMotion({ ...base, hand: { x: 5.5, y: 5.5, lift: 0.8 } });
    for (const t of [0, m.touchMs / 4, m.touchMs / 2, m.touchMs - 1]) expect(m.at(t).shrink).toBe(1);
  });
});

describe('a torch comes down', () => {
  const PIC = 1000 / 30;
  // where the hand lets go, from the thrower's tile: the side views let go before the body, the front and back ones on the foot line; and when, by race and view
  const views = { left: { dir: [-1, 0], hand: [0.27, 1] }, right: { dir: [1, 0], hand: [0.73, 1] }, front: { dir: [0, 1], hand: [0.35, 1] }, back: { dir: [0, -1], hand: [0.6, 1] } } as const;
  const throws = Object.entries(views).flatMap(([view, { dir, hand }]) => [[1, 1], [2, 1], [3, 2]].flatMap(([range, roll]) => [312, 390, 468].map((release) => ({
    name: `${view}, ${range! + roll!} tiles, let go after ${release} ms`,
    ev: {
      size: 'small' as const, from: [9, 9] as [number, number], touch: [9 + dir[0] * range!, 9 + dir[1] * range!] as [number, number], at: [9 + dir[0] * (range! + roll!), 9 + dir[1] * (range! + roll!)] as [number, number],
      ms: flightMs(700, 'throw', release), hand: { x: 9 + hand[0], y: 9 + hand[1], lift: 0.8 },
    },
  }))));
  test.each(throws)('$name: it never runs faster on the ground than it flew, it only slows, and it rests where and when the kernel says', ({ ev }) => {
    const m = stoneMotion({ ...ev, restTurn: 1 });
    const pace = (t: number): number => Math.hypot(m.at(t + PIC).x - m.at(t).x, m.at(t + PIC).y - m.at(t).y);
    const air = pace(m.touchMs - PIC - 1);
    const land = Array.from({ length: Math.floor((m.ms - m.touchMs) / PIC) }, (_, k) => pace(m.touchMs + k * PIC));
    expect(land[0]!).toBeLessThanOrEqual(air + 1e-9);
    for (let k = 1; k < land.length; k++) expect(land[k]!).toBeLessThan(land[k - 1]!);
    expect(m.touchMs / PIC).toBeGreaterThanOrEqual(8);
    expect(m.at(ev.ms)).toMatchObject({ lift: 0, done: true });
    expect(m.at(ev.ms).x).toBeCloseTo(ev.at[0] + 0.5);
    expect(m.at(ev.ms).y).toBeCloseTo(ev.at[1] + 0.5);
  });
  test.each([
    ['stops where it touched', { at: [6, 5] }],
    ['sinks', { at: null }],
  ] as const)('one that %s moves over the ground as a stone does', (_case, end) => {
    const ev = { size: 'small' as const, from: [5, 5] as [number, number], touch: [6, 5] as [number, number], at: end.at as [number, number] | null, ms: 544, hand: { x: 5.7, y: 6, lift: 0.8 } };
    const [torch, stone] = [stoneMotion({ ...ev, restTurn: 1 }), stoneMotion(ev)];
    for (let t = 0; t <= 544; t += 8) expect({ ...torch.at(t), spin: 0 }).toEqual({ ...stone.at(t), spin: 0 });
  });
  test('a stone still touches where the kernel says', () => {
    for (const { ev } of throws) {
      const m = stoneMotion(ev);
      expect([m.at(m.touchMs).x, m.at(m.touchMs).y]).toEqual([ev.touch[0] + 0.5, ev.touch[1] + 0.5]);
    }
  });
});
