/**
 * What the bar on the bottom edge reads and what a press of one of its places does (decisions/2027-01-02-the-bar-on-the-bottom-edge.md).
 * No page here: every act is the one the bag gives that thing, asked of the same kernel rule.
 */
import { SNARE_ITEM, breathCap, breathLeft, breathRefillPermille, logsWanted, professionLevel, type Action, type Bundle, type FightPlayer, type PublicState } from '@game/kernel';
import { PILE_ELSEWHERE, fireLogsAvailable, firePlacementTile, pileLogToTake } from '../fire-laying';
import type { GameSession } from '../session-surface';
import { wornAt } from '../text';
import { facedTile } from '../walking';

/** The whole bar, or a phone's narrow row of places with the other parts in the top HUD. */
export type BarForm = 'bar' | 'row';

/** Under this width the whole bar has no room. */
export const BAR_MIN_WIDTH = 900;

export function barForm(width: number, touch: boolean): BarForm {
  return touch || width < BAR_MIN_WIDTH ? 'row' : 'bar';
}

/**
 * The way to the next character level, 0 to 1. A character level is one more level in any profession (`characterLevel`), so the next
 * one comes from the profession nearest its own; 1 and no name once every profession is at its top.
 */
export function nextLevel(b: Bundle, s: PublicState): { share: number; profession?: string } {
  let best: { share: number; profession?: string } | undefined;
  for (const [id, prof] of Object.entries(b.professions)) {
    const level = professionLevel(b, s, id);
    const next = prof.xp_levels[level - 1];
    if (next === undefined) continue;
    const from = level >= 2 ? (prof.xp_levels[level - 2] ?? 0) * 1000 : 0;
    const share = Math.max(0, Math.min(1, ((s.player.xp[id] ?? 0) - from) / (next * 1000 - from)));
    if (!best || share > best.share) best = { share, profession: prof.name };
  }
  return best ?? { share: 1 };
}

export interface BreathView {
  left: number;
  cap: number;
  /** ms before it begins to come back, and ms from then until it is whole; both 0 when it is whole */
  wait: number;
  fill: number;
}

/** The walk's breath (kernel jump.ts). */
export function walkBreath(b: Bundle, s: PublicState, tick: number): BreathView {
  const cap = breathCap(b, s);
  const left = breathLeft(b, s, tick);
  const spent = s.player.breath;
  if (left >= cap || !spent) return { left: cap, cap, wait: 0, fill: 0 };
  return { left, cap, wait: 0, fill: Math.max(0, Math.ceil(((cap - spent.left) * 1000) / b.params.jump.breath_refill_per_s) - (tick - spent.at)) };
}

/** The fight's breath, while a fight is held. */
export function fightBreath(b: Bundle, p: Pick<FightPlayer, 'breath' | 'cooldowns' | 'state'>, tick: number): BreathView {
  const cap = breathCap(b, p.state);
  if (p.breath >= cap) return { left: cap, cap, wait: 0, fill: 0 };
  const { params } = b;
  const ms = params.wild.tick_ms;
  const perTick = Math.max(1, Math.floor((params.combat.breath_refill * breathRefillPermille(b, p.state)) / 1000));
  return { left: p.breath, cap, wait: Math.max(0, (p.cooldowns.hold ?? 0) * ms - tick), fill: Math.ceil((cap - p.breath) / perTick) * ms };
}

/** What a press does: an act of the kernel's, a log put in hand to be laid, or the word why not. `again` waits for a second press of the chosen place, since it spends the thing or puts it away. */
export type PlaceAct = { act: Action; done?: string; again?: true } | { lay: string } | { refuse: string };

/** What the bag does for this thing (panels.ts `itemDetail`), or undefined where it does nothing: the place then only shows it. */
export function placeAct(b: Bundle, s: Pick<GameSession, 'state' | 'pos' | 'facing' | 'check'>, id: string, canLay: boolean): PlaceAct | undefined {
  const item = b.items[id];
  const st = s.state;
  if (!item || (st.player.bag[id] ?? 0) < 1) return undefined;
  if (item.wear) {
    const on = { t: 'wear', item: id } as const;
    // the kernel picks the place; a second ring can still go on while one is worn
    return wornAt(b, st, id) && s.check(on) !== undefined ? undefined : { act: on };
  }
  if (logsWanted(b, undefined, id) > 0) {
    if (st.player.pile && !pileLogToTake(st, s.pos)) return { refuse: PILE_ELSEWHERE };
    const wanted = logsWanted(b, st.player.pile, id) > 0 && fireLogsAvailable(b, st, firePlacementTile(st, facedTile(s)), id) > 0;
    return canLay && wanted ? { lay: id } : undefined;
  }
  if (id === SNARE_ITEM) return { act: { t: 'set_snare', tile: s.pos, at: s.pos }, done: 'Snare set.', again: true };
  if (item.food) return { act: { t: 'eat', item: id }, again: true };
  if (item.fragment) return { act: { t: 'learn', item: id }, again: true };
  if (b.params.liftables[id]?.class === 'hand') return { act: { t: 'drop', item: id, qty: 1, at: s.pos }, again: true };
  return undefined;
}
