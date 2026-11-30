/**
 * The strip rule of the developers' feed (docs/legal/STRIP_RULE.md R2 to R5, tests of R9 that belong to the strip itself;
 * the store, the queue and the expiry are the next pull request's). Inputs and outputs are in the table below.
 */
import { describe, expect, it } from 'vitest';
import { FEED_ENTRY_KEYS, FEED_MARKER, FEED_TEXT_MAX, feedEntryValid } from '@game/schema/feed';
import { makeEntry, SELF_CUES, stripText, type FeedInput } from '../src/feedback/strip';

const M = FEED_MARKER;
const strip = (s: string, max = 1200) => stripText(s, max);

describe('R4: what the strip removes', () => {
  const table: [string, string, string, string][] = [
    ['plain e-mail', 'write to ada.l@example.com now', `write to ${M} now`, 'removed e-mail'],
    ['URL', 'see https://example.org/a?b=1 for it', `see ${M} for it`, 'removed link'],
    ['www link', 'see www.example.org please', `see ${M} please`, 'removed link'],
    ['bare domain', 'I put it on ada-site.io yesterday', `I put it on ${M} yesterday`, 'removed link'],
    ['handle', 'ping @ada_l about it', `ping ${M} about it`, 'removed handle'],
    ['phone with spaces and dashes', 'call 054-123 45 67 tonight', `call ${M} tonight`, 'removed number'],
    ['phone with plus and brackets', 'call +972 (54) 123-4567', `call ${M}`, 'removed number'],
    ['6-digit id', 'my id is 123456 ok', `my id is ${M} ok`, 'removed number'],
    ['5 digits stay', 'it took 12345 steps', 'it took 12345 steps', ''],
    ['24-character token', 'key abcdef0123456789ABCDEFxy end', `key ${M} end`, 'removed token'],
    ['19 characters stay', 'abcdefghijklmnopqrs', 'abcdefghijklmnopqrs', ''],
    ['IPv4', 'from 192.168.1.20 it fails', `from ${M} it fails`, 'removed address'],
    ['IPv6', 'from 2001:db8:85a3::8a2e:370:7334 it fails', `from ${M} it fails`, 'removed address'],
    ['IPv6 full form', 'from 2001:0db8:85a3:0000:0000:8a2e:0370:7334 it fails', `from ${M} it fails`, 'removed address'],
    ['IPv6 loopback', 'try ::1 first', `try ${M} first`, 'removed address'],
    ['zero-width character inside an e-mail', 'mail ada​.l@exam⁠ple.com', `mail ${M}`, 'removed e-mail'],
    ['full-width characters (NFKC)', 'ａｄａ@example.com', M, 'removed e-mail'],
    ['a clock time is not an address', 'at 10:30 the bridge', 'at 10:30 the bridge', ''],
  ];
  it.each(table)('%s', (_name, input, text, reason) => {
    const out = strip(input);
    expect(out.text).toBe(text);
    if (reason) expect(out.check).toContain(reason);
    else expect(out.check.filter((c) => c.startsWith('removed'))).toEqual([]);
  });

  it('invisible code points cannot hide an address: tag characters, variation selectors, fillers, joiners, bidi marks, private use', () => {
    const hide = (...cps: number[]) => String.fromCodePoint(...cps);
    const payloads = [
      hide(0xe0061, 0xe0062), // tag characters
      hide(0xfe0f, 0xe0100), // variation selectors
      hide(0x3164, 0x115f, 0x1160, 0xffa0), // Hangul fillers
      hide(0x034f, 0x200d, 0x2062), // joiners and invisible operators
      hide(0x202e, 0x2066), // bidi
      hide(0xe000, 0x0378), // private use, unassigned
    ];
    for (const hidden of payloads) {
      const out = strip(`mail ada${hidden}@exa${hidden}mple.com or 05${hidden}4123${hidden}4567`);
      expect(out.text, JSON.stringify(hidden)).toBe(`mail ${M} or ${M}`);
      expect(out.check).toContain('hidden characters');
    }
    expect(strip('nothing odd here').check).not.toContain('hidden characters');
  });

  it('an e-mail with spaces around the @ is removed and goes to the team', () => {
    const out = strip('mail ada . l @ example.com please');
    expect(out.text).not.toContain('example.com');
    expect(out.check).toContain('removed e-mail');
    expect(out.check).toContain('spaced address');
  });

  it('an e-mail spelled with "at" and "dot" stays as typed and goes to the team marked', () => {
    const out = strip('mail ada at example dot com please');
    expect(out.text).toBe('mail ada at example dot com please');
    expect(out.check).toContain('spelled address');
    expect(strip('mail ada (at) example [dot] com').check).toContain('spelled address');
  });

  it('the replacement is a fixed marker, never an empty string', () => {
    expect(strip('a@b.co').text).toBe(M);
    expect(strip('x 123456 y').text).toContain(M);
  });

  it('control characters become spaces and runs of spaces become one', () => {
    expect(strip('a\u0000b\n\n\tc   d').text).toBe('a b c d');
  });

  it('cuts to the stored length after the replacements, by letters, and never leaves half a marker', () => {
    expect(strip('x'.repeat(50) + ' a@b.co ' + 'y'.repeat(50), 60).text.length).toBeLessThanOrEqual(60);
    const cutInside = strip(`${'x'.repeat(10)} a@b.co`, 14);
    expect(cutInside.text).toBe('xxxxxxxxxx');
    // a text longer than the limit before the strip, shorter after: the replacement counts first
    const long = `${'a@b.co '.repeat(100)}`;
    expect(strip(long, 1200).text.length).toBeLessThanOrEqual(1200);
    expect([...strip('\u{1F600}'.repeat(30), 10).text]).toHaveLength(10);
  });

  it('a name is not seen by a pattern: nothing is removed, and the self-description cues send it to the team', () => {
    const out = strip("I'm Dana and I am 11, I go to Hillview school, in grade 5");
    expect(out.removed).toBe(0);
    expect(out.text).toContain('Dana');
    for (const cue of ['I am', "I'm", 'school', 'grade']) expect(out.check, cue).toContain(`says "${cue}"`);
  });

  it('every cue of the rule is found, in a curly apostrophe too', () => {
    const lines: Record<string, string> = {
      'my name': 'my name is Dan',
      'I am': 'I am here',
      "I'm": 'I’m here',
      'years old': 'ten years old',
      age: 'at my age',
      grade: 'in fifth grade',
      school: 'after school',
      'my mom': 'my mom said',
      'my dad': 'my dad said',
      'my teacher': 'my teacher said',
      'I live': 'I live near',
    };
    expect(Object.keys(lines).sort()).toEqual(SELF_CUES.map(([n]) => n).sort());
    for (const [name, line] of Object.entries(lines)) expect(strip(line).check, name).toContain(`says "${name}"`);
  });

  it('a plain message has nothing to check', () => {
    expect(strip('The bridge is hard to find at night.').check).toEqual([]);
  });

  it('the reasons never carry the removed text', () => {
    const out = strip('ada@example.com 054-123-4567 @ada https://x.org');
    expect(JSON.stringify(out.check)).not.toMatch(/example|054|ada|x\.org/);
  });
});

