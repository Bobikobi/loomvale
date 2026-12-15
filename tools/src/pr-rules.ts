/**
 * What a pull request must say about the tools that fire on it (.github/workflows/pr-triggers.yml). Six lines of
 * the body; the first five are asked when the diff touches the thing they are about (the player eye and privacy lines
 * only as notices, never a failure), the sixth always:
 *   `Quest review:` the one-line verdict of the quest-designer skill, owed when a quest file changes (its reward and
 *                   its timing live in the quest file);
 *   `Story review:` the one-line verdict of the story-keeper skill, owed when a file a player reads as story changes
 *                   (a quest, an NPC's lines, a pocket's waking lines, the stone, a find, a race, a passage's boxes, the story pages);
 *   `Source:`       where a picture added under content/kit/ came from (docs/art/PROP_FROM_REF.md). Nothing else
 *                   checks that: `pnpm check` tests a sprite's size and palette, not where it came from.
 *   `Player eye:`  (a warning, never a failure) the one-line verdict of the player-eye skill (pass, fail or unsure), asked when an interaction clip
 *                   (lift, carry, throw, push: a clip with hand or held-object data) is added or changed, or a new
 *                   object (a prop or an item) is added under content/kit/ (issue #878);
 *   `Privacy review:` (a warning, never a failure) the one-line verdict of the privacy-keeper skill (pass, fail or unsure), asked when
 *                   a file that takes, stores or sends personal data, or the pages that describe it, changes (docs/legal/DATA_INVENTORY.md, issue #995);
 *   `Tree:`         where the work sits in the skill tree, owed by every pull request (AGENTS.md, "Tree first, both
 *                   ways"): the school and the node ids it builds or serves, or the path of the proposal that extends
 *                   the tree, or `none:` and why nothing a player can grow in changes.
 * A seventh, `Kernel: no bump: <why>`, is owed only to a pull request that changes the kernel's State or Action types and leaves KERNEL_VERSION
 * where it was (tools/src/kernel-bump.ts, run beside this by pr-rules-cli.ts, because it reads the two versions of two files).
 * The decision is a pure function of the changed paths and the body; the workflow only feeds it.
 */

export interface Change {
  /** git's name-status letter: A added, M modified, D deleted, R renamed */
  status: string;
  path: string;
}

/** The quest files: core's and an extension's (the single place the path list lives). */
export const QUEST_PATHS = /^content\/(?:core|extensions\/[^/]+)\/quests\/.+\.json$/;

/** The files whose text a player reads as the story, core's and an extension's, and the story pages. */
export const STORY_PATHS =
  /^(?:content\/(?:core|extensions\/[^/]+)\/(?:quests|npcs|pockets|restores|reactions|treasures|races|passages)\/.+\.json|docs\/design\/STORY\.md|docs\/design\/story\/.+\.md)$/;

/** A picture under a kit folder. */
export const KIT_PICTURES = /^content\/kit\/.+\.png$/;

/**
 * An interaction clip: a character sheet whose verb carries hand or held-object data (`clip.hand` in kit.json), core's
 * or an extension's. A new held verb is added to the list here; a test holds it to the core kit's clips.
 */
export const PLAYER_EYE_CLIPS = /^content\/kit\/[^/]+\/chars\/.+_(?:lift|carry|throw|push)_[a-z]+\.png$/;

/** A new object a player sees or holds: a prop or an item (ground and characters are not objects). */
export const PLAYER_EYE_OBJECTS = /^content\/kit\/[^/]+\/(?:props|items)\/.+\.png$/;

/**
 * The files that take, store or send personal data, and the pages that describe them: the file column of docs/legal/DATA_INVENTORY.md.
 * Narrow on purpose: a shared file such as the save, the settings panel or the config is not here, because
 * every UI change touches it; the keeper's own search (`.claude/skills/privacy-keeper`, step 1) finds a new store or third party there by its text.
 */
export const PRIVACY_PATHS = new RegExp(
  '^(?:' +
    [
      'web/src/(?:dev|feedback|s1)/.+',
      'web/src/pages/api/.+',
      'web/src/components/dev-.+',
      'web/src/layouts/(?:Site|Dev)\\.astro',
      'web/src/pages/hub/tree\\.astro',
      'web/src/data/tree\\.ts',
      'web/src/pages/(?:privacy|terms)/.+',
      'game/index\\.html',
      'game/src/net/.+',
      'game/src/(?:remote|feedback-payload)\\.ts',
      'game/src/ui/signup\\.ts',
      'game/src/audio/storage\\.ts',
      'schema/src/s1\\.ts',
      'server/(?:src|migrations)/.+',
      'deploy/.+',
      'vercel\\.json',
      '\\.github/workflows/(?:cla|loop|deploy)\\.yml',
      'content/extensions/[^/]+/profile\\.json',
      'tools/src/hub/(?:feed|github|claims)\\.ts',
      'tools/src/loop/(?:vote|claims)\\.ts',
      'docs/legal/(?:DATA_INVENTORY|LAW_MAP|privacy-accounts-draft)\\.md',
    ].join('|') +
    ')$',
);

