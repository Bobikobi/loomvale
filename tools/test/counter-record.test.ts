import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, test } from 'vitest';

import { AHEAD_BEAT, AHEAD_STEPS, GROUND_DONE, GROUND_IN, GROUND_OUT, landIn, madeAhead, MAKING_AHEAD, placeScript, VIEW_AT, viewFault, type ViewAt } from '../src/counter-record';
import { REPO_ROOT } from '../src/load';

// read on the page at town-night, 24.12: the square's tile is 18,2, near the top of the map, so the camera stops 13 px under her foot (296,48)
const SQUARE: [number, number] = [18, 2];
const seen = (middle: [number, number]): ViewAt => ({ middle, size: [160, 90], bounds: [16, 16, 620.75, 448] });

describe('a scene is counted at its own place', () => {
  test('a view left at the waking place is refused, naming both places', () => {
    expect(viewFault(seen([104, 128]), SQUARE)).toBe('the middle of the view is at 104,128, not at 296,61 (tile 18,2): the frames would be counted at another place');
  });

  test('the view at the square passes, held by the edge of the map', () => {
    expect(viewFault(seen([296, 61]), SQUARE)).toBeUndefined();
  });

  test('away from the edges the view belongs on her foot: the next tile\'s view is refused on each side', () => {
    const at: [number, number] = [30, 20];
    expect(viewFault(seen([488, 336]), at)).toBeUndefined();
    for (const [dx, dy] of [[16, 0], [-16, 0], [0, 16], [0, -16]] as const) expect(viewFault(seen([488 + dx, 336 + dy]), at), `${dx},${dy}`).toBeDefined();
  });

  test('a view that could not be read is refused', () => {
    expect(viewFault(seen([Number.NaN, 61]), SQUARE)).toBeDefined();
  });

  test('setting her down moves the drawn figure, not the body alone', () => {
    const body = { x: 0, y: 0, place(t: number[]) { this.x = t[0]!; this.y = t[1]!; } };
    const player = { x: 6, y: 7 };
    const g = { session: { pos: [6, 7], state: { player: { at: [6, 7] } } }, world: { body, player, placePlayer(x: number, y: number) { body.place([x, y]); player.x = x; player.y = y; } } };
    new Function('window', `return ${placeScript(SQUARE)}`)({ __game: g });
    expect([g.session.pos, g.session.state.player.at, [body.x, body.y], [player.x, player.y]]).toEqual([SQUARE, SQUARE, SQUARE, SQUARE]);
  });
});

describe('a scene is counted on land that is all in', () => {
  /** A page whose first two steps run no frame, whose view then goes to the square, and whose land there comes in ten frames later. */
  const slowPage = () => {
    let steps = 0;
    const asked: boolean[] = [];
    const evalJs = (js: string): unknown => {
      const there = steps > 2;
      if (js === VIEW_AT) return seen(there ? [296, 61] : [104, 128]);
      // before the view has moved, the land asked about is the waking place's, and that is in
      if (js === GROUND_DONE) return asked.push(there), !there || steps > 12;
      const n = /i < (\d+)/.exec(js);
      steps += Number(n![1]);
      return 1;
    };
    return { page: { eval: <V>(js: string) => Promise.resolve(evalJs(js) as V) }, asked, steps: () => steps };
  };

  test('the land is asked about only once the view is at the place, and waited for', async () => {
    const p = slowPage();
    expect(await landIn(p.page, SQUARE, 'town-night')).toBe(p.steps());
    expect(p.steps()).toBeGreaterThan(12);
    expect(p.asked.every(Boolean)).toBe(true);
  });

  test('land that never comes in is refused, and the refusal names the layer', async () => {
    const answers: Record<string, unknown> = { [VIEW_AT]: seen([296, 61]), [GROUND_DONE]: false, [GROUND_IN]: false, [GROUND_OUT]: 'painted:walls-n@1,0 absent' };
    const page = { eval: <V>(js: string) => Promise.resolve((js in answers ? answers[js] : 1) as V) };
    await expect(landIn(page, SQUARE, 'town-night', 3)).rejects.toThrow('did not come in within 3 steps: the land at the place of town-night (painted:walls-n@1,0 absent)');
  });

  /** The page's own answer, from a stream with one unit in view. */
  const groundIn = (state: string, lit = true): boolean => {
    const stream = { units: [{ ux: 1, uy: 0, layers: [{ name: 'ground' }, { name: 'walls-n' }] }, { ux: 9, uy: 9, layers: [{ name: 'ground' }] }], pinnedKeys: () => ['1,0'], standingLit: () => lit, state: (k: string) => (k === 'painted:walls-n@1,0' ? state : k.endsWith('@1,0') ? 'resident' : 'absent') };
    return new Function('window', `return ${GROUND_IN}`)({ __painted: { stream } }) as boolean;
  };

  test('a layer of the view still on its way refuses the land, one outside the view does not', () => {
    expect(groundIn('resident')).toBe(true);
    for (const state of ['uploading', 'decoding', 'absent']) expect(groundIn(state), state).toBe(false);
    expect(groundIn('resident', false)).toBe(false);
  });
});

