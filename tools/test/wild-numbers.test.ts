import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Bundle } from '@game/kernel';
import { expect, test } from 'vitest';
import { loadBundle } from './helpers/world';
import { checkWildNumbers, checkWildParams } from '../src/wild-numbers';

type Creatures = NonNullable<Bundle['map']['creatures']>;
const file = 'content/core/map.json';

test('wild numbers require a reader throughout nested content, with specific exceptions for paused fields', () => {
  const creatures = {
    kinds: {
      'core/example': {
        return_s: 40,
        hours: [5, 20],
        behaviour: { sight: 5, smell: 0, group: { season: { winter: [100, 0, 0, 0] } } },
        fight: { moves: [{ reach: 2, extra: 0 }] },
      },
    },
    spots: [{ kind: 'core/example', x: 4, y: 5, count: [1, 3] }],
  } as unknown as Creatures;
  expect(checkWildNumbers(creatures, file)).toEqual([
    'kinds.core/example.fight.moves.0.extra',
    'spots.0.count.0',
    'spots.0.count.1',
  ].map((path) => ({
    file,
    where: `map.creatures.${path}`,
    message: expect.stringContaining('no reader for this wild animal number') as string,
    level: 'error',
  })));
});

test('a comment naming a former reader does not count', () => {
  const repo = mkdtempSync(join(tmpdir(), 'wild-numbers-'));
  try {
    const dir = join(repo, 'kernel', 'src', 'wild');
    mkdirSync(dir, { recursive: true });
    const source = join(dir, 'valley.ts');
    const creatures = { kinds: { 'core/example': { behaviour: { sight: 5 } } }, spots: [] } as unknown as Creatures;
    writeFileSync(source, 'const sight = b.sight;');
    expect(checkWildNumbers(creatures, file, repo)).toEqual([]);
    writeFileSync(source, 'const sight = b\n  .sight;');
    expect(checkWildNumbers(creatures, file, repo)).toEqual([]);
    writeFileSync(source, '// const sight = b.sight;');
    expect(checkWildNumbers(creatures, file, repo)).toMatchObject([
      { where: 'map.creatures.kinds.core/example.behaviour.sight', level: 'error' },
    ]);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('the shared wild and hunt numbers are held too: today\'s pass, a new one nobody reads is an error', () => {
  const { params } = loadBundle();
  expect(checkWildParams(params)).toEqual([]);
  const more = { hunt: params.hunt, wild: { ...params.wild, howl_ms: 500 } };
  expect(checkWildParams(more)).toMatchObject([{ file: 'content/core/params.json', where: 'params.wild.howl_ms', level: 'error' }]);
});

test('a number taken by destructuring counts as read', () => {
  const repo = mkdtempSync(join(tmpdir(), 'wild-params-'));
  try {
    const dir = join(repo, 'kernel', 'src', 'wild');
    mkdirSync(dir, { recursive: true });
    const params = { hunt: {}, wild: { bolt_min_tiles: 8 } } as unknown as Bundle['params'];
    writeFileSync(join(dir, 'den.ts'), 'const { bolt_min_tiles: lo } = bundle.params.wild;');
    expect(checkWildParams(params, repo)).toEqual([]);
    writeFileSync(join(dir, 'den.ts'), 'const { bolt_max_tiles: lo } = bundle.params.wild;');
    expect(checkWildParams(params, repo)).toMatchObject([{ where: 'params.wild.bolt_min_tiles', level: 'error' }]);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});
