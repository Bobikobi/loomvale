/**
 * The two rows on the players' frame times (CT-4) the developer area shows, from `usage.frames` of the hub-data document: late frames by week and by class of graphics chip.
 * Kept apart from the page so it can be tested without a site build.
 */
import type { HubData } from '@game/schema/hub';

export interface FrameRow {
  name: string;
  cells: { label: string; late: string; sessions: string }[];
}

const CHIPS = { mobile: 'phone', integrated: 'built-in', discrete: 'separate card', software: 'no chip', unknown: 'not known' } as const;

/** Undefined when the counters were not read, or the document is from before they were told. */
export function frameRows(hub: Pick<HubData, 'usage'>): { lateMs: number; rows: FrameRow[] } | undefined {
  const frames = hub.usage?.frames;
  if (!frames) return undefined;
  const cell = (label: string, g: { late_pct: number; sessions: number }) => ({ label, late: `${g.late_pct}%`, sessions: `${g.sessions}+ sessions` });
  return {
    lateMs: frames.late_ms,
    rows: [
      { name: 'By week', cells: frames.weeks.map((w) => cell(`week ${Number(w.week.slice(6))}`, w)) },
      { name: 'By graphics chip', cells: frames.classes.map((c) => cell(CHIPS[c.gpu], c)) },
    ],
  };
}
