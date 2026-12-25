/** The body lines a pull request owes the tools that fire on it (tools/src/pr-rules.ts). */
import { spawnSync } from 'node:child_process';
import { chmodSync, closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { decide, labelled, parseNameStatus, reviewExempt, treeForm, CODE_PATHS, CODE_REVIEW_ENFORCED_FROM, NEW_GATE_PATHS, PAINTED_PATHS, PLAYER_EYE_CLIPS, PRIVACY_PATHS, SECURITY_PATHS } from '../src/pr-rules';

const quest = { status: 'M', path: 'content/core/quests/first-fire.json' };
const sprite = { status: 'A', path: 'content/kit/core/props/stool.png' };
const docs = { status: 'M', path: 'AGENTS.md' };
/** a picture that is neither an interaction clip nor an object: a character's blink, owed the source line only */
const blink = { status: 'A', path: 'content/kit/core/chars/elder_blink.png' };
const lift = { status: 'M', path: 'content/kit/core/chars/human_lift_left.png' };
const world = 'Player eye: pass';
/** a file that stores personal data (the developers' sign-in), and the page that describes it */
const signIn = { status: 'M', path: 'schema/src/s1.ts' };
const policyPage = { status: 'M', path: 'web/src/pages/privacy/index.astro' };
/** every body owes the tree line, so the bodies below that should pass carry it */
const tree = 'Tree: none: a test body, nothing a player grows in';
/** a quest is story too, so a quest's body owes both lines */
const story = `Story review: clear, every past line has a speaker\n${tree}`;

describe('the body rule script', () => {
  it.each([
    ['same-repository release', 'develop', 'mist/vale', 0],
    ['fork develop into main', 'develop', 'alice/vale', 1],
    ['same-repository hotfix into main', 'hotfix', 'mist/vale', 1],
  ])('checks %s', (_case, head, headRepository, status) => {
    const dir = mkdtempSync(join(tmpdir(), 'pr-rules-'));
    const diff = join(dir, 'diff');
    const report = join(dir, 'report');
    writeFileSync(diff, `M\t${quest.path}\nA\t${sprite.path}\n`);
    const input = openSync(diff, 'r');
    const output = openSync(report, 'w');
    try {
      const result = spawnSync(process.execPath, ['--import', 'tsx', fileURLToPath(new URL('../src/pr-rules-cli.ts', import.meta.url))], {
        stdio: [input, output, 'inherit'],
        env: { ...process.env, BASE: 'main', HEAD_REF: head, HEAD_REPOSITORY: headRepository, GITHUB_REPOSITORY: 'mist/vale', PR_BODY: '' },
      });
      const stdout = readFileSync(report, 'utf8');
      expect(result.status, stdout).toBe(status);
      if (status === 0) {
        expect(stdout).toBe('::notice::Release pull request. Each change carried its own lines when it entered develop.\n');
      } else {
        expect(stdout.split('\n')[0]).toBe('quest files changed: 1; story files changed: 1; pictures added under content/kit/: 1; player-eye pictures: 1; privacy files: 0; code files: 0; security files: 0; painted files: 0; tree line: missing');
        expect(stdout.match(/^::error::/gm)).toHaveLength(4);
        expect(stdout.match(/^::warning::/gm)).toHaveLength(1);
      }
    } finally {
      closeSync(input);
      closeSync(output);
      rmSync(dir, { recursive: true });
    }
  });
});

describe('a review that could not judge', () => {
  it.each([
    ['Quest review', quest, `Story review: clear\n${tree}`],
    ['Story review', { status: 'M', path: 'content/core/npcs/maru.json' }, tree],
    ['Player eye', lift, tree],
  ])('%s: NOT ASSESSED is let through with one warning that says it is no pass', (label, change, rest) => {
    const verdict = decide([change], `${label}: NOT ASSESSED: the output of pnpm quests\n${rest}`);
    expect(verdict.problems).toEqual([]);
    expect(verdict.warnings).toHaveLength(1);
    expect(verdict.warnings[0]).toMatch(/did not judge this change, and that is not a pass/);
  });
  it.each(['NOT ASSESSED', 'NOT ASSESSED:', 'NOT ASSESSED: <what is missing>'])('"%s" names no reason: it fails the quest and story lines, and stays a warning for the player eye', (line) => {
    expect(decide([quest], `Quest review: ${line}\n${story}`).problems[0]).toMatch(/without what was missing/);
    expect(decide([quest], `Quest review: fine\nStory review: ${line}\n${tree}`).problems[0]).toMatch(/without what was missing/);
    const eye = decide([lift], `Player eye: ${line}\n${tree}`);
    expect(eye.problems).toEqual([]);
    expect(eye.warnings[0]).toMatch(/without what was missing/);
  });
  it('says nothing when the line is not owed', () => {
    expect(decide([docs], `Quest review: NOT ASSESSED: x\nStory review: NOT ASSESSED: x\nPlayer eye: NOT ASSESSED: x\n${tree}`).warnings).toEqual([]);
  });
});

describe('the quest review line', () => {
  it('is owed when a quest file changes, core or extension', () => {
    expect(decide([quest], '').problems[0]).toMatch(/quest-designer skill/);
    expect(decide([{ status: 'A', path: 'content/extensions/kim/quests/pie.json' }], story).problems).toHaveLength(1);
  });
  it('is met by a verdict, and by nothing else', () => {
    expect(decide([quest], `What\nQuest review: fine, the hand gains no pair, type differs from both neighbours\n${story}`).problems).toEqual([]);
    expect(decide([quest], `Quest review:\n${story}`).problems).toHaveLength(1);
    expect(decide([quest], `Quest review: <verdict of the quest-designer skill, or "no quest changed">\n${story}`).problems).toHaveLength(1);
    expect(decide([quest], `<!-- Quest review: fine -->\n${story}`).problems).toHaveLength(1);
  });
  it('cannot say no quest changed when one did, and a deleted quest counts', () => {
    expect(decide([quest], `Quest review: no quest changed\n${story}`).problems[0]).toMatch(/changes 1 quest file/);
    expect(decide([{ status: 'D', path: 'content/core/quests/x.json' }], story).problems).toHaveLength(1);
  });
  it('is not owed for other files', () => {
    expect(decide([docs, { status: 'M', path: 'content/core/map.json' }], tree).problems).toEqual([]);
  });
});

describe('the story review line', () => {
  it('is owed when a file a player reads as story changes, deleted ones too', () => {
    for (const path of [
      'content/core/npcs/maru.json',
      'content/core/pockets/west-bank.json',
      'content/core/restores/old-bridge.json',
      'content/extensions/kim/treasures/pie-tin.json',
      'content/core/passages/bay-crossing.json',
      'docs/design/STORY.md',
      'docs/design/story/chapter-1.md',
    ]) {
      expect(decide([{ status: 'M', path }], '').problems[0]).toMatch(/story-keeper skill/);
    }
    expect(decide([{ status: 'D', path: 'content/core/races/elf.json' }], tree).problems).toHaveLength(1);
  });
  it('is owed beside the quest review when a quest changes, and met by a verdict', () => {
    expect(decide([quest], `Quest review: fine\n${tree}`).problems[0]).toMatch(/Story review/);
    expect(decide([quest], `Quest review: fine\n${story}`).problems).toEqual([]);
    expect(decide([{ status: 'M', path: 'content/core/npcs/maru.json' }], `Story review: none\n${tree}`).problems[0]).toMatch(/changes 1 story file/);
  });
  it('is not owed for the map, the items or other docs', () => {
    expect(decide([docs, { status: 'M', path: 'content/core/items/axe.json' }, { status: 'M', path: 'docs/design/GAME_RULES.md' }], tree).problems).toEqual([]);
  });
});

describe('the source line', () => {
  it('is owed when a picture is added under content/kit/', () => {
    expect(decide([blink], '').problems[0]).toMatch(/PROP_FROM_REF/);
    expect(decide([blink], `Source: redrawn from the kit stool with kit:gen, no outside picture\n${tree}`).problems).toEqual([]);
  });
  it('is not owed for a changed picture, a picture elsewhere, or "none" when a picture was added', () => {
    expect(decide([{ status: 'M', path: 'content/kit/core/props/stool.png' }], tree).problems).toEqual([]);
    expect(decide([{ status: 'A', path: 'web/public/a.png' }], tree).problems).toEqual([]);
    expect(decide([blink], `Source: none\n${tree}`).problems).toHaveLength(1);
  });
  it('four lines fail and the player eye line warns, all at once', () => {
    const verdict = decide([quest, sprite], '');
    expect(verdict.problems).toHaveLength(4);
    expect(verdict.warnings).toHaveLength(1);
  });
});

describe('the player eye line', () => {
  it('is owed when an interaction clip is added, changed or renamed, in core or an extension kit', () => {
    for (const status of ['A', 'M', 'R100']) {
      for (const path of [
        'content/kit/core/chars/human_lift_left.png',
        'content/kit/core/chars/elf_carry_front.png',
        'content/kit/core/chars/skeleton_throw_back.png',
        'content/kit/core/chars/human_push_left.png',
        'content/kit/kim/chars/kim_lift_left.png',
      ]) {
        expect(decide([{ status, path }], `Source: kit:gen\n${tree}`).warnings[0], `${status} ${path}`).toMatch(/player-eye skill/);
      }
    }
  });
  it('is owed when a new object is added, a prop or an item, and not when one is only changed or removed', () => {
    expect(decide([sprite], `Source: kit:gen\n${tree}`).warnings[0]).toMatch(/player-eye skill/);
    expect(decide([{ status: 'A', path: 'content/kit/core/items/stone_small.png' }], `Source: kit:gen\n${tree}`).warnings[0]).toMatch(/player-eye skill/);
    expect(decide([{ status: 'A', path: 'content/kit/kim/props/pie.png' }], `Source: kit:gen\n${tree}`).warnings[0]).toMatch(/player-eye skill/);
    expect(decide([{ status: 'M', path: 'content/kit/core/props/stool.png' }], tree).warnings).toEqual([]);
    expect(decide([{ status: 'D', path: 'content/kit/core/props/stool.png' }], tree).warnings).toEqual([]);
  });
  it('is not owed for ground, a character that is not an interaction clip, a clip of another verb, or a picture elsewhere', () => {
    for (const path of [
      'content/kit/core/tiles/grass.png',
      'content/kit/core/chars/elder_blink.png',
      'content/kit/core/chars/human_dodge_left.png',
      'content/kit/core/chars/human_left.png',
      'content/kit/core/creatures/wolf.png',
      'web/public/lift.png',
    ]) {
      expect(decide([{ status: 'A', path }], `Source: kit:gen\n${tree}`).warnings, path).toEqual([]);
    }
  });
  it('is met by a verdict, pass, fail or unsure, and by nothing else', () => {
    for (const line of ['Player eye: pass', 'Player eye: fail - Q3 the stone shrinks mid-lift', 'player eye: unsure - is a lifted stone the size of a loaf?']) {
      expect(decide([lift], `${line}\n${tree}`).warnings, line).toEqual([]);
    }
    expect(decide([lift], `Player eye:\n${tree}`).warnings).toHaveLength(1);
    expect(decide([lift], `Player eye: <verdict of the player-eye skill>\n${tree}`).warnings).toHaveLength(1);
    expect(decide([lift], `<!-- Player eye: pass -->\n${tree}`).warnings).toHaveLength(1);
  });
  it('warns, and never fails the check, when the line is missing or is no verdict (warn-only until the judge has proved itself)', () => {
    for (const body of [tree, `Player eye: n/a\n${tree}`, `Player eye: no new clip or object\n${tree}`, `Player eye: looks fine\n${tree}`]) {
      const verdict = decide([lift], body);
      expect(verdict.problems, body).toEqual([]);
      expect(verdict.warnings, body).toHaveLength(1);
    }
    expect(decide([lift], tree).warnings[0]).toMatch(/Player eye/);
    expect(decide([lift], `Player eye: n/a\n${tree}`).warnings[0]).toMatch(/adds or changes 1 picture/);
    expect(decide([lift], `Player eye: looks fine\n${tree}`).warnings[0]).toMatch(/pass, fail or unsure/);
    // the other lines still fail: a new prop owes its source, and only the source
    expect(decide([sprite], tree).problems).toHaveLength(1);
  });
  it('lists the pictures it is owed for', () => {
    expect(decide([lift, sprite, blink], `${world}\nSource: kit:gen\n${tree}`).playerEye).toEqual([lift.path, sprite.path]);
  });
  it('covers every clip in the core kit that carries hand data (a new held verb must be added to the rule)', () => {
    const sprites = JSON.parse(readFileSync(fileURLToPath(new URL('../../content/kit/core/kit.json', import.meta.url)), 'utf8')).kit.sprites as Record<string, { file: string; clip?: { hand?: unknown } }>;
    const held = Object.values(sprites).filter((s) => s.clip?.hand !== undefined);
    expect(held.length).toBeGreaterThan(0);
    for (const s of held) expect(PLAYER_EYE_CLIPS.test(`content/kit/core/${s.file}`), s.file).toBe(true);
  });
});

describe('the tree line', () => {
  it('is owed by every pull request, whatever it changes', () => {
    expect(decide([docs], '').problems[0]).toMatch(/Tree first, both ways/);
    expect(decide([], 'What this adds: a fix').problems).toHaveLength(1);
    expect(decide([docs], 'Tree: <school>/<node ids> | extends the tree: <path of the proposal> | none: <why>').problems).toHaveLength(1);
    expect(decide([docs], '<!-- Tree: none: a comment -->').problems).toHaveLength(1);
  });
  it('is met by the nodes the work builds or serves', () => {
    for (const line of ['Tree: woodcutting/felling-line', 'tree: travel/path-read, sure-foot (the first crossing)', 'Tree: core/woodcutting-school/heartwood; foraging/see-ripe']) {
      expect(decide([docs], line).problems).toEqual([]);
    }
    expect(decide([docs], 'Tree: travel/path-read').tree).toBe('nodes');
  });
  it('is met by the path of a proposal that extends the tree', () => {
    expect(decide([docs], 'Tree: extends the tree: docs/design/PROGRESSION.md section 4.8').tree).toBe('extends');
    expect(decide([docs], 'Tree: extends the tree:').problems[0]).toMatch(/none of the three forms/);
    expect(decide([docs], 'Tree: extends the tree: <path of the proposal>').problems).toHaveLength(1);
  });
  it('is met by none only with a reason', () => {
    expect(decide([docs], 'Tree: none: CI only').tree).toBe('none');
    for (const line of ['Tree: none', 'Tree: none:', 'Tree: none: n/a', 'Tree: no', 'Tree: n/a', 'Tree: none: <why>']) {
      expect(decide([docs], line).problems[0], line).toMatch(/none of the three forms/);
    }
  });
  it('refuses a line in none of the forms', () => {
    for (const line of ['Tree: yes', 'Tree: docs/design/PROGRESSION.md', 'Tree: travel']) {
      expect(treeForm(line.slice('Tree: '.length)), line).toBe('unreadable');
    }
  });
  it('gives a notice, not a failure, for a line that says where the work sits in the wrong form', () => {
    for (const line of ['Tree: none - CI only, nothing a player grows in', 'Tree: no change a player can grow in', 'Tree: the woodcutting school, felling-line', 'Tree: travel - path-read']) {
      const v = decide([docs], line);
      expect(v.tree, line).toBe('loose');
      expect(v.problems, line).toEqual([]);
      expect(v.warnings.join(), line).toMatch(/none of the three forms.*A notice/);
    }
  });
  it('keeps a line in a form in its form, whatever words follow it', () => {
    expect(decide([docs], 'Tree: travel/path-read, sure-foot (the crossing comes later)').tree).toBe('nodes');
    expect(decide([docs], 'Tree: none: nothing to fill in, CI only').tree).toBe('none');
  });
  it('still fails a body with no line, a bare none, one word, a stock answer and a placeholder left in', () => {
    const says = ['Tree: none', 'Tree: n/a', 'Tree: none - n/a', 'Tree: yes', 'Tree: n/a - code change', 'Tree: not applicable', 'Tree: to be filled', 'Tree: TODO later',
      'Tree: none - <why nothing a player can grow in changes>', 'Tree: the woodcutting school, node to be decided'];
    for (const body of ['', 'What this adds: a fix', ...says]) {
      const v = decide([docs], body);
      expect(v.problems, body).toHaveLength(1);
      expect(v.warnings, body).toEqual([]);
    }
  });
});

describe('reading', () => {
  it('finds a label at the start of a line, case blind', () => {
    expect(labelled('a\n  quest review: ok', 'Quest review')).toBe('ok');
    expect(labelled('see Quest review: ok', 'Quest review')).toBeUndefined();
  });
  it('reads git name-status, a rename by its new path', () => {
    expect(parseNameStatus('M\ta.json\nR100\told.png\tnew.png\n')).toEqual([
      { status: 'M', path: 'a.json' },
      { status: 'R100', path: 'new.png', from: 'old.png' },
    ]);
  });
  it('finds a written line below an untouched placeholder of the same label', () => {
    expect(labelled('Code review: <low | medium>\nCode review: high #3 - clean', 'Code review')).toBe('high #3 - clean');
    expect(labelled('Code review: <low | medium>', 'Code review')).toBeUndefined();
  });
});

describe('the privacy review notice (public #995)', () => {
  it('asks for the line when a data flow or its page changes', () => {
    for (const change of [signIn, policyPage, { status: 'A', path: 'server/migrations/0008_new.sql' }, { status: 'M', path: 'game/index.html' }]) {
      const verdict = decide([change], tree);
      expect(verdict.privacy, change.path).toEqual([change.path]);
      expect(verdict.warnings, change.path).toHaveLength(1);
      expect(verdict.warnings[0]).toMatch(/Privacy review: <pass \| fail/);
    }
  });
  it('is only a notice: it never fails the check', () => {
    expect(decide([signIn], tree).problems).toEqual([]);
    expect(decide([signIn], `Privacy review: nope\n${tree}`).problems).toEqual([]);
  });
  it('is quiet when the body carries a verdict', () => {
    for (const line of ['Privacy review: pass - DV-1 to DV-5 checked, no new field', 'Privacy review: fail - a new store with no row', 'privacy review: unsure - is a nickname personal data?']) {
      expect(decide([signIn], `${line}\n${tree}`).warnings, line).toEqual([]);
    }
  });
  it('is not met by the template placeholder, an empty line, a comment or a non-verdict', () => {
    for (const body of [`Privacy review: <verdict of the privacy-keeper skill in one line>\n${tree}`, `Privacy review:\n${tree}`, `<!-- Privacy review: pass -->\n${tree}`, tree]) {
      expect(decide([signIn], body).warnings, body).toHaveLength(1);
    }
    expect(decide([signIn], `Privacy review: n/a\n${tree}`).warnings[0]).toMatch(/changes 1 file that owe/);
    expect(decide([signIn], `Privacy review: looks fine\n${tree}`).warnings[0]).toMatch(/pass, fail or unsure/);
  });
  it('says nothing for a change that touches no data flow', () => {
    for (const change of [docs, quest, sprite, { status: 'M', path: 'game/src/ui/panels.ts' }, { status: 'M', path: 'web/src/pages/index.astro' }]) {
      expect(decide([change], `Source: kit:gen\nQuest review: ok\nStory review: ok\n${tree}`).privacy, change.path).toEqual([]);
    }
  });
  it('lists the files and shortens a long list', () => {
    const many = ['a', 'b', 'c', 'd'].map((n) => ({ status: 'M', path: `web/src/dev/${n}.ts` }));
    expect(decide(many, tree).warnings[0]).toMatch(/web\/src\/dev\/a\.ts, web\/src\/dev\/b\.ts, web\/src\/dev\/c\.ts, \.\.\./);
  });
  it('holds a path list that stays narrow', () => {
    expect(PRIVACY_PATHS.test('web/src/pages/api/feedback.ts')).toBe(true);
    expect(PRIVACY_PATHS.test('tools/src/loop/claims.ts')).toBe(true);
    expect(PRIVACY_PATHS.test('tools/src/loop/take.ts')).toBe(true);
    expect(PRIVACY_PATHS.test('tools/src/hub/claims.ts')).toBe(true);
    expect(PRIVACY_PATHS.test('web/src/dev')).toBe(false);
    expect(PRIVACY_PATHS.test('xweb/src/dev/auth.ts')).toBe(false);
    expect(PRIVACY_PATHS.test('game/src/session.ts')).toBe(false);
  });
  it('runs through the CLI as a warning with exit 0', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pr-rules-privacy-'));
    const diff = join(dir, 'diff');
    const report = join(dir, 'report');
    writeFileSync(diff, 'M\tdocs/legal/DATA_INVENTORY.md\n');
    const input = openSync(diff, 'r');
    const output = openSync(report, 'w');
    try {
      const run = (body: string) =>
        spawnSync(process.execPath, ['--import', 'tsx', fileURLToPath(new URL('../src/pr-rules-cli.ts', import.meta.url))], {
          stdio: [openSync(diff, 'r'), output, 'inherit'],
          env: { ...process.env, BASE: 'develop', HEAD_REF: 'feat/x', HEAD_REPOSITORY: 'mist/vale', GITHUB_REPOSITORY: 'mist/vale', PR_BODY: body },
        });
      const without = run(tree);
      expect(without.status).toBe(0);
      expect(readFileSync(report, 'utf8')).toMatch(/::warning::.*Privacy review/);
      writeFileSync(report, '');
      const withLine = run(`Privacy review: pass - nothing new\n${tree}`);
      expect(withLine.status).toBe(0);
      expect(readFileSync(report, 'utf8')).not.toMatch(/::warning::/);
    } finally {
      closeSync(input);
      closeSync(output);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});


describe('the code review and security review lines (track #1385)', () => {
  const code = { status: 'M', path: 'tools/src/pr-rules.ts' };
  const workflow = { status: 'M', path: '.github/workflows/pr-triggers.yml' };
  const before = new Date('2026-12-21T23:59:59Z');
  const onTheDay = new Date('2026-12-22T00:00:00Z');
  const line = 'Code review: high #1400 - one finding fixed, none left';
  const sec = 'Security review: no findings, the route checks the session first';
  const run = (changes: { status: string; path: string }[], body: string, now = before, extra: { prNumber?: number; exempt?: boolean } = {}) =>
    decide(changes, `${body}\n${tree}`, { prNumber: 1400, now, ...extra });

  it('names the day the warning turns into a failure', () => {
    expect(CODE_REVIEW_ENFORCED_FROM).toBe('2026-12-22');
  });

  describe('Code review: which changes owe it', () => {
    it.each([
      'game/src/scene.ts',
      'kernel/src/step.ts',
      'server/src/index.ts',
      'web/src/components/Nav.tsx',
      'tools/src/pr-rules.ts',
      'web/src/lib/x.js',
      'tools/src/x.mjs',
      'tools/src/x.py',
    ])('is owed by %s', (path) => {
      expect(run([{ status: 'M', path }], '').warnings.join()).toMatch(/Code review/);
      expect(run([{ status: 'A', path }], '').code).toEqual([path]);
    });
    it.each([
      'tools/test/pr-rules.test.ts',
      'game/test/scene.test.ts',
      'docs/team/PARALLEL.md',
      'AGENTS.md',
      'content/core/items/stick.json',
      'schema/json/item.schema.json',
      'content/values.lock.json',
      'web/src/pages/index.astro',
      'game/src/data.json',
      'xgame/src/a.ts',
      'tools/src/readme.md',
    ])('is not owed by %s', (path) => {
      const v = run([{ status: 'M', path }], '');
      expect(v.code).toEqual([]);
      expect(v.warnings).toEqual([]);
      expect(v.problems).toEqual([]);
    });
    it('is not owed by a deleted code file, but a renamed one counts by its new path', () => {
      expect(run([{ status: 'D', path: 'tools/src/old.ts' }], '').code).toEqual([]);
      expect(run(parseNameStatus('R100\ttools/src/old.ts\ttools/src/new.ts\n'), '').code).toEqual(['tools/src/new.ts']);
    });
    it('holds a path list that stays on source files', () => {
      expect(CODE_PATHS.test('tools/src/pr-rules.ts')).toBe(true);
      expect(CODE_PATHS.test('tools/test/pr-rules.test.ts')).toBe(false);
    });
  });

  describe('Code review: the line', () => {
    it('is met by a level, this pull request\'s number and an outcome', () => {
      for (const level of ['low', 'medium', 'high', 'xhigh', 'High']) {
        const v = run([code], `Code review: ${level} #1400 - clean`, onTheDay);
        expect(v.problems, level).toEqual([]);
        expect(v.warnings, level).toEqual([]);
      }
    });
    it('is a warning before 22 December', () => {
      const v = run([code], '', before);
      expect(v.problems).toEqual([]);
      expect(v.warnings).toHaveLength(1);
      expect(v.warnings[0]).toMatch(/Code review: <low \| medium \| high \| xhigh> #<this pull request's number> - <outcome>/);
      expect(v.warnings[0]).toMatch(/Code review: high #1400 - /);
      expect(v.warnings[0]).toMatch(/warning until 2026-12-22/);
      expect(v.warnings[0]).toMatch(/tools\/src\/pr-rules\.ts/);
    });
    it('is a problem on 22 December and after', () => {
      for (const day of [onTheDay, new Date('2027-03-01T12:00:00Z')]) {
        const v = run([code], '', day);
        expect(v.warnings).toEqual([]);
        expect(v.problems).toHaveLength(1);
        expect(v.problems[0]).toMatch(/Run \/code-review/);
      }
    });
    it.each([
      ['another number', 'Code review: high #1399 - clean', /ran on #1399 and this pull request is #1400/],
      ['another number in a loose line', 'Code review: #1399 clean', /ran on #1399 and this pull request is #1400/],
      ['no number', 'Code review: high - clean', /not the form/],
      ['no number and many words', 'Code review: ran it, two findings fixed, none left', /not the form/],
      ['a number and no outcome but a skip', 'Code review: #1400 n/a', /not the form/],
      ['a review that did not run', 'Code review: maximal #1400 - not run yet', /not the form/],
      ['a review that did not run, in brackets', 'Code review: #1400 (skipped)', /not the form/],
      ['a review still to come', 'Code review: high #1400 (pending)', /not the form/],
      ['a review not yet run', 'Code review: #1400 review not yet run', /not the form/],
      ['a review that failed to run', 'Code review: #1400 - failed to run', /not the form/],
      ['a review never run, in a loose line', 'Code review: #1400 was never run on this branch', /not the form/],
      ['no review, in a loose line', 'Code review: #1400 no review, a rename only', /not the form/],
      ['a review to be run, in a loose line', 'Code review: #1400 to be run before landing', /not the form/],
      ['a level that is not one and nothing else', 'Code review: max #1400', /not the form/],
      ['the level after the number and nothing else', 'Code review: #1400 high', /not the form/],
      ['words that only name the run', 'Code review: ran on PR #1400', /not the form/],
      ['one word of outcome outside the form', 'Code review: #1400 - clean', /not the form/],
      ['no outcome', 'Code review: high #1400', /not the form/],
      ['an empty outcome after the dash', 'Code review: high #1400 -', /not the form/],
      ['the template placeholder', 'Code review: <low | medium | high | xhigh> #<n> - <outcome>', /Run \/code-review/],
      ['an empty line', 'Code review:', /Run \/code-review/],
      ['a line inside a comment', '<!-- Code review: high #1400 - clean -->', /Run \/code-review/],
    ])('counts %s as missing', (_case, body, message) => {
      const soon = run([code], body, before);
      expect(soon.warnings).toHaveLength(1);
      expect(soon.warnings[0]).toMatch(message);
      const late = run([code], body, onTheDay);
      expect(late.problems).toHaveLength(1);
      expect(late.problems[0]).toMatch(message);
    });
    it.each([
      ['no level', 'Code review: #1400 - nothing found'],
      ['a made-up level', 'Code review: maximal #1400 - two findings fixed'],
      ['no dash', 'Code review: high #1400 two findings fixed, none left'],
      ['the number after the outcome', 'Code review: high, nothing found (#1400)'],
      ['an issue named before this pull request', 'Code review: high, fixed the two from #1385 (#1400)'],
      ['a fix that names something never started', 'Code review: #1400 fixed the listener that never started'],
      ['no findings left, said with the word review', 'Code review: #1400 no review findings left open'],
    ])('gives a notice for %s: the number and the outcome are there, the form is not', (_case, body) => {
      const v = run([code], body, onTheDay);
      expect(v.problems).toEqual([]);
      expect(v.warnings).toHaveLength(1);
      expect(v.warnings[0]).toMatch(/gives an outcome but is not the form.*A notice/);
    });
    it('is never asked of a pull request that changes no code, and a line written anyway is no problem', () => {
      expect(run([docs], 'Code review: whatever', onTheDay).problems).toEqual([]);
      expect(run([docs], 'Code review: high #1 - clean', onTheDay).warnings).toEqual([]);
    });
    it('skips the number check only when the number is not known', () => {
      expect(decide([code], `Code review: low #7 - ok\n${tree}`, { now: onTheDay }).problems).toEqual([]);
    });
    it.each([
      'not run',
      'not run yet, the branch is still moving',
      'Not yet run',
      'not done',
      'was not run on this one',
      'skipped',
      'skipped: a small change',
      'pending',
      'n/a',
      'TBD',
      'to be run before landing',
      '(not run)',
      'not run - the branch is still moving',
      'could not run',
      "couldn't run here",
      "wasn't run",
      "hasn't been run yet",
      'never run',
      'review not run',
      'code review skipped',
      'the review was not run on this one',
      'no review',
      'no review needed, docs-like change',
      'not needed, a rename only',
      '<outcome>',
      '<pending>',
      'not run (small change)',
      'skipped (docs only)',
      '**not run**',
      '`skipped`',
      'not run in this session',
      'skipped this time',
      "can't run here",
      'cannot run',
      "won't run on a docs change",
      'wasn\u2019t run',
      'not performed',
    ])('counts a line in the form whose outcome reports no review as missing: %s', (outcome) => {
      const late = run([code], `Code review: medium #1400 - ${outcome}`, onTheDay);
      expect(late.problems).toHaveLength(1);
      expect(late.problems[0]).toMatch(/reports no review/);
      expect(late.warnings).toEqual([]);
    });
    it.each([
      'two findings fixed; the browser tests were not run here',
      'no findings; the skipped bush of the first commit is covered by a test',
      'one finding, not taken: the pending rename lands with its own change',
      'nothing found',
      'none found',
      'no bug in the code',
      'skipped one nit, fixed the other two',
      'skip-link focus bug found and fixed',
      'pending-state race found and fixed',
      'Not done: one nit left; two fixed',
      'todo comment removed',
      'not yet fixed: one nit, answered in the thread',
      'not needed guard removed',
      'no review findings left open',
      'never run twice: the timer starts once now',
      '<canvas> leak fixed, none left',
      '`<T>` cast bug found and fixed',
      'Skipped: the two naming nits; the real bug fixed',
      'pending: one owner question; three findings fixed',
      'skipped for style one nit, fixed two',
    ])('reads only how the outcome begins, so a review that ran passes: %s', (outcome) => {
      expect(run([code], `Code review: medium #1400 - ${outcome}`, onTheDay)).toMatchObject({ problems: [], warnings: [] });
    });
  });

  describe('Security review: which changes owe it', () => {
    it.each([
      'server/src/index.ts',
      'server/src/routes/save.ts',
      'web/src/dev/auth.ts',
      'web/src/pages/api/feedback.ts',
      'web/src/feedback/form.ts',
      '.github/workflows/ci.yml',
      'deploy/vercel.json',
      'deploy/run.sh',
    ])('is owed by %s', (path) => {
      expect(run([{ status: 'M', path }], '').problems.join()).toMatch(/Run \/security-review/);
    });
    it.each([
      'game/src/scene.ts',
      'kernel/src/step.ts',
      'tools/src/pr-rules.ts',
      'web/src/components/Nav.tsx',
      'web/src/pages/index.astro',
      'server/test/save.test.ts',
      'docs/team/PARALLEL.md',
      'content/core/items/stick.json',
      'web/src/developers.ts',
      'xdeploy/run.sh',
    ])('is not owed by %s', (path) => {
      expect(run([{ status: 'M', path }], '', onTheDay).problems.join()).not.toMatch(/security-review/);
    });
    it('holds a path list that stays on the sensitive folders', () => {
      expect(SECURITY_PATHS.test('.github/workflows/pr-triggers.yml')).toBe(true);
      expect(SECURITY_PATHS.test('.github/pull_request_template.md')).toBe(false);
      expect(SECURITY_PATHS.test('web/src/pages/apix.ts')).toBe(false);
    });
  });

  describe('Security review: the line', () => {
    it('is a problem from the start when missing, and names the files', () => {
      const v = run([workflow, { status: 'A', path: 'server/src/a.ts' }], '', new Date('2026-01-01T00:00:00Z'));
      expect(v.problems.filter((p) => /security-review/.test(p))).toHaveLength(1);
      expect(v.problems.join()).toMatch(/\.github\/workflows\/pr-triggers\.yml, server\/src\/a\.ts/);
      expect(v.problems.join()).toMatch(/Security review: no findings/);
    });
    it('is met by a few words of outcome', () => {
      expect(run([workflow], sec).problems).toEqual([]);
      expect(run([workflow], 'Security review: no secrets, no new permissions').problems).toEqual([]);
    });
    it.each([
      ['one word', 'Security review: clean'],
      ['two words', 'Security review: all clear'],
      ['only marks', 'Security review: - - - -'],
      ['the placeholder', 'Security review: <outcome of /security-review in a line>'],
      ['an empty line', 'Security review:'],
    ])('is not met by %s', (_case, body) => {
      expect(run([workflow], body).problems.join()).toMatch(/security-review/);
    });
    it('names a too-short outcome', () => {
      expect(run([workflow], 'Security review: clean').problems.join()).toMatch(/too short.*at least 3 words/);
    });
    it('is fine on a non-sensitive change, written or not', () => {
      expect(run([code], `${line}\n${sec}`, onTheDay)).toMatchObject({ problems: [], warnings: [] });
      expect(run([code], `${line}\nSecurity review: x`, onTheDay).problems).toEqual([]);
    });
    it('is owed when a file moves out of a sensitive folder', () => {
      const v = run(parseNameStatus('R100\tserver/src/auth.ts\ttools/src/auth.ts\nR100\t.github/workflows/x.yml\tdocs/x.yml\n'), `${line}`, onTheDay);
      expect(v.security).toEqual(['server/src/auth.ts', '.github/workflows/x.yml']);
      expect(v.problems.join()).toMatch(/security-review/);
    });
    it.each(['n/a - code change', 'N/A', 'none needed here', 'skipped for now', 'not needed at all'])('is not met by the stock skip answer "%s"', (answer) => {
      expect(run([workflow], `Security review: ${answer}`).problems.join()).toMatch(/security-review/);
    });
    it.each([
      'not run yet, later',
      'not run on this change',
      'pending, will run before landing',
      'to be run after the rebase',
      "can't run here, the tool is missing",
      'the security review was not run',
      'TBD by the manager',
      'no review needed, a comment only',
      '(not run) small change',
      'not run yet, nothing checked',
      'pending, will be checked later',
      'not run, to be verified after the rebase',
      '/security-review not run yet',
      'security-review pending, will run later',
      'no security review yet',
      "haven't run it yet",
      'we did not run it yet',
      '**Status:** not run yet',
      'not run on this change, it is a comment',
      'not run as the change is one comment',
      "won't run on a docs change",
    ])('is not met by a line that reports no review: "%s"', (answer) => {
      const v = run([workflow], `Security review: ${answer}`);
      expect(v.problems).toHaveLength(1);
      expect(v.problems[0]).toMatch(/Run \/security-review on it/);
    });
    it('accepts a real outcome that starts with "no"', () => {
      expect(run([workflow], 'Security review: no findings in the workflow permissions').problems).toEqual([]);
    });
    it.each([
      'no secrets, no new permissions',
      'not run as root: the job drops to the runner user',
      'pending-request replay found and fixed, the nonce is checked first',
      'one finding fixed: the token was read before the session check; nothing else, the dev page was not run in production',
      'the workflow never runs on a fork: it reads only the base',
      '/security-review found one thing, fixed: the token was logged',
    ])('accepts a real outcome that only mentions such words: "%s"', (answer) => {
      expect(run([workflow], `Security review: ${answer}`).problems).toEqual([]);
    });
    it('is found below an untouched placeholder line', () => {
      expect(run([workflow], `Security review: <outcome>\n${sec}`).problems).toEqual([]);
    });
    it('is asked beside the code line, not instead of it', () => {
      const v = run([{ status: 'M', path: 'server/src/index.ts' }], '', onTheDay);
      expect(v.problems).toHaveLength(2);
      expect(run([{ status: 'M', path: 'server/src/index.ts' }], `${line}\n${sec}`, onTheDay).problems).toEqual([]);
    });
  });

  describe('exemptions', () => {
    const both = [code, workflow];
    it('a fork', () => {
      expect(reviewExempt('feat/x', 'alice/vale', 'mist/vale')).toBe(true);
      expect(reviewExempt('feat/x', 'Mist/Vale', 'mist/vale')).toBe(false);
      expect(reviewExempt('feat/x', '', 'mist/vale')).toBe(true);
      expect(reviewExempt('feat/x', undefined, undefined)).toBe(false);
    });
    it('the ledger bot branch', () => {
      expect(reviewExempt('bot/verdict-ledger', 'mist/vale', 'mist/vale')).toBe(true);
      expect(reviewExempt('bot/verdict-ledger-2', 'mist/vale', 'mist/vale')).toBe(false);
    });
    it('asks nothing of an exempt pull request, however late', () => {
      const v = run(both, '', onTheDay, { exempt: true });
      expect(v).toMatchObject({ problems: [], warnings: [], code: [], security: [] });
    });
    it('never makes a line written anyway a problem', () => {
      expect(run(both, 'Code review: nonsense\nSecurity review: x', onTheDay, { exempt: true })).toMatchObject({ problems: [], warnings: [] });
    });
    it('still asks the tree line', () => {
      expect(decide(both, '', { exempt: true, now: onTheDay }).problems.join()).toMatch(/Tree/);
    });
  });

  describe('through the CLI', () => {
    const cli = fileURLToPath(new URL('../src/pr-rules-cli.ts', import.meta.url));
    const dir = mkdtempSync(join(tmpdir(), 'pr-rules-review-'));
    const cliRun = (diffText: string, body: string, env: Record<string, string>) => {
      const diff = join(dir, 'diff');
      writeFileSync(diff, diffText);
      const input = openSync(diff, 'r');
      try {
        return spawnSync(process.execPath, ['--import', 'tsx', cli], {
          input: undefined,
          stdio: [input, 'pipe', 'inherit'],
          encoding: 'utf8',
          env: { ...process.env, BASE: 'develop', HEAD_REF: 'feat/x', HEAD_REPOSITORY: 'mist/vale', GITHUB_REPOSITORY: 'mist/vale', PR_NUMBER: '1400', PR_BODY: body, ...env },
        });
      } finally {
        closeSync(input);
      }
    };
    const diff = `M\t${code.path}\nM\t${workflow.path}\n`;
    it('fails a workflow change with no security line, and warns or fails on the code line by the clock', () => {
      const r = cliRun(diff, tree, {});
      expect(r.status, r.stdout).toBe(1);
      expect(r.stdout).toMatch(/code files: 1; security files: 1;/);
      expect(r.stdout).toMatch(/::error::.*security-review/);
      expect(r.stdout).toMatch(/::(?:warning|error)::.*Code review/);
    });
    it('passes when both lines are in the body', () => {
      const r = cliRun(diff, `${line}\n${sec}\n${tree}`, {});
      expect(r.status, r.stdout).toBe(0);
    });
    it('takes the number from the environment', () => {
      const r = cliRun(diff, `${line}\n${sec}\n${tree}`, { PR_NUMBER: '1401' });
      expect(r.stdout).toMatch(/ran on #1400 and this pull request is #1401/);
    });
    it('fails a code change when the workflow gave no number', () => {
      const r = cliRun(`M\t${code.path}\n`, `${line}\n${tree}`, { PR_NUMBER: '' });
      expect(r.status, r.stdout).toBe(1);
      expect(r.stdout).toMatch(/did not pass PR_NUMBER/);
    });
    it('reads the status of the head when the painted valley changed', () => {
      const painted = 'M\tgame/painted/valley-v1.json\n';
      const withGh = (script: string) => {
        writeFileSync(join(dir, 'gh'), `#!/bin/sh\n${script}\n`);
        chmodSync(join(dir, 'gh'), 0o755);
        return cliRun(painted, tree, { HEAD_SHA: 'a'.repeat(40), PATH: `${dir}:${process.env.PATH}` });
      };
      const status = (state: string) => `[ "$2" = "repos/mist/vale/commits/${'a'.repeat(40)}/status?per_page=100" ] && echo '{"statuses":[{"context":"other","state":"failure"},{"context":"e2e on a GPU","state":"${state}"}]}'`;
      expect(withGh(status('success')).stdout).not.toMatch(/::warning::/);
      const red = withGh(status('failure'));
      expect(red.stdout).toMatch(/::warning::.*at failure/);
      expect(red.status).toBe(0);
      const unread = withGh('exit 1');
      expect(unread.stdout).toMatch(/::notice::.*could not be read/);
      expect(unread.status).toBe(0);
    });
    it('exempts a fork and the ledger bot', () => {
      expect(cliRun(diff, tree, { HEAD_REPOSITORY: 'alice/vale' }).status).toBe(0);
      expect(cliRun(diff, tree, { HEAD_REF: 'bot/verdict-ledger' }).status).toBe(0);
    });
    afterAll(() => rmSync(dir, { recursive: true, force: true }));
  });
});

describe('the status "e2e on a GPU" of a painted change', () => {
  const pool = { status: 'M', path: 'game/src/painted-pool.ts' };
  const asked = (gpuStatus: string | undefined, change = pool) => decide([change], tree, { gpuStatus, exempt: true, prNumber: 7 });
  it('is asked for as a notice, never as a failure', () => {
    for (const state of ['none', 'failure', 'pending']) {
      expect(asked(state).problems, state).toEqual([]);
      expect(asked(state).warnings, state).toHaveLength(1);
    }
    expect(asked('none').warnings[0]).toContain('pnpm e2e:local 7 --post');
    expect(asked('failure').warnings[0]).toContain('at failure');
  });
  it('is quiet when the status is there, when it could not be read, and for other files', () => {
    expect(asked('success').warnings).toEqual([]);
    expect(asked(undefined).warnings).toEqual([]);
    expect(asked('none', { status: 'M', path: 'game/src/text.ts' }).warnings).toEqual([]);
  });
  it('knows the pictures and the draw code', () => {
    for (const path of ['game/painted/valley-v1.json', 'game/src/painted.ts', 'game/src/painted-light.json', 'game/src/pool-box.ts', 'game/src/waterstill.ts']) expect(PAINTED_PATHS.test(path), path).toBe(true);
    for (const path of ['game/test/painted-rest.test.ts', 'docs/art/PLACE_LOOK.md', 'game/src/scenes/world.ts']) expect(PAINTED_PATHS.test(path), path).toBe(false);
  });
});

describe('the ceiling of speed work', () => {
  const air = { status: 'M', path: 'game/src/painted-air.ts' };
  const ceiling = (body: string, context = {}) =>
    decide([air], `${body}\n${tree}\nCode review: high #7 - nothing found`, { prNumber: 7, branch: 'perf/lit-pairs', ...context }).warnings.filter((w) => w.includes('Ceiling'));

  // three speed pull requests that were built, measured and dropped: their real titles and branches, and a body with no ceiling
  it.each([
    ['perf/lit-pairs', 'Speed: lit painted pieces from up to four sheet pairs share one draw', '#1599'],
    ['perf/night-cast-cost', 'Night light: a shadow is cast for less work, and more of the made ones are kept', '#1520'],
    ['perf/day-cells', 'Speed: a day shadow plane is drawn in the squares its runs reach (track #1204, S1)', '#1600'],
    ['feat/valley-grass-frame', "The valley's grass asks the engine for no bounds (track #1310, frame cost)", '#1440'],
  ])('asks %s "%s" (%s) for it, as a notice', (branch, title) => {
    const verdict = decide([air], `An estimate, not a timed number: about 1.5 ms a frame.\n${tree}\nCode review: high #7 - nothing found`, { prNumber: 7, branch, title });
    expect(verdict.problems).toEqual([]);
    expect(verdict.warnings).toHaveLength(1);
    expect(verdict.warnings[0]).toMatch(/what is saved when the part is removed whole/);
  });
  it.each([
    'Ceiling: 2.4 ms camp-night from nowater',
    'Ceiling: 1.1-3.1 ms town noon from groundflat, DECISIONS 2026-12-21',
    'Ceiling: about 1 ms town-noon from a profile of 17.12',
    'Ceiling: 0.1 ms meadow from nowind, opens the kept ground (3 ms)',
    'Ceiling: n/a - adds two measuring levers, saves nothing itself',
  ])('is quiet with "%s"', (line) => expect(ceiling(line)).toEqual([]));
  it.each(['Ceiling: 1.5 ms', 'Ceiling: large, from the profile', 'Ceiling: 512 draws town noon from a replay', 'Ceiling: n/a', 'Ceiling: none', 'Ceiling: <ms> <scene> from <variant>'])('does not take "%s" for one', (line) => expect(ceiling(line)).toHaveLength(1));
  it('says that a part worth under 0.3 ms waits, unless it opens a structural item', () => {
    expect(ceiling('Ceiling: 0.25 ms town noon from 130 draws x 1.9 us')[0]).toMatch(/0\.25 ms.*under 0\.3 ms/);
    expect(ceiling('Ceiling: 0.3 ms town noon from nowalls')).toEqual([]);
    expect(ceiling('Ceiling: 0.1 ms meadow from a trace that opens in the profiler')).toHaveLength(1);
  });
  it('is not asked of other work, of a speed change outside the game, of a fork or without a branch and title', () => {
    expect(ceiling('', { branch: 'feat/rain-feel', title: 'Rain: each drop its own size, speed and landing' })).toEqual([]);
    expect(ceiling('', { branch: 'feat/walk-feel-mends', title: 'Walk feel mends 3-5: pose spacing, 4 px jog bounce, 33 ms pose hold' })).toEqual([]);
    expect(decide([{ status: 'M', path: 'DECISIONS.md' }], tree, { branch: 'perf/kept-verdict' }).warnings).toEqual([]);
    expect(ceiling('', { exempt: true })).toEqual([]);
    expect(ceiling('', { branch: undefined })).toEqual([]);
  });
});

describe('a new check names the case it fails on', () => {
  const gate = { status: 'A', path: 'tools/src/side-reach-check.ts' };
  const asked = (body: string, change = gate, context = {}) =>
    decide([change], `${body}\n${tree}\nCode review: high #7 - nothing found`, { prNumber: 7, ...context }).warnings;
  const fails = 'Fails on: the side jog of 20.12, no leg pushing off - 0.31 H behind her';
  const passes = 'Passes on: the side jog the owner approved - 0.62 H behind her';

  it('asks for both lines, as a notice', () => {
    expect(asked('')).toHaveLength(1);
    expect(asked('')[0]).toMatch(/"Fails on:.*"Passes on:/);
    expect(asked(`${fails}\n${passes}`)).toEqual([]);
  });
  it('a gate with only a passing example is still asked for the case it fails on', () => {
    expect(asked(passes)).toHaveLength(1);
    expect(asked(passes)[0]).not.toContain('"Passes on:');
    expect(asked(fails)[0]).toContain('"Passes on:');
  });
  it('a line without the measured number is no case', () => {
    expect(asked(`Fails on: a bad jog\n${passes}`)).toHaveLength(1);
    expect(asked(`Fails on: n/a\n${passes}`)).toHaveLength(1);
  });
  it('one reasoned "n/a" answers for a file that judges nothing', () => {
    expect(asked('Fails on: n/a - the list of scenes the gate reads')).toEqual([]);
    expect(asked('Fails on: n/a - 5 scenes, no verdict')).toEqual([]);
  });
  it('is not asked of a changed check, a fork, or another file', () => {
    expect(asked('', { ...gate, status: 'M' })).toEqual([]);
    expect(decide([gate], tree, { exempt: true }).warnings).toEqual([]);
  });
  it('knows a check by its file name', () => {
    for (const path of ['tools/src/clip-gate.ts', 'tools/src/art/tags-check.ts', 'tools/src/cla/check.ts', 'tools/anim/creature/bars.py', 'tools/art/clothing/lookup/bars2.py', 'tools/src/clip-gate-feel.ts']) expect(NEW_GATE_PATHS.test(path), path).toBe(true);
    for (const path of ['tools/test/clip-gate.test.ts', 'tools/anim/creature/test_bars.py', 'tools/src/navigate.ts', 'tools/src/checkout.ts', 'tools/src/gate-data.json', 'game/src/gate.ts', 'docs/gate.md']) expect(NEW_GATE_PATHS.test(path), path).toBe(false);
  });
});

describe('the 3D door line', () => {
  const tree = 'Tree: none: rules and docs only';
  const door = (path: string, body: string) => decide([{ status: 'M', path }], body).warnings.filter((w) => w.includes('3D door'));
  it('a change to the locked door with no line gets a notice', () => {
    expect(door('game/src/play3d/world3d.ts', tree)).toHaveLength(1);
    expect(door('game/public3d/tiles/sand.png', `3D door: <why>\n${tree}`)).toHaveLength(1);
  });
  it('the line quiets it, and other paths never ask', () => {
    expect(door('game/src/play3d/world3d.ts', `3D door: a renamed kernel field, so it compiles\n${tree}`)).toEqual([]);
    expect(door('game/src/scenes/world.ts', tree)).toEqual([]);
  });
});