describe('R2: the entry is a closed record', () => {
  const NOW = new Date('2026-11-29T13:47:12.345Z');
  let n = 0;
  const id = () => (n++).toString(16).padStart(32, '0');
  const review: FeedInput & Record<string, unknown> = {
    kind: 'review',
    text: 'Lovely, mail me at ada@example.com',
    rating: 4,
    liked: ['The story', 'Exploring'],
    confused: ['The menus'],
    map: 'core/world',
    quest: 'core/first',
    build: 'content abcd1234 kernel 1.0.0',
  };

  it('has exactly the keys of the list when everything is given, and no others', () => {
    const made = makeEntry(review, NOW, id)!;
    expect(Object.keys(made.entry).sort()).toEqual([...FEED_ENTRY_KEYS].sort());
    expect(feedEntryValid(made.entry)).toBe(true);
  });

  it('drops every field the list does not name, even one handed in', () => {
    const extras = { tile: [12, 7], hour: '18:30', ip: '203.0.113.9', userAgent: 'x', account: 'u-1', login: 'ada', issue: 41, at: NOW.toISOString(), reporter: 'ada' };
    const made = makeEntry({ ...review, ...extras } as FeedInput, NOW, id)!;
    expect(Object.keys(made.entry).every((k) => (FEED_ENTRY_KEYS as readonly string[]).includes(k))).toBe(true);
    const blob = JSON.stringify(made);
    for (const needle of ['203.0.113.9', 'u-1', 'reporter', '"ada"', '18:30', '13:47', 'userAgent']) expect(blob, needle).not.toContain(needle);
  });

  it('keeps the day only, in UTC, with no time', () => {
    expect(makeEntry(review, NOW, id)!.entry.day).toBe('2026-11-29');
    expect(JSON.stringify(makeEntry(review, NOW, id))).not.toMatch(/\d{2}:\d{2}/);
  });

  it('strips the text before it is in the entry, and says why', () => {
    const made = makeEntry(review, NOW, id)!;
    expect(made.entry.text).toBe(`Lovely, mail me at ${M}`);
    expect(JSON.stringify(made)).not.toContain('example.com');
    expect(made.check).toContain('removed e-mail');
  });

  it('stores chips as ids from the fixed lists and drops a chip that is not on them', () => {
    const made = makeEntry({ ...review, liked: ['The story', 'my secret chip', 'story'], confused: ['bogus'] }, NOW, id)!;
    expect(made.entry.liked).toEqual(['story']);
    expect(made.entry.confused).toBeUndefined();
  });

  it('chips and a rating belong to a review; a report is words only, with no map, quest or build', () => {
    const report = makeEntry({ kind: 'report', text: 'the sign is on the wrong tile', rating: 5, liked: ['The story'] }, NOW, id)!;
    expect(Object.keys(report.entry).sort()).toEqual(['day', 'id', 'kind', 'text']);
    // even when the caller hands the context in
    const withContext = makeEntry({ kind: 'report', text: 'wrong tile', map: 'core/world', quest: 'core/first', build: 'content abcd1234 kernel 1.0.0' }, NOW, id)!;
    expect(Object.keys(withContext.entry).sort()).toEqual(['day', 'id', 'kind', 'text']);
  });

  it('a context value that does not fit is left out and the rest is kept', () => {
    const made = makeEntry({ ...review, map: 'Core World!', quest: 'x'.repeat(200), build: '<b>' }, NOW, id)!;
    expect(made.entry.map).toBeUndefined();
    expect(made.entry.quest).toBeUndefined();
    expect(made.entry.build).toBeUndefined();
    expect(made.entry.text).toContain('Lovely');
  });

  it('free text cannot ride in the context fields: the build is the game\'s own format, and an id with a long number or a key in it is left out', () => {
    for (const build of ['content abcd1234 kernel 1.0.0 call me on 054 123 4567', 'my name is Dana', 'content abcd1234', 'kernel 1.0.0']) {
      expect(makeEntry({ ...review, build }, NOW, id)!.entry.build, build).toBeUndefined();
    }
    expect(makeEntry({ ...review, build: 'content abcd1234 kernel 0.46.0' }, NOW, id)!.entry.build).toBe('content abcd1234 kernel 0.46.0');
    expect(makeEntry({ ...review, map: 'core/0541234567', quest: 'core/abcdefghijklmnopqrstuvwx' }, NOW, id)!.entry).not.toHaveProperty('map');
    expect(makeEntry({ ...review, map: 'core/0541234567', quest: 'core/abcdefghijklmnopqrstuvwx' }, NOW, id)!.entry).not.toHaveProperty('quest');
    expect(makeEntry({ ...review, map: 'core/the-old-school' }, NOW, id)!.entry.map).toBe('core/the-old-school');
  });

  it('nothing typed, no rating, no chip: no entry', () => {
    expect(makeEntry({ kind: 'feedback', text: '   ' }, NOW, id)).toBeNull();
    expect(makeEntry({ kind: 'feedback', text: '​​' }, NOW, id)).toBeNull();
    expect(makeEntry({ kind: 'review', text: '', rating: 3 }, NOW, id)?.entry.rating).toBe(3);
  });

  it('a rating outside 1 to 5 is dropped', () => {
    expect(makeEntry({ ...review, rating: 9 }, NOW, id)!.entry.rating).toBeUndefined();
    expect(makeEntry({ ...review, rating: 2.5 }, NOW, id)!.entry.rating).toBeUndefined();
  });

  it('the id is random, opaque and not made of the text', () => {
    const a = makeEntry(review, NOW)!.entry.id;
    const b = makeEntry(review, NOW)!.entry.id;
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(a).not.toBe(b);
  });

  it('each kind is cut to its own length', () => {
    const long = 'word '.repeat(400);
    expect(makeEntry({ kind: 'feedback', text: long }, NOW, id)!.entry.text.length).toBeLessThanOrEqual(FEED_TEXT_MAX.feedback);
    expect(makeEntry({ kind: 'report', text: long }, NOW, id)!.entry.text.length).toBeLessThanOrEqual(FEED_TEXT_MAX.report);
    expect(makeEntry({ kind: 'review', text: long }, NOW, id)!.entry.text.length).toBeLessThanOrEqual(FEED_TEXT_MAX.review);
  });
});
