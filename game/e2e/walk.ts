/**
 * The walk an e2e makes (NEXT 22 d). Free movement turns a press into a distance rather than a step, so a test
 * holds the input until the feet's centre stands on a tile and lets go there, with a timeout, in place of
 * counting presses. Both doors keep the feet at art-pixel precision (`walking.ts`), so the same helper walks
 * the pixel game and the 3D one; on a phone the pad is a stick and it is pushed, not tapped.
 *
 * The input is started from here and let go in the page: a frame can be a quarter of a second on a machine
 * rendering in software, and a release sent over the wire lands a frame late, which walks the body a tile further.
 */
import { boxRoute } from '../src/walking';
import { type Page, WALK_WARP, sleep, timed } from './cdp';

export type Dir = 'up' | 'down' | 'left' | 'right';

export const VEC: Record<Dir, readonly [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
export const OPPOSITE: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };
const ARROW: Record<Dir, string> = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };

/** Art pixels per tile of the valley (`walking.ts` ART_PX). */
export const ART_PX = 64;
/**
 * How far the thumb is pushed from where it landed, in CSS px. The standard walk (walkfeel.ts, #641) runs at a firm push (0.8 of the stick,
 * 34.4 px on the ring of 101 px) and walks below it at the share `length / 0.8` of the walk pace; the page lets go on the frame the feet are
 * on the tile. A walk is pushed at the top of the walk band, just under the run: 32 px (the stick reads 0.70) and 34 px (the 2 px flip, 0.77),
 * a walk at 0.88 to 0.97 of the walk's pace, with a stop of a few px. 30 px (0.63, 0.79 of the pace) put the opening's stew on the edge of
 * the dusk (#905). landscape.ts pushes 60 to prove the stick itself reads full speed.
 */
const STICK_OUT = 32;
/** How often the feet are read while a direction is held, in ms. */
const POLL = 25;
/** How many times `turnTo` asks for the turn before it fails the run (the slid bank at 5,14 needed a second ask on a slow runner). */
const TURN_TRIES = 3;
/** How long (ms) the feet stand still short of the tile before the walk edges them toward its middle on a spanned axis too. */
const STUCK_MS = 200;
/** And over how many drawn frames: a runner in software draws one every 250-400 ms, and a body no frame has walked is not stuck. */
const STUCK_FRAMES = 3;
/** How far (art px) off the tile's middle the feet may stand on a spanned axis before a stuck walk edges them in. */
const NUDGE = 4;
/**
 * How long (ms) the feet gain no ground toward the tile (the facing may be turning meanwhile), before the walk steers round what holds them, as a player does: by the route the game's own
 * `boxRoute` finds from the feet to the tile over the round blockers near them (two props closer than her foot are a wall, so a straight column through
 * them is not a way: the stealth run's column 13 above the herb, DECISIONS 2026-12-16 on the trunk slide).
 */
const DETOUR_MS = 600;
/** What the detour reads from the page: the blockers within this reach (art px) of the feet, and the open tiles within this many tiles of them. */
const DETOUR_REACH = 500;
const DETOUR_TILES = 7;
/**
 * How far round (tiles from the feet) a walk of ONE planned step looks for a way (`holdStep`). A trunk or a post is passed within it; a drawn wall is not, and a player who meets one
 * takes another road. The search over the whole reach took seconds and found a way of 1311 px from 26,8 to 26,9 round the ruined hall, for one tile of a road that leads elsewhere.
 */
const STEP_TILES = 3;
/** The route's grid (art px), and how close (art px) to a corner the feet must come before the next leg is held. */
const DETOUR_GRID = 4;
/**
 * The grid (art px) searched when the first finds no way for a walk over the whole reach. The grid starts at the feet, so a way a few px wider than her foot is met or missed by where they
 * stand: between the shore and the mushroom at 10,27 it was found from 669,1716 and missed from 668,1712 (the painted night of 28.12, stealth).
 */
const DETOUR_FINE = 2;
const DETOUR_CLOSE = 2.5;
/**
 * How much ground (art px) ONE walk must have covered, from its first moving frame drawn to its last, before one pose drawn all along says a leg never
 * lifts: the length of two poses. The longest pose of the player's walk sheets is 14.9 art px of travel (human, left: 19.75 mpx x fit 0.698 x
 * WALK_POSE_STRETCH 1.08), and the pose is locked to the distance walked (`walkFrame`), so over two such lengths a working leg changes pose and a frozen one does not.
 * Ground, not wall time: a slow runner takes long between frames, and the game gives it the ground the time is worth (`Walker.frame` limits a frame to one
 * tile, 64 px, which one 100 ms frame at the light pace (175.8 px/s, 17.6 px) never meets), so a frame's length is no measure of the ground it adds. A
 * step's first frames and last are the slowing ones, so a few frames at either end of a short walk can fall on one pose
 * (CI, 19.12 to 20.12: "frame 1 in 4 drawn", "frame 0 in 4", "frame 3 in 5").
 */
export const CROSS_TWO_POSES_PX = 30;

/** One walk's frames: the poses drawn while its step was under way, and the ground (art px) between its first and last of them (absent: the count alone judges, as before). */
export interface LegWalk {
  dir: Dir;
  poses: readonly number[];
  px?: number;
}

