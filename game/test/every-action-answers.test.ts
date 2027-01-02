/**
 * G13 (docs/design/GAME_RULES.md): every action answers, and the answer can be seen on a painted land. Each kind of `Action` the kernel
 * takes has its line here, so a new one does not typecheck until its line says what the player sees:
 * - `line`: an event it raises puts a toast up (`describe`), over any ground;
 * - `moment`: an event it raises starts a moment (`momentsOf`) whose bits a painted land draws (painted-bursts.ts);
 * - `drawn`: the page draws the answer itself, by the named code;
 * - `open`: nothing answers yet. A gap is written down with its reason and the list of gaps is checked, so one never comes in quietly.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe as group, expect, test, vi } from 'vitest';
import type { Action, Bundle, GameEvent } from '@game/kernel';
import { newState } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world';

vi.mock('phaser', () => ({ BlendModes: { ADD: 'ADD' }, TintModes: { FILL: 'FILL' } }));

const { MOMENTS, momentsOf } = await import('../src/effects');
const { burstLook } = await import('../src/painted-bursts');
const { describe } = await import('../src/text');

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');

type Answer =
  | { how: 'line'; event: (bundle: Bundle) => GameEvent }
  | { how: 'moment'; event: GameEvent }
  | { how: 'drawn'; by: string; code: string }
  | { how: 'open'; why: string };

const line = (event: (bundle: Bundle) => GameEvent): Answer => ({ how: 'line', event });
const moment = (event: GameEvent): Answer => ({ how: 'moment', event });
const drawn = (by: string, code: string): Answer => ({ how: 'drawn', by, code });

const gain = line(() => ({ e: 'gain', item: 'core/log', qty: 1 }));
const first = (ids: object): string => Object.keys(ids).sort()[0]!;

const ANSWERS: Record<Action['t'], Answer> = {
  start: drawn('ui/title.ts', "t: 'start'"),
  carve: drawn('ui/ui.ts', 'carveName(this'),
  gather: gain,
  dig: line(() => ({ e: 'nothing', verb: 'dig' })),
  search: drawn('ui/ui.ts', 'openSearch(this, spotId)'),
  take: gain,
  // its line alone: no snare is drawn on the tile yet
  set_snare: drawn('ui/panels.ts', "ui.toast('Snare set.'"),
  check_snare: line(() => ({ e: 'nothing', verb: 'check_snare' })),
  craft: gain,
  eat: moment({ e: 'eat', item: 'core/berries', hp: 90 }),
  // eaten where it is given, so it answers as a meal from the bag does
  treat: moment({ e: 'eat', item: 'core/berries', hp: 90 }),
  feed: line(() => ({ e: 'fire', id: 'core/elder-hearth', until: 1000 })),
  kindle: line(() => ({ e: 'fire', id: 'own', until: 1000 })),
  // no page offers these three yet; what they raise already has its words
  lay: line(() => ({ e: 'drop', item: 'core/log', qty: 1, at: [1, 1] })),
  unlay: gain,
  light: line(() => ({ e: 'fire', id: 'own', until: 1000 })),
  buy: gain,
  sell: line(() => ({ e: 'gold', delta: 1000 })),
  restore: line(() => ({ e: 'restore', restore: 'core/arch-way' })),
  build: line((b) => ({ e: 'build', camp: first(b.camps) })),
  accept: line((b) => ({ e: 'quest', quest: first(b.quests), state: 'active' })),
  turnin: moment({ e: 'quest', quest: 'core/first-fire', state: 'done' }),
  // a place reached is named by its banner (G63)
  visit: drawn('ui/feedback.ts', "banner(root, name, 'place')"),
  learn: line((b) => ({ e: 'learn', recipe: first(b.recipes) })),
  spend: moment({ e: 'attr', attr: 'might', value: 1 }),
  learn_node: moment({ e: 'node', node: 'core/a', cost: 1 }),
  // the build's slots are redrawn in the tree's window
  equip: drawn('ui/tree.ts', "t: 'equip'"),
  unequip: drawn('ui/tree.ts', "t: 'unequip'"),
  wear: line(() => ({ e: 'wear', item: 'core/axe', slot: 'head', look: false })),
  unwear: line(() => ({ e: 'unwear', item: 'core/axe', slot: 'head', look: false })),
  drop: line(() => ({ e: 'drop', item: 'core/log', qty: 1, at: [1, 1] })),
  // the thing moves in the bag's grid
  arrange: drawn('ui/bagwin.ts', "t: 'arrange'"),
  sort: drawn('ui/bagwin.ts', "t: 'sort'"),
  // the thing stands in its place on the bar
  quick: drawn('ui/bar.ts', "t: 'quick'"),
  pickup: gain,
  takepack: line(() => ({ e: 'unpack', pack: 1, items: [{ item: 'core/log', qty: 1 }] })),
  takepackitem: line(() => ({ e: 'unpack', pack: 1, index: 0, items: [{ item: 'core/log', qty: 1 }] })),
  lift: moment({ e: 'lift', kind: 'core/stone', qty: 1, at: [1, 1] }),
  setdown: moment({ e: 'setdown', kind: 'core/large-stone', at: [1, 1], count: 1 }),
  push: moment({ e: 'push', kind: 'core/boulder', from: [1, 1], at: [2, 1] }),
  // the stone's own flight
  throw: drawn('scenes/world.ts', "e.e === 'stone_thrown'"),
  dress: gain,
  board: drawn('ui/ui.ts', "e.e === 'board'"),
  // the crossing's card moves on by a segment
  sail: drawn('ui/ui.ts', "t: 'sail'"),
  answer: drawn('ui/ui.ts', "e.e === 'sea'"),
  // the figure walks, and the ground answers each step
  move: drawn('scenes/world.ts', 'puffAt('),
  jump: drawn('scenes/world.ts', "id: 'jump-off'"),
  sleep: { how: 'open', why: 'the kernel takes it and no page offers it yet: the pull request that brings the bed to the page brings its answer' },
};

group('every action answers, seen on a painted land (G13)', () => {
  let b: Bundle;
  beforeAll(() => { b = loadBundle(); });

  test.each(Object.entries(ANSWERS))('%s', (_, a) => {
    if (a.how === 'line') {
      expect(describe(b, newState(b, 1), a.event(b))?.text ?? '').not.toBe('');
    } else if (a.how === 'moment') {
      const parts = momentsOf([a.event]).flatMap((m) => MOMENTS[m.id].parts);
      // the ground's bits are picked by the tile's ground, a burst by its texture: either way they are bits the painted air knows
      const seen = parts.filter((p) => p.fx === 'ground' || (p.fx === 'burst' && burstLook(p.texture, p.style) !== undefined));
      expect(seen.length).toBeGreaterThan(0);
    } else if (a.how === 'drawn') {
      expect(readFileSync(join(SRC, a.by), 'utf8')).toContain(a.code);
    } else expect(a.why.length).toBeGreaterThan(20);
  });

  test('the actions with no answer yet are these, and no other', () => {
    expect(Object.entries(ANSWERS).filter(([, a]) => a.how === 'open').map(([t]) => t)).toEqual(['sleep']);
  });
});
