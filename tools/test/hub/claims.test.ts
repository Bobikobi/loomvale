/**
 * A claim's clock and progress (#727, stage 2, PR4): seven days from the later of the taking and the answering pull request's last
 * update, a warning in the last 24 hours, and progress read from the hub data.
 */
import { describe, expect, it } from 'vitest';
import type { HubFeedItem, HubGap } from '@game/schema/hub';
import { CLAIM_DAYS, clockOf, holds, linkOf, progressOf, type Claim } from '../../src/hub/claims';
import { gapItem, prItem } from '../../src/hub/items';

const GAP: HubGap = { rule: 'no_picture', id: 'core/elder', file: 'content/core/npcs/elder.json', url: 'https://github.com/Bobikobi/loomvale/blob/develop/content/core/npcs/elder.json', line: 'only the old 16 px picture' };
const pull = (number: number, pushed_at: string, missing: HubGap[] = [], updated_at: string = pushed_at): HubFeedItem => ({
  number,
  title: `PR ${number}`,
  url: `https://github.com/Bobikobi/loomvale/pull/${number}`,
  author: 'someone',
  maker: 'person',
  state: 'review',
  created_at: '2026-11-01T00:00:00Z',
  updated_at,
  pushed_at,
  missing,
});
const T0 = Date.parse('2026-11-10T12:00:00Z');
const H = 3_600_000;
const claim = (item: string, at = '2026-11-10T12:00:00Z'): Claim => ({ item, uid: 'u1', at, label: 'x', who: 'a developer' });

describe('what the hub data says of a task', () => {
  it('a gap is present while the rules find it, and linked to the open pull request whose files carry it, the newest if two', () => {
    const hub = { gaps: [GAP], feed: [pull(5, '2026-11-11T00:00:00Z', [GAP]), pull(6, '2026-11-12T00:00:00Z', [GAP]), pull(7, '2026-11-13T00:00:00Z')] };
    expect(linkOf(gapItem(GAP), hub)).toEqual({ present: true, pr: 6, activity: '2026-11-12T00:00:00Z' });
    expect(linkOf(gapItem(GAP), { gaps: [GAP], feed: [] })).toEqual({ present: true, pr: null, activity: null });
    expect(linkOf(gapItem(GAP), { gaps: [], feed: [] }).present).toBe(false);
  });
  it('a pull request item is present while it is open', () => {
    const hub = { gaps: [], feed: [pull(9, '2026-11-12T00:00:00Z')] };
    expect(linkOf(prItem(9), hub)).toEqual({ present: true, pr: 9, activity: '2026-11-12T00:00:00Z' });
    expect(linkOf(prItem(10), hub).present).toBe(false);
  });
});

describe('a comment is not work', () => {
  it('a pull request touched by a comment after its last commit does not renew the claim: the commit time counts', () => {
    const hub = { gaps: [GAP], feed: [pull(6, '2026-11-11T00:00:00Z', [GAP], '2026-11-29T00:00:00Z')] };
    expect(linkOf(gapItem(GAP), hub).activity).toBe('2026-11-11T00:00:00Z');
    expect(linkOf(prItem(6), hub).activity).toBe('2026-11-11T00:00:00Z');
  });
  it('a pull request with no commit time (GitHub could not say) has no activity at all', () => {
    const { pushed_at: _gone, ...bare } = pull(6, '2026-11-11T00:00:00Z', [GAP], '2026-11-29T00:00:00Z');
    expect(linkOf(prItem(6), { gaps: [GAP], feed: [bare] }).activity).toBeNull();
  });
});

describe('progress is read, never typed', () => {
  it('taken, a pull request is open, done', () => {
    expect(progressOf(gapItem(GAP), { present: true, pr: null, activity: null })).toBe('taken');
    expect(progressOf(gapItem(GAP), { present: true, pr: 6, activity: 'x' })).toBe('pr');
    expect(progressOf(gapItem(GAP), { present: false, pr: null, activity: null })).toBe('done');
    expect(progressOf(prItem(9), { present: true, pr: 9, activity: 'x' })).toBe('pr');
    expect(progressOf(prItem(9), { present: false, pr: null, activity: null })).toBe('done');
  });
});

describe('the clock', () => {
  it('runs seven days from the taking when nothing happens', () => {
    const c = clockOf(claim('gap:x'), { activity: null }, T0 + 5 * 24 * H);
    expect(c.expiresAt).toBe('2026-11-17T12:00:00.000Z');
    expect(c.state).toBe('active');
    expect(CLAIM_DAYS).toBe(7);
  });
  it('warns in the last 24 hours, and not a minute before', () => {
    expect(clockOf(claim('gap:x'), { activity: null }, T0 + 6 * 24 * H + 1).state).toBe('warning');
    expect(clockOf(claim('gap:x'), { activity: null }, T0 + 6 * 24 * H - 1).state).toBe('active');
  });
  it('expires at seven days to the millisecond', () => {
    expect(clockOf(claim('gap:x'), { activity: null }, T0 + 7 * 24 * H - 1).state).toBe('warning');
    expect(clockOf(claim('gap:x'), { activity: null }, T0 + 7 * 24 * H).state).toBe('expired');
  });
  it('is renewed by activity on the answering pull request, and an old update never shortens it', () => {
    const renewed = clockOf(claim('gap:x'), { activity: '2026-11-15T00:00:00Z' }, T0 + 8 * 24 * H);
    expect(renewed.expiresAt).toBe('2026-11-22T00:00:00.000Z');
    expect(renewed.state).toBe('active');
    const stale = clockOf(claim('gap:x'), { activity: '2026-11-01T00:00:00Z' }, T0);
    expect(stale.expiresAt).toBe('2026-11-17T12:00:00.000Z');
  });
  it('is the same answer for the site and the loop: one function of the claim, the hub data and the time', () => {
    const hub = { gaps: [GAP], feed: [pull(6, '2026-11-15T00:00:00Z', [GAP])] };
    const c = claim(gapItem(GAP));
    const a = clockOf(c, linkOf(c.item, hub), T0 + 10 * 24 * H);
    const b = clockOf(c, linkOf(c.item, hub), T0 + 10 * 24 * H);
    expect(a).toEqual(b);
  });
});

describe('a claim holds its task', () => {
  const hub = { gaps: [GAP], feed: [] };
  it('while it is not expired and the work is not done', () => {
    expect(holds(claim(gapItem(GAP)), hub, T0 + 1 * 24 * H)).toBe(true);
    expect(holds(claim(gapItem(GAP)), hub, T0 + 8 * 24 * H)).toBe(false);
    expect(holds(claim(gapItem(GAP)), { gaps: [], feed: [] }, T0 + 1 * 24 * H)).toBe(false);
  });
});