/** Whether a walk is too short to say anything: one pose only, over less ground than two poses take. The check walks on, as its own walk, until one is not. */
export function legsInconclusive(w: LegWalk): boolean {
  return new Set(w.poses).size === 1 && w.px !== undefined && w.px < CROSS_TWO_POSES_PX;
}

/**
 * Whether the legs changed over the walks: `poses` holds the frame numbers each walk drew while its step was under way. A walk sheet
 * of today (the jog's eight poses, a stride sheet) rests on another frame than any pose of its cycle, so one pose drawn alone, all a runner
 * in software may draw of a step, says nothing; two different poses over the walks do. Two faults only: a single walk that drew one pose over the ground of
 * two poses (`CROSS_TWO_POSES_PX`) and four frames is frozen; and the legs never changed over all the walks. A walk too short to say anything is no fault
 * (`legsNote` prints it): CI 20.12 drew one frame a step, first and last the same, and failing that broke the opening.
 */
export function legsFault(walks: readonly LegWalk[]): string | undefined {
  const frozen = walks.find((w) => w.poses.length >= 4 && new Set(w.poses).size === 1 && !legsInconclusive(w));
  if (frozen) return `stepping ${frozen.dir} never lifted a leg: frame ${frozen.poses[0]} in ${frozen.poses.length} drawn${frozen.px === undefined ? '' : ` over ${frozen.px.toFixed(1)} px`}`;
  const seen = new Set(walks.flatMap((w) => w.poses));
  if (seen.size >= 2) return undefined;
  // every direction too short to judge and no walk drew more than one frame (the first and the last of a step are the same frame): the runner drew nothing to judge by, not a frozen leg
  const dirs = new Set(walks.map((w) => w.dir));
  if (dirs.size >= 4 && [...dirs].every((d) => walks.filter((w) => w.dir === d).every(legsInconclusive)) && walks.every((w) => w.poses.length <= 1)) return undefined;
  return `the legs never changed over the four walks: every frame drawn was ${[...seen].join(',')}`;
}

/** One line for the log when some walk was too short to judge: the direction, the frames drawn and the ground of each walk. Undefined when every walk could be judged. */
export function legsNote(walks: readonly LegWalk[]): string | undefined {
  const short = [...new Set(walks.map((w) => w.dir))].filter((d) => walks.filter((w) => w.dir === d).every(legsInconclusive));
  if (short.length === 0) return undefined;
  return `legs: inconclusive (not a fault): ${short.map((d) => { const of = walks.filter((w) => w.dir === d); return `${d} ${of.map((w) => `${w.poses.length} frame(s) over ${(w.px ?? 0).toFixed(1)} px`).join(', ')}`; }).join('; ')}; two poses need ${CROSS_TWO_POSES_PX} px in one walk`;
}

