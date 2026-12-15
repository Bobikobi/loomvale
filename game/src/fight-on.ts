/**
 * The valley fight (public #1375, GAME_RULES G35, the owner 15.12: the valley has one fight from the next release, the axe against the
 * wolf at night). The game's own switch is `combat.enabled` in `content/core/params.json`; with it at 0 `fightTick` is never called and
 * nothing here runs.
 *
 * The fight is a client-local overlay on the hazard wolves (`core/ruins-wolf` and its kin, awake at night): the kernel's `fightTick` runs
 * on a world this class holds, over a private copy of the player's state. The session's own state is read, never written, and nothing the
 * fight changes (her health, a drop, `player.fight`) is saved or sent: the server never sees it. The wolf is mirrored by tile from the
 * hazard's own round, so the hazard keeps steering it. The hazard's own bite stays on exactly as today, so her health, falls and saves are
 * unchanged (DECISIONS 2026-12-15): the fight adds only her strikes at the wolf (its health, the bar, the flash, the hit-stop, the words).
 * The wolf's own fight attacks fall on the private copy, which is topped up each pulse, and are never applied or shown, so no bite lands twice.
 * No Phaser: the scene feeds a frame and draws the events it gets back.
 */
import {
  type Bundle, type FightInput, type FightWorld, type FightWorldEvent, type PublicState, type Tile,
  fightCreature, fightPlayer, fightTick, hazardsOf, hpCap, predatorAt, windowOpen,
} from '@game/kernel';

/** The account id the one local player fights under. */
export const FIGHT_PLAYER = 'account/local';

/** The most pulses one frame catches up, so a long stall does not replay a whole fight. */
const CATCH_UP = 8;

/** What the screen gets of a fight: her strikes at the wolf, the wolf's fall and the engagement. The wolf's attacks on the private copy are dropped. */
function shown(e: FightWorldEvent): boolean {
  if (e.e === 'hit' || e.e === 'fight_miss') return e.striker.side === 'player';
  return e.e === 'foe_fall' || e.e === 'engage' || e.e === 'disengage';
}

export class FightOn {
  private world: FightWorld | undefined;
  /** the state and clock of the last frame: a strike pressed beside a wolf that has not seen her starts the fight from these */
  private last: { pub: PublicState; ms: number } | undefined;
  private pulse = -1;
  private pending: FightInput[] = [];
  /** wolves that fell in this session: their hazards are shut on this copy, so none hunts from where it fell */
  readonly fallen = new Set<string>();
  private readonly shut = new Map<string, ('night')[]>();

  constructor(private readonly b: Bundle) {
  }

  /** Whether the kernel's fight is on for this bundle. */
  get on(): boolean {
    return this.b.params.combat.enabled === 1;
  }

  /** Whether a fight world is held now (a wolf awake within its reach of her). */
  /** The foe the local player fights now, for the bar's refresh. */
  get foe(): string | undefined {
    return this.world?.players[FIGHT_PLAYER]?.state.player.fight?.foe;
  }

  get fighting(): boolean {
    return this.world !== undefined;
  }

  /** The kernel's fight world, read only: the tests read the wolf's health and the local player's from it. */
  get held(): Readonly<FightWorld> | undefined {
    return this.world;
  }

  /** The A button: a strike toward `facing`, taken on the next pulse. False when the switch is off or no wolf is in the fight. */
  strike(facing: Tile): boolean {
    if (!this.on) return false;
    // a wolf that has not seen her is no fight: the button works as ever, unless she stands at its flank and swings at it
    if (!this.world && this.last) {
      const { pub, ms } = this.last;
      const wolf = this.nearest(pub.player.at, ms);
      const at = pub.player.at;
      const next: Tile = [at[0] + facing[0], at[1] + facing[1]];
      if (!wolf || wolf.at[0] !== next[0] || wolf.at[1] !== next[1]) return false;
      this.begin(pub, wolf.id, wolf.at, ms);
    }
    if (!this.world) return false;
    this.pending.push({ player: FIGHT_PLAYER, v: 'attack', dir: facing, tick: this.pulse + 1 });
    return true;
  }

