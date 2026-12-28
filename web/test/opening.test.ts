// The site tells the opening the content has (web/src/data/opening.ts). The words are tied to records by id: when a
// quest, a resource or the bridge's slot changes its part in the opening, this fails and the words are written again.
// Run after the site build, which writes web/dist.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRIDGE_SLOT, FIRST_FIRE, FIRST_WORK, OPENING, SCENE_ALT } from '../src/data/opening';

const ROOT = join(import.meta.dirname, '../..');
const DIST = join(ROOT, 'web/dist');
const html = readFileSync(join(DIST, 'index.html'), 'utf8');

interface Slot { id: string; x: number; w: number }
interface Rec {
  id: string;
  node?: { output: string; yield: number; tool?: string; level?: number; place: { slot: string; scatter?: string[] } };
  quest?: { giver?: string; pocket?: string; requires?: string[]; steps: { kind: string; camp?: string }[] };
  camp?: { inputs: { item: string; qty: number }[]; provides?: string };
  restore?: { place: { slot: string }; before: string; after: string; inputs?: unknown[] };
  pocket?: { wake: { x: number; y: number } };
}
function records(kind: string): Rec[] {
  const dir = join(ROOT, 'content/core', kind);
  return readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Rec);
}
const record = (kind: string, id: string): Rec => {
  const found = records(kind).find((r) => r.id === id);
  if (!found) throw new Error(`the home page's opening names ${id}, and content/core/${kind} has no such record: rewrite web/src/data/opening.ts`);
  return found;
};
const map = (JSON.parse(readFileSync(join(ROOT, 'content/core/map.json'), 'utf8')) as { map: { slots: Slot[] } }).map;
const slot = (id: string): Slot => {
  const found = map.slots.find((s) => s.id === id);
  if (!found) throw new Error(`the home page's opening stands on the slot ${id}, and the map has none`);
  return found;
};
const bridge = slot(BRIDGE_SLOT);
const restore = records('restores').find((r) => r.restore?.place.slot === BRIDGE_SLOT)?.restore;
/** Nothing is asked for the bridge and it looks the same before and after: there is no mending in the game. */
const whole = restore !== undefined && (restore.inputs ?? []).length === 0 && restore.before === restore.after;

describe('the opening the site tells is the one the content has', () => {
  it('the first work is a tree a new player can fell, with a tree on the bank where they wake', () => {
    const { node } = record('resources', FIRST_WORK.resource);
    expect(node?.tool).toBe(FIRST_WORK.tool);
    expect(node?.level ?? 1).toBe(1);
    const near = [node!.place.slot, ...(node!.place.scatter ?? [])].map(slot).filter((s) => s.x < bridge.x);
    expect(near.length).toBeGreaterThan(0);
    for (const p of records('pockets')) expect(p.pocket!.wake.x, p.id).toBeLessThan(bridge.x);
  });

  it('the first quest open to every start builds the fire, out of that tree, across the river', () => {
    const { quest } = record('quests', FIRST_FIRE.quest);
    // what the step asks, not how the journal words it: a hint such as `where` may come and go
    expect(quest?.steps.map(({ kind, camp }) => ({ kind, camp }))).toEqual([{ kind: 'build', camp: FIRST_FIRE.camp }]);
    expect(quest?.requires ?? []).toEqual([]);
    expect(quest?.giver).toBeUndefined();
    expect(quest?.pocket).toBeUndefined();
    const fire = record('camp', FIRST_FIRE.camp).camp!;
    const { node } = record('resources', FIRST_WORK.resource);
    expect(fire.provides).toBe('fire');
    expect(fire.inputs.map((i) => i.item)).toEqual([node!.output]);
    expect(node!.yield, 'one tree is enough for the fire, as the window shows').toBeGreaterThanOrEqual(fire.inputs[0]!.qty);
    expect(slot('core/camp').x).toBeGreaterThanOrEqual(bridge.x + bridge.w);
  });

  it('the bridge is whole from the start, as the window draws it', () => {
    expect(whole, `${BRIDGE_SLOT} asks for something again: the home page and its window must show the mending`).toBe(true);
  });
});

describe('the pages carry those words', () => {
  it('in the description, the share tags, the structured data and the window', () => {
    for (const name of ['name="description"', 'property="og:description"', 'name="twitter:description"']) {
      expect(html.match(new RegExp(`<meta ${name} content="([^"]*)"`))?.[1], name).toContain(OPENING);
    }
    const game = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .map((m) => JSON.parse(m[1]!) as { '@type': string; description: string })
      .find((b) => b['@type'] === 'VideoGame');
    expect(game?.description).toContain(OPENING);
    expect(html).toContain(`aria-label="${SCENE_ALT}`);
  });

  it.runIf(whole)('and no page that tells the opening mends a bridge that is whole', () => {
    // the home page, the guide and the files for AI readers; not the hub, where a creator's own bridge may well be broken
    const guide = readdirSync(join(DIST, 'docs'), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.html')).map((f) => join('docs', f));
    expect(guide.length).toBeGreaterThan(0);
    const pages = ['index.html', 'llms.txt', 'llms-full.txt', ...guide];
    const mends = /\b(?:mend|repair|fix|rebuild)(?:s|ed|ing)?\s+(?:the|a|an|that|this)\s+(?:\w+\s+)?bridge\b|\b(?:broken|mended|ruined)\s+bridge\b|\bkeystone from\b/i;
    const hits = pages.flatMap((path) => {
      const at = mends.exec(readFileSync(join(DIST, path), 'utf8'));
      return at ? [`${path}: ${at[0]}`] : [];
    });
    expect(hits).toEqual([]);
    expect(existsSync(join(DIST, 'scene/stump.png'))).toBe(true);
  });
});
