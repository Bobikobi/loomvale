/**
 * The assembler refuses what the find and riddle steps cannot point at
 * (GRUNT P-2): a prop id that is not on the map, a dig spot or slot that does
 * not exist, a find of something sold or grown in more than one place, and a
 * prop id used twice. A place reward (reward.opens) must name a restore, and a
 * restore with no inputs and no work must be opened by some quest. A giver's line for a
 * bitten hand-in (talk.done_bitten) needs the plain line (talk.done) too.
 */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { runCheck } from '../src/check';
import { CONTENT_DIR } from '../src/load';

const file = (id: string, steps: unknown[]) => ({
  format: 1,
  type: 'quest',
  id,
  title: 'A test',
  creator: 'tester',
  quest: { giver: 'core/trader', type: 'discovery', summary: 'For the test.', steps, reward: { rep: 1, recipes: ['core/herb-tea'] } },
});

describe('find and riddle references', () => {
  const root = mkdtempSync(join(tmpdir(), 'loomvale-steps-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  cpSync(join(CONTENT_DIR, 'core'), join(root, 'core'), { recursive: true });
  cpSync(join(CONTENT_DIR, 'kit'), join(root, 'kit'), { recursive: true });

  // three props get a note: two share one id, the third has its own
  const mapPath = join(root, 'core', 'map.json');
  const map = JSON.parse(readFileSync(mapPath, 'utf8')) as { map: { props: Record<string, unknown>[] } };
  const plain = map.map.props.map((p, i) => (p.note === undefined && p.id === undefined && p.sign === undefined ? i : -1)).filter((i) => i >= 0);
  for (const [k, id] of ['core/stone-a', 'core/stone-a', 'core/stone-b'].entries()) {
    const prop = map.map.props[plain[k]!]!;
    prop.id = id;
    prop.note = 'Marks are cut into it.';
  }
  writeFileSync(mapPath, JSON.stringify(map, null, 2));

  const dir = join(root, 'extensions', 'tester', 'quests');
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'bad-riddle.json'),
    JSON.stringify(file('tester/bad-riddle', [{ kind: 'riddle', clue: 'Nowhere.', props: ['core/nowhere', 'core/stone-b'], answer: { kind: 'dig', treasure: 'core/nowhere' } }])),
  );
  writeFileSync(
    join(dir, 'bad-place.json'),
    JSON.stringify(file('tester/bad-place', [{ kind: 'riddle', clue: 'Nowhere.', props: ['core/stone-b'], answer: { kind: 'visit', slot: 'core/nowhere', at: 'night' } }])),
  );
  writeFileSync(join(dir, 'bad-find.json'), JSON.stringify(file('tester/bad-find', [{ kind: 'find', item: 'core/herb', clue: 'It grows in the grove.' }])));
  writeFileSync(join(dir, 'good-find.json'), JSON.stringify(file('tester/good-find', [{ kind: 'find', item: 'core/old-coin', clue: 'Under the gate stones.' }])));
  writeFileSync(join(dir, 'timed-find.json'), JSON.stringify(file('tester/timed-find', [{ kind: 'find', item: 'core/sunleaf', clue: 'Where the mist is thin at noon.' }])));

  const result = runCheck(root);
  const errors = result.issues.filter((i) => i.level === 'error');
  const messages = errors.map((i) => `${i.where}: ${i.message}`);

  it('refuses a prop id that is not on the map and a dig spot that does not exist', () => {
    expect(messages).toContainEqual('quest.steps.0.props.0: no map prop with id "core/nowhere"');
    expect(messages).toContainEqual('quest.steps.0.answer: no dig spot "core/nowhere"');
    expect(messages.filter((m) => m.includes('core/stone-b'))).toEqual([]);
  });

  it('refuses a slot that does not exist', () => {
    expect(messages).toContainEqual('quest.steps.0.answer: no slot "core/nowhere"');
  });

  it('refuses a find of something that grows anywhere, and accepts a dig-only item or a timed plant', () => {
    expect(messages).toContainEqual('quest.steps.0: "core/herb" is sold, made or grows in more than one place: a find must be found, dug up or picked in one timed place');
    expect(errors.filter((i) => i.file.includes('good-find'))).toEqual([]);
    expect(errors.filter((i) => i.file.includes('timed-find'))).toEqual([]);
  });

  it('refuses a prop id used twice', () => {
    expect(messages).toContainEqual(`map.props.${plain[1]}.id: prop id "core/stone-a" is used twice`);
  });

  it('reports the cited note by nothing and the uncited one by id (G8)', () => {
    const g8 = result.issues.filter((i) => i.message.includes('G8,'));
    expect(g8.some((i) => i.where === 'map.props.core/stone-a')).toBe(true);
    expect(g8.some((i) => i.where === 'map.props.core/stone-b')).toBe(false);
  });
});

