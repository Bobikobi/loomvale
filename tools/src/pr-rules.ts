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
 *                   (lift, carry, throw, push, fell: a clip with hand or held-object data) is added or changed, or a new
 *                   object (a prop or an item) is added under content/kit/ (issue #878);
 *   `Privacy review:` (a warning, never a failure) the one-line verdict of the privacy-keeper skill (pass, fail or unsure), asked when
 *                   a file that takes, stores or sends personal data, or the pages that describe it, changes (docs/legal/DATA_INVENTORY.md, issue #995);
 *   `Tree:`         where the work sits in the skill tree, owed by every pull request (AGENTS.md, "Tree first, both
 *                   ways"): the school and the node ids it builds or serves, or the path of the proposal that extends
 *                   the tree, or `none:` and why nothing a player can grow in changes.
 * Two more review lines are owed by code changes (track #1385, so that the reviews builders are told to run are not skipped):
 *   `Code review: <low|medium|high|xhigh> #<n> - <outcome>`  the /code-review run on this very pull request (n is its own number), owed
 *                   when a code file under game/src, kernel/src, server/src, web/src or tools/src is added or modified; a warning until
 *                   CODE_REVIEW_ENFORCED_FROM, a failure from then on;
 * A fault of form alone is a notice: a `Tree:` line that places the work, or says why it sits nowhere, outside the three forms, and a
 *                   `Code review:` line with this pull request's number and an outcome but no level or dash. A missing line, a bare
 *                   `none`, a placeholder, another pull request's number and a line with no outcome fail as before.
 *                   A line in the form whose outcome begins by saying the review did not happen ("not run", "skipped", "pending",
 *                   the template's `<outcome>` left in) is a missing line and fails like one.
 *   `Security review: <outcome>`  the /security-review run, owed when the change touches the server, the API routes, the dev pages, the
 *                   feedback code, the workflows or deploy/; a failure from the start. A line that begins by saying the review did
 *                   not happen ("not run yet, later", "pending") is read as the code line's outcome is and fails like a missing line.
 * Two notices, never a failure, ask for what was measured before the thing was built (DECISIONS 2026-12-22):
 *   `Ceiling: <ms> <scene> from <where it was read>`  what a frame saves when the part is removed whole, asked of speed work: code under game/src
 *                   on a `perf/` or `speed/` branch or under a title that says so (SPEED_BRANCH, SPEED_TITLE);
 *   `Fails on: <the bad case> - <its number>` and `Passes on: <an approved case> - <its number>`, asked when a file named like a check
 *                   (NEW_GATE_PATHS) is added under tools/; a check written into an older file is not seen.
 * Exempt from the review lines and these notices: a pull request from a fork (the manager reviews those by hand), a release (handled by the CLI), and the ledger bot's branch.
 * Painted code (PAINTED_PATHS) is also asked for the status `e2e on a GPU` on its head (a notice, never a failure): no other test before a release plays the
 * painted valley, which is the ground every player plays.
 * A seventh, `Kernel: no bump: <why>`, is owed only to a pull request that changes the kernel's State or Action types and leaves KERNEL_VERSION
 * where it was (tools/src/kernel-bump.ts, run beside this by pr-rules-cli.ts, because it reads the two versions of two files).
 * The decision is a pure function of the changed paths and the body; the workflow only feeds it.
 */

export interface Change {
  /** git's name-status letter: A added, M modified, D deleted, R renamed */
  status: string;
  path: string;
  /** a rename's or copy's old path: moving a file out of a sensitive folder is a change to it */
  from?: string;
}

/** The files of the locked 3D door (decisions/2026-12-24-the-3d-door-is-locked.md). */
export const DOOR_3D_PATHS = /^game\/(?:src\/play3d|public3d)\//;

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
export const PLAYER_EYE_CLIPS = /^content\/kit\/[^/]+\/chars\/.+_(?:lift|carry|throw|push|fell)_[a-z]+\.png$/;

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
      'game/src/audio/(?:storage|source)\\.ts',
      'schema/src/s1\\.ts',
      'server/(?:src|migrations)/.+',
      'relay/src/.+',
      'deploy/.+',
      'vercel\\.json',
      '\\.github/workflows/(?:cla|loop|deploy)\\.yml',
      'content/extensions/[^/]+/profile\\.json',
      'tools/src/hub/(?:feed|github|claims)\\.ts',
      'tools/src/loop/(?:vote|claims|take)\\.ts',
      'docs/legal/(?:DATA_INVENTORY|LAW_MAP|privacy-accounts-draft)\\.md',
    ].join('|') +
    ')$',
);

/** The code files that owe a `Code review:` line: source under a package's src/ folder. Tests, docs, content and generated files never do. */
export const CODE_PATHS = /^(?:game|kernel|server|web|tools)\/src\/.+\.(?:ts|tsx|js|mjs|py)$/;

/** The paths that owe a `Security review:` line: the server, the API routes, the dev pages, the feedback code, the workflows and deploy. */
export const SECURITY_PATHS = /^(?:server\/src\/|web\/src\/dev\/|web\/src\/pages\/api\/|web\/src\/feedback\/|\.github\/workflows\/|deploy\/)/;

/**
 * The painted valley: its pictures' lists and the code that draws it. CI plays the browser tests on the pixel ground, so a change here is played by no test
 * until `pnpm e2e:local <pr> --post` plays it on a GPU (CONTRIBUTING.md).
 */
export const PAINTED_PATHS = /^game\/(?:painted\/.+|src\/(?:painted|pool-|water)[^/]*\.(?:ts|json))$/;

/** Speed work, by its branch or its title. Read on 700 pull requests of 27.11 to 22.12.2026: 40 of the 303 that change game/src match. */
export const SPEED_BRANCH = /^(?:perf|speed)\//;
export const SPEED_TITLE = /^(?:speed|perf)\b|\bframe (?:time|cost|rate)\b|\bspeed[- ](?:\d|mend|sweep)|\bfps\b/i;

/** A check, a gate or a set of bars, by its file name (never its test). */
export const NEW_GATE_PATHS = /^tools\/(?!(?:.*\/)?test[_/])(?:.+[/_-])?(?:check|gates?|bars|guard|judge)(?:[-_][a-z0-9_-]+|\d)?\.(?:ts|mjs|js|py)$/;

/** Under this many ms a frame a part waits, unless it opens a structural item (docs/team/PERFORMANCE.md section 4). */
export const CEILING_FLOOR_MS = 0.3;

/** `<ms> <scene> from <where>`; of a range the higher end counts, because a ceiling is the most that can be saved. */
const CEILING_LINE = /^(?:about |up to |~)?(?:\d+(?:\.\d+)?[ \t]*(?:-|\u2013|to)[ \t]*)?(\d+(?:\.\d+)?)[ \t]*ms\b[ \t]+(\S.*?)[ \t]+from[ \t]+(\S.*)$/i;

/** The end of a ceiling line that names the structural item a small part opens. */
const OPENS_ITEM = /,[ \t]*opens[ \t]+\S/i;

/** A case, a dash, then its number: a digit before the dash may be a date or a pull request, so it does not count. */
const MEASURED_CASE = /^\S.*[ \t][-\u2013\u2014][ \t].*\d/;

/** `n/a` with a reason of two words or more. */
const REASONED_NA = /^n\/a\b\W*\w\S*[ \t]+\S/i;

/** From this day (UTC) a missing `Code review:` line fails the check; before it, the line is only asked for as a warning (the manager's order, track #1385). */
export const CODE_REVIEW_ENFORCED_FROM = '2026-12-22';

/** The ledger bot's own branch: its pull requests carry no review lines. */
export const LEDGER_BOT_BRANCH = 'bot/verdict-ledger';

/**
 * The ways of saying that a review did not happen, one list for both readings of a `Code review:` line: "not run",
 * "was never run", "can't run", "not done", "skipped", "pending", "n/a", "to be run", "no review".
 */
const NO_REVIEW_NOT = String.raw`(?:(?:(?:was|is|has|have|had|did|does|could|would|should)(?: not|n['’]t)|can(?: ?not|['’]t)|won['’]t|will not|not|never)(?: yet| been| be| even)* )`;
const NO_REVIEW_SAID = String.raw`(?:${NO_REVIEW_NOT}(?:run|ran|done|reviewed|performed|started|needed|applicable|required|owed)(?: it)?|not yet|n\/a|tbd|todo|pending|skip(?:ped|s)?|failed to run|to be (?:run|done|reviewed)|will (?:be )?run|no (?:code |security )?review)`;
/**
 * What ends such words when they are about the review itself: the end, a stop, a bracket, a closing mark, a spaced dash, or a word that starts a reason
 * ("as" only before a word that points at the change: "not run as root" tells what the code does; "never run on a fork" cannot be
 * told from "not run on a docs change", so it is refused and its writer puts the subject first: "the workflow never runs on a fork").
 * "skip-link" and "todo comment removed" go on as something else.
 */
const NO_REVIEW_END = String.raw`(?=\s*(?:$|[.,;:!?()[\]*_\x60"'’]|[-\u2013\u2014]\s|(?:yet|because|since|as (?:it|this|that|the|there|no|nothing|only|we|i)|on|for|in|at|by|this|that|here|there|until|before|after|locally|now|later|today|tonight|again|due|while|when|per|so|and|but|needed|required|was|is|run|ran|done|happened)\b))`;
const NO_REVIEW_START = new RegExp(String.raw`^[\s("'’\x60*_[]*(?:status\W+)?(?:(?:the |this |a |code |security |full )*(?:\/?(?:code|security)-)?review (?:is |was |has been |still )?|i |we )?${NO_REVIEW_SAID}${NO_REVIEW_END}`, 'i');
const NO_REVIEW_ANYWHERE = new RegExp(String.raw`\b${NO_REVIEW_SAID}\b`, 'i');
/** The template's `<outcome>` left in, and nothing else. "<canvas> leak fixed" is an outcome. */
const PLACEHOLDER_ONLY = /^[\s("'\x60*_[]*<[^>]*>[\s)"'\x60*_\].]*$/;
/** Words of a review that ran: what it found or what was done about it. A line that carries one reports a review, whatever it skipped. */
const REVIEW_RAN = /\b(?:fixed|fixes|mended|mends|findings?|found|nits?|bugs?|issues?|remarks?|answered|resolved|addressed|taken)\b/i;

/**
 * Whether the outcome of a line in the form reports no review: it begins by saying so and names nothing found or done,
 * or it is the template's placeholder. Such a line says nothing was done, so it is a missing line. "skipped (docs
 * only)" and "not run yet, the branch is still moving" report none; "skipped one nit, fixed two", "pending: one owner
 * question; three findings fixed" and "two findings fixed; the browser tests were not run here" are reviews that ran.
 */
function reportsNoReview(outcome: string): boolean {
  const said = NO_REVIEW_START.exec(outcome);
  if (said === null) return PLACEHOLDER_ONLY.test(outcome);
  return !REVIEW_RAN.test(outcome.slice(said[0].length));
}

/** The depth the review ran at, the pull request's own number, then a dash and the outcome. */
const CODE_REVIEW_LINE = /^(low|medium|high|xhigh)[ \t]+#(\d+)[ \t]+[-\u2013\u2014][ \t]*(\S.*)$/i;

/**
 * An answer that says the review was not done: the stock "n/a - code change" of the other lines is not an outcome here.
 * Beside it the line is read by `reportsNoReview`, as the code line is: "not run yet, later" and "pending" report none.
 */
const SECURITY_SKIPPED = /^(?:n\/a|none|skipped?|not (?:needed|applicable))\b/i;

/** How many words with a letter the text holds. */
const wordsIn = (text: string): number => text.split(/\s+/).filter((w) => /[a-z]/i.test(w)).length;

/** Words of a loose `Code review:` line that are not its outcome: a level wherever it sits, and what only names the pull request or the run. */
const REVIEW_FILLER = /\b(?:low|medium|high|xhigh|max|ultra|level|effort|pr|pull|request|code|review(?:ed)?|ran|run|on|at|for|of|the|this|it|is|was|done)\b/gi;

/**
 * A `Code review:` line that is not in the form but carries what the form is for: a pull request's number and an
 * outcome in words of its own, two or more once the level, the number and the words that only name the run are set
 * aside. The level and the dash are form, and a fault of form is a notice. A line with no number, with no outcome,
 * or that says anywhere that the review did not run and names nothing found or done, is a missing line (a loose line
 * has no place where an outcome starts).
 */
function looseOutcome(line: string): boolean {
  if (!/#\d+/.test(line) || (NO_REVIEW_ANYWHERE.test(line) && !REVIEW_RAN.test(line))) return false;
  const outcome = line.replace(/#\d+/g, ' ').replace(/[^a-z0-9/' -]+/gi, ' ').replace(REVIEW_FILLER, ' ').trim();
  return wordsIn(outcome) >= 2 && !/^none\b/i.test(outcome);
}

/** The fewest words of outcome a `Security review:` line must carry. */
const SECURITY_OUTCOME_WORDS = 3;

/** What the pull request is, beyond its files and body: the clock, its own number, and whether the review lines are waived. */
export interface ReviewContext {
  /** this pull request's own number; undefined skips the number check (a run outside CI) */
  prNumber?: number;
  /** the clock, so a test does not depend on today */
  now?: Date;
  /** a fork, or the ledger bot's branch: no review line is asked and none is ever a problem */
  exempt?: boolean;
  /** the head commit's status `e2e on a GPU` (success, failure, pending), 'none' when it has none; undefined when it was not read, and then nothing is said */
  gpuStatus?: string;
  /** the head branch and the title: speed work is known by them, and by neither when both are undefined */
  branch?: string;
  title?: string;
}

/** A pull request from a fork (the manager reviews those by hand) or from the ledger bot's branch owes no review line. */
export function reviewExempt(headRef: string | undefined, headRepository: string | undefined, repository: string | undefined): boolean {
  if (repository && headRepository?.toLowerCase() !== repository.toLowerCase()) return true;
  return headRef === LEDGER_BOT_BRANCH;
}

/** A verdict of the privacy-keeper skill: pass, fail or unsure, free words after it. */
const PRIVACY_VERDICT = /^(?:pass|fail|unsure)\b/i;

/** A verdict of the player-eye skill: pass, fail or unsure, free words after it. */
const PLAYER_EYE_VERDICT = /^(?:pass|fail|unsure)\b/i;

/** A skill that lacked an input it needs says so instead of judging: the line is accepted, and always warned on, because it is no pass. */
const NOT_ASSESSED = /^not assessed\b/i;

/** The reason a NOT ASSESSED line must carry: words after a colon, not the skill's own `<what is missing>`. */
const NOT_ASSESSED_REASON = /^not assessed:[ \t]*(?!<)[^\s<]/i;

function notAssessed(label: string, value: string, skill: string): string {
  if (!NOT_ASSESSED_REASON.test(value)) {
    return `The body says "${label}: ${value}" without what was missing. Write "${label}: NOT ASSESSED: <what is missing>" with the input the ${skill} skill lacked, or run the skill and give its verdict.`;
  }
  return `The body says "${label}: ${value}": the ${skill} skill did not judge this change, and that is not a pass. Give it what is missing, run it again and replace the line before this lands. (A notice: it does not fail the check.)`;
}

/** The text of a labelled line of the body, with comments and the template's untouched placeholder read as missing. */
export function labelled(body: string, label: string): string | undefined {
  const text = body.replace(/<!--[\s\S]*?-->/g, '');
  // the first line with a real value: an untouched template placeholder above a written line does not hide it
  for (const m of text.matchAll(new RegExp(`^[ \\t]*${label}:[ \\t]*(.*)$`, 'gim'))) {
    const value = m[1]?.trim() ?? '';
    if (value !== '' && !value.startsWith('<')) return value;
  }
  return undefined;
}

const NONE = /^(no|none|n\/a)\b/i;

/** The three forms of the tree line, read from its start; free words may follow. */
const TREE_NODES = /^[a-z][a-z0-9-]*(?:\/[a-z0-9-]+)+(?=[\s,;(]|$)/i;
const TREE_EXTENDS = /^extends the tree:[ \t]*(\S.*)?$/i;
const TREE_NONE = /^none:[ \t]*(.*)$/i;
/** A line outside the three forms that places nothing: the stock answer of the other lines, or a note to fill it in later. */
const TREE_SAYS_NOTHING = /^(?:n\/a|not (?:applicable|needed|relevant|sure)|skip)\b|\b(?:todo|tbd|later|to be (?:filled|added|decided|done)|fill (?:in|this))\b/i;

/** How the tree line reads: a node list, a proposal, a reasoned none, or a problem. */
/** `loose` says where the work sits, or why it sits nowhere, in words of its own and in none of the three forms: a fault of form, a notice. `unreadable` says nothing (a bare none, one word, an untouched placeholder). */
export type TreeForm = 'nodes' | 'extends' | 'none' | 'missing' | 'unreadable' | 'loose';

export function treeForm(value: string | undefined): TreeForm {
  if (value === undefined) return 'missing';
  const proposal = TREE_EXTENDS.exec(value);
  if (proposal) return proposal[1] !== undefined && !proposal[1].startsWith('<') ? 'extends' : 'unreadable';
  const none = TREE_NONE.exec(value);
  if (none) {
    const why = none[1]?.trim() ?? '';
    return /[a-z]/i.test(why) && !NONE.test(why) && !why.startsWith('<') ? 'none' : 'unreadable';
  }
  if (TREE_NODES.test(value) && !NONE.test(value)) return 'nodes';
  // outside the forms: a placeholder left in, another line's stock answer or a note to self says nothing, whatever stands beside it
  if (/<[^>]*>/.test(value) || TREE_SAYS_NOTHING.test(value)) return 'unreadable';
  // "none - CI only", "no change a player grows in": a reason in the wrong form; a bare none says nothing
  if (NONE.test(value)) return wordsIn(value.replace(NONE, '')) >= 2 ? 'loose' : 'unreadable';
  return wordsIn(value) >= 2 ? 'loose' : 'unreadable';
}

export interface Verdict {
  /** the plain messages to fail the run with; empty when the pull request is in order */
  problems: string[];
  /** notices that never fail the run: a skill's NOT ASSESSED line, the player eye line, which is warn-only until the judge has proved itself (DECISIONS, 2026-11-26), and a `Tree:` or `Code review:` line that is there in the wrong form */
  warnings: string[];
  quests: string[];
  stories: string[];
  pictures: string[];
  /** the pictures that owe a player-eye verdict: clips added, changed or renamed, new objects */
  playerEye: string[];
  /** the files that owe a privacy-keeper verdict: a data flow or the page that describes it changed */
  privacy: string[];
  /** the code files that owe a `Code review:` line (none when the pull request is exempt) */
  code: string[];
  /** the files that owe a `Security review:` line (none when the pull request is exempt) */
  security: string[];
  /** the painted valley's files that changed: they ask for the status `e2e on a GPU` */
  painted: string[];
  tree: TreeForm;
}

export function decide(changes: readonly Change[], body: string, context: ReviewContext = {}): Verdict {
  const quests = changes.filter((c) => c.status !== 'D' && QUEST_PATHS.test(c.path)).map((c) => c.path);
  const deletedQuests = changes.filter((c) => c.status === 'D' && QUEST_PATHS.test(c.path)).map((c) => c.path);
  const stories = changes.filter((c) => STORY_PATHS.test(c.path)).map((c) => c.path);
  const pictures = changes.filter((c) => c.status.startsWith('A') && KIT_PICTURES.test(c.path)).map((c) => c.path);
  const playerEye = changes
    .filter((c) => !c.status.startsWith('D') && (PLAYER_EYE_CLIPS.test(c.path) || (c.status.startsWith('A') && PLAYER_EYE_OBJECTS.test(c.path))))
    .map((c) => c.path);
  const privacy = changes.filter((c) => PRIVACY_PATHS.test(c.path)).map((c) => c.path);
  const exempt = context.exempt === true;
  const code = exempt ? [] : changes.filter((c) => !c.status.startsWith('D') && CODE_PATHS.test(c.path)).map((c) => c.path);
  const security = exempt
    ? []
    : changes.filter((c) => SECURITY_PATHS.test(c.path) || (c.from !== undefined && SECURITY_PATHS.test(c.from))).map((c) => (SECURITY_PATHS.test(c.path) ? c.path : (c.from ?? c.path)));
  const problems: string[] = [];
  const warnings: string[] = [];

  const review = labelled(body, 'Quest review');
  if (quests.length + deletedQuests.length > 0) {
    const list = [...quests, ...deletedQuests];
    if (review === undefined) {
      problems.push(
        `This pull request changes a quest (${list.slice(0, 3).join(', ')}${list.length > 3 ? ', ...' : ''}). Run the quest-designer skill (.claude/skills/quest-designer) on it, or without that skill hold the quest to docs/design/GAME_RULES.md yourself. Put the verdict in one line in the body, as "Quest review: <verdict>".`,
      );
    } else if (NONE.test(review)) {
      problems.push(`The body says "Quest review: ${review}", but this pull request changes ${list.length} quest file${list.length === 1 ? '' : 's'}. Run the quest-designer skill and give its verdict.`);
    } else if (NOT_ASSESSED.test(review)) {
      (NOT_ASSESSED_REASON.test(review) ? warnings : problems).push(notAssessed('Quest review', review, 'quest-designer'));
    }
  }

  const story = labelled(body, 'Story review');
  if (stories.length > 0) {
    if (story === undefined) {
      problems.push(
        `This pull request changes text a player reads as the story (${stories.slice(0, 3).join(', ')}${stories.length > 3 ? ', ...' : ''}). Run the story-keeper skill (.claude/skills/story-keeper) on it, or without that skill hold your lines to rules S1 to S6 in docs/design/STORY.md yourself. Put the verdict in one line in the body, as "Story review: <verdict>", and ask in the pull request about anything you cannot settle.`,
      );
    } else if (NONE.test(story)) {
      problems.push(`The body says "Story review: ${story}", but this pull request changes ${stories.length} story file${stories.length === 1 ? '' : 's'}. Run the story-keeper skill and give its verdict.`);
    } else if (NOT_ASSESSED.test(story)) {
      (NOT_ASSESSED_REASON.test(story) ? warnings : problems).push(notAssessed('Story review', story, 'story-keeper'));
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
    } else if (NOT_ASSESSED.test(playerLine)) {
      warnings.push(notAssessed('Player eye', playerLine, 'player-eye'));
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

  const codeLine = labelled(body, 'Code review');
  if (code.length > 0) {
    const list = `${code.slice(0, 3).join(', ')}${code.length > 3 ? ', ...' : ''}`;
    const own = context.prNumber === undefined ? '<this pull request\'s number>' : String(context.prNumber);
    const example = `"Code review: high #${own} - two findings fixed, none left"`;
    const read = codeLine === undefined ? undefined : CODE_REVIEW_LINE.exec(codeLine);
    let fault: string | undefined;
    let notice: string | undefined;
    // a loose line may name an issue beside the pull request: it is another change's review only when none of its numbers is this one
    const numbers = codeLine === undefined ? [] : [...codeLine.matchAll(/#(\d+)/g)].map((m) => Number(m[1]));
    if (codeLine === undefined) {
      fault = `This pull request changes code (${list}). Run /code-review on it (name this pull request's number) and put what it found in one line in the body, as "Code review: <low | medium | high | xhigh> #<this pull request's number> - <outcome>", for example ${example}.`;
    } else if ((read === null || read === undefined) && numbers.length > 0 && context.prNumber !== undefined && !numbers.includes(context.prNumber)) {
      fault = `The body says "Code review: ${codeLine}", but that review ran on #${numbers[0]} and this pull request is #${context.prNumber}. Run /code-review on #${context.prNumber} and write ${example}.`;
    } else if ((read === null || read === undefined) && looseOutcome(codeLine)) {
      notice = `The body says "Code review: ${codeLine}", which gives an outcome but is not the form. Write "Code review: <low | medium | high | xhigh> #<this pull request's number> - <outcome>", for example ${example}. (A notice: the line is there, its form is not.)`;
    } else if (read === null || read === undefined) {
      fault = `The body says "Code review: ${codeLine}", which is not the form. Write "Code review: <low | medium | high | xhigh> #<this pull request's number> - <outcome>", for example ${example}, from a /code-review run on this pull request (${list}).`;
    } else if (context.prNumber !== undefined && Number(read[2]) !== context.prNumber) {
      fault = `The body says "Code review: ${codeLine}", but that review ran on #${read[2]} and this pull request is #${context.prNumber}. Run /code-review on #${context.prNumber} and write ${example}.`;
    } else if (reportsNoReview(read[3] ?? '')) {
      fault = `The body says "Code review: ${codeLine}", which reports no review. A line that says nothing was done is a missing line: run /code-review on this pull request and write what it found, for example ${example}.`;
    }
    if (fault !== undefined) {
      const now = context.now ?? new Date();
      if (now.getTime() >= Date.parse(`${CODE_REVIEW_ENFORCED_FROM}T00:00:00Z`)) problems.push(fault);
      else warnings.push(`${fault} (A warning until ${CODE_REVIEW_ENFORCED_FROM}, a failure from that day on.)`);
    }
    if (notice !== undefined) warnings.push(notice);
  }

  const securityLine = labelled(body, 'Security review');
  if (security.length > 0) {
    const list = `${security.slice(0, 3).join(', ')}${security.length > 3 ? ', ...' : ''}`;
    const form = '"Security review: <what /security-review found and what was done about it>", for example "Security review: no findings, the new route checks the session first"';
    if (securityLine === undefined) {
      problems.push(`This pull request touches the server, the API routes, the dev or feedback pages, the workflows or deploy (${list}). Run /security-review on it and put its outcome in one line in the body, as ${form}.`);
    } else if (SECURITY_SKIPPED.test(securityLine) || reportsNoReview(securityLine)) {
      problems.push(`The body says "Security review: ${securityLine}", but this pull request touches ${list}. Run /security-review on it and write ${form}.`);
    } else if (securityLine.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)).length < SECURITY_OUTCOME_WORDS) {
      problems.push(`The body says "Security review: ${securityLine}", which is too short to be an outcome (at least ${SECURITY_OUTCOME_WORDS} words). Run /security-review on this pull request (${list}) and write ${form}.`);
    }
  }

  // Warn-only (the manager's ruling, 22.12.2026): the run needs a GPU, which only one machine has, and a push makes the head a new commit without its status.
  const painted = changes.filter((c) => PAINTED_PATHS.test(c.path)).map((c) => c.path);
  if (painted.length > 0 && context.gpuStatus !== undefined && context.gpuStatus !== 'success') {
    const state = context.gpuStatus === 'none' ? 'has no status "e2e on a GPU"' : `has the status "e2e on a GPU" at ${context.gpuStatus}`;
    warnings.push(
      `This pull request changes the painted valley (${painted.slice(0, 3).join(', ')}${painted.length > 3 ? ', ...' : ''}) and its head ${state}. CI plays the pixel ground, so nothing has played this change yet: run \`pnpm e2e:local ${context.prNumber ?? '<this pull request>'} --post\` on a machine with a GPU before it lands. (A notice as of this check's run, which a status posted later does not re-run. It does not fail the check.)`,
    );
  }

  // Warn-only (the manager's ruling, 22.12.2026): seven speed mends, 2,311 lines, were built and did not land; nobody had asked first what removing the part whole would save.
  const isSpeed = SPEED_BRANCH.test(context.branch ?? '') || SPEED_TITLE.test(context.title ?? '');
  const speed = isSpeed ? code.filter((path) => path.startsWith('game/src/')) : [];
  if (speed.length > 0) {
    const line = labelled(body, 'Ceiling');
    const form = '"Ceiling: <ms> <scene> from <the feel:split variant, the profile or the DECISIONS entry>", for example "Ceiling: 2.4 ms camp-night from nowater", or "Ceiling: n/a - <why this saves nothing itself>"';
    const read = line === undefined ? null : CEILING_LINE.exec(line);
    if (read !== null && Number(read[1]) < CEILING_FLOOR_MS && !OPENS_ITEM.test(read[3] ?? '')) {
      warnings.push(`"Ceiling: ${line}" is ${read[1]} ms, under ${CEILING_FLOOR_MS} ms: such a part waits while a structural item is open (docs/team/PERFORMANCE.md, section 4). If this one opens a structural item, end the line with ", opens <the item>". (A notice: it does not fail the check.)`);
    } else if (read === null && !REASONED_NA.test(line ?? '')) {
      warnings.push(
        `This pull request is speed work (${speed.slice(0, 3).join(', ')}${speed.length > 3 ? ', ...' : ''}) and ${line === undefined ? 'its body has no ceiling' : `"Ceiling: ${line}" is not the form`}: what is saved when the part is removed whole, read before the mend is built. Write ${form}. \`pnpm feel:split\` measures it. (A notice: it does not fail the check.)`,
      );
    }
  }

  // Warn-only, the same ruling: a check that never met the thing it is for passes everything, and nobody sees it.
  const gates = exempt ? [] : changes.filter((c) => c.status.startsWith('A') && NEW_GATE_PATHS.test(c.path)).map((c) => c.path);
  const failsOn = labelled(body, 'Fails on') ?? '';
  if (gates.length > 0 && !REASONED_NA.test(failsOn)) {
    const owed = [
      ...(MEASURED_CASE.test(failsOn) ? [] : ['"Fails on: <the frame, clip or build that was refused> - <its number>"']),
      ...(MEASURED_CASE.test(labelled(body, 'Passes on') ?? '') ? [] : ['"Passes on: <one that was approved> - <its number>"']),
    ];
    if (owed.length > 0) {
      warnings.push(
        `This pull request adds a check (${gates.slice(0, 3).join(', ')}${gates.length > 3 ? ', ...' : ''}). Run it on a real bad case and a real good one, and say in the body ${owed.join(' and ')}, both numbers from the same run. A file that judges nothing says "Fails on: n/a - <why>". (A notice: it does not fail the check.)`,
      );
    }
  }

  // The 3D door is locked: shared code may touch it only to compile and pass, and says why (a notice, never a failure).
  const door = exempt ? [] : changes.filter((c) => DOOR_3D_PATHS.test(c.path) || (c.from !== undefined && DOOR_3D_PATHS.test(c.from))).map((c) => c.path);
  const doorLine = labelled(body, '3D door');
  if (door.length > 0 && doorLine === undefined) {
    warnings.push(`This pull request changes the locked 3D door (${door.slice(0, 3).join(', ')}${door.length > 3 ? ', ...' : ''}). Nothing is built or carried across there until the owner opens it: say why the shared code needs it, as "3D door: <why the shared code needs it>". (A notice: it does not fail the check.)`);
  }

  const treeLine = labelled(body, 'Tree');
  const tree = treeForm(treeLine);
  const forms = '"Tree: <school>/<node ids>" for the nodes it builds or serves, "Tree: extends the tree: <path of the proposal>" for a new branch or node group, or "Tree: none: <why nothing a player can grow in changes>"';
  if (tree === 'missing') {
    problems.push(`Every pull request says where its work sits in the skill tree (AGENTS.md, "Tree first, both ways"). Put one line in the body: ${forms}.`);
  } else if (tree === 'unreadable') {
    problems.push(`The body says "Tree: ${treeLine}", which is none of the three forms. Write ${forms}.`);
  } else if (tree === 'loose') {
    warnings.push(`The body says "Tree: ${treeLine}", which says where the work sits but is none of the three forms. Write ${forms}. (A notice: the line is there, its form is not.)`);
  }
  return { problems, warnings, quests, stories, pictures, playerEye, privacy, code, security, painted, tree };
}

/** `git diff --name-status` output (tab separated; a rename lists both paths) as changes. */
export function parseNameStatus(text: string): Change[] {
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [status = '', ...paths] = line.split('\t');
      return paths.length > 1 ? { status, path: paths[paths.length - 1] ?? '', from: paths[0] } : { status, path: paths[0] ?? '' };
    });
}
