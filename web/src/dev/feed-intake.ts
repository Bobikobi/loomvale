/**
 * The feed's intake at the two sources STRIP_RULE R1 allows (the in-game feedback and review, and the placed-record report). It is
 * OFF unless the host sets DEV_VOICES_INGEST to 1 and the Redis names are present: turning it on is the owner's decision at a
 * release, after the panels and the privacy page say where the words go (R10). Off, no code path here runs and nothing is stored.
 */
import type { FeedSink } from '../feedback/handler';
import type { ReportSink } from '../s1/handler';
import { receive } from './feed-data';
import { upstashDevStore } from './store';

export const INGEST_FLAG = 'DEV_VOICES_INGEST';

const on = (env: Record<string, string | undefined>): boolean => env[INGEST_FLAG] === '1';

export function feedSink(env: Record<string, string | undefined>): FeedSink | undefined {
  if (!on(env)) return undefined;
  const store = upstashDevStore(env);
  if (!store) return undefined;
  return async (input) => {
    await receive(store, { kind: input.kind, text: input.text, ...(input.rating === undefined ? {} : { rating: input.rating }), liked: input.liked, confused: input.confused, map: input.map, quest: input.quest || null, build: input.build }, new Date());
  };
}

export function reportSink(env: Record<string, string | undefined>): ReportSink | undefined {
  if (!on(env)) return undefined;
  const store = upstashDevStore(env);
  if (!store) return undefined;
  return async (text) => {
    await receive(store, { kind: 'report', text }, new Date());
  };
}
