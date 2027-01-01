/** "No twin in sight" (docs/STANDARDS.md): a new pair fails, a listed one passes, a stale line fails, a ground plant is no landmark. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { gridOrigin, type Bundle } from '@game/kernel';
import { runCheck } from '../src/check';
import { RATCHETS, checkRatchets } from '../src/decisions/ratchets';
import { REPO_ROOT } from '../src/load';
import { WAITING_FILE, checkTwins, isLandmark, paintedProps, placedLandmarks, readWaiting, twinIssues, twinLine, twinsOf } from '../src/twins';

const OAK = 'core/base-kit:props/tree_oak';
const oak = (x: number, y: number) => ({ ref: OAK, x, y });
const KEY = `${OAK} 3,4 | 8,4`;

let valley: Bundle;
beforeAll(() => {
  const found = runCheck().assembled.bundle;
  if (!found) throw new Error('Content did not assemble into a bundle.');
  valley = found;
});

/** The valley with one more prop on it. */
const withProp = (sprite: string, x: number, y: number): Bundle => {
  const b = structuredClone(valley);
  b.map.props = [...b.map.props, { sprite, x, y, w: 1, h: 1, solid: true }];
  return b;
};
const errorsOf = (b: Bundle) => twinIssues(b, {}, REPO_ROOT);

describe('the pair', () => {
  it('a new twin fails, and the line names the drawing, both places and the distance', () => {
    const issues = checkTwins([oak(8, 4), oak(3, 4)], {});
    expect(issues).toHaveLength(1);
    expect(issues[0]!.level).toBe('error');
    expect(issues[0]!.where).toBe(`map.twins:${KEY}`);
    expect(issues[0]!.message).toMatch(/tree_oak stands at 3,4 and at 8,4, 5\.0 tiles apart, both in one 1920 x 1080 frame/);
  });

  it('a listed twin passes, whichever of the two the map names first', () => {
    const waiting = { [KEY]: 'second drawing: the kit holds one oak' };
    expect(checkTwins([oak(3, 4), oak(8, 4)], waiting)).toEqual([]);
    expect(checkTwins([oak(8, 4), oak(3, 4)], waiting)).toEqual([]);
  });

  it('a stale line fails', () => {
    const issues = checkTwins([oak(3, 4)], { [KEY]: 'move: 8,4 -> 20,4' });
    expect(issues.map((i) => [i.file, i.where, i.level])).toEqual([[WAITING_FILE, KEY, 'error']]);
  });

  it('a listed thing moved to where it is still a twin fails twice: the new pair and the stale line', () => {
    expect(checkTwins([oak(3, 4), oak(9, 4)], { [KEY]: 'second drawing: one oak' })).toHaveLength(2);
  });

  it('a line with no reason fails', () => {
    expect(checkTwins([oak(3, 4), oak(8, 4)], { [KEY]: 'later' })[0]!.message).toMatch(/does not say why/);
  });

  it('the reach ends at the diagonal, and another drawing or another facing is no twin', () => {
    expect(twinsOf([oak(1, 1), oak(12, 4)])).toHaveLength(1); // 11.40
    expect(twinsOf([oak(1, 1), oak(13, 1)])).toEqual([]);
    expect(twinsOf([oak(1, 1), { ref: 'core/base-kit:props/dead_tree', x: 2, y: 1 }])).toEqual([]);
    expect(twinsOf([oak(1, 1), { ref: 'maru/kit:props/tree_oak', x: 2, y: 1 }])).toEqual([]);
    // two dead trees of the valley 1.4 tiles apart that stand opposite ways round
    expect(twinsOf([{ ref: 'core/base-kit:props/dead_tree', x: 13, y: 6 }, { ref: 'core/base-kit:props/dead_tree', x: 12, y: 5 }])).toEqual([]);
  });

  it('one frame is 10 tiles wide and 5.6 high', () => {
    expect(twinsOf([oak(1, 1), oak(11, 1)])[0]!.oneFrame).toBe(true);
    expect(twinsOf([oak(1, 1), oak(1, 6)])[0]!.oneFrame).toBe(true);
    expect(twinsOf([oak(1, 1), oak(1, 7)])[0]!.oneFrame).toBe(false);
  });
});

describe('what is a landmark', () => {
  it('trees, rocks, stumps, logs and built things are; so is a drawing with no row yet, such as a cart', () => {
    for (const n of ['tree_oak', 'dead_tree', 'rock_mossy', 'rock_stones', 'stump', 'log_fallen', 'bush_berry', 'standing_stone', 'cart']) {
      expect(isLandmark(`core/base-kit:props/${n}`), n).toBe(true);
    }
  });

  it('a plain ground plant is not, nor its drawn variant, nor a mark with no ink', () => {
    for (const n of ['grass_tall', 'grass_tall_b', 'reeds', 'herb_plant', 'herb_plant_b', 'flowers', 'flowers_blue', 'mushroom_patch', 'mushrooms_small', 'pebbles', 'crossing_mark']) {
      expect(isLandmark(`core/base-kit:props/${n}`), n).toBe(false);
    }
  });
});

