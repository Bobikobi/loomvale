// The developers' area's privacy page (#727, stage 2). Run after the site build, which writes web/dist.
// The page states numbers and names the code decides; here they are read from the code, so a change there fails this test
// until the page says the new thing.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AUTH_RATE, SESSION_COOKIE, SESSION_TTL_S } from '../src/dev/auth';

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
    expect(page).toContain('<title>Privacy - Loomvale developers</title>');
    expect(page.match(/<h1\b/g)).toHaveLength(1);
    expect(page).toContain('id="theme"');
  });
  it('names the cookie and the days the code uses', () => {
    expect(text).toContain(SESSION_COOKIE);
    expect(text).toContain(`${SESSION_TTL_S / 86400} days`);
  });
  it('states the life of the address count the code uses, and that it is only a hash', () => {
    expect(text).toContain(`hashed) form of the address, for ${AUTH_RATE.windowS / 60} minutes`);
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
  it('says nothing about what is not built: no task confirm step, no claim, and it does not say nothing reaches anyone else', () => {
    expect(text).not.toContain('confirm step');
    expect(text).not.toContain('nothing is sent to anyone else');
  });
  it('says what is kept, what is public, where, how long, and how to delete', () => {
    for (const heading of ['What we keep about you', 'What other people see', 'Where it is kept', 'How long', 'Delete your account']) expect(page, heading).toContain(`>${heading}</h2>`);
    expect(text).toContain('We do not keep your email address');
    expect(text).toContain('Upstash');
    expect(text).toContain('Vercel');
    expect(text).toContain('"a developer"');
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
