import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, test } from 'vitest';

import { placeScript, viewFault, type ViewAt } from '../src/counter-record';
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