/** In the page: let go of the walk on the frame the feet's centre stands on the tile, or the player faces the way asked. */
const IN_PAGE = `window.__walk = (() => {
  const g = () => window.__game;
  // the frames the page has drawn: the body only walks on one
  let drawn = 0;
  const count = () => { drawn++; requestAnimationFrame(count); };
  requestAnimationFrame(count);
  // inside a shop the room scene walks the player, and the valley's body waits on the doorstep
  const room = () => { const r = g().world.room; return r && r.ready && !r.leaving ? r : null; };
  const bodyOf = () => (room() ?? g().world).body;
  const facing = () => (room() ?? g().session).facing;
  // the side of a tile where the player walks, in art px: a painted house's own map is finer than the valley's (Walker's cell, room-house.ts)
  const cellOf = () => bodyOf().cell ?? 64;
  const tileOf = () => {
    const b = bodyOf(), c = cellOf();
    return [Math.floor(b.x / c), Math.floor(b.y / c)];
  };
  // On an open tile of two heights the game tells her tile only once she is a few px in (body-ground.ts KEEP), so that one who stands on the seam does not flicker. A walk that let go on
  // the first px of it stood there told on the tile behind, and every new plan began with the same step (3,9 in the opening, 28.12). Any other tile is told as she enters it, or never.
  const toldOn = (t) => {
    const w = g().world, ring = room() || !w.bodyGround ? undefined : w.bodyGround.beside(t[0], t[1]), at = g().session.pos;
    return !ring || !ring.some((o) => o[0] === t[0] && o[1] === t[1]) || (at[0] === t[0] && at[1] === t[1]);
  };
  const letGo = (touch) => {
    if (touch) g().controls.setStick(null);
    else for (const code of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) window.dispatchEvent(new KeyboardEvent('keyup', { code }));
  };
  const watch = (touch, done) => {
    const gen = (window.__walkGen = (window.__walkGen ?? 0) + 1);
    window.__walkDone = false;
    window.__walkLetGo = null;
    let at = performance.now();
    const look = () => {
      if (window.__walkGen !== gen) return;
      const now = performance.now(), ms = Math.round(now - at);
      at = now;
      if (done()) {
        window.__walkDone = true;
        // for a walk that ends a tile off: where the feet were when the page let go, and how long that frame was
        window.__walkLetGo = { tile: tileOf(), ms };
        letGo(touch);
        return;
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  };
  return {
    /** Push through a room's door: let go on the frame the room starts to leave, and note her tile and the stick there and on the first frame she stands outside. */
    door(touch) {
      const seen = (window.__door = {});
      const note = (body) => ({ tile: [Math.floor(body.x / 64), Math.floor(body.y / 64)], stick: g().controls.stick && [...g().controls.stick], keys: [...g().controls.held] });
      watch(touch, () => {
        const r = g().world.room;
        if (r && !r.leaving) return false;
        seen.leaving = note((r ?? g().world).body);
        return true;
      });
      const look = () => {
        if (window.__door !== seen) return;
        if (g().world.room) requestAnimationFrame(look);
        else seen.outside = note(g().world.body);
      };
      requestAnimationFrame(look);
    },
    doorSeen() { return window.__door; },
    /** Let go once the feet's centre is on the tile, and the game tells her on it. */
    until(tile, touch) { watch(touch, () => { const t = tileOf(); return t[0] === tile[0] && t[1] === tile[1] && toldOn(t); }); },
    /** Let go once the feet's centre has passed (tx, ty) along the run's way (sx, sy are -1, 0 or 1): a run of a route over the trunks is a place, not a tile. */
    untilAt(tx, ty, sx, sy, touch) {
      watch(touch, () => {
        const b = bodyOf();
        // a diagonal run is over when both its axes are, a straight one when its own is
        const px = sx === 0 || (b.x - tx) * sx >= 0, py = sy === 0 || (b.y - ty) * sy >= 0;
        return px && py;
      });
    },
    /**
     * Let go the frame the turn toward a direction has begun (the drawn facing is pending toward it, or has arrived): the tap of a keyboard player.
     * The game finishes a press after release (TurnPace), so the facing arrives with no input held. A hold until the facing has arrived is
     * what walks a body in through a door that is the tile ahead (world.ts, "pushing up into a shop's door").
     */
    tap(dir, touch) { watch(touch, () => { const w = g().world, p = w.turnPace && w.turnPace.pending; return p === dir || (p == null && facing() === dir); }); },
    /** The way the facing is still turning to, if it is. */
    pending() { const w = g().world; return (w.turnPace && w.turnPace.pending) ?? null; },
    /** True once the page has let go. */
    done() { return window.__walkDone === true; },
    feet() { const b = bodyOf(); return [b.x, b.y]; },
    /** The tile under the feet, on the map of the place the player is in. */
    tile() { return tileOf(); },
    facing() { return facing(); },
    /** Whether the walk may enter a tile, by the rule of the place the player is in. */
    open(x, y) { const r = room(); return r ? r.canWalk(x, y) : g().world.canWalk(g().session, x, y); },
    /** In a shop's room, built and not on its way out. */
    inside() { return !!room(); },
    /**
     * The feet's place, the tile under them, and whether a window holds the world: a box must not be pushed past
     * by the walk. Work under way is not a stop: a held direction is what takes the work back (world.ts workTick).
     */
    now() {
      const g2 = g(), s = g2.session;
      const peek = !!(g2.world.peek && g2.world.peek.active);
      return {
        feet: [bodyOf().x, bodyOf().y],
        drawn,
        turning: !!(g2.world.turnPace && g2.world.turnPace.pending !== undefined),
        tile: tileOf(),
        told: toldOn(tileOf()),
        cell: cellOf(),
        stop: s.paused || g2.ui.blocking || peek,
        why: {
          paused: s.pauses,
          blocking: g2.ui.blocking,
          peek,
          busy: s.busy,
          can: g2.world.canControl(s),
          layers: [...document.querySelectorAll('#ui > .layer')].map((e) => e.className),
        },
      };
    },
  };
})();
true`;

/** The middle of a tile, in art pixels. */
export function middleOf(tile: readonly number[], cell = ART_PX): [number, number] {
  return [tile[0]! * cell + cell / 2, tile[1]! * cell + cell / 2];
}

/** Whether a coordinate falls inside tile `k`'s span on its axis. */
function inSpan(v: number, k: number | undefined, cell = ART_PX): boolean {
  return k !== undefined && v >= k * cell && v < (k + 1) * cell;
}

/** What the page says about the walk just now. */
interface Sample {
  feet: [number, number];
  tile: [number, number];
  /** false while the feet are on an open tile of two heights the game does not tell yet */
  told?: boolean;
  /** the side of a tile here, in art px: 64 in the valley, less on a house's own map */
  cell: number;
  stop: boolean;
  why: Record<string, unknown>;
  drawn: number;
  /** the drawn facing is still turning to the way pushed (a press is finished after release, 45 degrees a step: walkfeel's TurnPace) */
  turning: boolean;
}

/** The walk a test holds: one direction at a time, or two for a diagonal, until the feet stand where wanted. */
/** The one refusal a finger already ended by another tap earns (CDP: "Must send a TouchStart first to start a new touch."): logged once a line, anything else is thrown on. */
function fingerGone(error: unknown): void {
  if (!/Must send a TouchStart first/.test(error instanceof Error ? error.message : String(error))) throw error;
  console.log('walk: the stick finger was already up (another tap ended every finger)');
}

