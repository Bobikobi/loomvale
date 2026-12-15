/**
 * The valley's animals on the screen (public #916): the kernel steps them (`wildStep`, DECISIONS 2026-11-27) in a world this layer
 * holds for the session, and each one shown is drawn from its kind's sheets in the kit (`creature_clip`), the sheet of its heading,
 * walk while it moves (run, where the kit has that sheet, while it flees), an individual idle rhythm while it stands, and graze, drink or alert where the kit has that sheet, following
 * the drawn wolf (DECISIONS 2026-11-27 "The drawn wolf stands in the valley"). A kind whose sheets are not all loaded draws its still (`still_of`) when the kit has one, else nothing; a sheet that lands
 * in the kit later is picked up with no code change. Display only: every rule is the kernel's.
 */
import type * as Phaser from 'phaser';
import { type Bundle, type Creature, type PublicState, THINK_MS, type WildEvent, type WildSense, type WildWorld, wildNoise, wildShown, wildStep, wildWorld } from '@game/kernel';
import { type CreatureSprites, PLANTED_STEP, type Stride, creatureFrame, creatureSheets, creatureX, strideOn, viewOfHeading } from '../clips';
import { T } from '../config';
import type { Dir } from '../input';
import { baseOf, kitSprite, retex, setRel } from '../kitart';
import { type WildVerb, wildDrawnAt, wildIdleElapsed, wildPose, wildSheet, wildRuns } from '../wild-view';
import { atDevice, CARDS, type Chaser, chase, moving, viewDir, walkCap } from '../wild-motion';

interface Drawn {
  spr: Phaser.GameObjects.Sprite;
  dir: Dir;
  verb: WildVerb;
  start: number;
  key?: string;
  stride?: Stride;
  /** the drawn body's chase of the kernel's place (wild-motion.ts), for the kinds it is on for */
  body?: Chaser;
  /** the scene clock the body was last stepped at */
  bodyAt?: number;
  /** the kernel's interpolated place the body chased this frame, in tiles: what the leash is held against (a test and the clip log read it) */
  aim?: [number, number];
}

/** The kinds whose drawn body follows its card (wild-motion.ts): the rest keep the kernel's place as it is. Each kind joins when its clip has passed the gate. */
export const MOTION_ON: ReadonlySet<string> = typeof location !== 'undefined' && /[?&]motion=off\b/.test(location.search) ? new Set() : new Set(['core/hare', 'core/roe']);

/** A shown animal where it is drawn now, in tiles: what the hunt's target points at. */
export interface ShownAnimal {
  spot: number;
  kind: string;
  /** the whole tile it stands on in the kernel */
  tile: [number, number];
  /** where it is drawn, fractional */
  at: [number, number];
  state: string;
}

export class WildLife {
  private world: WildWorld;
  private readonly drawn = new Map<number, Drawn>();
  /** per kind: 'sheets' when every sheet loaded, the still's key, or none */
  private readonly looks = new Map<string, { sheets: true } | { still: string } | undefined>();
  /** the brain's events of the last steps, for a sound or a test */
  readonly events: WildEvent[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly b: Bundle,
    /** registers a new image as a walking caster of the shadow layer */
    private readonly onSprite: (spr: Phaser.GameObjects.Sprite) => void,
  ) {
    this.world = wildWorld(b);
  }

  /** A new session or a load: the world starts again at its anchors, which is what a long gap gives anyway. */
  reset(): void {
    this.world = wildWorld(this.b);
    for (const d of this.drawn.values()) d.spr.setVisible(false);
  }

  /** The kernel's world, read only: the e2e and the tests read the animals' tiles from it. */
  get state(): Readonly<WildWorld> {
    return this.world;
  }

  /** A stone came down on `tile` at game ms `tick`: every animal near enough hears it at its next think (#923), a hare of them goes to ground. */
  noise(tile: readonly [number, number], tick: number): void {
    wildNoise(this.world, [tile[0], tile[1]], tick);
  }

  /** Steps the kernel's world to game ms `tick` and places every animal; `now` is the scene's clock for the sheets' frames. */
  update(state: PublicState, sense: WildSense, tick: number, now: number): void {
    const ev = wildStep(this.b, this.world, state, sense, tick);
    if (ev.length) {
      this.events.push(...ev);
      if (this.events.length > 64) this.events.splice(0, this.events.length - 64);
    }
    for (const a of this.world.animals) {
      const show = wildShown(a);
      let d = this.drawn.get(a.spot);
      if (!show) {
        d?.spr.setVisible(false);
        continue;
      }
      const lookOf = this.lookOf(a.kind);
      if (!lookOf) continue;
      if (!d) {
        const key = 'still' in lookOf ? lookOf.still : creatureSheets(this.b.sprites as CreatureSprites, a.kind)[0]!;
        const spr = kitSprite(this.scene, 0, 0, key, 0).setOrigin(0.5, 1);
        d = { spr, dir: 'down', verb: 'idle', start: now };
        this.drawn.set(a.spot, d);
        this.onSprite(spr);
      }
      const drawn = wildDrawnAt(a, tick);
      let pose = wildPose(a, drawn, tick);
      let look: Dir | undefined;
      const card = MOTION_ON.has(a.kind) ? CARDS[a.kind] : undefined;
      if (card) {
        // the body chases the kernel's place (held within half a tile of it); while it still moves it shows a walk, facing where it heads
        // a walk is never drawn faster than the kind's paws hold the ground (a run, a flight, has no planted step to hold)
        const walking = a.c.state !== 'FLEE' && !wildRuns(drawn.tiles, this.b.params.walk_step_ms);
        d.body = chase(d.body, pose.at, d.bodyAt === undefined ? 0 : now - d.bodyAt, card, undefined, walking ? walkCap(a.kind) : undefined);
        d.bodyAt = now;
        d.aim = [pose.at[0], pose.at[1]];
        const run = moving(d.body);
        look = run ? (d.dir = viewDir(d.body.heading, d.dir)) : undefined;
        pose = { ...pose, at: d.body.at, pose: run && pose.pose === 'idle' ? 'walk' : pose.pose, ...(run ? { heading: [Math.cos(d.body.heading), Math.sin(d.body.heading)] as [number, number] } : {}) };
      } else d.body = undefined;
      const x = (pose.at[0] + 0.5) * T;
      const y = (pose.at[1] + 1) * T;
      let dip = pose.pose === 'lowered';
      if ('sheets' in lookOf) dip = this.dress(d, a.kind, a.c, pose, now, x, y, look);
      else d.spr.setPosition(atDevice(x, this.scene.cameras.main.zoom), atDevice(y + (dip ? 0.75 : 0), this.scene.cameras.main.zoom));
      setRel(d.spr, 1, dip ? 0.91 : 1);
      d.spr.setDepth(Math.round((pose.at[1] + 1) * T)).setVisible(true);
    }
  }

