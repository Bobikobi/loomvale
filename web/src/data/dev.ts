/**
 * What the developers' home shows, from the hub-data document: the words and numbers a page prints. Kept apart from the
 * page so a test reads them without building it.
 */
import type { HubFeedItem, HubTask, HubWorld } from '@game/schema/hub';
import { FEED_CONFUSED, FEED_LIKED } from '@game/schema/feed';

/** The standing tracks of the game read this, never an "agent" mark and never a person's name (DECISIONS.md, 2026-11-15). */
export const TEAM_NAME = 'Development team';

const group = new Intl.NumberFormat('en-US');

export function meterView(world: HubWorld): { drawn: string; whole: string; percent: string; asOf: string } {
  const [y, m, d] = world.as_of.split('-');
  return {
    drawn: group.format(world.drawn),
    whole: group.format(world.whole),
    // never less than a sliver, so a goal that has just begun is still seen; capped at the whole
    percent: Math.min(100, (world.drawn * 100) / world.whole).toFixed(3),
    asOf: `${d}.${m}.${y!.slice(2)}`,
  };
}

export function feedView(item: HubFeedItem): Omit<HubFeedItem, 'maker'> & { maker: string; chip: string; stateLabel: string } {
  return {
    ...item,
    maker: item.maker === 'team' ? TEAM_NAME : item.author,
    chip: item.state === 'draft' ? 'work' : 'review',
    stateLabel: item.state === 'draft' ? 'In work' : 'In review',
  };
}

/**
 * A task of the pool as the page words it. Only the state and the end of the hold show: who holds it is in the note on the issue,
 * and the document does not carry a name (DV-12).
 */
export function taskView(task: HubTask): HubTask & { chip: string; stateLabel: string; until_day: string | null } {
  const taken = task.state === 'taken';
  return {
    ...task,
    chip: taken ? 'work' : 'review',
    stateLabel: taken ? 'Taken' : 'Free',
    until_day: taken && task.until ? dayShort(task.until.slice(0, 10)) : null,
  };
}

/** A UTC day `YYYY-MM-DD` in the site's form DD.MM.YY, cut from the text (a date-only string shifts when it goes through a time zone). */
export const dayShort = (day: string): string => `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(2, 4)}`;

/** The UTC day a pull request last changed (the field the hub sorts the feed on), the key the page interleaves players' entries by. */
export const prDay = (item: Pick<HubFeedItem, 'updated_at'>): string => item.updated_at.slice(0, 10);

/**
 * The words of the review chips by the id an entry stores, written into the page for its script (which has no imports): the table
 * is the schema's own, turned over, so a chip added there is worded here without a second list.
 */
export const feedChipWords = (): Record<string, string> => ({
  ...Object.fromEntries(Object.entries(FEED_LIKED).map(([label, id]) => [id, label])),
  ...Object.fromEntries(Object.entries(FEED_CONFUSED).map(([label, id]) => [id, label])),
});

/** The sentence under the feed's player words: the keeper's claim and no stronger (docs/legal/STRIP_RULE.md, "What the rule does not claim"). */
export const VOICE_NOTICE = "We remove what we can recognise in players' words, and a person reads each one before it shows. That does not make them anonymous.";

/** The landing, where a signed-out tap on a heart, a comment or "Join the work" leads; it holds the sign-in buttons. */
export const LANDING = '/developers/join/';

export type NavKey = 'feed' | 'world' | 'ready' | 'missing' | 'guides' | 'start' | 'join';
export interface NavItem {
  key: NavKey;
  label: string;
  href: string;
  /** the label under the icon on the phone's bottom bar, where the full label would not fit */
  short: string;
}

/** The area's places: each is a page of its own that opens at its top (the owner, 27.12). */
export const AREA_NAV: readonly NavItem[] = [
  { key: 'feed', label: 'Feed', short: 'Feed', href: '/developers/' },
  { key: 'world', label: 'The wide world', short: 'World', href: '/developers/world/' },
  { key: 'ready', label: 'Ready to take', short: 'Ready', href: '/developers/ready/' },
  { key: 'missing', label: 'Still missing', short: 'Missing', href: '/developers/missing/' },
  { key: 'guides', label: 'Guides', short: 'Guides', href: '/docs/' },
  { key: 'join', label: 'Sign in', short: 'Sign in', href: LANDING },
  { key: 'start', label: 'Start building', short: 'Build', href: '/hub/' },
];

/**
 * The side menu's groups and the phone bar's places for what there is today: a list with nothing in it has no entry (its page
 * still answers a direct address). The bar holds one of the two lists, the tasks before the gaps.
 */
export function placesFor(gaps: number, tasks: number, current?: NavKey): { groups: { title: string; keys: NavKey[] }[]; tabs: NavKey[] } {
  const lists: NavKey[] = [...(tasks > 0 ? (['ready'] as const) : []), ...(gaps > 0 ? (['missing'] as const) : [])];
  return {
    groups: [
      { title: 'Explore', keys: ['feed', 'world', ...lists] },
      { title: 'Help', keys: ['guides', 'start'] },
    ],
    // the bar marks where the reader is: the list they are on takes the place, also an empty one opened by its address
    tabs: ['feed', 'world', ...(current === 'ready' || current === 'missing' ? [current] : lists.slice(0, 1)), 'guides', 'start', 'join'],
  };
}

/** The id of a feed item's or a gap's row, which a sign-in comes back to: letters, digits and dashes only, what `safeNext` lets through. */
export const rowId = (item: string): string => `i-${item.replace(/[^A-Za-z0-9]+/g, '-')}`;

/** 24 x 24 outline icons, drawn with `currentColor` so both versions colour them. */
export const ICONS: Record<NavKey, string> = {
  feed: 'M4 6h16M4 12h16M4 18h10',
  world: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18ZM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  ready: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18ZM8 12.5l3 3l5-6',
  missing: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18ZM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17v.5',
  guides: 'M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3ZM5 17a3 3 0 0 1 3-3h10',
  start: 'M8 8l-4 4l4 4M16 8l4 4l-4 4M13.5 6l-3 12',
  join: 'M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8ZM4.5 20a7.5 7.5 0 0 1 15 0',
};
