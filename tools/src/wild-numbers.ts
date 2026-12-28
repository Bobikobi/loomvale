import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Bundle } from '@game/kernel';
import ts from 'typescript';
import { REPO_ROOT, type Issue } from './load';

/**
 * Every number that says how the wild animals live has a reader in the kernel or the game, or is known to wait for one: the animals of the map
 * (content/core/map.json `creatures`) and the shared numbers (content/core/params.json `wild` and `hunt`). A number nobody reads looks like a
 * dial and turns nothing, so a new one is an error.
 *
 * A row names the file that reads the number and the expression it is read by. Full content paths keep fields like hunt and fight tier apart
 * from unrelated reads of "tier"; a field taken by destructuring counts as the same expression written out.
 */
const readersByFile: Record<string, Record<string, string>> = {
  'kernel/src/wild/valley.ts': {
    'kinds.behaviour.alarm': 'b.alarm',
    'kinds.behaviour.ear': 'b.ear',
    'kinds.behaviour.group.bands[]': 'b.group.bands',
    'kinds.behaviour.roam': 'b.roam',
    'kinds.behaviour.sight': 'b.sight',
    'kinds.behaviour.weights.graze': 'b.weights.graze',
    'kinds.behaviour.weights.idle': 'b.weights.idle',
    'kinds.behaviour.weights.wander': 'b.weights.wander',
    'kinds.behaviour.weather': 'b.weather',
    'kinds.hours[]': 'k.hours',
    'kinds.hunt.danger': 'k.hunt?.danger',
    'params.wild.awake_max': 'w.awake_max',
    'params.wild.catchup_max_steps': 'w.catchup_max_steps',
    'params.wild.think_ms': 'w.think_ms',
    'params.wild.tick_ms': 'w.tick_ms',
    'params.wild.wake_tiles': 'w.wake_tiles',
    'params.wild.work_noise': 'bundle.params.wild.work_noise',
    'spots.x': 's.x',
    'spots.y': 's.y',
  },
  'kernel/src/wild/drink.ts': {
    'kinds.behaviour.drink.hours[][]': 'kind.drink?.hours',
  },
  'kernel/src/wild/brain.ts': {
    'kinds.behaviour.drink.steps': 'kind.drink.steps',
  },
  'kernel/src/fight.ts': {
    'kinds.fight.breath': 'def.breath',
    'kinds.fight.hp': 'def.hp',
    'kinds.fight.moves[].breath': 'm.breath',
    'kinds.fight.moves[].reach': 'm.reach',
    'kinds.fight.pace_ms': 'def.pace_ms',
  },
  'kernel/src/fightmath.ts': {
    'kinds.fight.moves[].cooldown_ms': 'move.cooldown_ms',
    'kinds.fight.moves[].harm_div': 'move.harm_div',
    'kinds.fight.moves[].recover_ms': 'move.recover_ms',
    'kinds.fight.moves[].windup_ms': 'move.windup_ms',
  },
  'kernel/src/values.ts': {
    'kinds.hunt.drops[].qty': 'd.qty',
    'kinds.hunt.drops[].share_pct': 'd.share_pct',
    'kinds.hunt.take_s': 'h.take_s',
  },
  'kernel/src/wild/den.ts': {
    'params.wild.bolt_max_tiles': 'bundle.params.wild.bolt_max_tiles',
    'params.wild.bolt_min_tiles': 'bundle.params.wild.bolt_min_tiles',
  },
  'kernel/src/hunt.ts': {
    'params.hunt.dress_step_ms': 'params.hunt.dress_step_ms',
    'params.hunt.grade2_bp': 'bundle.params.hunt.grade2_bp',
    'params.hunt.grade3_bp': 'bundle.params.hunt.grade3_bp',
    'params.hunt.hide_spoil_d': 'bundle.params.hunt.hide_spoil_d',
    'params.hunt.hit_tiles': 'bundle.params.hunt.hit_tiles',
    'params.hunt.meat_spoil_d': 'bundle.params.hunt.meat_spoil_d',
  },
  'kernel/src/refill.ts': {
    'kinds.hunt.spawn.refill_d': 'spawn.refill_d',
    'kinds.hunt.spawn.refill_min': 'spawn.refill_min',
  },
};