/**
 * Where the shop's browser test stands before it leaves Pell's house: on the runner, in line with the way in and two cells above it, level with the counter's
 * front (5, 8). Steered to the cell just over the way in, a slow runner's feet went past it on the slant, and a push down on the way in walks her out: the
 * test then looked for the cell in the valley (CI 24 and 25.12.2026, `feet stand at 910.0,312.0`).
 */
export const BEFORE_PELLS_DOOR: readonly [number, number] = [3, 8];

export class FreeWalk {
  /** the directions whose keys are down now */
  private held = new Set<Dir>();
  /** the stick's push, while a finger is on the pad */
  private pushed: [number, number] | null = null;
  /** where the thumb lands to raise the floating stick: left half, below the HUD's band (set once) */
  private anchor: { x: number; y: number } | null = null;
  private installed = false;
  /** whether the finger that holds the floating stick is down (it stays down between walks) */
  private fingerDown = false;
  /** when the walk's finger last came off the glass (Date.now()), 0 before the first lift: a failed press reports the gap since */
  liftedAt = 0;
  /** whether the page plays the pixel ground (`pixelGround`), read once */
  private pixel: boolean | undefined;
  private flip = 0;

  constructor(
    readonly page: Page,
    readonly touch: boolean,
  ) {}

  /** The feet's centre, in art pixels. */
  async feet(): Promise<[number, number]> {
    await this.install();
    return this.page.eval<[number, number]>('window.__walk.feet()');
  }

  /** Whether the feet's centre stands on `tile`: the tile under it is the player's tile (NEXT 22 a), at the size a tile has where the player is. */
  private async standsOn(tile: readonly number[]): Promise<boolean> {
    await this.install();
    const at = await this.page.eval<[number, number]>('window.__walk.tile()');
    return at[0] === tile[0] && at[1] === tile[1];
  }

  /** The way the player faces: the axis of the last motion. */
  facing(): Promise<Dir> {
    return this.page.eval<Dir>('window.__walk.facing()');
  }

  /**
   * A box that opened by itself under the walk (a task done, a fire burning low) is tapped away, so the walk
   * goes on: the box's own next tap, not an A press on the game, so a test that counts A presses is untouched.
   * A box types its line out and takes a tap per line, so it is tapped until it is gone. False when no plain
   * box was open — a box with choices is the test's to answer.
   */
  async closeBox(): Promise<boolean> {
    let closed = false;
    for (let i = 0; i < 24; i++) {
      const open = await this.page.eval<boolean>(`(() => {
        const box = document.querySelector('.dialog');
        if (!box) return false;
        // the choices are in the box from its first frame, hidden until the lines are read: no box shown
        const choice = box.querySelector('.dialog-options');
        if (choice && !choice.hidden) return false;
        box.click();
        return true;
      })()`);
      if (!open) return closed;
      closed = true;
      await sleep(120);
    }
    return closed;
  }

