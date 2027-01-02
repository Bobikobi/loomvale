import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { checkPlayerDefaults } from '../src/clip-gate';

const PAGE = 'http://127.0.0.1:5173/';
/** read from game/src/trial.ts as text: that file needs the game's build types */
const PAINTED_DEFAULT = /export const PAINTED_DEFAULT = '([^']+)'/.exec(readFileSync(new URL('../../game/src/trial.ts', import.meta.url), 'utf8'))![1]!;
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

  test('base=1 is owed on valley-v1 alone: another land passes without it, and a page that names no land is the valley', () => {
    expect(one({ query: '?debug&painted=pond-v1&seethrough=1' }).pass).toBe(true);
    expect(one({ query: '?debug&painted=pond-v1' }).value).not.toContain('base=1');
    expect(one({ query: '?debug&painted=valley-v1&seethrough=1' }).value).toContain('add base=1');
    expect(one({ query: '?debug&painted=&seethrough=1' }).value).toContain('add base=1');
  });

  test('the first value of a key wins, as in the game', () => {
    expect(one({ query: '?debug&seethrough=0' }).pass).toBe(false);
    expect(one({ query: '?debug&base=0' }).value).toContain('add base=1');
    expect(one({ url: `${PAGE}?painted=valley-v1&base=1&seethrough=1#x` }).pass).toBe(true);
    expect(one({ query: '?painted=valley-v1&base=1&seethrough=0&seethrough=1' }).pass).toBe(false);
    expect(one({ query: '?painted=valley-v1&base=1&seethrough=1&seethrough=0' }).pass).toBe(true);
  });

  test('a meta with no page fails and says what to write: the refused film’s own meta had none, and a named sky is no page', () => {
    const c = one({ body: 'none', elev_deg: 30, sky: 'clear' });
    expect(c.pass).toBe(false);
    expect(c.value).toContain('studio');
    expect(one({ query: '  ' }).pass).toBe(false);
  });

  test('a preview page gets the preview’s own see-through, and words are no page', () => {
    expect(one({ query: '?preview&painted=preview-block' }).pass).toBe(true);
    expect(one({ query: '?preview&painted=preview-block&seethrough=0' }).pass).toBe(false);
    expect(one({ query: 'none: no game in this clip' })).toMatchObject({ pass: false, value: expect.stringContaining('studio') });
    expect(one({ url: PAGE }).pass).toBe(true);
  });

  test('a clip with no game page says so in `studio`, as the sky line reads it; a page it names is judged all the same; no meta says nothing here', () => {
    expect(one({ studio: 'a sheet of cells' })).toMatchObject({ pass: true, info: true });
    expect(one({ studio: 'a sheet of cells', query: '?painted=valley-v1&base=1' }).pass).toBe(false);
    expect(one({ studio: '  ' }).pass).toBe(false);
    expect(checkPlayerDefaults(undefined)).toEqual([]);
  });
});
