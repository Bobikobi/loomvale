import {
  type Action, type Bundle, type NoFire, type PublicState, type Tile,
  KINDLE_FROM, NO_FIRE, isFireRing, logsWanted, near, noPileAt, ownFireTakesWood, pileReady,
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
const RESERVED_LOG = 'These logs are for the campfire.';

export function firePlacementWord(error: string): string {
  for (const key of Object.keys(refusalWords) as NoFire[]) if (NO_FIRE[key] === error) return refusalWords[key];
  if (error === 'That is too far away.' || error.startsWith(PILE_ELSEWHERE)) return PILE_ELSEWHERE;
  return 'Not now';
}

function nearPile(at: readonly [number, number], pos: readonly [number, number]): boolean {
  return near(pos, { x: at[0], y: at[1], w: 1, h: 1 });
}

/** A placement next to the pile joins it, so both the log and its print go there. */
export function firePlacementTile(state: PublicState, tile: Tile): Tile {
  const at = state.player.pile?.at;
  return at && nearPile(at, tile) ? [at[0], at[1]] : tile;
}

export function fireLogsAvailable(b: Bundle, state: PublicState, tile: Tile, item: string): number {
  return isFireRing(b, tile) ? state.player.bag[item] ?? 0 : spare(b, state, item);
}

export function firePlacementError(b: Bundle, s: Pick<GameSession, 'check' | 'state' | 'pos'>, item: string, tile: Tile): string | undefined {
  const error = s.check(layLog(s, item, tile));
  if (error) return error;
  // An account session can still preview the ground from the public state while its acts go to the server.
  const at = s.state.player.pile?.at;
  if (at && (!nearPile(at, tile) || !nearPile(at, s.pos))) return PILE_ELSEWHERE;
  const on = firePlacementTile(s.state, tile);
  const why = noPileAt(b, s.state, on, s.pos);
  if (why) return NO_FIRE[why];
  if (!s.state.player.bag[item]) return 'You do not have any.';
  if (fireLogsAvailable(b, s.state, on, item) === 0) return RESERVED_LOG;
}

export function firePlacementPreview(b: Bundle, s: Pick<GameSession, 'check' | 'state' | 'pos'>, item: string, tile: Tile): { tile: Tile; label: string; error?: string } {
  const error = firePlacementError(b, s, item, tile);
  const word = error && firePlacementWord(error);
  const label = error === RESERVED_LOG ? 'Save the logs for the campfire' : word === PILE_ELSEWHERE ? word : word ? `Put here · ${word}` : 'Put here';
  return { tile: firePlacementTile(s.state, tile), label, error };
}

export function pileLogToTake(state: PublicState, pos: readonly [number, number]): string | undefined {
  const pile = state.player.pile;
  return pile && nearPile(pile.at, pos) ? pile.logs.at(-1) : undefined;
}

/** With the whole start in the bag, A can lay the first log without opening Gear. Away from the ring the logs an open task asks for are not offered (`spare`), and the black logs of one's own fire are fed, not laid over. */
export function firstFireLog(b: Bundle, state: PublicState, tile: Tile, tick = state.tick): string | undefined {
  const { pile, own } = state.player;
  if (own && own.at[0] === tile[0] && own.at[1] === tile[1] && ownFireTakesWood(b, state, tick)) return undefined;
  const inputs = b.camps[KINDLE_FROM]?.inputs;
  if (pile || !inputs?.every(({ item, qty }) => fireLogsAvailable(b, state, tile, item) >= qty)) return undefined;
  return inputs[0]?.item;
}

export function facedPileOffer(b: Bundle, s: Pick<GameSession, 'state' | 'pos'>, tile: Tile): { label: string; action: FireAction } | undefined {
  const { pile } = s.state.player;
  if (!pile || pile.at[0] !== tile[0] || pile.at[1] !== tile[1]) return undefined;
  if (pileReady(b, pile)) return { label: 'Light the fire', action: { t: 'light', at: s.pos } };
  const log = b.camps[KINDLE_FROM]?.inputs.find(({ item }) => fireLogsAvailable(b, s.state, tile, item) > 0 && logsWanted(b, pile, item) > 0);
  if (log) return { label: 'Put a log', action: layLog(s, log.item, tile) };
}
