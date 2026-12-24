import { describe, expect, test } from 'vitest';

import { checkPlayerDefaults } from '../src/clip-gate';

const PAGE = 'http://127.0.0.1:5173/';
/** `PAINTED_DEFAULT` of game/src/trial.ts, written out: that file needs the game's build types */
const PAINTED_DEFAULT = '?painted=valley-v1&base=1&zoom=auto&seethrough=1';
const one = (meta: Parameters<typeof checkPlayerDefaults>[0]) => checkPlayerDefaults(meta)[0]!;

describe('player-defaults: a film is recorded in the game a player has', () => {
  test('the page of the refused film of 24.12 (no see-through) fails and says what to add', () => {
    const c = one({ url: `${PAGE}?debug&seed=7&frame=off&painted=valley-v1&base=1&hold=cloud,nofog&sky=clear&cloud=0` });
    expect(c.pass).toBe(false);
    expect(c.value).toContain('add seethrough=1');
    expect(c.value).not.toContain('base=1');
  });

  test('a passing clip’s meta (no painted=, so the page got the defaults) passes', () => {
    expect(one({ query: '&sky=clear&cloud=0', body: 'none' })).toMatchObject({ pass: true });
  });

  test('the game’s own default query passes, and a painted page without base=1 does not', () => {
    expect(one({ query: PAINTED_DEFAULT }).pass).toBe(true);
    expect(one({ query: '?painted=valley-v1&seethrough=1' })).toMatchObject({ pass: false, value: expect.stringContaining('add base=1') });
    expect(one({ query: '?painted=valley-v1' }).value).toContain('seethrough=1 and base=1');
  });

  test('the first value of a key wins, as in the game', () => {
    expect(one({ query: '?debug&seethrough=0' }).pass).toBe(false);
    expect(one({ query: '?painted=valley-v1&base=1&seethrough=0&seethrough=1' }).pass).toBe(false);
    expect(one({ query: '?painted=valley-v1&base=1&seethrough=1&seethrough=0' }).pass).toBe(true);
  });

  test('a meta with no page is a notice, not a fail; no meta says nothing', () => {
    expect(one({ body: 'none' })).toMatchObject({ pass: true, info: true });
    expect(checkPlayerDefaults(undefined)).toEqual([]);
  });
});