describe('the valley', () => {
  it('has no twin off the list and no stale line', () => {
    expect(errorsOf(valley)).toEqual([]);
  });

  it('finds the same pairs on the map as it lay before the rows on top came, by the same names', () => {
    const [ox, oy] = gridOrigin(valley.map);
    expect([ox, oy]).toEqual([0, 5]);
    const before = structuredClone(valley);
    delete before.map.moved;
    for (const p of before.map.props) p.y -= oy;
    for (const i of Object.values(before.instances)) i.y -= oy;
    const keys = (b: Bundle) => twinsOf(placedLandmarks(b, paintedProps(REPO_ROOT))).map((t) => t.key);
    expect(keys(valley).length).toBeGreaterThan(0);
    expect(keys(valley)).toEqual(keys(before));
  });

  it('catches a new twin with one of the two on the new rows, and names the tiles of the map', () => {
    const cart = 'core/base-kit:props/cart';
    const b = withProp(cart, 16, 2);
    b.map.props.push({ sprite: cart, x: 18, y: 7, w: 1, h: 1, solid: true });
    const issues = twinIssues(b, {}, REPO_ROOT).filter((i) => i.level === 'error');
    expect(issues).toHaveLength(1);
    expect(issues[0]!.message).toContain('stands at 16,2 and at 18,7');
  });

  it('counts a copy beside its painted source and refuses two carts side by side', () => {
    const source = { ...oak(18, 14), drawing: 'valley-oak-example', flip: false, source: true } as const;
    expect(twinsOf([source, { ...oak(19, 14), drawing: source.drawing, flip: false }])).toHaveLength(1);
    const b = withProp('core/base-kit:props/cart', 16, 4);
    b.map.props.push({ sprite: 'core/base-kit:props/cart', x: 18, y: 4, w: 1, h: 1, solid: true });
    expect(errorsOf(b)).toHaveLength(1);
  });

  it('names the extension\'s own file when its node is one of the two', () => {
    const b = structuredClone(valley);
    b.instances['ceosisrael/glade-figs#9'] = { source: 'ceosisrael/glade-figs', kind: 'resource', x: 6, y: 17 };
    const file = 'content/extensions/ceosisrael/resources/glade-figs.json';
    const issues = twinIssues(b, { 'ceosisrael/glade-figs': file }, REPO_ROOT);
    // four places and two drawings: one new pair beside the pair that waits
    expect(issues).toHaveLength(1);
    expect(new Set(issues.map((i) => i.file))).toEqual(new Set([file]));
  });

  it('takes one more fern-high plant beside its own kind', () => {
    expect(errorsOf(withProp('core/base-kit:props/herb_plant', 13, 18))).toEqual([]);
    expect(errorsOf(withProp('core/base-kit:props/grass_tall', 12, 26))).toEqual([]);
  });

  it('leaves out the lamp the plate paints and the wolves', () => {
    const things = placedLandmarks(valley, paintedProps(REPO_ROOT));
    expect(paintedProps(REPO_ROOT).has('core/town-lantern')).toBe(true);
    expect(things.some((t) => t.ref.endsWith('/lantern_post') && t.x === 21 && t.y === 4)).toBe(false);
    expect(things.some((t) => t.ref.endsWith('/hazard_wolf'))).toBe(false);
  });
});

describe('the list', () => {
  it('is a registered ratchet: a new line is refused against the base', () => {
    const ratchet = RATCHETS.find((r) => r.file === WAITING_FILE)!;
    const text = JSON.stringify(readWaiting(REPO_ROOT));
    const grown = JSON.stringify({ ...readWaiting(REPO_ROOT), [KEY]: 'second drawing: one oak' });
    expect(checkRatchets(() => text, () => text, [ratchet])).toEqual([]);
    expect(checkRatchets(() => grown, () => text, [ratchet])).toHaveLength(1);
  });

  it('names itself when a merge leaves it broken', () => {
    const repo = mkdtempSync(join(tmpdir(), 'twins-'));
    try {
      mkdirSync(dirname(join(repo, WAITING_FILE)), { recursive: true });
      writeFileSync(join(repo, WAITING_FILE), '<<<<<<< HEAD\n{}\n');
      expect(() => readWaiting(repo)).toThrow(WAITING_FILE);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('is counted in one line by what each pair waits for', () => {
    expect(twinLine({ a: 'move: 1,1 -> 2,2', b: 'second drawing: x', c: 'second drawing: y' })).toMatch(/3 pairs .*: 1 for a move, 2 for a second drawing/);
  });
});
