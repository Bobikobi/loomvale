/** The leading star: near her on the way to the find, inside the view, off what lies on the ground, and never jumping. */
import { describe, expect, test } from 'vitest';

import { LEAD, LeadStar, type LeadInput, viewReach } from '../src/lead-star';
import { MOTE_ART_PX, moteEdge, moteInk } from '../src/mist';
import { ART_PX } from '../src/walking';

/** A view as wide as the desktop's and as low as a phone's, round her. */
const viewOf = ([x, y]: readonly [number, number], w = 10, h = 5.6) => ({ x: x + 0.5 - w / 2, y: y + 0.5 - h / 2, right: x + 0.5 + w / 2, bottom: y + 0.5 + h / 2 });
const input = (from: readonly [number, number], o: Partial<LeadInput> = {}): LeadInput => ({ from, find: [11, 19], beside: [0, 0], view: viewOf(from), now: 0, key: 'k', ...o });
const away = (p: { x: number; y: number }, [x, y]: readonly [number, number]) => Math.hypot(p.x - (x + 0.5), p.y - (y + 0.5));

describe('the leading star', () => {
  test('stands 1.8 tiles from her on the way to the find, whatever the way', () => {
    for (const find of [[25, 14], [-5, 14], [10, 30], [10, -3], [20, 24]] as const) {
      expect(away(new LeadStar().step(input([10, 14], { find, view: viewOf([10, 14], 10, 8) })), [10, 14])).toBeCloseTo(LEAD.reach);
    }
  });

  test('keeps 0.8 of a tile inside a low view', () => {
    const view = viewOf([10, 14], 6, 3.4);
    const p = new LeadStar().step(input([10, 14], { find: [10, 30], view }));
    expect(p.y).toBeCloseTo(view.bottom - LEAD.margin);
    expect(viewReach([10, 14], [10, 30], view)).toBeCloseTo(0.9);
  });

  test('settles beside the find once that is nearer than 1.8', () => {
    const p = new LeadStar().step(input([11, 18], { beside: [0.3, -0.1] }));
    expect(p.x).toBeCloseTo(11.8);
    expect(p.y).toBeCloseTo(19.4);
  });

  test('glides out to the first clear place, and no frame moves it more than she moved and 3 art px', () => {
    const star = new LeadStar();
    const from = [11, 12] as const;
    // something lies from 1.6 to 2.2 tiles south of her
    const covered = (_x: number, y: number) => y > from[1] + 0.5 + 1.6 && y < from[1] + 0.5 + 2.2;
    let p = star.step(input(from, { view: viewOf(from, 10, 8) }));
    for (let frame = 1; frame <= 120; frame++) {
      const q = star.step(input(from, { view: viewOf(from, 10, 8), covered, now: frame * 16 }));
      expect(Math.hypot(q.x - p.x, q.y - p.y) * ART_PX).toBeLessThanOrEqual(LEAD.glideArt + 1e-9);
      p = q;
    }
    expect(away(p, from)).toBeCloseTo(2.4);
  });

  test('a walk with everything covered or clear asks at most 10 points in a frame', () => {
    for (const covered of [() => true, () => false, (x: number, y: number) => Math.floor(x * 3 + y * 5) % 2 === 0]) {
      const star = new LeadStar();
      for (let frame = 0; frame < 600; frame++) {
        const from = [11 + Math.sin(frame / 60), 2 + frame / 40] as const;
        let asks = 0;
        star.step(input(from, { now: frame * 16, view: viewOf(from, 12, 12), covered: (x, y) => { asks++; return covered(x, y); } }));
        expect(asks).toBeLessThanOrEqual(10);
      }
      expect(star.peakAsks).toBeLessThanOrEqual(10);
      expect(star.peakAsks).toBeGreaterThan(0);
    }
  });

  test('standing still with nothing under it, it asks twice a second and no more', () => {
    const star = new LeadStar();
    let asks = 0;
    for (let frame = 0; frame < 120; frame++) star.step(input([11, 12], { now: frame * 16, covered: () => (asks++, false) }));
    expect(asks).toBe(5 * 4);
  });

  test('comes back to 1.8 tiles once nothing lies there any more', () => {
    const star = new LeadStar();
    // something a tile wide lies where the star would stand, then it goes
    let there = true;
    const covered = (_x: number, y: number) => there && y < 14.5 + LEAD.reach + 0.5;
    let p = { x: 0, y: 0 };
    for (let frame = 0; frame < 120; frame++) p = star.step(input([10, 14], { find: [10, 30], view: viewOf([10, 14], 10, 8), now: frame * 16, covered }));
    expect(away(p, [10, 14])).toBeGreaterThan(LEAD.reach + 0.4);
    there = false;
    for (let frame = 120; frame < 300; frame++) p = star.step(input([10, 14], { find: [10, 30], view: viewOf([10, 14], 10, 8), now: frame * 16, covered }));
    expect(away(p, [10, 14])).toBeCloseTo(LEAD.reach);
  });

  test('starts from where a tool star stood', () => {
    const star = new LeadStar();
    star.startAt({ x: 11.5, y: 13.5 }, viewOf([11, 12]));
    const p = star.step(input([11, 12]));
    expect(Math.hypot(p.x - 11.5, p.y - 13.5) * ART_PX).toBeLessThanOrEqual(LEAD.glideArt + 1e-9);
  });

  test('forgets a tool star that has left the view', () => {
    const star = new LeadStar();
    star.startAt({ x: 2, y: 13.5 }, viewOf([11, 12]));
    expect(away(star.step(input([11, 12])), [11, 12])).toBeCloseTo(LEAD.reach);
  });
});

test("the star's edge is one art pixel round the body and the rays, and nothing under the star", () => {
  const r = (MOTE_ART_PX - 1) / 2;
  for (let y = -r - 1; y <= r + 1; y++) {
    for (let x = -r - 1; x <= r + 1; x++) if (moteInk(x, y).alpha > 0) expect(moteEdge(x, y)).toBe(0);
  }
  expect([moteEdge(r + 1, 0), moteEdge(r, 1), moteEdge(2, 2), moteEdge(r + 2, 0), moteEdge(r, 2)].map((a) => a > 0)).toEqual([true, true, true, false, false]);
});