  /** The sprites of the animals drawn now (the night's pool lights those a light reaches by their normal maps, #1204). */
  sprites(): Phaser.GameObjects.Sprite[] {
    const out: Phaser.GameObjects.Sprite[] = [];
    for (const d of this.drawn.values()) if (d.spr.visible) out.push(d.spr);
    return out;
  }

  /** The animals shown now, nearest first to a tile. */
  shown(near?: readonly [number, number]): ShownAnimal[] {
    const out: ShownAnimal[] = [];
    const tick = this.world.pulse * this.b.params.wild.tick_ms;
    for (const a of this.world.animals) {
      if (!wildShown(a)) continue;
      out.push({ spot: a.spot, kind: a.kind, tile: [a.c.at[0], a.c.at[1]], at: wildDrawnAt(a, tick).at, state: a.c.state });
    }
    if (near) {
      const d = (s: ShownAnimal) => (s.tile[0] - near[0]) ** 2 + (s.tile[1] - near[1]) ** 2;
      out.sort((p, q) => d(p) - d(q) || p.spot - q.spot);
    }
    return out;
  }

  /** How a kind is drawn: its sheets when every one loaded (all or none, as the wolf), else its still, else nothing. */
  private lookOf(kind: string): { sheets: true } | { still: string } | undefined {
    if (this.looks.has(kind)) return this.looks.get(kind);
    const sprites = this.b.sprites as CreatureSprites;
    const keys = creatureSheets(sprites, kind);
    const textures = this.scene.textures;
    let look: { sheets: true } | { still: string } | undefined;
    if (keys.length > 0 && keys.every((k) => textures.exists(k))) look = { sheets: true };
    else {
      const still = Object.entries(sprites).find(([key, info]) => info.still_of === kind && textures.exists(key))?.[0];
      look = still ? { still } : undefined;
    }
    this.looks.set(kind, look);
    return look;
  }

  /**
   * The sheet of the way it heads (a right-facing animal is the left sheet flipped): walk while its drawn place moves, run while
   * it flees or outpaces a walk (with no run sheet, the walk played faster, by the tiles it covers in a think over a walk's; a
   * run sheet plays at its own pace), idle while it stands, and graze, drink or alert from the
   * first frame as it enters that pose. Its feet on (x, y). Says whether the code lowers the head: a head that should be down
   * and has no sheet for it.
   */
  private dress(d: Drawn, kind: string, c: { id: number; state: Creature['state'] }, drawn: ReturnType<typeof wildPose>, now: number, x: number, y: number, look?: Dir): boolean {
    // a body the chaser moves shows the view its own heading gives; any other takes the step it walks along
    const face = look ? { dir: look } : viewOfHeading(drawn.heading, d.dir);
    if (face) d.dir = face.dir;
    const walkTiles = THINK_MS / this.b.params.walk_step_ms;
    const { verb, found, dip } = wildSheet(this.b.sprites as CreatureSprites, kind, drawn.pose, c.state, d.dir, wildRuns(drawn.tiles, this.b.params.walk_step_ms));
    if (!found) return dip;
    if (verb !== d.verb) {
      d.verb = verb;
      d.start = now;
    }
    if (d.key !== found.key) {
      retex(d.spr, found.key, 0);
      d.spr.setOrigin(0.5, found.anchor[1] / found.h);
      d.key = found.key;
    }
    const quick = verb === 'walk' && drawn.tiles > walkTiles ? walkTiles / drawn.tiles : 1;
    // an idle sheet standing in for a pose it does not draw is held on its first frame
    const elapsed = verb === 'idle' ? (drawn.pose === 'idle' ? wildIdleElapsed(c.id, now, found) : 0) : now - d.start;
    // a walk with a measured step goes by the ground covered, not by the clock
    const step = verb === 'walk' ? PLANTED_STEP[kind] : undefined;
    d.stride = step ? strideOn(d.stride, [x, y], now, step, baseOf(d.spr)) : undefined;
    const frame = d.stride ? creatureFrame(d.stride.poses * found.frame_ms, found) : creatureFrame(elapsed, { ...found, frame_ms: found.frame_ms * quick });
    d.spr.setFrame(frame).setFlipX(found.flip);
    // the place is free at the screen's pixel; the drawing stays on the art grid (the owner, 15.12: free motion, a body drawn in art pixels)
    const zoom = this.scene.cameras.main.zoom;
    d.spr.setPosition(atDevice(creatureX(x, found, baseOf(d.spr)), zoom), atDevice(y + (dip ? 0.75 : 0), zoom));
    return dip;
  }
}
