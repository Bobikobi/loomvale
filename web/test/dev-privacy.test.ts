// The site's privacy page and terms (public #995; the developers' part is #727, stage 2). Run after the site build, which writes web/dist.
// The page states numbers and names the code decides; here they are read from the code, so a change there fails this test
// until the page says the new thing.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { S1_COUNTER_TTL_S, S1_RATE_TTL_S, S1_REPORT_MAX, S1_REPORT_TTL_S, S1_REPORTS_KEPT } from '../../schema/src/s1';
import { AUTH_RATE, SESSION_COOKIE, SESSION_TTL_S } from '../src/dev/auth';
import { CLAIM_DAYS, CLAIM_KEEP_DAYS } from '../src/dev/claim-data';
import { LIMITS, REPORT_KEEP_S } from '../src/dev/social-data';
import { FEED_HOLD_S, FEED_KEEP_S } from '../src/dev/feed-data';

const ROOT = join(import.meta.dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const page = read('web/dist/privacy/index.html');
const text = page
  .replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/<style[\s\S]*?<\/style>/g, '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&#39;/g, "'")
  .replace(/\s+/g, ' ')
  .replace(/ ([,.;:])/g, '$1');

describe('the privacy page', () => {
  it('is a page of the area with its own title, one h1, and the day/night frame', () => {
    expect(page).toContain('<title>Privacy - Loomvale</title>');
    expect(page.match(/<h1\b/g)).toHaveLength(1);
    expect(page).toContain('id="theme"');
  });
  it('names the cookie and the days the code uses', () => {
    expect(text).toContain(SESSION_COOKIE);
    expect(text).toContain(`${SESSION_TTL_S / 86400} days`);
  });
  it('states the life of the address count the code uses, and that it is only a hash', () => {
    const windows = [AUTH_RATE.windowS, ...Object.values(LIMITS).map((l) => l.windowS)];
    expect(Math.min(...windows)).toBe(600);
    expect(Math.max(...windows)).toBe(86400);
    expect(text).toContain("for as long as the limit's window lasts: 10 minutes to one day");
    expect(text).toContain('hashed) form of the address or account number');
  });
  it('states the 90 days a handled report is kept, as the code keeps it', () => {
    expect(text).toContain(`until ${REPORT_KEEP_S / 86400} days after the team handles it, or until the comment is removed, whichever comes first`);
  });
  it('says what the developers\' feed holds of a player\'s words and for how long, as the code keeps it', () => {
    expect(text).toContain("A cleaned copy of a feedback message, a review or a report of a placed record may also be shown to developers who are signed in to the developers' area");
    expect(text).toContain('a member of the team reads the copy before anyone else sees it');
    expect(text).toContain('That does not make the words anonymous');
    expect(text).toContain('The copy has no link to the public issue or to you. It holds the words, a star rating and the chips you ticked, the map, the open quest, the game\'s version and the day (never the time).');
    expect(text).toContain(`A copy the team approves is deleted ${FEED_KEEP_S / 86400} days after the approval, and one that nobody has handled is deleted after ${FEED_HOLD_S / 86400} days.`);
    expect(text).toContain('A cleaned copy may also be shown to developers, as described under feedback below.');
    expect(text).toContain('If the waiting list is full, no copy is made; the public issue is not affected.');
  });
  it('says what taking a task keeps, who sees it, and that the GitHub note stays, with the days the code uses', () => {
    expect(CLAIM_DAYS).toBe(7);
    expect(text).toContain('A claim lasts seven days from the later of when you took it and the newest change on its pull request');
    expect(text).toContain(`from our database within ${CLAIM_KEEP_DAYS} days after its seven days run out`);
    expect(text).toContain('This site shows a task as taken, never by whom');
    expect(text).toContain('That note is public on GitHub');
    expect(text).toContain('A note already posted on GitHub stays there, because this site cannot change GitHub');
  });
  it('carries the notice items: purpose, whether it is required, recipients, who and how to reach, the age, the right to see, correct and delete', () => {
    for (const phrase of [
      'We use this only to keep you signed in',
      'Signing in is optional',
      'Google or GitHub learns that you signed in here',
      "Loomvale's maintainer, GitHub account Bobikobi, is responsible",
      'To see what we hold about you, to correct it, or to have it deleted',
      'for people 13 or older',
    ]) expect(text, phrase).toContain(phrase);
    const article = page.slice(page.indexOf('<article'), page.indexOf('</article>'));
    expect(article).toContain('href="https://github.com/Bobikobi/loomvale/issues/new?template=privacy.yml"');
    expect(article).toContain('>Who is responsible, and your rights</h2>');
    expect(article).not.toContain('Bobikobi/GAME');
  });
  it('does not say nothing reaches anyone else, now that a note on GitHub names a taker', () => {
    expect(text).not.toContain('nothing is sent to anyone else');
  });
  it('says what is kept, what is public, where, how long, and how to delete', () => {
    for (const heading of ['What we keep about you', 'What other people see', 'Where it is kept', 'How long', 'Delete your account']) expect(page, heading).toContain(`>${heading}</h2>`);
    expect(text).toContain('We do not keep your email address');
    expect(text).toContain('Upstash');
    expect(text).toContain('Vercel');
    expect(text).toContain('"a developer"');
  });
  it('states the numbers of the live flows the code decides (counts, rate key, reports, feedback), and that the feedback is public', () => {
    expect(text).toContain(`The counts are kept for ${S1_COUNTER_TTL_S / 86400} days`);
    expect(text).toContain(`together with the minute, for ${S1_RATE_TTL_S} seconds`);
    expect(text).toContain(`up to ${S1_REPORT_MAX} characters`);
    const counted = S1_REPORT_TTL_S / 86400;
    expect(text).toContain(`Each report stops being counted after ${counted} days and is deleted from our store at the latest ${counted} days after that (the ${S1_REPORTS_KEPT} newest per record are kept).`);
    expect(text).toContain('Reports sent before this change went live have no end date yet.');
    const feedback = read('web/src/feedback/handler.ts');
    expect(text).toContain(`up to ${Number(/const TEXT_MAX = ([\d_]+)/.exec(feedback)![1]!.replace(/_/g, '')).toLocaleString('en-US')} characters`);
    expect(text).toContain(`more than ${['zero', 'one', 'two', 'three', 'four', 'five'][Number(/const RATE_LIMIT = (\d+)/.exec(feedback)![1])]} messages a minute`);
    expect(text).toContain('becomes a public issue');
    expect(text).toContain('The site and the demo set no cookie');
  });
  it('says what the demo keeps in the browser, and keeps no promise the code does not make', () => {
    expect(text).toContain('browser\'s own storage');
    expect(text).toContain('None of it is sent to us or to anyone');
    expect(text).not.toMatch(/we (never|do not) (sell|share) /i);
  });
  it('has terms of use, linked from the foot of the area and of the site, and from the privacy page', () => {
    const terms = read('web/dist/terms/index.html');
    expect(terms).toContain('<title>Terms of use - Loomvale</title>');
    expect(terms.match(/<h1\b/g)).toHaveLength(1);
    expect(read('web/dist/developers/index.html')).toContain('href="/terms/"');
    expect(read('web/dist/index.html')).toContain('href="/privacy/"');
    expect(read('web/dist/index.html')).toContain('href="/terms/"');
    expect(page).toContain('href="/terms/"');
    expect(read('web/dist/sitemap.xml')).toContain('/terms/</loc>');
    expect(terms).toContain('GNU AGPL 3.0');
    expect(terms).toContain('CC BY-SA 4.0');
  });
  it('has the privacy request form the page links to, with the warning that issues are public', () => {
    const form = read('.github/ISSUE_TEMPLATE/privacy.yml');
    expect(form).toContain('name: Privacy request');
    expect(form).toContain('labels: ["privacy"]');
    expect(form).toContain('Please put no personal details here');
    expect(form).toContain('https://loomvale.vercel.app/privacy/');
  });
  it('names a delete control that exists on the Account page', () => {
    expect(text).toContain('"Delete my account"');
    expect(read('web/dist/developers/join/index.html')).toContain('>Delete my account<');
  });
  it('is linked from the foot of the area, listed in the sitemap, and loads nothing from another origin', () => {
    expect(read('web/dist/developers/index.html')).toContain('href="/privacy/"');
    expect(read('web/dist/developers/join/index.html')).toContain('href="/privacy/"');
    expect(read('web/dist/sitemap.xml')).toContain('/privacy/</loc>');
    const loaded = [...page.matchAll(/<(?:script|link|img|source|iframe)\b(?![^>]*rel="canonical")[^>]*\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]!);
    for (const url of loaded) expect(url, url).toMatch(/^\/(?!\/)|^#|^\.\//);
  });
});