/** A verdict of the privacy-keeper skill: pass, fail or unsure, free words after it. */
const PRIVACY_VERDICT = /^(?:pass|fail|unsure)\b/i;

/** A verdict of the player-eye skill: pass, fail or unsure, free words after it. */
const PLAYER_EYE_VERDICT = /^(?:pass|fail|unsure)\b/i;

/** The text of a labelled line of the body, with comments and the template's untouched placeholder read as missing. */
export function labelled(body: string, label: string): string | undefined {
  const text = body.replace(/<!--[\s\S]*?-->/g, '');
  const m = new RegExp(`^[ \\t]*${label}:[ \\t]*(.*)$`, 'im').exec(text);
  const value = m?.[1]?.trim() ?? '';
  if (value === '' || value.startsWith('<')) return undefined;
  return value;
}

const NONE = /^(no|none|n\/a)\b/i;

/** The three forms of the tree line, read from its start; free words may follow. */
const TREE_NODES = /^[a-z][a-z0-9-]*(?:\/[a-z0-9-]+)+(?=[\s,;(]|$)/i;
const TREE_EXTENDS = /^extends the tree:[ \t]*(\S.*)?$/i;
const TREE_NONE = /^none:[ \t]*(.*)$/i;

/** How the tree line reads: a node list, a proposal, a reasoned none, or a problem. */
export type TreeForm = 'nodes' | 'extends' | 'none' | 'missing' | 'unreadable';

export function treeForm(value: string | undefined): TreeForm {
  if (value === undefined) return 'missing';
  const proposal = TREE_EXTENDS.exec(value);
  if (proposal) return proposal[1] !== undefined && !proposal[1].startsWith('<') ? 'extends' : 'unreadable';
  const none = TREE_NONE.exec(value);
  if (none) {
    const why = none[1]?.trim() ?? '';
    return /[a-z]/i.test(why) && !NONE.test(why) && !why.startsWith('<') ? 'none' : 'unreadable';
  }
  return TREE_NODES.test(value) && !NONE.test(value) ? 'nodes' : 'unreadable';
}

export interface Verdict {
  /** the plain messages to fail the run with; empty when the pull request is in order */
  problems: string[];
  /** notices that never fail the run: the player eye line is warn-only until the judge has proved itself (DECISIONS, 2026-11-26) */
  warnings: string[];
  quests: string[];
  stories: string[];
  pictures: string[];
  /** the pictures that owe a player-eye verdict: clips added, changed or renamed, new objects */
  playerEye: string[];
  /** the files that owe a privacy-keeper verdict: a data flow or the page that describes it changed */
  privacy: string[];
  tree: TreeForm;
}

export function decide(changes: readonly Change[], body: string): Verdict {
  const quests = changes.filter((c) => c.status !== 'D' && QUEST_PATHS.test(c.path)).map((c) => c.path);
  const deletedQuests = changes.filter((c) => c.status === 'D' && QUEST_PATHS.test(c.path)).map((c) => c.path);
  const stories = changes.filter((c) => STORY_PATHS.test(c.path)).map((c) => c.path);
  const pictures = changes.filter((c) => c.status.startsWith('A') && KIT_PICTURES.test(c.path)).map((c) => c.path);
  const playerEye = changes
    .filter((c) => !c.status.startsWith('D') && (PLAYER_EYE_CLIPS.test(c.path) || (c.status.startsWith('A') && PLAYER_EYE_OBJECTS.test(c.path))))
    .map((c) => c.path);
  const privacy = changes.filter((c) => PRIVACY_PATHS.test(c.path)).map((c) => c.path);
  const problems: string[] = [];
  const warnings: string[] = [];

  const review = labelled(body, 'Quest review');
  if (quests.length + deletedQuests.length > 0) {
    const list = [...quests, ...deletedQuests];
    if (review === undefined) {
      problems.push(
        `This pull request changes a quest (${list.slice(0, 3).join(', ')}${list.length > 3 ? ', ...' : ''}). Run the quest-designer skill (.claude/skills/quest-designer) on it and put its verdict in one line in the body, as "Quest review: <verdict>".`,
      );
    } else if (NONE.test(review)) {
      problems.push(`The body says "Quest review: ${review}", but this pull request changes ${list.length} quest file${list.length === 1 ? '' : 's'}. Run the quest-designer skill and give its verdict.`);
    }
  }

  const story = labelled(body, 'Story review');
  if (stories.length > 0) {
    if (story === undefined) {
      problems.push(
        `This pull request changes text a player reads as the story (${stories.slice(0, 3).join(', ')}${stories.length > 3 ? ', ...' : ''}). Run the story-keeper skill (.claude/skills/story-keeper) on it, send what needs an answer to the manager, and put its verdict in one line in the body, as "Story review: <verdict>".`,
      );
    } else if (NONE.test(story)) {
      problems.push(`The body says "Story review: ${story}", but this pull request changes ${stories.length} story file${stories.length === 1 ? '' : 's'}. Run the story-keeper skill and give its verdict.`);
    }
  }

  const source = labelled(body, 'Source');
  if (pictures.length > 0) {
    if (source === undefined) {
      problems.push(
        `This pull request adds a picture under content/kit/ (${pictures.slice(0, 3).join(', ')}${pictures.length > 3 ? ', ...' : ''}). Say where it came from in one line in the body, as "Source: <where the picture came from>"; a picture from outside the game follows docs/art/PROP_FROM_REF.md (prop-from-ref skill).`,
      );
    } else if (NONE.test(source)) {
      problems.push(`The body says "Source: ${source}", but this pull request adds ${pictures.length} picture${pictures.length === 1 ? '' : 's'} under content/kit/. Say where they came from.`);
    }
  }

  // Warn-only (the manager's ruling, 26.11.2026): an LLM judge on pixel art is not yet proven, so a missing line is said but never fails the check.
  const playerLine = labelled(body, 'Player eye');
  if (playerEye.length > 0) {
    const list = `${playerEye.slice(0, 3).join(', ')}${playerEye.length > 3 ? ', ...' : ''}`;
    if (playerLine === undefined) {
      warnings.push(
        `This pull request adds or changes an interaction clip or a new object (${list}). Run the player-eye skill (.claude/skills/player-eye) on it and put its verdict in one line in the body, as "Player eye: <pass | fail - ... | unsure - ...>". (A notice for now: it does not fail the check.)`,
      );
    } else if (NONE.test(playerLine) || /^no\b/i.test(playerLine)) {
      warnings.push(`The body says "Player eye: ${playerLine}", but this pull request adds or changes ${playerEye.length} picture${playerEye.length === 1 ? '' : 's'} that owe it (${list}). Run the player-eye skill and give its verdict. (A notice for now: it does not fail the check.)`);
    } else if (!PLAYER_EYE_VERDICT.test(playerLine)) {
      warnings.push(`The body says "Player eye: ${playerLine}", which is not a verdict (pass, fail or unsure) of the player-eye skill. Write "Player eye: pass", "Player eye: fail - <the question and why>" or "Player eye: unsure - <what to ask the owner>". (A notice for now: it does not fail the check.)`);
    }
  }

  // Warn-only, the same shape as the player eye (public #995): the keeper skill is new, and a path list cannot see every new store.
  const privacyLine = labelled(body, 'Privacy review');
  if (privacy.length > 0) {
    const list = `${privacy.slice(0, 3).join(', ')}${privacy.length > 3 ? ', ...' : ''}`;
    const asked = 'Run the privacy-keeper skill (.claude/skills/privacy-keeper) on it';
    if (privacyLine === undefined) {
      warnings.push(
        `This pull request changes a file that takes, stores or sends personal data, or the page that describes it (${list}). ${asked} and put its verdict in one line in the body, as "Privacy review: <pass | fail - ... | unsure - ...>". (A notice for now: it does not fail the check.)`,
      );
    } else if (NONE.test(privacyLine)) {
      warnings.push(`The body says "Privacy review: ${privacyLine}", but this pull request changes ${privacy.length} file${privacy.length === 1 ? '' : 's'} that owe it (${list}). ${asked} and give its verdict. (A notice for now: it does not fail the check.)`);
    } else if (!PRIVACY_VERDICT.test(privacyLine)) {
      warnings.push(`The body says "Privacy review: ${privacyLine}", which is not a verdict (pass, fail or unsure) of the privacy-keeper skill. Write "Privacy review: pass - <the inventory rows checked>", "Privacy review: fail - <what and why>" or "Privacy review: unsure - <what to ask the manager>". (A notice for now: it does not fail the check.)`);
    }
  }

  const treeLine = labelled(body, 'Tree');
  const tree = treeForm(treeLine);
  const forms = '"Tree: <school>/<node ids>" for the nodes it builds or serves, "Tree: extends the tree: <path of the proposal>" for a new branch or node group, or "Tree: none: <why nothing a player can grow in changes>"';
  if (tree === 'missing') {
    problems.push(`Every pull request says where its work sits in the skill tree (AGENTS.md, "Tree first, both ways"). Put one line in the body: ${forms}.`);
  } else if (tree === 'unreadable') {
    problems.push(`The body says "Tree: ${treeLine}", which is none of the three forms. Write ${forms}.`);
  }
  return { problems, warnings, quests, stories, pictures, playerEye, privacy, tree };
}

/** `git diff --name-status` output (tab separated; a rename lists both paths) as changes. */
export function parseNameStatus(text: string): Change[] {
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [status = '', ...paths] = line.split('\t');
      return { status, path: paths[paths.length - 1] ?? '' };
    });
}
