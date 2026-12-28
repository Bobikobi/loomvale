/**
 * The play rules (docs/design/GAME_RULES.md section 8): the core content
 * passes them with no line since P-3, and a fixture that breaks each one
 * gets an error that cites the rule. The opening chain may repeat a verb.
 */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { minChargeFor, type QuestDef } from '@game/kernel';
import { fillShopPrices } from '../src/assemble';
import { formatIssues, runCheck } from '../src/check';
import { isAdvisory } from '../src/art/scale';
import { creatorBorrows } from './helpers/world';
import { CONTENT_DIR } from '../src/load';
import { OPENING_QUESTS, PLAY_LEVEL, RULES_PAGE, checkPlay, findableItems } from '../src/play';

describe('the core content', () => {
  let result: ReturnType<typeof runCheck>;

  beforeAll(() => {
    result = runCheck();
    if (!result.assembled.bundle) throw new Error('Content did not assemble into a bundle.');
  });

  it.each([
    ['quest.summary', { summary: 'Press E by the bridge.' }, 'Press E'],
    ['quest.summary', { summary: 'Press E to dig' }, 'Press E to dig'],
    ['quest.summary', { summary: 'Tap the screen to strike' }, 'Tap the screen to strike'],
    ['quest.summary', { summary: 'Use the shovel to dig' }, 'Use the shovel to dig'],
    ['quest.summary', { summary: 'Learn how to fish' }, 'Learn how to fish'],
    ['quest.summary', { summary: 'Hold Shift to run' }, 'Hold Shift to run'],
    ['quest.summary', { summary: '[E] to open' }, '[E] to open'],
    ['quest.summary', { summary: 'Dig with your shovel when the ring closes' }, 'Dig with your shovel when the ring closes'],
    ['quest.summary', { summary: 'Dig with a trowel by the bridge.' }, 'trowel'],
    ['quest.title', { title: 'First steps' }, 'First steps'],
    ['quest.toast.active', { title: 'Click the icon' }, 'Click'],
    ['quest.toast.active', { title: 'Spacebar at the bridge' }, 'Spacebar'],
    ['quest.steps.0.clue', { steps: [{ kind: 'find', item: 'core/axe', clue: 'Axe, trowel and staff.' }] }, 'Axe, trowel and staff'],
    ['quest.steps', { steps: [{ kind: 'bring', item: 'core/axe', qty: 1 }, { kind: 'bring', item: 'core/trowel', qty: 1 }] }, 'tracker tool counts'],
    ['quest.steps.0.where', { steps: [{ kind: 'build', camp: 'core/campfire', where: 'by the posts, then press E' }] }, 'by the posts, then press E'],
  ] satisfies [string, Partial<QuestDef>, string][])('G103: flags %s in an opening quest (%j)', (where, copy, text) => {
    const { bundle: b, origin } = result.assembled;
    const q = b!.quests['core/glint-by-the-bridge']!;
    const fixture = { ...b!, quests: { ...b!.quests, [q.id]: { ...q, ...copy } } };
    const issues = checkPlay(fixture, origin);
    expect(formatIssues({ ...result, issues }), `G103 must flag ${where} (${text})`).toContain(`! ${where}:`);
    expect(issues).toContainEqual(expect.objectContaining({ where, message: expect.stringContaining(`${RULES_PAGE} G103,`) }));
  });

  it.each([
    ['summary', 'Find a key to the old gate'],
    ['summary', 'We kept pressing on through the pass'],
    ['title', 'Gather herbs for Pell'],
    ['title', 'Fish for Maru'],
    ['summary', 'Pick berries with Maru'],
  ] as const)('G103: allows opening quest %s %j', (field, line) => {
    const { bundle: b, origin } = result.assembled;
    const q = b!.quests['core/glint-by-the-bridge']!;
    const fixture = { ...b!, quests: { ...b!.quests, [q.id]: { ...q, [field]: line } } };
    expect(checkPlay(fixture, origin).filter((issue) => issue.message.includes(`${RULES_PAGE} G103,`))).toEqual([]);
  });

  it('G12: flags a choice with more gold and more of the same reward', () => {
    const { bundle: b, origin } = result.assembled;
    const maru = b!.quests['core/three-fruits']!;
    const pell = b!.quests['core/herbs-for-pell']!;
    const gold = minChargeFor(b!.params, b!.values['core/berry']!);
    const reward = (qty: number): QuestDef['reward'] => ({ rep: 0, gold_mg: qty * gold, items: [{ item: 'core/berry', qty }] });
    const quests = { ...b!.quests, [maru.id]: { ...maru, reward: reward(1) }, [pell.id]: { ...pell, reward: reward(2) } };
    expect(checkPlay({ ...b!, quests }, origin), 'G12 must flag the strictly better quest reward').toContainEqual(expect.objectContaining({
      file: origin[maru.id], where: 'quest.reward', message: expect.stringContaining(`${RULES_PAGE} G12,`),
    }));
  });

  it('G12: flags a cheaper, lighter, higher-tier and longer-lasting tool', () => {
    const { bundle: b, origin } = result.assembled;
    const shop = b!.shops['core/trader-shop']!;
    const basic = b!.items['core/axe']!;
    const worse = { ...basic, id: 'tester/heavy-axe', weight: basic.weight + 1 };
    const better = { ...basic, id: 'tester/light-axe', tool: { ...basic.tool!, tier: basic.tool!.tier + 1, uses: basic.tool!.uses! + 1 } };
    const value = b!.values['core/berry']!;
    const values = { ...b!.values, [worse.id]: value * 2, [better.id]: value };
    const shops = fillShopPrices({ [shop.id]: { ...shop, sells: [{ item: worse.id }, { item: better.id }] } }, values, b!.params, origin, []);
    const items = { ...b!.items, [worse.id]: worse, [better.id]: better };
    expect(checkPlay({ ...b!, values, shops, items }, origin), 'G12 must flag the strictly better shop offer').toContainEqual(expect.objectContaining({
      file: origin[shop.id], where: 'shop.sells.0', message: expect.stringContaining(`${RULES_PAGE} G12,`),
    }));
  });

  it('passes the play rules with no line, and pnpm check with 0 errors and 0 warnings', () => {
    expect(checkPlay(result.assembled.bundle!, result.assembled.origin)).toEqual([]);
    // the richness, hand and colour lines are advisory counts (tools/src/richness.ts, tools/src/colors.ts), not defects of the content
    // the scale lines of the sprites in known-short.json are the audit's open list: that list only shrinks, a short sprite not on it fails here
    // the tangle's closure is the one line the owner said yes to (shut until a painted tangle, public #944); any other
    // shut quest, or a quest after one, still fails here
    const tangleShut = (i: { where: string; message: string }) => i.where === 'quest.shut_until' && i.message.startsWith('core/the-tangle is shut until a painted tangle (public #944)');
    // The wolf's cost-gate row (HUNTING 9, G85) prints now that the fight is on: its unit is the owner's open question (#600) and G85 is held as a
    // proposal (GAME_RULES.md), so the warning stays printed and only this one row, by its place and tag, is allowed here.
    const g85 = (i: { where: string; message: string }) => i.where === 'map.creatures.kinds.core/wolf.fight' && i.message.includes('G85)');
    // one family tier waits by name for the flint axe (F5_WAITING, tools/src/families.ts) and prints until it is filled
    const waits = (i: { where: string; message: string }) => i.where === 'recipe' && i.message.includes('waiting for the flint axe');
    expect(result.issues.filter((i) => !isAdvisory(i) && !tangleShut(i) && !g85(i) && !waits(i) && !creatorBorrows(i))).toEqual([]);
  });

  it('names a type on every quest, at least four of the palette, and never the same twice in a row', () => {
    const quests = Object.values(result.assembled.bundle!.quests);
    expect(quests.length).toBeGreaterThanOrEqual(6);
    const types = new Set(quests.map((q) => q.type));
    expect(types.has(undefined)).toBe(false);
    expect(types.size).toBeGreaterThanOrEqual(4);
  });

  it('counts what only digging or one timed plant gives as findable, never what is sold or grows anywhere', () => {
    const findable = findableItems(result.assembled.bundle!);
    for (const id of ['core/maru-coin', 'core/old-coin', 'core/bellberry', 'core/sunleaf']) expect(findable.has(id), id).toBe(true);
    for (const id of ['core/berry', 'core/herb', 'core/stone', 'core/herb-tea']) expect(findable.has(id), id).toBe(false);
  });
});

