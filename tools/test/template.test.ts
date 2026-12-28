/**
 * The creator template must pass the check as it is, so "add a townsperson in
 * 15 minutes" starts from something that works.
 */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { appearSlots } from '@game/kernel';
import { assembleCore, runCheck } from '../src/check';
import { mapSlots } from '../src/hub/content';
import { CONTENT_DIR, REPO_ROOT } from '../src/load';

describe('templates/extension', () => {
  const root = mkdtempSync(join(tmpdir(), 'loomvale-template-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  cpSync(join(CONTENT_DIR, 'core'), join(root, 'core'), { recursive: true });
  cpSync(join(CONTENT_DIR, 'kit'), join(root, 'kit'), { recursive: true });
  // the world lock, so the check walks the opening's legs with the townsperson standing (G59): without it a temp root is not checked
  cpSync(join(CONTENT_DIR, 'world.lock.json'), join(root, 'world.lock.json'));
  cpSync(join(REPO_ROOT, 'templates', 'extension'), join(root, 'extensions', 'your-handle'), {
    recursive: true,
    filter: (src) => !src.endsWith('.md'),
  });
  const result = runCheck(root);

  it('passes the check unchanged', () => {
    expect(result.issues.filter((i) => i.level === 'error')).toEqual([]);
  });

  it('stands a townsperson at the trainers\' stall, with a line at every standing and a quest she gives', () => {
    const b = result.assembled.bundle!;
    const wren = b.npcs['your-handle/wren']!;
    expect(wren.creator).toBe('your-handle');
    expect(wren.place.slot).toBe('core/trainers-stall');
    expect(wren.shop).toBeUndefined();
    for (const tier of ['first', 'stranger', 'acquaintance', 'friend'] as const) expect(wren.dialogue[tier]?.length).toBeGreaterThan(0);
    expect(b.quests['your-handle/a-coin-for-the-road']?.giver).toBe('your-handle/wren');
    expect(b.quests['your-handle/a-coin-for-the-road']?.reward.items?.[0]?.item).toBe('your-handle/mended-cup');
    expect(b.items['your-handle/mended-cup']?.creator).toBe('your-handle');
  });

  it('grows its fruit in the empty glade, credited to the creator', () => {
    const b = result.assembled.bundle!;
    expect(b.items['your-handle/plum']?.creator).toBe('your-handle');
    const nodes = Object.values(b.instances).filter((i) => i.source === 'your-handle/wild-plums');
    expect(nodes).toHaveLength(4);
    const glade = b.map.slots.find((s) => s.id === 'core/west-glade')!;
    for (const n of nodes) {
      expect(n.x >= glade.x && n.x < glade.x + glade.w && n.y >= glade.y && n.y < glade.y + glade.h).toBe(true);
    }
    expect(b.values['your-handle/plum']).toBeGreaterThan(0);
  });

  it('drops a windfall plum beside each bush left full, on its west side, a reaction of its own', () => {
    const b = result.assembled.bundle!;
    const slots = [...appearSlots(b).values()].filter((s) => s.reaction.id === 'your-handle/windfall-plums');
    expect(slots).toHaveLength(4);
    // west, not below: below one of the glade's bushes lies a hare's spot, and animals keep their spots (QUARRYING 8)
    for (const s of slots) expect([s.x, s.y]).toEqual([s.parent.x - 1, s.parent.y]);
  });
});

/**
 * The townsperson path points at "core/trainers-stall", the one free place. Core must leave it free: that is held here and
 * in slots.test.ts, both over core content alone. A creator who takes it turns neither red, so a townsperson made by the
 * guide passes; the next newcomer is told by the check itself that no place is free.
 */
describe('the trainers\' stall', () => {
  /** A temp content root: core, the kit and one townsperson standing at the stall, filed under `folder`. */
  function withTownsperson(folder: 'core' | 'extensions/first-creator', id: string): string {
    const root = mkdtempSync(join(tmpdir(), 'loomvale-stall-'));
    roots.push(root);
    cpSync(join(CONTENT_DIR, 'core'), join(root, 'core'), { recursive: true });
    cpSync(join(CONTENT_DIR, 'kit'), join(root, 'kit'), { recursive: true });
    cpSync(join(CONTENT_DIR, 'world.lock.json'), join(root, 'world.lock.json'));
    const wren = JSON.parse(readFileSync(join(REPO_ROOT, 'templates', 'extension', 'npcs', 'wren.json'), 'utf8')) as Record<string, unknown> & {
      npc: Record<string, unknown>;
    };
    const creator = id.split('/')[0]!;
    // a townsperson and nothing else: no item of her own
    const { $schema: _schema, items: _items, ...rest } = wren;
    mkdirSync(join(root, folder, 'npcs'), { recursive: true });
    writeFileSync(join(root, folder, 'npcs', 'stall.json'), JSON.stringify({ ...rest, id, creator }));
    return root;
  }
  const roots: string[] = [];
  afterAll(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })));

  const freeNpcPlaces = (root: string): string[] =>
    mapSlots(assembleCore(root).bundle!)
      .filter((s) => s.kind === 'npc' && s.filled_by === null && s.reserved === undefined)
      .map((s) => s.id);

  it("stays free in the pinned lists when a creator's townsperson takes it, and the check passes", () => {
    const root = withTownsperson('extensions/first-creator', 'first-creator/stall-keeper');
    expect(runCheck(root).issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(freeNpcPlaces(root)).toEqual(['core/trainers-stall']);
  });

  it('is missed by the pinned lists when core takes it, and the template cannot stand there', () => {
    const root = withTownsperson('core', 'core/stall-keeper');
    expect(freeNpcPlaces(root)).toEqual([]);
    cpSync(join(REPO_ROOT, 'templates', 'extension', 'npcs'), join(root, 'extensions', 'your-handle', 'npcs'), { recursive: true });
    expect(
      runCheck(root)
        .issues.filter((i) => i.level === 'error')
        .map((i) => i.message),
    ).toContainEqual(expect.stringContaining('slot "core/trainers-stall" is taken by more than one extension'));
  });
});
