/**
 * What the developers' feed keeps of a player's words (docs/legal/STRIP_RULE.md, rule R2; inventory row DV-10, public issue 727).
 *
 * The type is closed: an entry has exactly these keys and no other, so a field that would tie it to the writer
 * (address, account, issue number, tile, hour, exact time) cannot be added without changing this file and the test
 * that pins the key list. The strip itself is `web/src/feedback/strip.ts`; this file holds the shape and the fixed lists.
 */
import { Type, type Static } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';

/** The marker that stands where the strip removed something. Never an empty string. */
export const FEED_MARKER = '[removed]';

/** Stored text length by kind (R4 step 3): a feedback message, a placed-record report, one review line. */
export const FEED_TEXT_MAX = { feedback: 1200, report: 240, review: 200 } as const;
export const FEED_KINDS = ['feedback', 'review', 'report'] as const;

/** The review panel's chips: what the player sees (game/src/ui/panels.ts, LIKED and CONFUSED) and the id stored. */
export const FEED_LIKED = {
  'The story': 'story',
  'The look': 'look',
  'The music': 'music',
  Exploring: 'exploring',
  'Gathering and crafting': 'gathering',
  'The people': 'people',
} as const;
export const FEED_CONFUSED = {
  'What to do next': 'next',
  'The controls': 'controls',
  'The menus': 'menus',
  'Where to go': 'where',
  'How things work': 'how',
} as const;

const ids = (m: Record<string, string>) => Type.Union(Object.values(m).map((v) => Type.Literal(v)));

export const FeedEntry = Type.Object(
  {
    id: Type.String({ pattern: '^[0-9a-f]{32}$', description: 'Opaque, made at random. The only handle of an entry: a removal request names it.' }),
    kind: Type.Union(FEED_KINDS.map((k) => Type.Literal(k))),
    text: Type.String({ maxLength: 1200, description: 'The player\'s words after the strip. Empty only for a review made of a rating and chips.' }),
    rating: Type.Optional(Type.Integer({ minimum: 1, maximum: 5 })),
    liked: Type.Optional(Type.Array(ids(FEED_LIKED), { maxItems: 12, uniqueItems: true })),
    confused: Type.Optional(Type.Array(ids(FEED_CONFUSED), { maxItems: 12, uniqueItems: true })),
    map: Type.Optional(Type.String({ pattern: '^[a-z0-9_/-]+$', maxLength: 80, description: 'Map id.' })),
    quest: Type.Optional(Type.String({ pattern: '^[a-z0-9_/-]+$', maxLength: 80, description: 'Quest id on top of the tracker.' })),
    build: Type.Optional(Type.String({ pattern: '^content [a-z0-9._-]{1,12} kernel [0-9]+\\.[0-9]+\\.[0-9]+$', maxLength: 80, description: 'Content tag and kernel version, as the game writes it: "content abcd1234 kernel 1.0.0".' })),
    day: Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'The day it was sent, UTC. No time of day.' }),
  },
  { additionalProperties: false, description: 'One entry of the developers\' feed. Closed list of keys (STRIP_RULE.md R2); a key is never added to tie it to a writer.' },
);
export type FeedEntry = Static<typeof FeedEntry>;

/** The exact keys an entry may have; a test fails when this and the schema drift apart. */
export const FEED_ENTRY_KEYS = ['id', 'kind', 'text', 'rating', 'liked', 'confused', 'map', 'quest', 'build', 'day'] as const;

export const FEED_SCHEMAS = { 'feed-entry': FeedEntry } as const;

export const feedEntryValid = (v: unknown): v is FeedEntry => Value.Check(FeedEntry, v);

/** The schema and the length of the entry's own kind (the schema alone allows 1,200 for every kind): what a store checks before it writes. */
export const feedEntryOk = (v: unknown): v is FeedEntry => feedEntryValid(v) && v.text.length <= FEED_TEXT_MAX[v.kind];
