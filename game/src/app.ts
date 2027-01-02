/** The pieces every module reaches for, wired together once in main.ts. */
import type { Bundle, FightPlayer } from '@game/kernel';
import type * as Phaser from 'phaser';
import type { Heard, SoundApi } from './audio';
import type { Controls } from './input';
import type { Perf } from './perf';
import type { Effective } from './settings';
import { RemoteSession, WireRefusal, fetchWire } from './remote';
import type { SignInfo } from './scenes/world';
import type { GameSession } from './session-surface';
import type { UI } from './ui/ui';
import type { PaintedMount } from './painted';
import type { KitAtlas } from './kit-atlas';
import type { DepthGuard } from './depth-guard';
import type { Trim } from './render-trim';
import type { Box } from './signature';

/** What the page UI asks of whichever world is on screen: the Phaser scene of /play/ or the three.js world of /play3d/. */
export interface WorldView {
  /** the room the player is in, while they are in one: `sleeping` while a night in its bed passes behind the dark */
  readonly room?: { readonly sleeping: boolean } | undefined;
  /** the player's body in the fight that is on, for its breath on the bar; absent outside a fight and in a view that holds none */
  readonly fighter?: Readonly<FightPlayer> | undefined;
  /** her torch is on its way to the town's hoop: a window waits for it */
  readonly hangsTorch?: boolean;
  bind(session: GameSession): void;
  /** who will wake, said by the title (a picked race card, the saved game): a world that loads the figure's sheets asks for them now, before the player wakes */
  askFigure?(race: string, look: number): void;
  interact(): void;
  /** Put a log in hand for the placement prompt. */
  startLayingFire?(item: string): void;
  cancelLayingFire?(): boolean;
  turnLog?(): void;
  /** the jump (DECISIONS 2026-11-22); the 3D door is paused (DECISIONS 2026-10-26) and has none until it returns */
  jump?(): void;
  /** act, jump or throw pressed while the player's hands are busy: kept for a moment and played when they are free (kept-press.ts); true when it was kept */
  keepPress?(button: 'a' | 'jump' | 'b'): boolean;
  /** B held: the charged throw begins (DECISIONS 2026-11-22); the 3D door is paused (DECISIONS 2026-10-26) and has none until it returns */
  throwPress?(): void;
  /** B released: the charged throw leaves at the power reached */
  throwRelease?(): void;
  /** Esc while a throw is aimed or waits: it is taken back and the stone stays; true when there was one */
  throwCancel?(): boolean;
  /** the phone's B button dragged by `dx, dy` pixels: aim the charged throw the way the thumb moved */
  throwDrag?(dx: number, dy: number): void;
  signText(slotId: string): SignInfo;
  screenOf(x: number, y: number): { x: number; y: number };
  /** the player's figure in the page's pixels, for what must not stand over it; a view without it is not asked */
  figureOnPage?(): Box | undefined;
  startWork(nodeId: string, onDone?: () => void): void | Promise<void>;
  /** work that opens a place (`restore.work`); a view without it takes one thing a press (`confirmRestore`) */
  startClearing?(restoreId: string): void | Promise<void>;
  dropWork(): void;
  /** Renderer settings for a world with its own frame loop. */
  applyGraphics?(effective: Effective): void;
  /** whether a rectangle of tiles is on the screen now; a view without it is read by distance */
  /** the camera comes down to a place and holds close on it (the returners' stone); a view without it stays where it is */
  stoneStop?(slotId: string): Promise<void>;
  /** the camera lets go of the hold and follows the player again */
  stoneRelease?(): void;
  sees?(r: { x: number; y: number; w: number; h: number }): boolean;
  /** where a predator stands as the player hears it (SOUND.md section 1.4); both doors place it, and a view without it plays the growl whole */
  hazardHeard?(id: string): Heard | undefined;
}

export interface App {
  bundle: Bundle;
  controls: Controls;
  ui: UI;
  sound?: SoundApi;
  /** the settings in force and the device they resolve on (perf.ts), for the Settings window */
  perf?: Perf;
  /** the running Phaser game, for the frame cap */
  game?: Pick<Phaser.Game, 'loop'>;
  world?: WorldView;
  /** who the title says will wake (a picked race card, the saved game), kept for a world that is not built yet: it asks for the figure's sheets when it is (`WorldView.askFigure`) */
  picked?: { race: string; look: number };
  session?: GameSession;
  /** a trial mount of a painted ground, only behind `?debug&painted=` (painted.ts) */
  painted?: PaintedMount;
  /** the kit's sprites in a few sheets, on their way from behind the title (kit-atlas.ts); absent when the build has none or `?loose` */
  kitAtlas?: KitAtlas;
  /** what the renderer's uniform trim did and may do, for the debug door (render-trim.ts) */
  trim?: Trim;
  /** the depth-write guard: what it patched and how many writes it skipped, for the debug door (depth-guard.ts) */
  depthGuard?: DepthGuard;
  /** the frame rule the canvas was sized by and the D stage's state, for the debug door (view.ts frameRule, frame-reduce.ts) */
  frame?: () => unknown;
}

export const app = {} as App;

/**
 * The game that lives on the server, behind the server URL a build names. Joining asks `POST /session`
 * and answers the state the server keeps, or undefined where there is no remote game to join: the
 * browser is not signed in (401), or the account has no game yet (404). A dropped line throws, so the
 * caller says "waiting for the connection" instead of playing on without the server (the owner, Q5).
 * `send` is the fetch a test replaces to answer for the wire.
 */
export async function joinRemote(bundle: Bundle, server: string, send: typeof fetch = fetch): Promise<RemoteSession | undefined> {
  try {
    return await RemoteSession.join(bundle, fetchWire(server, send));
  } catch (error) {
    if (error instanceof WireRefusal && (error.status === 401 || error.status === 404)) return undefined;
    throw error;
  }
}
