/**
 * The strip rule for the developers' feed (docs/legal/STRIP_RULE.md, R2 to R5; inventory row DV-10, public issue 727).
 *
 * Pure functions, no store: `stripText` removes what a pattern can see, `makeEntry` builds the closed record of R2 from a
 * submission and drops every other field of it. The raw text lives only in these functions' arguments; nothing here writes.
 * A pattern cannot see a name, so the result says what a person should look at (`check`) and the queue (a later PR) keeps
 * every entry unseen until the team approves it (R5). It does not make text anonymous and nothing may claim it does.
 */
import { randomBytes } from 'node:crypto';
import {
  FEED_CONFUSED,
  FEED_LIKED,
  FEED_MARKER,
  FEED_TEXT_MAX,
  feedEntryOk,
  feedEntryValid,
  type FeedEntry,
} from '@game/schema/feed';

/** The first-person cues that send an entry to the team marked `check` (R5). One list, here. */
export const SELF_CUES: readonly [string, RegExp][] = [
  ['my name', /\bmy name\b/i],
  ['I am', /\bi am\b/i],
  ["I'm", /\bi'm\b/i],
  ['years old', /\byears? old\b/i],
  ['age', /\bag(?:e|ed)\b/i],
  ['grade', /\bgrade\b/i],
  ['school', /\bschool\b/i],
  ['my mom', /\bmy (?:mom|mum|mother)\b/i],
  ['my dad', /\bmy (?:dad|father)\b/i],
  ['my teacher', /\bmy teacher\b/i],
  ['I live', /\bi live\b/i],
];

const TLDS =
  'com|net|org|io|co|il|uk|de|fr|ru|info|biz|me|app|dev|gg|tv|xyz|ly|be|us|ca|au|nl|es|it|se|no|fi|pl|ch|at|edu|gov|eu|cc|ai|gl|to|sh|so|ws|fm|im|link|site|online|club|top|cn|jp|kr|in|br|mx|ar|za|nz|ie|pt|gr|cz|hu|ro|ua|tr';

/** Removal steps in the order R4 gives, each with the code the team sees as the reason. */
const STEPS: readonly [string, RegExp][] = [
  // an address, with spaces around the @ allowed
  ['e-mail', /[\p{L}\p{N}._%+-]+\s*@\s*[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu],
  ['link', /\b(?:https?|ftp):\/\/\S+|\bwww\.\S+/giu],
  ['link', new RegExp(`(?<![\\p{L}\\p{N}@.-])(?:[\\p{L}\\p{N}-]+\\.)+(?:${TLDS})(?![\\p{L}\\p{N}-])(?:[/:?#]\\S*)?`, 'giu')],
  ['handle', /(?<![\p{L}\p{N}])@[\p{L}\p{N}_.-]+/gu],
  ['address', /(?<![\p{L}\p{N}:])(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}(?![\p{L}\p{N}:])/giu],
  ['address', /(?<![\p{L}\p{N}:])(?=[0-9a-f:]*[0-9a-f])(?:[0-9a-f]{1,4}:){0,6}[0-9a-f]{0,4}::(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6})?(?![\p{L}\p{N}:])/giu],
  ['address', /(?<!\d)(?:\d{1,3}\.){3}\d{1,3}(?!\d)/gu],
  // a long run first, so a key with digits in it goes whole and is not cut at its digits
  ['token', /[\p{L}\p{N}]{20,}/gu],
  // six digits or more once spaces, dashes, dots and brackets are ignored: phones, ids, card numbers
  ['number', /\+?[([]?\d(?:[\s\-.()[\]]*\d){5,}[)\]]?/gu],
];

/** "name at host dot com": an address written to dodge a pattern. Not removed, sent to the team as `check`. */
const SPELLED = /[\p{L}\p{N}._-]+\s*[([{]?\s*at\s*[)\]}]?\s*[\p{L}\p{N}-]+\s*[([{]?\s*dot\s*[)\]}]?\s*[\p{L}]{2,}/iu;

// everything a reader cannot see but a pattern can trip on: format, private-use and unassigned code points (zero-width, bidi, tag
// characters), plus the default-ignorable ones that are not in those classes (combining grapheme joiner, Hangul fillers, variation selectors)
const HIDDEN = /[\p{Cf}\p{Co}\p{Cn}\p{Default_Ignorable_Code_Point}]/gu;

export interface Stripped {
  text: string;
  /** how many places were replaced by the marker */
  removed: number;
  /** why a person should read this entry before anyone sees it (R5); empty when nothing stood out. Never contains the text. */
  check: string[];
}

/** Code points, so a cut never splits a letter; and a cut inside the marker takes the whole piece of it away. */
function cut(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  return chars.slice(0, max).join('').replace(/\[(?:r(?:e(?:m(?:o(?:v(?:e(?:d)?)?)?)?)?)?)?$/, '').trimEnd();
}

export function stripText(raw: string, max: number): Stripped {
  const check = new Set<string>();
  let text = raw
    .normalize('NFKC')
    .replace(HIDDEN, () => {
      check.add('hidden characters');
      return '';
    })
    .replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .trim();
  let removed = 0;
  for (const [code, pattern] of STEPS) {
    text = text.replace(pattern, (found: string) => {
      removed += 1;
      // an address written with spaces around the @ loses its tail here, not its front: the team must read it
      if (code === 'e-mail' && /\s/.test(found)) check.add('spaced address');
      check.add(`removed ${code}`);
      return FEED_MARKER;
    });
  }
  if (SPELLED.test(text)) check.add('spelled address');
  for (const [name, pattern] of SELF_CUES) if (pattern.test(text)) check.add(`says "${name}"`);
  return { text: cut(text, max), removed, check: [...check] };
}

/** What a submission may carry in; every key not listed here is dropped without being read. */
export interface FeedInput {
  kind: 'feedback' | 'review' | 'report';
  text: string;
  rating?: number;
  liked?: readonly string[];
  confused?: readonly string[];
  map?: string | null;
  quest?: string | null;
  build?: string | null;
}

export interface Made {
  entry: FeedEntry;
  check: string[];
}

const pick = (names: readonly string[] | undefined, table: Record<string, string>): string[] | undefined => {
  if (!names?.length) return undefined;
  const ids = new Set<string>();
  for (const n of names) {
    const id = table[n] ?? (Object.values(table).includes(n) ? n : undefined);
    if (id) ids.add(id);
  }
  return ids.size ? [...ids] : undefined;
};

/**
 * The closed record of R2 from a submission. The caller's address, user agent, account, issue link, tile and valley hour have
 * no place in `FeedInput` and none in the result: the entry is built key by key. A context value that does not fit the schema
 * is left out of the entry rather than stored. Returns null when nothing is left (no words, no rating, no chip).
 */
export function makeEntry(input: FeedInput, now: Date, newId: () => string = () => randomBytes(16).toString('hex')): Made | null {
  const stripped = stripText(typeof input.text === 'string' ? input.text : '', FEED_TEXT_MAX[input.kind]);
  const rating = Number.isInteger(input.rating) && input.rating! >= 1 && input.rating! <= 5 ? input.rating : undefined;
  const liked = input.kind === 'review' ? pick(input.liked, FEED_LIKED) : undefined;
  const confused = input.kind === 'review' ? pick(input.confused, FEED_CONFUSED) : undefined;
  if (stripped.text === '' && rating === undefined && !liked && !confused) return null;
  const day = now.toISOString().slice(0, 10);
  const id = newId();
  // a map, quest or build that does not fit its pattern is context we cannot vouch for: left out, the rest is kept
  // and so is one the strip would change (a long number or key where an id should be)
  const fits = (key: 'map' | 'quest' | 'build', value: string | null | undefined): string | undefined =>
    value && feedEntryValid({ id, kind: input.kind, text: '', day, [key]: value }) && stripText(value, 80).removed === 0 ? value : undefined;
  const map = input.kind === 'report' ? undefined : fits('map', input.map);
  const quest = input.kind === 'report' ? undefined : fits('quest', input.quest);
  const build = input.kind === 'report' ? undefined : fits('build', input.build);
  const entry: FeedEntry = {
    id,
    kind: input.kind,
    text: stripped.text,
    ...(rating === undefined || input.kind === 'report' ? {} : { rating }),
    ...(liked ? { liked } : {}),
    ...(confused ? { confused } : {}),
    ...(map ? { map } : {}),
    ...(quest ? { quest } : {}),
    ...(build ? { build } : {}),
    day,
  };
  return feedEntryOk(entry) ? { entry, check: stripped.check } : null;
}
