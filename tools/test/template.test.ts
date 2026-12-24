/**
 * The creator template must pass the check as it is, so "add a townsperson in
 * 15 minutes" starts from something that works.
 */
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { appearSlots } from '@game/kernel';
import { runCheck } from '../src/check';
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
 * The townsperson path depends on "core/trainers-stall" staying free. The check above holds the template against core
 * alone; here it is held against every landed extension too, so an extension that fills the stall fails before the
 * next newcomer copies the guide. The fruit path is out of scope: every resource slot is taken today.
 */
describe('templates/extension beside the landed extensions', () => {
  const root = mkdtempSync(join(tmpdir(), 'loomvale-template-valley-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  cpSync(join(CONTENT_DIR, 'core'), join(root, 'core'), { recursive: true });
  cpSync(join(CONTENT_DIR, 'kit'), join(root, 'kit'), { recursive: true });
  // the world lock, so the check walks the opening's legs with the townsperson standing (G59): without it a temp root is not checked
  cpSync(join(CONTENT_DIR, 'world.lock.json'), join(root, 'world.lock.json'));
  cpSync(join(CONTENT_DIR, 'extensions'), join(root, 'extensions'), { recursive: true });
  cpSync(join(REPO_ROOT, 'templates', 'extension', 'npcs'), join(root, 'extensions', 'your-handle', 'npcs'), {
    recursive: true,
    filter: (src) => !src.endsWith('.md'),
  });
  const result = runCheck(root);

  it("keeps the townsperson off the opening's way: the check passes with them in place (G59)", () => {
    expect(result.issues.filter((i) => i.level === 'error')).toEqual([]);
  });

  it('still has a free place to stand beside every extension', () => {
    const b = result.assembled.bundle!;
    const wren = b.npcs['your-handle/wren']!;
    expect(wren.place.slot).toBe('core/trainers-stall');
    const sharing = Object.values(b.npcs)
      .filter((n) => n.id !== wren.id && n.place.slot === wren.place.slot)
      .map((n) => n.id);
    expect(
      sharing,
      `the template's townsperson has no free place to stand: ${sharing.join(', ')} also stands at "${wren.place.slot}". Move the template's townsperson to a free "npc" slot.`,
    ).toEqual([]);
  });
});