  /**
   * The walk's finger off the glass before a press. Between walks it stays down where the last push left it, and a press is a new
   * touch: the page reads every finger again, the held one included, and the body took one more step the last way before the press
   * landed (CI, the painted ground off: a sign read instead of the herb, a dig and a ruin pressed from the tile past them). The next
   * walk lands the finger again.
   */
  async lift(): Promise<void> {
    if (!this.touch || !this.fingerDown) return;
    this.fingerDown = false;
    this.pushed = null;
    this.liftedAt = Date.now();
    // a tap by anything else (the page's tapAt) already ended every finger: the browser refuses a second end with "Must send a TouchStart first", and the finger is up as asked
    await this.page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }).catch(fingerGone);
  }

  /** Let go of everything: no key down, no finger on the pad. */
  async release(): Promise<void> {
    for (const dir of [...this.held]) await this.page.key(ARROW[dir], 'keyUp');
    this.held.clear();
    await this.push(0, 0);
  }

  /**
   * Hold toward `tile` until the feet's centre stands on it, then let go there. The axes are steered apart, so
   * the body walks a diagonal as a diagonal, and the page lets go on the frame the tile is reached. A window
   * opening under the walk ends it where it stands (the word in town stops the walk), and a timeout throws.
   */
  async holdTo(tile: readonly number[], what: string, timeoutMs = 10_000): Promise<void> {
    await this.hold(tile, what, timeoutMs, DETOUR_TILES);
  }

  /**
   * `holdTo` for one step of a road planned over tiles. False when something drawn shuts the step and no way round it lies near: the feet stand where it stopped them, and the
   * planner, which sees tiles only, is to look for another road.
   */
  holdStep(tile: readonly number[], what: string): Promise<boolean> {
    return this.hold(tile, what, 10_000, STEP_TILES);
  }

  private hold(tile: readonly number[], what: string, timeoutMs: number, around: number): Promise<boolean> {
    const walk = () => this.holdToTimed(tile, what, timeoutMs, around);
    return timed('walk', () => (WALK_WARP > 1 ? this.page.warped(WALK_WARP, walk) : walk()));
  }

  /**
   * One run of a route over the trunks (`boxRoute`): hold the way `dir` (each of its axes -1, 0 or 1) until the feet's centre has passed the point, and let go there.
   * Where the body ends is the caller's to read: a trunk may have slid it, and the caller plans again from where it stands.
   */
  async holdRun(dir: readonly [number, number], to: readonly [number, number], timeoutMs = 8_000): Promise<void> {
    await this.install();
    await this.page.eval(`window.__walk.untilAt(${to[0]}, ${to[1]}, ${dir[0]}, ${dir[1]}, ${this.touch})`);
    const end = Date.now() + timeoutMs;
    try {
      await this.steer(dir[0], dir[1]);
      for (;;) {
        if (await this.page.eval<boolean>('window.__walk.done()')) return;
        const now = await this.page.eval<Sample>('window.__walk.now()');
        if (now.stop) return;
        if (Date.now() > end) return;
        await sleep(POLL);
      }
    } finally {
      await this.release();
    }
  }

  private async holdToTimed(tile: readonly number[], what: string, timeoutMs: number, around: number): Promise<boolean> {
    await this.install();
    await this.page.eval(`window.__walk.until([${tile[0]}, ${tile[1]}], ${this.touch})`);
    let end = Date.now() + timeoutMs;
    // where the feet last moved, and since when they stand still short of the tile
    let last: [number, number] | undefined;
    let stillSince = Date.now();
    let stillFrom = 0;
    let detours = 0;
    // the nearest the feet have come to the tile's middle, and since when: a walk that gains no ground for DETOUR_MS is steered round, whatever the facing is doing
    let nearest = Infinity;
    let gainedAt = Date.now();
    let gainedFrame = 0;
    try {
      for (;;) {
        const now = await this.page.eval<Sample>('window.__walk.now()');
        const [fx, fy] = now.feet;
        // read on every look: a walk through a door goes on in a place with tiles of another size
        const [tx, ty] = middleOf(tile, now.cell);
        const gap = Math.hypot(tx - fx, ty - fy);
        if (gap < nearest - 0.5) {
          nearest = gap;
          gainedAt = Date.now();
          gainedFrame = now.drawn;
        }
        const there = now.tile[0] === tile[0] && now.tile[1] === tile[1] && now.told !== false;
        if (there && (await this.page.eval<boolean>('window.__walk.done()'))) return true;
        // a box opening under the walk ends it where it stands (the word in town stops the walk); the caller
        // sees that the tile was not reached and may close a box that opened by itself and walk again
        // a maze's peek (a step into its frame from outside) is no box: it hands the camera back by itself, so the
        // walk lets go, waits it out and goes on, its time not counted against the walk (the painted valley's
        // collapsed hall borders the tangle's frame, so a turn by the hall can step into it)
        if (now.stop && now.why.peek === true && now.why.blocking !== true) {
          const t0 = Date.now();
          await this.release();
          await this.page.waitFor('!(window.__game.world.peek && window.__game.world.peek.active)', 'the maze peek to end', 10_000);
          end += Date.now() - t0;
          last = undefined;
          continue;
        }
        if (now.stop) return true;
        if (!last || Math.abs(fx - last[0]) > 0.5 || Math.abs(fy - last[1]) > 0.5) {
          last = [fx, fy];
          stillSince = Date.now();
          stillFrom = now.drawn;
        }
        // a body that stands turning to the way pushed is not stuck: the facing takes a step every 30 to 60 ms of the game's time, a few frames of a slow runner
        if (now.turning) {
          stillSince = Date.now();
          stillFrom = now.drawn;
        }
        // a trunk's disc can catch the body's box at a corner while the feet are in the tile's span (a painted
        // land's trees refuse the body at art-pixel precision): held still that long, the feet edge toward the
        // tile's middle on that axis too, as a player steers round the bark
        const stuck = Date.now() - stillSince > STUCK_MS && now.drawn - stillFrom >= STUCK_FRAMES;
        // an axis whose span the feet are already in needs no push: a step then walks the one axis it names,
        // and the facing it draws is that axis's own (a diagonal only when the tile is off both spans)
        let ax = inSpan(fx, tile[0], now.cell) ? 0 : Math.sign(tx - fx);
        let ay = inSpan(fy, tile[1], now.cell) ? 0 : Math.sign(ty - fy);
        if (stuck) {
          if (ax === 0 && Math.abs(tx - fx) > NUDGE) ax = Math.sign(tx - fx);
          if (ay === 0 && Math.abs(ty - fy) > NUDGE) ay = Math.sign(ty - fy);
        }
        // the nudge was not enough: steer round what holds the feet, at most twice a walk, and take the way the walk's own steering then goes on from
        if (!there && detours < 2 && Date.now() - gainedAt > DETOUR_MS && now.drawn - gainedFrame >= STUCK_FRAMES) {
          detours++;
          gainedAt = Date.now();
          const way = await this.detour(tile, end, around);
          if (way === 'none' && around < DETOUR_TILES) return false;
          if (way === 'walked') {
            last = undefined;
            stillSince = Date.now();
            nearest = Infinity;
            gainedFrame = now.drawn;
            continue;
          }
        }
        if (ax !== 0 || ay !== 0) await this.steer(ax, ay);
        if (Date.now() > end) {
          throw new Error(`walking to ${what} at ${tile.join(',')} timed out: the feet stand at ${fx.toFixed(1)},${fy.toFixed(1)} (still ${Date.now() - stillSince} ms, stuck ${stuck}, turning ${now.turning}, detours ${detours}, steering ${ax},${ay})`);
        }
        await sleep(POLL);
      }
    } finally {
      await this.release();
    }
  }

  /**
   * Steer the feet to `tile` by the route the game's own `boxRoute` finds over the round blockers and closed tiles near them, a leg at a time with
   * the held directions it returns. 'walked' once a route was found and walked (the feet may stand
   * anywhere on it; the caller's steering goes on from there), 'no blockers' when the page has none to read (the 3D door), 'none' when no route
   * exists within `around` tiles of the feet.
   */
  private async detour(tile: readonly number[], end: number, around: number): Promise<'walked' | 'none' | 'no blockers'> {
    // the search can take seconds and holds this process: a direction still held would shove the body along the wall meanwhile, off the route's start
    await this.release();
    const seen = await this.page.eval<{ f: [number, number]; discs: { x: number; y: number; r: number }[]; open: Record<string, boolean> } | null>(`(() => {
      const g = window.__game, w = g && g.world, s = g && g.session;
      if (!w || !s || typeof w.kitFeet !== 'function' || typeof w.canWalk !== 'function' || !w.body || w.room) return null;
      const f = [w.body.x, w.body.y], all = w.kitFeet(s, g.painted && g.painted.trunkDiscs) || [], open = {};
      const tx = Math.floor(f[0] / ${ART_PX}), ty = Math.floor(f[1] / ${ART_PX});
      for (let y = ty - ${around}; y <= ty + ${around}; y++) for (let x = tx - ${around}; x <= tx + ${around}; x++) open[x + ',' + y] = !!w.canWalk(s, x, y);
      return { f, open, discs: all.filter((q) => Math.hypot(q.x - f[0], q.y - f[1]) < ${DETOUR_REACH}).map((q) => ({ x: q.x, y: q.y, r: q.r })) };
    })()`);
    if (!seen) {
      console.log('walk: no blockers to steer round on this page');
      return 'no blockers';
    }
    const search = (grid: number, limit?: number) => boxRoute(seen.f, { tile: [tile[0]!, tile[1]!] }, (x, y) => seen.open[`${x},${y}`] ?? around === DETOUR_TILES, seen.discs, grid, limit);
    // four times the places on the finer grid, so four times the limit; a step of a planned road takes another road instead
    const route = search(DETOUR_GRID) ?? (around === DETOUR_TILES ? search(DETOUR_FINE, 800_000) : undefined);
    if (!route || route.length === 0) {
      console.log(`walk: no route from ${seen.f.map((v) => v.toFixed(0)).join(',')} to ${tile.join(',')} over ${seen.discs.length} blockers`);
      return 'none';
    }
    console.log(`walk: steering round what holds the feet at ${seen.f.map((v) => v.toFixed(0)).join(',')}: ${route.map((c) => `${c.dir.join(',')} to ${Math.round(c.x)},${Math.round(c.y)}`).join(' | ')}`);
    for (const leg of route) {
      const [dx, dy] = leg.dir;
      let lastAt = Date.now();
      let was: [number, number] | undefined;
      for (;;) {
        const now = await this.page.eval<Sample>('window.__walk.now()');
        if (now.stop) return 'walked';
        const [fx, fy] = now.feet;
        // the leg is walked when the feet have come to its end along its direction (a diagonal counts both axes)
        const left = ((leg.x - fx) * dx + (leg.y - fy) * dy) / (dx !== 0 && dy !== 0 ? 2 : 1);
        if (left <= DETOUR_CLOSE || Date.now() > end) break;
        if (!was || Math.abs(fx - was[0]) > 0.5 || Math.abs(fy - was[1]) > 0.5) {
          was = [fx, fy];
          lastAt = Date.now();
        } else if (Date.now() - lastAt > 4 * STUCK_MS) break; // held on this leg: the next walk step decides again
        await this.steer(dx, dy);
        await sleep(POLL);
      }
    }
    await this.release();
    return 'walked';
  }

  /**
   * Face `dir` while standing on `tile` (NEXT 22 a: the facing is the motion's, so a body turns by moving).
   * Into a wall the held input only turns it; otherwise the body steps one tile back and comes back, and the
   * walk onto the tile is the last motion, which leaves the facing as the way it came.
   */
  async turnTo(dir: Dir, tile: readonly number[], what: string): Promise<void> {
    await this.install();
    if (!(await this.standsOn(tile))) await this.holdTo(tile, `the tile facing ${what}`);
    if ((await this.facing()) === dir && (await this.standsOn(tile))) return;
    // up to TURN_TRIES tries: a runner's slow frames can leave her still moving, or turned back by a trunk she grazed, when the facing is read (develop's red runs 49314759833, 49793964337, 49805494191:
    // the facing stayed down at 5,14, moving, speed 175.8). Each try waits until she stands, then asks the turn again; only the last one fails.
    for (let attempt = 1; ; attempt++) {
      await this.turnOnce(dir, tile, what);
      // the facing arrives a step at a time and a press is finished after release: read it once it has, and once she has stopped
      await this.page.waitFor('!(window.__game.world.turnPace && window.__game.world.turnPace.pending !== undefined)', `the facing to arrive for ${what}`, 3000, false);
      const neverStopped = await this.page.waitFor('!window.__game.world.body.moving', `her to stop for ${what}`, 3000, false).then(() => false, () => true);
      if ((await this.facing()) === dir && (await this.standsOn(tile))) {
        // a turn that needed a second try is a slow runner or a real drop: the run stays green, but the log says so
        if (attempt > 1) console.warn(`turnTo: ${what} at ${tile.join(',')} faced ${dir} only on try ${attempt}`);
        return;
      }
      if (attempt < TURN_TRIES) continue;
      // what the page held at the failure, so a red run on a runner names its own cause (develop's red run 49314759833, the slid bank at 5,14:
      // the facing stayed down, twice, and nothing in the message said whether the turn was pending, reset, or never asked)
      const held = await this.page
        .eval<unknown>(
          `(() => { const w = window.__game.world, s = window.__game.session; return { facing: s.facing, look: w.look, pending: w.turnPace && w.turnPace.pending, feet: [w.body.x, w.body.y], speed: w.ramp && w.ramp.speed, moving: w.body.moving, drawn: window.__walk.now().drawn }; })()`,
        )
        .catch(() => undefined);
      throw new Error(`could not stand on ${tile.join(',')} facing ${dir} for ${what} after ${attempt} tries${neverStopped ? ' (she was still moving after 3 s)' : ''}${held === undefined ? '' : ` (the page held ${JSON.stringify(held)})`}`);
    }
  }

  /** One try of the turn: onto the tile if she is off it, then the push that leaves the facing as `dir` (see `turnTo`). */
  private async turnOnce(dir: Dir, tile: readonly number[], what: string): Promise<void> {
    if (!(await this.standsOn(tile))) await this.holdTo(tile, `the tile facing ${what}`);
    const [dx, dy] = VEC[dir];
    const ahead = [tile[0]! + dx, tile[1]! + dy];
    const behind = [tile[0]! - dx, tile[1]! - dy];
    if (!(await this.open(ahead))) {
      if (await this.pixelGround()) await this.faceByPage(dir);
      else await this.tapTurn(dir, what);
    } else if (await this.open(behind)) {
      await this.holdTo(behind, `the tile behind for ${what}`);
      // she stands before the way back is asked: from a walk, a 180-degree reversal is the game's own arc (the body follows the drawn facing round
      // while it turns), and the arc ended on the tile facing the way it left (bridge-whole phone runs, 19.12: 5,8 "facing right" and 5,9 "facing
      // left" three tries in a row, each try the same arc); from rest the facing arrives first and the walk back is straight
      await this.page.waitFor('!window.__game.world.body.moving', `her to stand on the tile behind for ${what}`, 3000, false).catch(() => undefined);
      await this.holdTo(tile, `the tile facing ${what}`);
    } else {
      throw new Error(`cannot turn toward ${what} at ${tile.join(',')}: both tiles beside it are closed`);
    }
  }

  /**
   * Turn toward `dir` the way a player taps: push, and let go on the frame the page shows the turn has begun, then wait until the facing has
   * arrived with no input held and the body at rest. For a door that is the tile ahead: a push held until the facing arrives walks her in.
   */
  async tapTurn(dir: Dir, what: string): Promise<void> {
    await this.install();
    // she faces that way already (she came up to the shop's step from below): there is no turn to tap, and one pushed frame against the door walks her in
    if (!(await this.page.eval<boolean>(`window.__walk.facing() === ${JSON.stringify(dir)} && window.__walk.pending() === null`))) {
      await this.page.eval(`window.__walk.tap(${JSON.stringify(dir)}, ${this.touch})`);
      const [x, y] = VEC[dir];
      await this.steer(x, y);
      try {
        await this.page.waitFor('window.__walk.done()', `the tap toward ${what}`, 3000, false);
      } finally {
        await this.release();
      }
    }
    await this.page.waitFor(`window.__walk.facing() === ${JSON.stringify(dir)} && window.__walk.pending() === null && !window.__game.world.body.moving`, `the facing to arrive for ${what}`, 3000, false);
  }

  /** Down through a room's door and out: the stick is let go in the page on the frame the room starts to leave, and what was seen is printed. */
  async leaveByDoor(what: string, timeoutMs = 5000): Promise<void> {
    await this.install();
    await this.page.eval(`window.__walk.door(${this.touch})`);
    await this.steer(0, 1);
    try {
      // the page has let the stick go on the frame the room starts to leave; let go from outside, it can still be down when the valley
      // takes her, and she walks one tile on (a player who holds it does too)
      await this.page.waitFor('window.__walk.doorSeen().leaving', what, timeoutMs, false);
      await this.release();
      await this.page.waitFor('window.__walk.doorSeen().outside', 'the valley to come back', timeoutMs, false);
    } finally {
      await this.release();
      console.log(`walk: through the door (her tile and the stick as the room started to leave, and outside): ${await this.page.eval<string>('JSON.stringify(window.__walk.doorSeen())').catch(() => 'the page could not be read')}`);
    }
  }

  /**
   * Push toward `dir` until the page says `until` is true, then let go: through a door, where the game itself
   * changes scene when the feet press into it. The caller names what ends the push; a timeout throws.
   */
  async pushUntil(dir: Dir, until: string, what: string, timeoutMs = 5000): Promise<void> {
    await this.install();
    const [x, y] = VEC[dir];
    await this.steer(x, y);
    try {
      await this.page.waitFor(until, what, timeoutMs, false);
    } finally {
      await this.release();
    }
  }

  /**
   * Whether the page plays the pixel ground: CI's browser tests build with the painted ground off (`VITE_PAINTED_GROUND=off`, ci.yml),
   * and the page then mounts no painted ground. Read once, from the page.
   */
  private async pixelGround(): Promise<boolean> {
    this.pixel ??= await this.page.eval<boolean>('!window.__game.painted');
    return this.pixel;
  }

  /**
   * The pixel ground's turn toward a closed tile: the facing is set through the page, not by a push. Pushed into a closed tile there,
   * the body slides a whole tile round it instead of turning, even from the tile's middle (CI on #955: the town lantern 22,3 to 23,3,
   * an oak 18,13 to 18,14), and no player plays that ground. The turn by a push is proved on the painted ground, by the status
   * "e2e on a GPU" (DECISIONS 2026-11-28). Only this turn goes through the page; walking and pressing are the same on both grounds.
   */
  private async faceByPage(dir: Dir): Promise<void> {
    // the prompt and the marker follow the facing on the scene's next update: two frames before the caller reads them
    await this.page.eval(
      `(() => { const r = window.__game.world.room; const o = r && r.ready && !r.leaving ? r : window.__game.session; o.facing = ${JSON.stringify(dir)}; return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))); })()`,
    );
  }

  /** Whether the walk may enter a tile, by the world's own rule. */
  private open(at: readonly number[]): Promise<boolean> {
    return this.page.eval<boolean>(`window.__walk.open(${at[0]}, ${at[1]})`);
  }

  /** Hold the axes wanted: two keys on a keyboard, the stick pushed that way on a phone. */
  private async steer(ax: number, ay: number): Promise<void> {
    if (this.touch) return this.push(ax, ay);
    const want = new Set<Dir>();
    if (ax > 0) want.add('right');
    if (ax < 0) want.add('left');
    if (ay > 0) want.add('down');
    if (ay < 0) want.add('up');
    for (const dir of [...this.held]) {
      if (want.has(dir)) continue;
      await this.page.key(ARROW[dir], 'keyUp');
      this.held.delete(dir);
    }
    for (const dir of want) {
      if (this.held.has(dir)) continue;
      await this.page.key(ARROW[dir], 'keyDown');
      this.held.add(dir);
    }
  }

  /**
   * The phone's floating stick: a finger raised in the left half and pushed 60 px, in the axes' direction. The finger stays
   * down between walks (the page lets the walk go on the tile's own frame), so a walk costs one touch event, not a lift and a
   * landing; a push is a move, and a move to the very same point is not sent by the browser, so the push alternates by 2 px.
   */
  private async push(ax: number, ay: number): Promise<void> {
    if (ax === 0 && ay === 0) {
      if (!this.pushed) return;
      this.pushed = null;
      // the finger goes back to the middle, also where the page let go on the tile: a finger left out where the push was is read
      // again by the next touch (a press, a tap) and walks the body on the last way (CI on the pixel ground: one step past a herb,
      // a dig and a ruin, and a push up into a shop's door from the step under it)
      if (this.fingerDown && this.anchor) {
        try {
          await this.page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...this.anchor, id: 1 }] });
        } catch (error) {
          fingerGone(error);
          this.fingerDown = false; // a tap by anything else ended every finger: none to bring back to the middle
        }
      }
      return;
    }
    const length = Math.hypot(ax, ay);
    const ux = ax / length;
    const uy = ay / length;
    if (this.pushed && Math.abs(this.pushed[0] - ux) < 1e-9 && Math.abs(this.pushed[1] - uy) < 1e-9) return;
    if (!this.anchor) {
      this.anchor = await this.page.eval<{ x: number; y: number }>(
        `(() => { let band = 0; for (const e of document.querySelectorAll('.top > .hud, .top > .tracker')) { const r = e.getBoundingClientRect(); if (r.height > 0) band = Math.max(band, r.bottom); } return { x: 170, y: Math.round((band + window.innerHeight) / 2) + 20 }; })()`,
      );
    }
    this.pushed = [ux, uy];
    this.flip = 1 - this.flip;
    const out = STICK_OUT + 2 * this.flip;
    const to = { x: this.anchor.x + ux * out, y: this.anchor.y + uy * out, id: 1 };
    // a tap by anything else ends every finger: a move with none down is refused by the browser, and the finger lands again
    if (this.fingerDown) {
      try {
        await this.page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] });
        return;
      } catch {
        this.fingerDown = false;
      }
    }
    this.fingerDown = true;
    // the stick rises under the thumb where it lands and reads no walk; the push is the move from there (both sent at once, in order)
    await Promise.all([
      this.page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...this.anchor, id: 1 }] }),
      this.page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] }),
    ]);
  }

  /** The page's own hook that lets go of the walk on the right frame. */
  private async install(): Promise<void> {
    if (this.installed) return;
    await this.page.eval(IN_PAGE);
    this.installed = true;
  }
}
