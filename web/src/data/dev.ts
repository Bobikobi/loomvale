/**
 * What the developers' home shows, from the hub-data document: the words and numbers a page prints. Kept apart from the
 * page so a test reads them without building it.
 */
import type { HubFeedItem, HubWorld } from '@game/schema/hub';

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

/** The landing, where a signed-out tap on a heart, a comment or "Join the work" leads; it holds the sign-in buttons. */
export const LANDING = '/developers/join/';

export type NavKey = 'feed' | 'world' | 'missing' | 'guides' | 'start' | 'join';
export interface NavItem {
  key: NavKey;
  label: string;
  href: string;
  /** the label under the icon on the phone's bottom bar, where the full label would not fit */
  short: string;
}

/**
 * The area's places, every one a page or a part of a page that exists today (no tab for a page that is not built). The side
 * menu groups them; the phone's bottom bar takes the five that matter most, in the same order.
 */
export const AREA_NAV: readonly NavItem[] = [
  { key: 'feed', label: 'Feed', short: 'Feed', href: '/developers/' },
  { key: 'world', label: 'The wide world', short: 'World', href: '/developers/#goal-h' },
  { key: 'missing', label: 'Still missing', short: 'Missing', href: '/developers/#gaps-h' },
  { key: 'guides', label: 'Guides', short: 'Guides', href: '/docs/' },
  { key: 'join', label: 'Sign in', short: 'Sign in', href: LANDING },
  { key: 'start', label: 'Start building', short: 'Build', href: '/hub/' },
];
export const MENU_GROUPS: readonly { title: string; keys: readonly NavKey[] }[] = [
  { title: 'Explore', keys: ['feed', 'world', 'missing'] },
  { title: 'Help', keys: ['guides', 'start'] },
];
/** The phone's bottom bar: five targets, the same for every page of the area. */
export const TAB_KEYS: readonly NavKey[] = ['feed', 'world', 'missing', 'guides', 'join'];

/** 24 x 24 outline icons, drawn with `currentColor` so both versions colour them. */
export const ICONS: Record<NavKey, string> = {
  feed: 'M4 6h16M4 12h16M4 18h10',
  world: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18ZM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  missing: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18ZM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17v.5',
  guides: 'M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3ZM5 17a3 3 0 0 1 3-3h10',
  start: 'M8 8l-4 4l4 4M16 8l4 4l-4 4M13.5 6l-3 12',
  join: 'M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8ZM4.5 20a7.5 7.5 0 0 1 15 0',
};
