/**
 * What a like or a comment of the developers' area is about (public issue 727, stage 2, PR3): one id for each thing the feed lists,
 * made the same way by the page (to label the controls) and by the server (to refuse an id the feed never listed, so no one
 * can fill the store with made-up keys). A pull request is `pr:<number>`. A gap is `gap:<rule>:<record id>:<8 hex of its line>`:
 * the line is in the id because one record can lack two things, and each is its own row with its own heart.
 */
import { createHash } from 'node:crypto';
import type { HubData, HubGap } from '@game/schema/hub';

export const prItem = (number: number): string => `pr:${number}`;
export const gapItem = (g: Pick<HubGap, 'rule' | 'id' | 'line'>): string => `gap:${g.rule}:${g.id}:${createHash('sha256').update(g.line).digest('hex').slice(0, 8)}`;

/** The shape any item id has (a record id has a slash in it: `core/elder`); the server also checks it against the feed's own list. */
export const ITEM_PATTERN = /^(pr:[1-9]\d{0,8}|gap:[a-z_]{2,40}:[A-Za-z0-9._:/-]{1,120}:[0-9a-f]{8})$/;

/** Every item the feed of this build lists. */
export function itemsOf(hub: Pick<HubData, 'feed' | 'gaps'>): Set<string> {
  const out = new Set<string>();
  for (const i of hub.feed ?? []) out.add(prItem(i.number));
  for (const g of hub.gaps ?? []) out.add(gapItem(g));
  return out;
}