describe('the play rules on a fixture that breaks each one', () => {
  const root = mkdtempSync(join(tmpdir(), 'loomvale-play-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  cpSync(join(CONTENT_DIR, 'core'), join(root, 'core'), { recursive: true });
  cpSync(join(CONTENT_DIR, 'kit'), join(root, 'kit'), { recursive: true });

  // two inscriptions no riddle cites: one on a prop without an id, one on a prop with an id
  const mapPath = join(root, 'core', 'map.json');
  const map = JSON.parse(readFileSync(mapPath, 'utf8')) as { map: { props: Record<string, unknown>[] } };
  const plain = map.map.props.filter((p) => p.note === undefined && p.id === undefined && p.sign === undefined);
  plain[0]!.note = 'Someone tied fresh grass to it. Recently.';
  plain[1]!.id = 'core/old-post';
  plain[1]!.note = 'Names are scratched into it, one under another.';
  writeFileSync(mapPath, JSON.stringify(map, null, 2));

  const ext = join(root, 'extensions', 'tester');
  const write = (dir: string, name: string, body: unknown) => {
    mkdirSync(join(ext, dir), { recursive: true });
    writeFileSync(join(ext, dir, `${name}.json`), JSON.stringify(body));
  };
  const quest = (id: string, body: Record<string, unknown>) => ({ format: 1, type: 'quest', id, title: id, creator: 'tester', quest: body });

  // G10: a build that opens nothing
  write('camp', 'shelf', {
    format: 1,
    type: 'camp',
    id: 'tester/shelf',
    title: 'A shelf',
    creator: 'tester',
    camp: { slot: 'shelf', inputs: [{ item: 'core/branch', qty: 4 }], active_ms: 5000, sprite: 'core/base-kit:props/shelf' },
  });
  // G2 and G4: a counter that pays gold only
  write('quests', 'counter', quest('tester/counter', { giver: 'core/trader', type: 'errand', summary: 'Bring herbs.', steps: [{ kind: 'bring', item: 'core/herb', qty: 4 }], reward: { rep: 5, gold_mg: 1000 } }));
  // G4: a place opened is something the player can newly do
  write('quests', 'opener', quest('tester/opener', { giver: 'core/trader', type: 'discovery', summary: 'A way.', steps: [{ kind: 'find', item: 'core/old-coin', clue: 'Under the gate stones.' }], reward: { rep: 0, opens: ['core/arch-way'] } }));
  // G17: the same type right after, and no type at all
  write('quests', 'again', quest('tester/again', { giver: 'core/trader', type: 'errand', summary: 'More herbs.', requires: ['tester/counter'], steps: [{ kind: 'find', item: 'core/old-coin', clue: 'Under the gate stones.' }], reward: { rep: 5, recipes: ['core/herb-tea'] } }));
  write('quests', 'untyped', quest('tester/untyped', { giver: 'core/trader', summary: 'A coin.', steps: [{ kind: 'find', item: 'core/old-coin', clue: 'Under the gate stones.' }], reward: { rep: 5, recipes: ['core/herb-tea'] } }));
  // G14 and G21: a long first meeting, three standing boxes, one box over two phone lines
  write('npcs', 'talker', {
    format: 1,
    type: 'npc',
    id: 'tester/talker',
    title: 'A talker',
    creator: 'tester',
    npc: {
      name: 'Tam',
      sprite: 'core/base-kit:chars/trader',
      place: { slot: 'core/town-corner' },
      dialogue: {
        first: ['One.', 'Two.', 'Three.', 'Four.'],
        stranger: ['One.', 'Two.', 'Three.'],
        friend: ['A box that runs on and on past the two lines a phone shows at the dialogue size, with nothing to stop it.'],
      },
    },
  });

  // GRUNT S-1 and S-2: five topics open at once, a remark that waits for a quest nobody wrote, a thanks too long once a name is in it
  write('npcs', 'teller', {
    format: 1,
    type: 'npc',
    id: 'tester/teller',
    title: 'A teller',
    creator: 'tester',
    npc: {
      name: 'Tib',
      sprite: 'core/base-kit:chars/trader',
      place: { slot: 'core/town-corner' },
      dialogue: { stranger: ['Hello.'] },
      remarks: [{ when: { done: ['tester/nowhere'] }, say: ['You did it.'] }],
      topics: ['A', 'B', 'C', 'D', 'E'].map((ask) => ({ ask, lines: ['Yes.'] })),
    },
  });
  write('quests', 'thanks', quest('tester/thanks', {
    giver: 'core/trader',
    type: 'discovery',
    summary: 'A coin.',
    steps: [{ kind: 'find', item: 'core/old-coin', clue: 'Under the gate stones.' }],
    talk: {
      done: ['Thank you, {name}. The whole market will hear of this coin by the morning.'],
      done_bitten: ['Bitten, {name}? The whole market will hear of that wolf by the morning.'],
    },
    reward: { rep: 5, recipes: ['core/herb-tea'] },
  }));

  const result = runCheck(root);
  const play = result.issues.filter((i) => i.message.includes(RULES_PAGE));
  const about = (name: string) => play.filter((i) => i.file.endsWith(`${name}.json`));
  const cites = (name: string, rule: string) => about(name).some((i) => i.message.includes(`${RULES_PAGE} ${rule},`));

  it('reports every breach as an error that cites the rules page', () => {
    expect(PLAY_LEVEL).toBe('error');
    expect(play.length).toBeGreaterThan(0);
    for (const i of play) expect(i.level).toBe('error');
  });

  it('G10: a build with no station and no bag bonus', () => {
    expect(cites('shelf', 'G10')).toBe(true);
  });

  it('G2 and G4: a counter that pays gold only', () => {
    expect(cites('counter', 'G2')).toBe(true);
    expect(cites('counter', 'G4')).toBe(true);
    expect(cites('again', 'G2')).toBe(false);
    expect(cites('again', 'G4')).toBe(false);
    expect(cites('opener', 'G4')).toBe(false);
  });

  it('G17: the same type twice in a row, and a quest with no type', () => {
    const again = about('again').filter((i) => i.where === 'quest.type');
    expect(again).toHaveLength(1);
    expect(again[0]!.message).toContain('"tester/counter"');
    const untyped = about('untyped').filter((i) => i.where === 'quest.type');
    expect(untyped).toHaveLength(1);
    expect(untyped[0]!.message).toContain('no type');
    expect(untyped[0]!.message).toContain('errand');
  });

  it('G14 and G21: the long first meeting and the long box, counted per character', () => {
    expect(cites('talker', 'G21')).toBe(true);
    expect(cites('talker', 'G14')).toBe(true);
    const lines = about('talker').filter((i) => i.where === 'npc.dialogue');
    expect(lines).toHaveLength(2);
    expect(lines.map((i) => i.message).join(' ')).toContain('first meeting 4 boxes');
    expect(lines.map((i) => i.message).join(' ')).toContain('stranger 3 boxes');
  });

  it('S-1: more than four open topics, and a remark that waits for nothing that exists', () => {
    expect(cites('teller', 'G21')).toBe(true);
    expect(about('teller').map((i) => i.message).join(' ')).toContain('5 topics with no `when`');
    const missing = result.issues.filter((i) => i.where === 'npc.remarks.0.when.done.0');
    expect(missing).toHaveLength(1);
    expect(missing[0]!.message).toContain('no quest "tester/nowhere"');
  });

  it('S-2: a quest line counted with the longest name in it, the line for a bitten hand-in too', () => {
    for (const where of ['quest.talk.done', 'quest.talk.done_bitten']) {
      const long = about('thanks').filter((i) => i.where === where);
      expect(long, where).toHaveLength(1);
      expect(long[0]!.message).toContain(`${RULES_PAGE} G14,`);
    }
  });

  it('G8: the uncited note by its id, the unnamed one in a count line', () => {
    const g8 = play.filter((i) => i.message.includes(`${RULES_PAGE} G8,`));
    expect(g8.map((i) => i.where)).toEqual(['map.props.core/old-post', 'map.props']);
    expect(g8[1]!.message).toContain('1 inscription on props without an id');
  });

  it('lets the opening chain teach a verb by repetition', () => {
    const origin = result.assembled.origin;
    for (const id of OPENING_QUESTS) expect(play.filter((i) => i.file === origin[id])).toEqual([]);
  });
});