const waits = "waits: the animals' work is paused until the valley is done";
const knownUnread = new Map([
  ['kinds.behaviour.smell', waits],
  ['kinds.behaviour.sleeps', waits],
  ['kinds.behaviour.carrion', waits],
  ['kinds.behaviour.fire', waits],
  ['kinds.return_s', waits],
  ['kinds.behaviour.group.season.spring[]', waits],
  ['kinds.behaviour.group.season.winter[]', waits],
  ['kinds.alert_tiles', waits],
  ['kinds.fight.tier', waits],
  ['kinds.hunt.tier', waits],
  // the tools read this one: it caps how many spots the map may hold
  ['kinds.hunt.spawn.cap_per_1000', waits],
  ['params.hunt.tan_cure_d', waits],
  // the kernel's own copies are in WILD (kernel/src/wild/types.ts): a change here changes nothing
  ['params.wild.den_stay_steps', waits],
  ['params.wild.flee_avoid_steps', waits],
  ['params.wild.spread_tiles', waits],
  ['params.wild.fire_keep_day', waits],
  ['params.wild.fire_keep_night', waits],
  ['params.wild.print_fade_ms', waits],
  ['params.wild.print_ring', waits],
  ['params.wild.refill_clear_tiles', waits],
  ['params.wild.strike_noise', waits],
  // a throw's time is read from `stones.throw_ms`
  ['params.wild.throw_ms', waits],
  ['params.wild.town_keep_day', waits],
  ['params.wild.town_keep_night', waits],
]);

/** Check the listed source expressions, ignoring comments, line breaks and declarations of fields. */
function readPaths(repo: string): Set<string> {
  const read = new Set<string>();
  for (const [file, readers] of Object.entries(readersByFile)) {
    const path = join(repo, file);
    if (!existsSync(path)) continue;
    const source = ts.createSourceFile(file, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
    const fields = new Map(Object.entries(readers).map(([field, expression]) => [expression, field]));
    const found = (expression: string): void => {
      const field = fields.get(expression);
      if (field !== undefined) read.add(field);
    };
    const visit = (node: ts.Node): void => {
      if (ts.isPropertyAccessExpression(node)) found(node.getText(source).replace(/\s+/g, ''));
      else if (ts.isVariableDeclaration(node) && node.initializer && ts.isObjectBindingPattern(node.name)) {
        const from = node.initializer.getText(source).replace(/\s+/g, '');
        for (const e of node.name.elements) found(`${from}.${(e.propertyName ?? e.name).getText(source)}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return read;
}

const MESSAGE = 'no reader for this wild animal number: name the kernel or game file that reads it in tools/src/wild-numbers.ts, or take the number out';

/** Every numeric leaf under `value` has a source read or a documented wait. */
function unread(value: unknown, field: string, where: string, file: string, read: ReadonlySet<string>): Issue[] {
  if (typeof value === 'number') return read.has(field) || knownUnread.has(field) ? [] : [{ file, where, message: MESSAGE, level: 'error' }];
  if (Array.isArray(value)) return value.flatMap((entry, i) => unread(entry, `${field}[]`, `${where}.${i}`, file, read));
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, entry]) => unread(entry, `${field}.${key}`, `${where}.${key}`, file, read));
}

/** The animals of the map: their kinds and where they stand. */
export function checkWildNumbers(creatures: Bundle['map']['creatures'], file: string, repo = REPO_ROOT): Issue[] {
  if (!creatures) return [];
  const read = readPaths(repo);
  return [
    ...Object.entries(creatures.kinds).flatMap(([id, kind]) => unread(kind, 'kinds', `map.creatures.kinds.${id}`, file, read)),
    ...creatures.spots.flatMap((spot, i) => unread(spot, 'spots', `map.creatures.spots.${i}`, file, read)),
  ];
}

/** The numbers all the animals share: `wild` and `hunt` of the params. */
export function checkWildParams(params: Pick<Bundle['params'], 'wild' | 'hunt'>, repo = REPO_ROOT): Issue[] {
  const read = readPaths(repo);
  const file = 'content/core/params.json';
  return [...unread(params.wild, 'params.wild', 'params.wild', file, read), ...unread(params.hunt, 'params.hunt', 'params.hunt', file, read)];
}