  /**
   * One frame. `pub` is the session's state (read only), `ms` the game clock. Returns the fight's events for the screen's own layers
   * (the same ones a told fight reaches: the clip, the blow's sound and flash, the words, the bar). Empty and untouched when off.
   */
  frame(pub: PublicState, ms: number): FightWorldEvent[] {
    if (!this.on) return [];
    const b = this.b;
    const at = pub.player.at;
    this.last = { pub, ms };
    const wolf = this.nearest(at, ms);
    if (!this.world) {
      // the fight starts when the wolf has seen her (the kernel's hunt names it): sneaking past an unseeing wolf stays the stealth it was
      const seen = wolf !== undefined && pub.player.chase?.hazard === wolf.id;
      if (!wolf || !seen || Math.max(Math.abs(wolf.at[0] - at[0]), Math.abs(wolf.at[1] - at[1])) > b.params.combat.engage_tiles) return [];
      this.begin(pub, wolf.id, wolf.at, ms);
    }
    const w = this.world!;
    const pulse = Math.floor(ms / b.params.wild.tick_ms);
    const out: FightWorldEvent[] = [];
    const from = Math.max(this.pulse + 1, pulse - CATCH_UP + 1);
    for (let t = from; t <= pulse; t++) {
      this.mirror(w, pub, ms);
      const inputs = this.pending.filter((i) => i.tick <= t);
      this.pending = this.pending.filter((i) => i.tick > t);
      const r = fightTick(b, w, inputs, t);
      this.world = r.world;
      // her private copy never goes down: the wolf's bite is the hazard's, not the fight's
      const me = r.world.players[FIGHT_PLAYER];
      if (me) me.state.player.hp = hpCap(b, me.state);
      for (const e of r.events) {
        if (e.e === 'foe_fall') this.fell(e.foe);
        if (shown(e)) out.push(e);
      }
      this.pulse = t;
    }
    this.settle(pub, ms);
    return out;
  }

  /** A hazard wolf in the fight's reach, nearest first, awake now (its window open). */
  private nearest(at: Tile, ms: number): { id: string; at: Tile } | undefined {
    let best: { id: string; at: Tile; d: number } | undefined;
    for (const h of hazardsOf(this.b)) {
      if (h.kind !== 'predator' || this.fallen.has(h.id) || !windowOpen(this.b, h, ms)) continue;
      const to = predatorAt(this.b, h, ms);
      const d = Math.max(Math.abs(to[0] - at[0]), Math.abs(to[1] - at[1]));
      if (!best || d < best.d) best = { id: h.id, at: to, d };
    }
    return best;
  }

  private begin(pub: PublicState, id: string, at: Tile, ms: number): void {
    const b = this.b;
    // a private copy of the state: the fight writes here, never to the session. The seed is never read by the fight tick.
    const state = structuredClone({ ...pub, seed: undefined as never });
    const p = fightPlayer(b, state);
    const f = fightCreature(b, id, 'core/wolf', at, b.map.creatures!.kinds['core/wolf']!.fight!.patterns[0]!);
    this.world = { players: { [FIGHT_PLAYER]: p }, creatures: { [id]: f } };
    this.pulse = Math.floor(ms / b.params.wild.tick_ms) - 1;
    this.pending = [];
    // her health in the fight starts where it is now
    p.state.player.hp = pub.player.hp;
  }

  /** The player and the wolf are where the game has them: the fight follows the figure and the hazard's round, it does not walk them. */
  private mirror(w: FightWorld, pub: PublicState, ms: number): void {
    const p = w.players[FIGHT_PLAYER]!;
    p.state.player.at = [pub.player.at[0], pub.player.at[1]];
    for (const [id, f] of Object.entries(w.creatures)) {
      const h = hazardsOf(this.b).find((x) => x.id === id);
      if (!h) continue;
      const at = predatorAt(this.b, h, ms);
      f.at = [at[0], at[1]];
      f.home = [at[0], at[1]];
    }
  }

  private fell(id: string): void {
    this.fallen.add(id);
    // shut the hazard on this copy: the cached hazard shares this array, so no hunt starts from a wolf that fell
    const prop = this.b.map.props.find((p) => p.id === id);
    if (prop?.hazard && !this.shut.has(id)) {
      this.shut.set(id, [...prop.hazard.window] as 'night'[]);
      prop.hazard.window.length = 0;
    }
  }

  /** A new session or a reload of the world: the bundle goes back to what the content says (no wolf stays fallen, the hazard's bite is whole). */
  dispose(): void {
    for (const [id, window] of this.shut) {
      const prop = this.b.map.props.find((p) => p.id === id);
      if (prop?.hazard) prop.hazard.window.push(...window);
    }
    this.shut.clear();
    this.fallen.clear();
    this.world = undefined;
    this.pending = [];
  }

  /** Gives the world up when no wolf is left in reach or the wolf has fallen. */
  private settle(pub: PublicState, ms: number): void {
    const b = this.b;
    const w = this.world;
    if (!w) return;
    const p = w.players[FIGHT_PLAYER]!;
    const over = !p.state.player.fight && Object.values(w.creatures).every((f) => f.engaged.length === 0 || f.health === 0);
    const wolf = this.nearest(pub.player.at, ms);
    const far = !wolf || Math.max(Math.abs(wolf.at[0] - pub.player.at[0]), Math.abs(wolf.at[1] - pub.player.at[1])) > b.params.combat.leash_tiles;
    if (far || (over && Object.values(w.creatures).every((f) => f.health === 0))) {
      this.world = undefined;
      this.pending = [];
      return;
    }
  }
}

/** The side a facing word means, as the fight's unit step. */
export function facingStep(facing: 'down' | 'up' | 'left' | 'right'): Tile {
  return facing === 'up' ? [0, -1] : facing === 'down' ? [0, 1] : facing === 'left' ? [-1, 0] : [1, 0];
}

