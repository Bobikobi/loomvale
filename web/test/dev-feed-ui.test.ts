// The developers' feed page, what players wrote (public #727, stage 2, item 3b-2): the markup the page promises and the rules the
// client script keeps by its own text. Run after the site build, which writes web/dist. What the script does in a browser (the order,
// the filter, the waiting list) is measured in real Chrome; the numbers are in the PR body (bars D2, D3).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FEED_CONFUSED, FEED_LIKED } from '@game/schema/feed';
import { isTakeComment } from '../../tools/src/loop/take';
import { dayShort, feedChipWords, prDay, taskView, VOICE_NOTICE } from '../src/data/dev';
import { hub } from '../src/data/site';

const ROOT = join(import.meta.dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const feed = read('web/dist/developers/index.html');
const script = read('web/src/components/dev-feed.client.js');
const layout = read('web/src/layouts/Dev.astro');

describe('the filter', () => {
  const group = feed.match(/<div class="filters"[\s\S]*?<\/div>/)![0];
  it('has exactly three chips, All, Pull requests and Reports, buttons that say which one is pressed', () => {
    const chips = [...group.matchAll(/<button\b([^>]*)>([^<]*)<\/button>/g)].map((m) => [m[2], /aria-pressed="(true|false)"/.exec(m[1]!)![1]]);
    expect(chips).toEqual([['All', 'true'], ['Pull requests', 'false'], ['Reports', 'false']]);
    expect(group).toMatch(/role="group"/);
  });
  it('is hidden until the script has read the voices (a signed-out page shows no chip that leads nowhere)', () => {
    expect(group).toMatch(/\shidden\b/);
  });
});

describe('the player entries on the page', () => {
  const voice = feed.match(/<template id="dev-voice-t">[\s\S]*?<\/template>/)![0];
  const queue = feed.match(/<template id="dev-queue-t">[\s\S]*?<\/template>/)![0];
  it('carry no heart, no comment, no item id and no controls: a player\'s words are not reused elsewhere (R8)', () => {
    for (const t of [voice, queue]) {
      expect(t).not.toMatch(/data-item|data-act|class="social"|<a\b|<form\b/);
      expect(t).not.toMatch(/class="item/);
    }
  });
  it('have no time, no record number and no reporter in their markup', () => {
    for (const t of [voice, queue]) expect(t).not.toMatch(/data-id|data-time|reporter|record/i);
  });
  it('give the team\'s waiting list its two buttons and a way to take words out, and it starts hidden', () => {
    expect(queue).toContain('data-t="approve"');
    expect(queue).toContain('data-t="delete"');
    expect(queue).toMatch(/<textarea[^>]*aria-label=/);
    expect(feed).toMatch(/<section class="sec" aria-labelledby="queue-h" data-t="queue" hidden>/);
    expect(feed).toContain('Waiting list');
  });
  it('say, in the keeper\'s words, that the copies are cleaned, not anonymous, and that a person reads each first', () => {
    expect(feed).toContain(VOICE_NOTICE.replace("'", '&#39;'));
    expect(VOICE_NOTICE).toMatch(/remove what we can recognise/);
    expect(VOICE_NOTICE).toMatch(/a person reads each one before it shows/);
    expect(VOICE_NOTICE).toMatch(/does not make them anonymous/);
    expect(VOICE_NOTICE).not.toMatch(/anonymi[sz]ed/i);
  });
  it('keep the notice out of .fine, which a phone on its side hides', () => {
    expect(feed).toMatch(/<p class="notice" data-t="voice-notice" hidden>/);
  });
});

describe('the pull requests are placed by the day they last changed', () => {
  it('each row carries the UTC day of its updated_at, in the hub\'s own order', () => {
    const rows = [...feed.matchAll(/<li class="item" data-item="pr:(\d+)" data-src="pr" data-day="(\d{4}-\d{2}-\d{2})"/g)].map((m) => [Number(m[1]), m[2]]);
    expect(rows).toEqual((hub.feed ?? []).map((i) => [i.number, prDay(i)]));
    const days = rows.map((r) => r[1]!);
    expect([...days].sort().reverse()).toEqual(days);
  });
  it('write a day as DD.MM.YY by cutting the text', () => {
    expect(dayShort('2026-11-30')).toBe('30.11.26');
    expect(dayShort('2027-01-02')).toBe('02.01.27');
  });
});

describe('the words of the review chips', () => {
  it('cover every id the schema allows, and no two chips share an id', () => {
    const ids = [...Object.values(FEED_LIKED), ...Object.values(FEED_CONFUSED)];
    expect(new Set(ids).size).toBe(ids.length);
    const words = feedChipWords();
    for (const id of ids) expect(words[id]).toBeTruthy();
    expect(Object.keys(words).sort()).toEqual([...ids].sort());
  });
});

describe('the script', () => {
  it('is in the one inline script of the layout, not a script of its own', () => {
    expect(layout).toContain("feedScript");
    expect(feed.match(/<script\b[^>]*>/g)).toEqual(['<script>', '<script defer src="/_vercel/insights/script.js">', '<script>', '<script>']);
  });
  it('sets what players wrote as text only: no markup is ever made from it', () => {
    expect(script).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|createContextualFragment|\bDOMParser\b|\beval\(|new Function/);
    expect(script).toMatch(/\.textContent = e\.text/);
  });
  it('keeps nothing in the browser and asks only this site', () => {
    expect(script).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/);
    const urls = [...script.matchAll(/fetch\(\s*'([^']+)'/g)].map((m) => m[1]);
    expect(urls).toEqual(['/api/dev/voice-mod/', '/api/dev/voices/?queue=1']);
  });
  it('sends the words only when the team changed them', () => {
    expect(script).toMatch(/if \(e\.text && edit\.value !== e\.text\) body\.text = edit\.value/);
  });
  it('shows the waiting list only when the answer says the account is on the team', () => {
    expect(script).toMatch(/d\.team === true && d\.queue/);
  });
  it('writes a day as DD.MM.YY the way data/dev.ts does (the script cannot import it)', () => {
    expect(script).toContain("return day.slice(8, 10) + '.' + day.slice(5, 7) + '.' + day.slice(2, 4);");
    expect(dayShort('2026-11-30')).toBe('30.11.26');
  });
  it('says when the list is cut at the newest 100 and keeps the "none yet" line off the pull request chip', () => {
    expect(feed).toContain('data-t="voice-cap"');
    expect(script).toMatch(/q\('voice-none'\)\.hidden = !none \|\| current === 'pr'/);
  });
  it('never uses time in what it shows: a day, never an hour', () => {
    expect(script).not.toMatch(/toLocale|getHours|Date\.now|new Date/);
  });
});

describe('the task pool rows', () => {
  const base = { number: 12, title: 'Draw the well', url: 'https://github.com/o/r/issues/12' };
  it('a free task says free and no day; a taken one says taken and the day its hold ends', () => {
    expect(taskView({ ...base, state: 'free' })).toMatchObject({ stateLabel: 'Free', chip: 'review', until_day: null });
    expect(taskView({ ...base, state: 'taken', until: '2026-12-28T10:00:00Z' })).toMatchObject({ stateLabel: 'Taken', chip: 'work', until_day: '28.12.26' });
  });
  it('the words the page asks for are the words the loop answers', () => {
    expect(isTakeComment('I take this')).toBe(true);
    expect(read('web/src/pages/developers/index.astro')).toContain('write "I take this" under the issue');
  });
  it('a task the document says is taken is never worded as free, with or without its day', () => {
    expect(taskView({ ...base, state: 'taken' })).toMatchObject({ stateLabel: 'Taken', chip: 'work', until_day: null });
  });
  it('the page file shows no name of a holder and offers no button on a pool row', () => {
    const page = read('web/src/pages/developers/index.astro');
    const section = page.slice(page.indexOf('aria-labelledby="pool-h"'), page.indexOf('aria-labelledby="gaps-h"'));
    expect(section).not.toMatch(/holder|login|<Controls|<button|data-item/);
  });
});
