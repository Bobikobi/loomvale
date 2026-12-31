import {
  type Action, type Bundle, type NoFire, type PublicState, type Tile,
  KINDLE_FROM, NO_FIRE, isFireRing, logsWanted, near, noPileAt, pileReady,
} from '@game/kernel';
import { spare } from './fires';
import type { GameSession } from './session-surface';

type LayLog = Extract<Action, { t: 'lay' }>;
export type FireAction = Extract<Action, { t: 'lay' | 'unlay' | 'light' }>;

export function layLog(s: Pick<GameSession, 'pos'>, item: string, tile: Tile): LayLog {
  return { t: 'lay', item, tile, at: s.pos };
}

const refusalWords: Record<NoFire, string> = {
  town: 'In town',
  solid: 'No ground',
  feet: 'Step off',
  taken: 'Taken',
  slot: 'Not here',
  wolf: 'Wolf ground',
  chase: 'Not now',
};

export const PILE_ELSEWHERE = 'Your logs lie elsewhere';

export function firePlacementWord(error: string): string {
  for (const key of Object.keys(refusalWords) as NoFire[]) if (NO_FIRE[key] === error) return refusalWords[key];
  if (error === 'That is too far away.' || error.startsWith(PILE_ELSEWHERE)) return PILE_ELSEWHERE;
  return 'Not now';
}

function nearPile(at: readonly [number, number], pos: readonly [number, number]): boolean {
  return near(pos, { x: at[0], y: at[1], w: 1, h: 1 });
}

export function firePlacementError(b: Bundle, s: Pick<GameSession, 'check' | 'state' | 'pos'>, item: string, tile: Tile): string | undefined {
  const error = s.check(layLog(s, item, tile));
  if (error) return error;
  // An account session can still preview the ground from the public state while its acts go to the server.
  const pile = s.state.player.pile;
  const at = pile?.at;
  if (at && (!nearPile(at, tile) || !nearPile(at, s.pos))) return PILE_ELSEWHERE;
  const why = noPileAt(b, s.state, at ? [at[0], at[1]] : tile, s.pos);
  return why && NO_FIRE[why];
}

export function pileLogToTake(state: PublicState, pos: readonly [number, number]): string | undefined {
  const pile = state.player.pile;
  return pile && nearPile(pile.at, pos) ? pile.logs.at(-1) : undefined;
}

/** With the whole start in the bag, A can lay the first log without opening Gear. Away from the ring the logs an open task asks for are not offered (`spare`). */
export function firstFireLog(b: Bundle, state: PublicState, tile: Tile): string | undefined {
  const { pile, bag } = state.player;
  const inputs = b.camps[KINDLE_FROM]?.inputs;
  const held = (item: string): number => (isFireRing(b, tile) ? bag[item] ?? 0 : spare(b, state, item));
  if (pile || !inputs?.every(({ item, qty }) => held(item) >= qty)) return undefined;
  return inputs[0]?.item;
}

export function facedPileOffer(b: Bundle, s: Pick<GameSession, 'state' | 'pos'>, tile: Tile): { label: string; action: FireAction } | undefined {
  const { pile, bag } = s.state.player;
  if (!pile || pile.at[0] !== tile[0] || pile.at[1] !== tile[1]) return undefined;
  if (pileReady(b, pile)) return { label: 'Light the fire', action: { t: 'light', at: s.pos } };
  const log = b.camps[KINDLE_FROM]?.inputs.find(({ item }) => (bag[item] ?? 0) > 0 && logsWanted(b, pile, item) > 0);
  if (log) return { label: 'Put a log', action: layLog(s, log.item, tile) };
}
