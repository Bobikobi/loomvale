/**
 * The feed entry (docs/legal/STRIP_RULE.md R2): a closed list of keys that the schema, the type and the test hold together,
 * and the review chips the game shows, which the entry stores as ids.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FEED_CONFUSED, FEED_ENTRY_KEYS, FEED_LIKED, FEED_TEXT_MAX, FeedEntry, feedEntryOk, feedEntryValid } from '../src/feed';
import { DOCUMENT_SCHEMAS } from '../src/hub';

const here = dirname(fileURLToPath(import.meta.url));
const good = { id: 'a'.repeat(32), kind: 'feedback', text: 'hello', day: '2026-11-29' };

describe('feed-entry', () => {
  it('the keys of the schema are exactly the list of R2', () => {
    expect(Object.keys(FeedEntry.properties).sort()).toEqual([...FEED_ENTRY_KEYS].sort());
    expect(FeedEntry.additionalProperties).toBe(false);
  });

  it('refuses a key that ties an entry to a writer', () => {
    expect(feedEntryValid(good)).toBe(true);
    for (const key of ['ip', 'userAgent', 'account', 'login', 'issue', 'tile', 'hour', 'at', 'reporter', 'check']) {
      expect(feedEntryValid({ ...good, [key]: 'x' }), key).toBe(false);
    }
  });

  it('refuses a time of day, a long text and a chip that is not on the list', () => {
    expect(feedEntryValid({ ...good, day: '2026-11-29T13:47:12Z' })).toBe(false);
    expect(feedEntryValid({ ...good, text: 'x'.repeat(1201) })).toBe(false);
    expect(feedEntryValid({ ...good, kind: 'review', liked: ['nonsense'] })).toBe(false);
    expect(feedEntryValid({ ...good, kind: 'review', liked: ['story'], confused: ['menus'] })).toBe(true);
  });

  it('feedEntryOk holds each kind to its own length, which the schema alone does not', () => {
    expect(feedEntryOk({ ...good, text: 'x'.repeat(FEED_TEXT_MAX.feedback) })).toBe(true);
    expect(feedEntryOk({ ...good, kind: 'report', text: 'x'.repeat(FEED_TEXT_MAX.report + 1) })).toBe(false);
    expect(feedEntryOk({ ...good, kind: 'review', text: 'x'.repeat(FEED_TEXT_MAX.review + 1) })).toBe(false);
    expect(feedEntryOk({ ...good, kind: 'report', text: 'x'.repeat(FEED_TEXT_MAX.report) })).toBe(true);
  });

  it('is emitted with the other schemas and committed', () => {
    expect(Object.keys(DOCUMENT_SCHEMAS)).toContain('feed-entry');
    const emitted = JSON.parse(readFileSync(join(here, '..', 'json', 'feed-entry.schema.json'), 'utf8')) as { $id: string; additionalProperties: boolean };
    expect(emitted.$id).toBe('https://github.com/Bobikobi/GAME/schema/json/feed-entry.schema.json');
    expect(emitted.additionalProperties).toBe(false);
  });

  it('the chip labels are the ones the review panel shows', () => {
    const panels = readFileSync(join(here, '..', '..', 'game', 'src', 'ui', 'panels.ts'), 'utf8');
    const list = (name: string): string[] => {
      const m = panels.match(new RegExp(`const ${name} = \\[([^\\]]*)\\]`));
      return [...(m?.[1] ?? '').matchAll(/'([^']+)'/g)].map((x) => x[1]!);
    };
    expect(Object.keys(FEED_LIKED)).toEqual(list('LIKED'));
    expect(Object.keys(FEED_CONFUSED)).toEqual(list('CONFUSED'));
  });
});