describe('a scene is counted once nothing is made ahead any more', () => {
  /** The page's own answer, from what the painted land holds. */
  const making = (painted: Record<string, unknown>, ...held: string[]): boolean =>
    new Function('window', `return ${MAKING_AHEAD}`)({ __painted: { hold: new Set(held), stepPoolWarm() {}, stepSeeTexWarm() {}, ...painted } }) as boolean;

  test('a list with sizes left, or not made yet, is work to come', () => {
    expect(making({ warmQ: [], seeTexQ: [[128, 128, 9]] })).toBe(true);
    expect(making({ warmQ: [[128, 128]], seeTexQ: [] })).toBe(true);
    expect(making({ warmQ: [] })).toBe(true);
    expect(making({ warmQ: [], seeTexQ: [] })).toBe(false);
  });

  test('a held list and a build without the lists have nothing to wait for', () => {
    expect(making({}, 'nowarm4c', 'noseetex')).toBe(false);
    expect(making({ stepPoolWarm: undefined, stepSeeTexWarm: undefined })).toBe(false);
  });

  test('the names it asks for are those of the painted land: under another name the wait would be off without a word', () => {
    const painted = readFileSync(join(REPO_ROOT, 'game/src/painted.ts'), 'utf8');
    for (const [step, list, hold] of [...MAKING_AHEAD.matchAll(/on\('(\w+)', '(\w+)', '(\w+)'\)/g)].map((m) => m.slice(1))) {
      expect(painted).toContain(`private ${step}(): boolean {\n    if (this.hold.has('${hold}')`);
      expect(painted).toContain(`if (!this.${list}) {`);
    }
    expect(MAKING_AHEAD.match(/on\('/g)).toHaveLength(2);
  });

  /** A page that is done after `most` steps. */
  const page = (most: number) => {
    let steps = 0;
    const evalJs = (js: string): unknown => (js === MAKING_AHEAD ? steps < most : (steps += Number(/i < (\d+)/.exec(js)![1])));
    return { eval: <V>(js: string) => Promise.resolve(evalJs(js) as V) };
  };

  test('it is stepped until they are done, and refused when they never are', async () => {
    expect(await madeAhead(page(0), 'camp-night')).toBe(0);
    expect(await madeAhead(page(435), 'camp-night')).toBe(Math.ceil(435 / AHEAD_BEAT) * AHEAD_BEAT);
    expect(await madeAhead(page(AHEAD_STEPS), 'camp-night')).toBe(AHEAD_STEPS);
    await expect(madeAhead(page(Infinity), 'camp-night')).rejects.toThrow(`the scene camp-night did not take: the page still makes textures ahead (warmQ, seeTexQ) after ${AHEAD_STEPS} steps`);
  });
});

/** Scripts that may call `body.place` themselves, and why. */
const ALLOWED: Record<string, string> = {
  'game/e2e/preview-trunks.ts': 'sets the feet inside the tile, then calls drawBody itself and reads the figure back',
};

test('no recorder moves the body alone: `body.place` leaves the figure and the view behind, `world.placePlayer` takes them along', () => {
  const scripts = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? scripts(path) : /\.m?ts$/.test(name) ? [path] : [];
    });
  // `b.place(` too: a script that took the body into a name of its own
  const alone = ['tools/src', 'tools/stills', 'game/e2e']
    .flatMap((dir) => scripts(join(REPO_ROOT, dir)))
    .filter((path) => readFileSync(path, 'utf8').split('\n').some((line) => /\b(body|b)\.place\(/.test(line)))
    .map((path) => relative(REPO_ROOT, path));
  expect(alone).toEqual(Object.keys(ALLOWED));
});