describe('place rewards', () => {
  const root = mkdtempSync(join(tmpdir(), 'loomvale-opens-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  cpSync(join(CONTENT_DIR, 'core'), join(root, 'core'), { recursive: true });
  cpSync(join(CONTENT_DIR, 'kit'), join(root, 'kit'), { recursive: true });
  const read = () => runCheck(root).issues.filter((i) => i.level === 'error').map((i) => `${i.where}: ${i.message}`);

  it('accepts the core arch, opened by the night arch quest', () => {
    expect(read()).toEqual([]);
  });

  it('refuses an opens that names no restore, and a restore with no inputs and no work that nothing opens', () => {
    const questPath = join(root, 'core', 'quests', 'the-night-arch.json');
    const quest = JSON.parse(readFileSync(questPath, 'utf8')) as { quest: { reward: { opens?: string[] } } };
    quest.quest.reward.opens = ['core/nowhere'];
    writeFileSync(questPath, JSON.stringify(quest, null, 2));
    // the arch opens by the player's work, so no quest has to open it
    expect(read()).not.toContainEqual('restore.inputs: no inputs and no quest opens it: it could never open');
    const wayPath = join(root, 'core', 'restores', 'arch-way.json');
    const way = JSON.parse(readFileSync(wayPath, 'utf8')) as { restore: { inputs: unknown[]; work?: { stages: { id: string; x: number; y: number; w: number; h: number }[] } } };
    const work = structuredClone(way.restore.work!);
    way.restore.work = { ...work, stages: [work.stages[0]!, { ...work.stages[0]!, y: 40 }] };
    way.restore.inputs = [{ item: 'core/stone', qty: 1 }];
    writeFileSync(wayPath, JSON.stringify(way, null, 2));
    const bad = read();
    expect(bad).toContainEqual('restore.work: a place opened by work asks for nothing: take out its inputs, or the work');
    expect(bad).toContainEqual('restore.work.stages.1.id: "old-heap" is named twice');
    expect(bad).toContainEqual('restore.work.stages.1: "old-heap" lies outside the slot "core/arch-way" (2 by 5 tiles)');
    way.restore.inputs = [];
    delete way.restore.work;
    writeFileSync(wayPath, JSON.stringify(way, null, 2));
    const messages = read();
    expect(messages).toContainEqual('quest.reward.opens.0: no restore "core/nowhere"');
    expect(messages).toContainEqual('restore.inputs: no inputs and no quest opens it: it could never open');
  });
});

describe('hand-in lines', () => {
  const root = mkdtempSync(join(tmpdir(), 'loomvale-talk-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  cpSync(join(CONTENT_DIR, 'core'), join(root, 'core'), { recursive: true });
  cpSync(join(CONTENT_DIR, 'kit'), join(root, 'kit'), { recursive: true });
  const dir = join(root, 'extensions', 'tester', 'quests');
  mkdirSync(dir, { recursive: true });
  const talking = (id: string, item: string, talk: Record<string, string[]>) => {
    const f = file(id, [{ kind: 'find', item, clue: 'Where it was left.' }]);
    return { ...f, quest: { ...f.quest, talk } };
  };
  writeFileSync(join(dir, 'bitten-only.json'), JSON.stringify(talking('tester/bitten-only', 'core/old-coin', { done_bitten: ['Bite marks. I pay all the same.'] })));
  writeFileSync(
    join(dir, 'both-lines.json'),
    JSON.stringify(talking('tester/both-lines', 'core/sunleaf', { done: ['Thank you.'], done_bitten: ['Bite marks. I pay all the same.'] })),
  );
  const errors = runCheck(root).issues.filter((i) => i.level === 'error');

  it('refuses a line for a bitten hand-in without the plain one, and accepts the two together', () => {
    expect(errors.filter((i) => i.file.includes('bitten-only')).map((i) => `${i.where}: ${i.message}`)).toEqual([
      'quest.talk.done_bitten: a line for a bitten hand-in needs the plain "done" line too: without it a hand-in with no bite says nothing',
    ]);
    expect(errors.filter((i) => i.file.includes('both-lines'))).toEqual([]);
  });
});

describe('a node that opens after a quest', () => {
  const root = mkdtempSync(join(tmpdir(), 'loomvale-opens-after-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  cpSync(join(CONTENT_DIR, 'core'), join(root, 'core'), { recursive: true });
  cpSync(join(CONTENT_DIR, 'kit'), join(root, 'kit'), { recursive: true });
  const path = join(root, 'core', 'resources', 'bank-herbs.json');
  const read = () => runCheck(root).issues.filter((i) => i.level === 'error').map((i) => `${i.where}: ${i.message}`);
  const gate = (id: string) => {
    const f = JSON.parse(readFileSync(path, 'utf8')) as { node: { opens_after?: { quest: string }[] } };
    f.node.opens_after = [{ quest: id }];
    writeFileSync(path, JSON.stringify(f, null, 2));
  };

  it('accepts a quest that exists and refuses an id that is not a quest', () => {
    gate('core/first-fire');
    expect(read()).toEqual([]);
    gate('core/nowhere');
    expect(read()).toContainEqual('node.opens_after.0.quest: no quest "core/nowhere"');
  });
});
