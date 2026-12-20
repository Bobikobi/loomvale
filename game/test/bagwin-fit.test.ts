import { describe, expect, it } from 'vitest';
import { cellOf, clipProblems, dropSpot, fitSprite, heldCell, labelProblems, tapSpot, placementTransform, ghostItemFor, overlapProblems, overlaps, distToRect, nearestSpot, nearestThing, REACH_PX, type ContentBox } from '../src/ui/bagwin-fit';
import { readFileSync } from 'node:fs';
import { RARITIES } from '@game/schema';
import { loadBundle } from '../../tools/test/helpers/world';

/** The content's centre after the placement, against the inner box's centre, in screen pixels (the frame sits on the box's centre). */
function centreError(box: ContentBox, p: ReturnType<typeof fitSprite>): [number, number] {
  // the frame's centre is on the box's centre; the content's centre is at (cx, cy) from it in the frame's own axes
  const cx = (box.x + box.w / 2 - box.fw / 2) * p.k;
  const cy = (box.y + box.h / 2 - box.fh / 2) * p.k;
  // translate(-dx,-dy) then, if turned, rotate(90deg): the point (cx,cy) goes to R * (cx - dx, cy - dy)
  return [cx - p.dx, cy - p.dy];
}

describe('fitSprite', () => {
  const coin: ContentBox = { x: 3, y: 5, w: 10, h: 9, fw: 16, fh: 16 };

  it('centres the opaque box, not the frame', () => {
    const p = fitSprite(coin, 74, 70);
    expect(centreError(coin, p)).toEqual([0, 0]);
    expect(p.dx).toBeCloseTo((3 + 5 - 8) * p.k);
    expect(p.dy).toBeCloseTo((5 + 4.5 - 8) * p.k);
  });

  it('leaves at least the asked air on every side', () => {
    for (const [w, h] of [[74, 70], [112, 106], [56, 56], [40, 40], [32, 28], [150, 220]] as const) {
      for (const box of [coin, { x: 0, y: 0, w: 16, h: 16, fw: 16, fh: 16 }, { x: 2, y: 1, w: 7, h: 14, fw: 16, fh: 16 }] as ContentBox[]) {
        const p = fitSprite(box, w, h, 2);
        expect(p.width).toBeLessThanOrEqual(w - 4 + 1e-9);
        expect(p.height).toBeLessThanOrEqual(h - 4 + 1e-9);
        expect(p.air).toBeGreaterThanOrEqual(2 - 1e-9);
      }
    }
  });

  it('draws at a whole number of pixels per art pixel while it fits at 1, and a fraction only when it cannot', () => {
    expect(Number.isInteger(fitSprite(coin, 74, 70).k)).toBe(true);
    const big = fitSprite({ x: 0, y: 0, w: 64, h: 64, fw: 64, fh: 64 }, 40, 40);
    expect(big.k).toBeLessThan(1);
    expect(big.width).toBeLessThanOrEqual(36 + 1e-9);
  });

  it('puts the frame on the box centre by itself, whatever the frame size, then the content on it', () => {
    const p = fitSprite(coin, 74, 70);
    expect(placementTransform(p)).toBe(`translate(-50%,-50%) translate(${-p.dx}px,${-p.dy}px)`);
    const turned = fitSprite({ x: 0, y: 4, w: 15, h: 8, fw: 16, fh: 16 }, 70, 140);
    expect(placementTransform(turned)).toMatch(/^translate\(-50%,-50%\) rotate\(90deg\) translate\(/);
  });

  it('turns a long thing a quarter so it fills a space of the other shape', () => {
    const log: ContentBox = { x: 0, y: 4, w: 15, h: 8, fw: 16, fh: 16 };
    const upright = fitSprite(log, 70, 140);
    expect(upright.turn).toBe(true);
    expect(upright.height).toBeGreaterThan(upright.width);
    const lying = fitSprite(log, 140, 70);
    expect(lying.turn).toBe(false);
    // a square-ish thing is never turned
    expect(fitSprite(coin, 70, 140).turn).toBe(false);
  });
});

describe('ghostItemFor', () => {
  const items = {
    'a/hood': { sprite: 'patch', wear: { slot: 'head' } },
    'a/jerkin': { sprite: 'patch', wear: { slot: 'top' } },
    'a/shoes': { sprite: 'patch', wear: { slot: 'feet' } },
    'a/stew': { sprite: 'patch' },
    'a/hat': { sprite: 'hat', wear: { slot: 'head' } },
    'a/coat': { sprite: 'coat', wear: { slot: 'top' } },
    'a/amulet': { sprite: 'coin', wear: { slot: 'jewelry' } },
    'a/coin': { sprite: 'coin' },
    'a/charm': { sprite: 'charm', wear: { slot: 'jewelry' } },
    'a/cap': { sprite: 'cap', wear: { slot: 'head', look: true } },
    'a/boots': { sprite: 'stick', wear: { slot: 'feet', look: true } },
    'a/twig': { sprite: 'stick', wear: { slot: 'top', look: true } },
  };

  it('picks an item that goes in the slot and has a picture of its own', () => {
    expect(ghostItemFor(items, 'head', false)).toBe('a/hat');
    expect(ghostItemFor(items, 'top', false)).toBe('a/coat');
    expect(ghostItemFor(items, 'jewelry1', false)).toBe('a/charm');
    expect(ghostItemFor(items, 'jewelry2', false)).toBe('a/charm');
    expect(ghostItemFor(items, 'head', true)).toBe('a/cap');
  });

  it('shows nothing where only a stand-in picture exists, or no item at all', () => {
    expect(ghostItemFor(items, 'feet', false)).toBeUndefined();
    expect(ghostItemFor(items, 'feet', true)).toBeUndefined();
    expect(ghostItemFor(items, 'outfit', false)).toBeUndefined();
    expect(ghostItemFor(items, 'hands', false)).toBeUndefined();
  });
});

describe('geometry checks', () => {
  const a = { name: 'feet', rect: { x: 0, y: 0, w: 96, h: 44 } };
  const b = { name: 'hand tool', rect: { x: 90, y: 20, w: 44, h: 44 } };
  const c = { name: 'belt tool', rect: { x: 96, y: 0, w: 44, h: 44 } };

  it('names every pair that overlaps', () => {
    expect(overlaps(a.rect, b.rect)).toBe(true);
    expect(overlapProblems([a, b, c])).toEqual(['feet overlaps hand tool', 'hand tool overlaps belt tool']);
  });

  it('lets boxes that only touch stand', () => {
    expect(overlaps(a.rect, c.rect)).toBe(false);
    expect(overlapProblems([a, c])).toEqual([]);
  });

  it('names every box that leaves its frame, with a pixel of slack', () => {
    const frame = { x: 0, y: 0, w: 100, h: 100 };
    expect(clipProblems([{ name: 'foot', rect: { x: 10, y: 80, w: 91, h: 20 } }, { name: 'free', rect: { x: 80, y: 90, w: 30, h: 8 } }], frame)).toEqual(['free leaves the frame']);
  });
});

describe('labelProblems', () => {
  const slot = { x: 100, y: 50, w: 88, h: 44 };

  it('passes a name that keeps 4 px to its box on both sides', () => {
    expect(labelProblems([{ name: 'jewelry1', slot, label: { x: 130, y: 64, w: 54, h: 14 } }])).toEqual([]);
  });

  it('names a label that runs up to or over a line', () => {
    expect(labelProblems([{ name: 'jewelry1', slot, label: { x: 130, y: 64, w: 58, h: 14 } }, { name: 'back', slot, label: { x: 99, y: 64, w: 40, h: 14 } }]))
      .toEqual(['label jewelry1 has 30px left and 0px right of 4', 'label back has -1px left and 49px right of 4']);
  });

  it('leaves a name that hangs under its box to the overlap check', () => {
    expect(labelProblems([{ name: 'head', slot, label: { x: 90, y: 96, w: 100, h: 12 } }])).toEqual([]);
  });
});

describe('moving a thing in the grid', () => {
  const rect = { x: 100, y: 50, w: 400, h: 300 };

  it('finds the cell under a point, none outside', () => {
    expect(cellOf(100, 50, rect, 4, 3)).toEqual([0, 0]);
    expect(cellOf(499, 349, rect, 4, 3)).toEqual([3, 2]);
    expect(cellOf(250, 160, rect, 4, 3)).toEqual([1, 1]);
    expect(cellOf(500, 100, rect, 4, 3)).toBeUndefined();
    expect(cellOf(99, 100, rect, 4, 3)).toBeUndefined();
  });

  it('keeps the held cell inside the thing, and drops its top left where the held cell lands', () => {
    // a 1x3 thing at (2,0) taken by its last cell lies on row 2
    const held = heldCell([2, 0], [1, 3], [2, 2]);
    expect(held).toEqual([0, 2]);
    expect(dropSpot([4, 3], held)).toEqual([4, 1]);
    // a point that lies beyond the thing's own cells is held at the nearest of them
    expect(heldCell([2, 0], [1, 3], [5, 7])).toEqual([0, 2]);
  });

  it('pulls a tapped spot back inside the grid when the thing would hang over', () => {
    expect(tapSpot([3, 2], [2, 2], [4, 3])).toEqual([2, 1]);
    expect(tapSpot([0, 0], [1, 2], [4, 3])).toEqual([0, 0]);
    expect(tapSpot([3, 2], [1, 1], [4, 3])).toEqual([3, 2]);
  });
});

describe('a tap in the air beside a thing (the phone)', () => {
  const things = [{ x: 100, y: 100, w: 62, h: 62 }, { x: 200, y: 100, w: 31, h: 31 }];
  it('reaches 24 px: the nearest thing whose edge is within it, and none beyond', () => {
    const one = [things[0]!];
    expect(REACH_PX).toBe(24);
    expect(distToRect(131, 131, things[0]!)).toBe(0);
    expect(nearestThing(180, 130, one)).toBe(0); // 18 px right of its edge
    expect(nearestThing(186, 130, one)).toBe(0); // 24 px: still taken
    expect(nearestThing(187, 130, one)).toBeUndefined(); // 25 px
    expect(nearestThing(100 - 16, 100 - 16, one)).toBe(0); // a corner, 22.6 px away along the diagonal
    expect(nearestThing(100 - 17, 100 - 17, one)).toBeUndefined(); // 24.04 px
  });
  it('takes the nearer of two, the first of two alike, and nothing when the air is empty', () => {
    expect(nearestThing(190, 115, things)).toBe(1); // 10 px from the second, 28 from the first
    expect(nearestThing(181, 115, things)).toBe(0);
    expect(nearestThing(400, 400, things)).toBeUndefined();
    expect(nearestThing(0, 0, [])).toBeUndefined();
  });
});

describe('the spot shown for a lifted thing', () => {
  const at = { x: 0, y: 0 };
  const open = () => true;
  it('is the legal spot whose footprint centre is nearest the finger', () => {
    // a 2 x 2 thing on an 8 x 6 grid of 30 px cells: a finger at (100, 40) is over column 3, row 1
    expect(nearestSpot(100, 40, [2, 2], [8, 6], at, 30, open)).toEqual([2, 0]);
    expect(nearestSpot(100, 60, [2, 2], [8, 6], at, 30, open)).toEqual([2, 1]);
    // outside the grid it is the nearest edge spot
    expect(nearestSpot(1000, 1000, [2, 2], [8, 6], at, 30, open)).toEqual([6, 4]);
    expect(nearestSpot(-50, -50, [2, 2], [8, 6], at, 30, open)).toEqual([0, 0]);
  });
  it('skips spots the kernel refuses and shows the nearest that is left, or none', () => {
    const noTop = (to: [number, number]) => to[1] > 0;
    expect(nearestSpot(100, 20, [2, 2], [8, 6], at, 30, noTop)).toEqual([2, 1]);
    expect(nearestSpot(100, 20, [2, 2], [8, 6], at, 30, () => false)).toBeUndefined();
    // a thing larger than the grid has no spot
    expect(nearestSpot(0, 0, [9, 2], [8, 6], at, 30, open)).toBeUndefined();
  });
  it('breaks a tie toward the first row and column', () => {
    expect(nearestSpot(30, 30, [2, 2], [8, 6], at, 30, open)).toEqual([0, 0]);
  });
});

describe('the tint of a cell by rarity (the owner, 19.12)', () => {
  const css = readFileSync(new URL('../src/ui/bagwin.css', import.meta.url), 'utf8');

  it('gives every rarity a tint (common is the plain lining) and every item of the content a rarity that has one, so a new rarity fails here and not as an untinted cell', () => {
    for (const rarity of RARITIES) {
      if (rarity === 'common') continue;
      const rule = css.match(new RegExp(`\\.panel\\.bagwin \\.bw-item\\.r-${rarity} \\{([^}]*)\\}`));
      expect(rule?.[1], rarity).toMatch(/--cell-base:/);
      expect(rule?.[1], rarity).toMatch(/--cell-glow:/);
    }
    const known = new Set<string>(RARITIES);
    for (const [id, item] of Object.entries(loadBundle().items)) expect(known.has(item.rarity), `${id} is ${item.rarity}`).toBe(true);
  });
});
