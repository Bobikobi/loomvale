import {
  type Action, type Bundle, type LogLie, type NoFire, type PublicState, type Tile,
  KINDLE_FROM, LOG_LIE_APART, LOG_LIE_OUTSIDE, NO_FIRE, logLieError, isFireRing, logsWanted, near, noPileAt, ownFireTakesWood, pileReady,
} from '@game/kernel';
import { campfireLogCut, DRAWN_LOG_TURNS } from './effects';
import { LOG_FOOT, spare } from './fires';
import { T } from './config';
import type { GameSession } from './session-surface';

type LayLog = Extract<Action, { t: 'lay' }>;
export type FireAction = Extract<Action, { t: 'lay' | 'unlay' | 'light' }>;

export function layLog(s: Pick<GameSession, 'pos'>, item: string, tile: Tile, lie?: LogLie): LayLog {
  return { t: 'lay', item, tile, at: s.pos, ...(lie && { lie }) };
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
  if (error === LOG_LIE_OUTSIDE) return 'On the tile';
  if (error === LOG_LIE_APART) return 'Touch the log';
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

/** The pointer and the drawing share the ground's foot row. */
export function firePointerTile(point: readonly [number, number]): Tile {
  return [Math.floor(point[0] / T), Math.floor(point[1] / T - LOG_FOOT)];
}

export function fireLogAim(
  state: PublicState, at: Tile, faced: Tile, body: readonly [number, number],
  direction: readonly [number, number], turns: number, pointer?: readonly [number, number],
): { tile: Tile; lie: LogLie } {
  const pointerTile = pointer && firePointerTile(pointer);
  const mouse = pointerTile && nearPile(pointerTile, at);
  let x = mouse ? pointer![0] / T : body[0] / T + direction[0] * 0.8;
  let y = mouse ? pointer![1] / T - LOG_FOOT : body[1] / T + direction[1] * 0.8;
  let tile: Tile = [Math.floor(x), Math.floor(y)];
  if (!mouse && tile[0] === at[0] && tile[1] === at[1]) {
    tile = faced;
    x = Math.max(tile[0], Math.min(tile[0] + 15 / 16, x));
    y = Math.max(tile[1], Math.min(tile[1] + 15 / 16, y));
  }
  const on = firePlacementTile(state, tile);
  const offset = (point: number, tile: number, on: number) => Math.min(7, Math.round((point - tile) * 16 - 8)) + (tile - on) * 16;
  const across = (Math.round(Math.atan2(direction[1], direction[0]) * 8 / Math.PI) + 12) % 8;
  const cut = campfireLogCut(across).index;
  const first = DRAWN_LOG_TURNS.findIndex((turn) => campfireLogCut(turn).index === cut);
  const turn = DRAWN_LOG_TURNS[(first + turns) % DRAWN_LOG_TURNS.length]!;
  // Round inward at the positive edge of the tile.
  const lie = { x: offset(x, tile[0], on[0]), y: offset(y, tile[1], on[1]), turn };
  return { tile, lie };
}

export function fireLogsAvailable(b: Bundle, state: PublicState, tile: Tile, item: string): number {
  return isFireRing(b, tile) ? state.player.bag[item] ?? 0 : spare(b, state, item);
}

export function firePlacementError(b: Bundle, s: Pick<GameSession, 'check' | 'state' | 'pos'>, item: string, tile: Tile, lie?: LogLie): string | undefined {
  const error = s.check(layLog(s, item, tile, lie));
  if (error) return error;
  // An account session can still preview the ground from the public state while its acts go to the server.
  const at = s.state.player.pile?.at;
  if (at && (!nearPile(at, tile) || !nearPile(at, s.pos))) return PILE_ELSEWHERE;
  const on = firePlacementTile(s.state, tile);
  const why = noPileAt(b, s.state, on, s.pos);
  if (why) return NO_FIRE[why];
  const shape = logLieError(at ? s.state.player.pile : undefined, lie, isFireRing(b, on));
  if (shape) return shape;
  if (!s.state.player.bag[item]) return 'You do not have any.';
  if (fireLogsAvailable(b, s.state, on, item) === 0) return RESERVED_LOG;
}

export function firePlacementPreview(b: Bundle, s: Pick<GameSession, 'check' | 'state' | 'pos'>, item: string, tile: Tile, lie?: LogLie): { tile: Tile; label: string; error?: string } {
  const error = firePlacementError(b, s, item, tile, lie);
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
