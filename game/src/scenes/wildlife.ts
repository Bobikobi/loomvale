/**
 * The valley's animals on the screen (public #916): the kernel steps them (`wildStep`, DECISIONS 2026-11-27) in a world this layer
 * holds for the session, and each one shown is drawn from its kind's sheets in the kit (`creature_clip`), the sheet of its heading,
 * walk while it moves (run, where the kit has that sheet, while it flees), an individual idle rhythm while it stands, and graze, drink or alert where the kit has that sheet, following
 * the drawn wolf (DECISIONS 2026-11-27 "The drawn wolf stands in the valley"). A kind whose sheets are not all loaded draws its still (`still_of`) when the kit has one, else nothing; a sheet that lands
 * in the kit later is picked up with no code change. Display only: every rule is the kernel's.
 */
import type * as Phaser from 'phaser';
import { type Bundle, type Creature, type PublicState, THINK_MS, type WildEvent, type WildSense, type WildWorld, wildBlow, wildNoise, wildShown, wildStep, wildThunder, wildWorld } from '@game/kernel';
import { NEAREST } from '../audio/nature-schedule';
import type { HeardAnimal } from '../audio/wild-calls';
import type { Caster } from '../cast-layer';
import { type CreatureSprites, DRINK_MUZZLE, PLANTED_STEP, type Stride, creatureClipFor, creatureFrame, creaturePoint, creatureSheets, creatureX, strideOn, viewOfHeading } from '../clips';
import { T } from '../config';
import { offTheGround } from '../idle-air';
import type { Dir } from '../input';
import { baseOf, baseScale, kitSprite, retex, setRel } from '../kitart';
import { windSample, type WindAt } from '../wind-field';
import type { Crown } from '../painted-wild';
import { BIRD_HEIGHT, isWildBird, type WildEased, type WildFlight, type WildTurn, type WildVerb, crownOver, wildCrownPlacement, wildDrawnAt, wildFlightAt, wildFlightEase, wildFlightLift, wildFlightPlacement, wildFlightSettle, wildGridPx, wildIdleElapsed, wildPose, wildRoofPlacement, wildSheet, wildRuns, wildSplitSheets, wildTurnDir, roeLastDrop, roofCrowCrouch, type DrinkPoint } from '../wild-view';
import { atDevice, CARDS, type Chaser, chase, leanOn, moving, viewDir, walkCap } from '../wild-motion';

interface Drawn {
  spr: Phaser.GameObjects.Sprite;
  dir: Dir;
  verb: WildVerb;
  start: number;
  key?: string;
  stride?: Stride;
  drinkPoint?: DrinkPoint;
  crowAt?: number;
  crouch?: number;
  flight?: WildFlight;
  turn?: WildTurn;
  ease?: WildEased & { t: number };
  caster?: Caster;
  /** the tree tile a bird's flight goes up to or came out of, while it is near it */
  crown?: readonly [number, number];
  /** the tile of the roof seat a bird goes up to, sits on or came off, while it is near it; `left` once it is off it */
  roof?: { tile: readonly [number, number]; left: boolean };
  /** the drawn body's chase of the kernel's place (wild-motion.ts), for the kinds it is on for */
  body?: Chaser;
  /** the scene clock the body was last stepped at */
  bodyAt?: number;
  /** how far from its tile's own point the body is aimed, in tiles: its place before the trunk of the tree it shelters at */
  lean?: [number, number];
  /** the kernel's interpolated place the body chased this frame, in tiles: what the leash is held against (a test and the clip log read it) */
  aim?: [number, number];
}

/** The kinds whose drawn body follows its card (wild-motion.ts): the rest keep the kernel's place as it is. Each kind joins when its clip has passed the gate. */
export const MOTION_ON: ReadonlySet<string> = typeof location !== 'undefined' && /[?&]motion=off\b/.test(location.search) ? new Set() : new Set(['core/hare', 'core/roe']);

type Look = { sheets: true; first: string; flightLeadMs: number } | { still: string };

/** A shown animal where it is drawn now, in tiles: what the hunt's target points at. */
export interface ShownAnimal {
  spot: number;
  kind: string;
  /** the whole tile it stands on in the kernel */
  tile: [number, number];
  /** where it is drawn, fractional */
  at: [number, number];
  state: string;
  /** a bird up on a roof, or on its way to one */
  roof?: true;
}

export class WildLife {
  private world: WildWorld;
  private readonly localWind = windSample();
  private readonly peckLeft: ReturnType<typeof creatureClipFor>;
  private readonly peckRight: ReturnType<typeof creatureClipFor>;
  private readonly drawn = new Map<number, Drawn>();
  /** the dry tiles the world holds now, by reference: the land gives the same list until its water is read */
  private dryNow?: readonly number[];
  /** per kind: 'sheets' when every sheet loaded, the still's key, or none */
  private readonly looks = new Map<string, Look | undefined>();
  /** the birds out of sight in a crown, by spot: the tree tile each comes out of */
  private readonly perched = new Map<number, readonly [number, number]>();
  private readonly grounds = new WeakMap<Phaser.GameObjects.GameObject, readonly [number, number]>();
  /** the brain's events of the last steps, for a sound or a test */
  readonly events: WildEvent[] = [];
  /** the animals that took to flight since `heardNear` last asked */
  private readonly fled = new Set<number>();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly b: Bundle,
    /** registers a new image as a walking caster of the shadow layer */
    private readonly onSprite: (spr: Phaser.GameObjects.Sprite) => Caster | undefined,
    private readonly drawnFlight = true,
    /** the tiles a walking animal never enters (painted-wild.ts), when the land is a painted one */
    private readonly shut?: readonly number[],
    /** the water tiles a swimmer never enters (painted-wild.ts dryTiles), when the land is a painted one: asked each update, since the land's water is read after its first light */
    private readonly dry?: () => readonly number[],
    /** a muzzle comes down to drink at this world point, heading left (-1) or right (+1): a painted land lays a ring there when it is at the water */
    private readonly drinks?: (x: number, y: number, toward: number, last?: boolean) => void,
    /** the trees an animal shelters at from the rain, by their tile (painted-wild.ts crownTiles), when the land is a painted one */
    private readonly crowns?: ReadonlyMap<number, Crown>,
    /** the places on the land's roofs a bird sits at, by their tile (painted-wild.ts roofTiles) */
    private readonly roofs?: ReadonlyMap<number, Crown>,
    private readonly wind?: WindAt,
  ) {
    this.world = this.fresh();
    const sprites = b.sprites as CreatureSprites;
    this.peckLeft = wind && creatureClipFor(sprites, 'core/crow', 'graze', 'left');
    this.peckRight = wind && creatureClipFor(sprites, 'core/crow', 'graze', 'right');
  }

  private fresh(): WildWorld {
    return wildWorld(this.b, this.shut, this.dry?.(), this.crowns && [...this.crowns.keys()], this.roofs && [...this.roofs.keys()]);
  }

  /** A new session or a load: the world starts again at its anchors, which is what a long gap gives anyway. */
  reset(): void {
    this.world = this.fresh();
    this.perched.clear();
    this.fled.clear();
    for (const d of this.drawn.values()) this.hide(d);
  }

  /** The kernel's world, read only: the e2e and the tests read the animals' tiles from it. */
  get state(): Readonly<WildWorld> {
    return this.world;
  }

  /** One blow of the axe or the pick on `tile` at game ms `tick` (#2009): an animal near enough lifts its head at the first, and knows the ones that follow. */
  blow(tile: readonly [number, number], tick: number): void {
    wildBlow(this.b, this.world, [tile[0], tile[1]], tick);
  }

  /** A stone, a trunk or a broken rock came down on `tile` at game ms `tick`: every animal near enough hears it at its next think (#923, #2009), a hare of them goes to ground. */
  noise(tile: readonly [number, number], tick: number): void {
    wildNoise(this.world, [tile[0], tile[1]], tick);
  }

  /** One roll reached the valley. */
  thunder(distanceMetres: number, tick: number): void {
    wildThunder(this.world, distanceMetres <= NEAREST.metres, tick);
  }

  /** Whether more than a second passed since the last step: a waking, a night slept through. The weather of now is wanted before the next one, which settles every animal at once. */
  behind(tick: number): boolean {
    return this.world.pulse < 0 || tick - this.world.pulse * this.b.params.wild.tick_ms > 1000;
  }

  /** Steps the kernel's world to game ms `tick` and places every animal; `now` is the scene's clock for the sheets' frames. */
  update(state: PublicState, sense: WildSense, tick: number, now: number): void {
    const dry = this.dry?.();
    if (dry && dry !== this.dryNow) this.world.dry = [...(this.dryNow = dry)];
    const ev = wildStep(this.b, this.world, state, sense, tick);
    if (ev.length) {
      for (const e of ev) if (e.e === 'flee') this.fled.add(e.id);
      this.events.push(...ev);
      if (this.events.length > 64) this.events.splice(0, this.events.length - 64);
    }
    for (const a of this.world.animals) {
      const show = wildShown(a);
      let d = this.drawn.get(a.spot);
      if (!show) {
        if (d?.spr.visible) this.hide(d);
        if (a.stepped && a.c.state === 'ROOST' && a.c.cover) this.perched.set(a.spot, a.c.cover);
        else this.perched.delete(a.spot);
        continue;
      }
      const look = this.lookOf(a.kind);
      if (!look) continue;
      if (!d) {
        const key = 'still' in look ? look.still : look.first;
        const spr = kitSprite(this.scene, 0, 0, key, 0).setOrigin(0.5, 1);
        d = { spr, dir: 'down', verb: 'idle', start: now };
        this.drawn.set(a.spot, d);
        d.caster = this.onSprite(spr);
      }
      const drawn = wildDrawnAt(a, tick);
      let pose = wildPose(a, drawn, tick);
      let view: Dir | undefined;
      const card = MOTION_ON.has(a.kind) ? CARDS[a.kind] : undefined;
      if (card) {
        // the body chases the kernel's place (held within half a tile of it); while it still moves it shows a walk, facing where it heads
        // a walk is never drawn faster than the kind's paws hold the ground (a run, a flight, has no planted step to hold)
        const walking = a.c.state !== 'FLEE' && !wildRuns(drawn.tiles, this.b.params.walk_step_ms);
        const dt = d.bodyAt === undefined ? 0 : now - d.bodyAt;
        d.lean = leanOn(d.lean, this.leanOf(a.c), dt);
        d.aim = [pose.at[0] + d.lean[0], pose.at[1] + d.lean[1]];
        d.body = chase(d.body, d.aim, dt, card, undefined, walking ? walkCap(a.kind) : undefined);
        d.bodyAt = now;
        const run = moving(d.body);
        view = run ? (d.dir = viewDir(d.body.heading, d.dir)) : undefined;
        pose = { ...pose, at: d.body.at, pose: run && pose.pose === 'idle' ? 'walk' : pose.pose, ...(run ? { heading: [Math.cos(d.body.heading), Math.sin(d.body.heading)] as [number, number] } : {}) };
      } else d.body = undefined;
      const x = (pose.at[0] + 0.5) * T;
      const y = (pose.at[1] + 1) * T;
      let dip = pose.pose === 'lowered';
      d.spr.setDepth(Math.round((pose.at[1] + 1) * T));
      const out = this.perched.get(a.spot);
      if (out) this.perched.delete(a.spot);
      if ('sheets' in look) dip = this.dress(d, a.kind, a.c, out, pose, drawn, a.last, tick, now, look.flightLeadMs, view);
      else d.spr.setPosition(atDevice(x, this.scene.cameras.main.zoom), atDevice(y + (dip ? 0.75 : 0), this.scene.cameras.main.zoom));
      setRel(d.spr, 1, dip ? 0.91 : 1);
      d.spr.setVisible(true);
    }
  }

  /** Where one at its tree stands from its tile's own point: before the trunk, under the leaves, as the land's drawing has them. */
  private leanOf(c: Pick<Creature, 'at' | 'cover' | 'state'>): readonly [number, number] {
    const home = c.state !== 'FLEE' && c.cover && c.cover[0] === c.at[0] && c.cover[1] === c.at[1];
    return (home && this.crowns?.get(c.at[1] * this.b.map.width + c.at[0])?.lean) || [0, 0];
  }

  /** The foot of a drawn flight for the night pool, even when the cast layer is off. */
  flightGround(spr: Phaser.GameObjects.GameObject): readonly [number, number] | undefined {
    return this.grounds.get(spr);
  }

  private setFlightGround(d: Drawn, ground?: readonly [number, number], lift = 0): void {
    if (ground) this.grounds.set(d.spr, ground);
    else this.grounds.delete(d.spr);
    // the grass that grows where a roof is drawn over it does not hide the feet of a bird up there
    if (d.roof && ground && lift > 0) offTheGround.add(d.spr);
    else offTheGround.delete(d.spr);
    if (d.caster) {
      d.caster.ground = ground;
      d.caster.lift = lift;
    }
  }

  private hide(d: Drawn): void {
    d.spr.setVisible(false);
    d.drinkPoint = undefined;
    if (d.crouch) d.spr.scaleY = baseOf(d.spr);
    d.crowAt = d.crouch = undefined;
    d.flight = d.ease = d.turn = d.crown = d.roof = d.lean = undefined;
    this.setFlightGround(d);
  }

  /** The sprites of the animals drawn now (the night's pool lights those a light reaches by their normal maps, #1204). */
  sprites(): Phaser.GameObjects.Sprite[] {
    const out: Phaser.GameObjects.Sprite[] = [];
    for (const d of this.drawn.values()) if (d.spr.visible) out.push(d.spr);
    return out;
  }

  /** The animals drawn within their kind's `reach` of a point (tiles) and those of them that fled since the last time; one farther off costs a subtraction, and one that is not drawn has no sound. */
  heardNear(x: number, y: number, reach: (kind: string) => number): { near: HeardAnimal[]; fled: HeardAnimal[] } {
    const near: HeardAnimal[] = [];
    const fled: HeardAnimal[] = [];
    const tick = this.world.pulse * this.b.params.wild.tick_ms;
    for (const a of this.world.animals) {
      const far = reach(a.kind);
      if (far <= 0) continue;
      // one that bolts already stands where its run ends, farther off than it is drawn
      const bolts = this.fled.has(a.c.id);
      if ((!bolts && (Math.abs(a.c.at[0] + 0.5 - x) > far || Math.abs(a.c.at[1] + 0.5 - y) > far)) || !wildShown(a)) continue;
      const { at } = wildDrawnAt(a, tick);
      const heard: HeardAnimal = { kind: a.kind, at: [at[0] + 0.5, at[1] + 0.5] };
      near.push(heard);
      if (bolts) fled.push(heard);
    }
    this.fled.clear();
    return { near, fled };
  }

  /** The animals shown now, nearest first to a tile. */
  shown(near?: readonly [number, number]): ShownAnimal[] {
    const out: ShownAnimal[] = [];
    const tick = this.world.pulse * this.b.params.wild.tick_ms;
    for (const a of this.world.animals) {
      if (!wildShown(a)) continue;
      const { at } = wildDrawnAt(a, tick);
      const [lx, ly] = this.drawn.get(a.spot)?.lean ?? [0, 0];
      out.push({ spot: a.spot, kind: a.kind, tile: [a.c.at[0], a.c.at[1]], at: [at[0] + lx, at[1] + ly], state: a.c.state, ...(a.c.roof ? { roof: true as const } : {}) });
    }
    if (near) {
      const d = (s: ShownAnimal) => (s.tile[0] - near[0]) ** 2 + (s.tile[1] - near[1]) ** 2;
      out.sort((p, q) => d(p) - d(q) || p.spot - q.spot);
    }
    return out;
  }

  /** How a kind is drawn: its sheets when every one loaded (all or none, as the wolf), else its still, else nothing. */
  private lookOf(kind: string): Look | undefined {
    if (this.looks.has(kind)) return this.looks.get(kind);
    const sprites = this.b.sprites as CreatureSprites;
    const keys = creatureSheets(sprites, kind);
    const textures = this.scene.textures;
    const { runs, base } = wildSplitSheets(keys, (k) => isWildBird(kind) && sprites[k]?.creature_clip?.verb === 'run');
    let look: Look | undefined;
    if (base.length > 0 && base.every((k) => textures.exists(k))) {
      const run = this.drawnFlight ? runs.find((k) => textures.exists(k)) : undefined;
      const clip = run ? sprites[run]?.creature_clip : undefined;
      look = { sheets: true, first: base[0]!, flightLeadMs: clip ? (clip.lead ?? 0) * clip.frame_ms : 0 };
    } else {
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
   * first frame as it enters that pose. A bird just come `out` of the crown over a tile is on the wing already. Its feet on (x, y). Says whether the code lowers the head: a head that should be down
   * and has no sheet for it.
   */
  private dress(d: Drawn, kind: string, c: Pick<Creature, 'id' | 'state' | 'cover' | 'roof' | 'at' | 'way' | 'drink' | 'thunderUp'>, out: readonly [number, number] | undefined, pose: ReturnType<typeof wildPose>, path: ReturnType<typeof wildDrawnAt>,
    last: number, tick: number, now: number, flightLeadMs: number, view?: Dir): boolean {
    const sprites = this.b.sprites as CreatureSprites;
    if (isWildBird(kind)) {
      const seat = c.roof ? c.cover : undefined;
      if (seat) d.roof = { tile: seat, left: false };
      else if (d.roof) d.roof.left = true;
      // the think that brings it to its seat ends the flight, as the last one does over the ground
      const sits = !!seat && !c.way?.length && !!d.flight;
      // a short way down is flown within the one think that ends it: the flight begins all the same
      const off = !!d.roof?.left && !d.flight && path.tiles > 0;
      d.flight = wildFlightAt(d.flight, sits ? 'IDLE' : off ? 'ROOST' : c.state, last, path, tick, now, flightLeadMs, (heading) => {
        const stand = creatureClipFor(sprites, kind, 'idle', viewOfHeading(heading, d.dir)?.dir ?? d.dir);
        return stand ? BIRD_HEIGHT[kind][stand.view] * baseScale(stand.key) : 0;
      }, !!out);
      const to = c.state === 'ROOST' && !c.roof ? c.cover : undefined;
      d.crown = d.flight ? to ?? out ?? d.crown : undefined;
      // off the roof and down, or never up: the ground is its place again
      if (d.roof?.left && !d.flight && (c.at[0] !== d.roof.tile[0] || c.at[1] !== d.roof.tile[1])) d.roof = undefined;
    }
    // a body the chaser moves shows the view its own heading gives; any other takes the step it walks along
    const walkDir = view ?? viewOfHeading(pose.heading, d.dir)?.dir ?? d.dir;
    // a bird turns to its flight's way through the side view, never in one frame (a standing bird facing away takes off facing the other way)
    if (!d.flight) {
      d.turn = undefined;
      // the flight is over but the drawn point is still behind the path's end: it goes on to the end, not in one step
      const settled = d.ease && wildFlightSettle(d.ease, path.at, now - d.ease.t);
      d.ease = settled ? { ...settled, t: now } : undefined;
    }
    let flightDir: Dir | undefined;
    if (d.flight) {
      // the drawn point rounds the kernel's square corners, and the view follows the way the point moves
      d.ease = { ...wildFlightEase(d.ease, path.at, d.flight.heading, d.ease ? now - d.ease.t : 0), t: now };
      const want = viewOfHeading(d.ease.heading, d.dir)?.dir ?? d.dir;
      if (d.turn?.to !== want) d.turn = { from: d.turn ? wildTurnDir(d.turn, now) : d.dir, to: want, start: now };
      flightDir = wildTurnDir(d.turn!, now);
    }
    const run = flightDir && creatureClipFor(sprites, kind, 'run', flightDir);
    const flight = run && this.scene.textures.exists(run.key) ? run : undefined;
    d.dir = flight && flightDir ? flightDir : walkDir;
    const walkTiles = THINK_MS / this.b.params.walk_step_ms;
    const sheet = wildSheet(sprites, kind, pose.pose, c.state, d.dir, wildRuns(pose.tiles, this.b.params.walk_step_ms), flight);
    const { verb, dip } = sheet;
    let { found } = sheet;
    if (!flight && this.grounds.has(d.spr)) this.setFlightGround(d);
    if (!found) {
      d.drinkPoint = undefined;
      return dip;
    }
    let crouchFrame: number | undefined;
    const wasCrouching = d.crouch;
    if (this.wind && kind === 'core/crow') {
      const seat = !d.flight && !d.ease && c.roof && verb === 'idle' && pose.pose === 'idle' ? c.cover : undefined;
      const roof = seat && this.roofs?.get(seat[1] * this.b.map.width + seat[0]);
      const peck = d.dir === 'left' ? this.peckLeft : d.dir === 'right' ? this.peckRight : undefined;
      if (roof && peck && this.scene.textures.exists(peck.key)) {
        const wind = this.wind(roof.x * T, roof.y * T, this.localWind);
        d.crouch = roofCrowCrouch(d.crouch ?? 0, peck.flip ? 1 : -1, wind.x, now - (d.crowAt ?? now));
        d.crowAt = now;
        if (d.crouch >= 0.18) {
          found = peck;
          // Hold the first low pose. The later frames repeat the peck.
          crouchFrame = d.crouch >= 0.5 ? 1 : 0;
        }
      } else d.crouch = d.crowAt = undefined;
    }
    const began = verb !== d.verb;
    if (began) {
      d.verb = verb;
      d.start = now;
    }
    if (d.key !== found.key) {
      retex(d.spr, found.key, 0);
      d.spr.setOrigin(0.5, found.anchor[1] / found.h);
      d.key = found.key;
    }
    const quick = verb === 'walk' && pose.tiles > walkTiles ? walkTiles / pose.tiles : 1;
    // an idle sheet standing in for a pose it does not draw is held on its first frame
    const elapsed = verb === 'idle' ? (pose.pose === 'idle' ? wildIdleElapsed(c.id, now, found) : 0) : now - (flight ? d.flight!.start : d.start);
    const [tx, ty] = d.ease ? d.ease.at : pose.at;
    const x = (tx + 0.5) * T;
    const y = (ty + 1) * T;
    // a walk with a measured step goes by the ground covered, not by the clock
    const step = verb === 'walk' ? PLANTED_STEP[kind] : undefined;
    d.stride = step ? strideOn(d.stride, [x, y], now, step, baseOf(d.spr)) : undefined;
    const frame = d.stride ? creatureFrame(d.stride.poses * found.frame_ms, found) : creatureFrame(elapsed, { ...found, frame_ms: found.frame_ms * quick });
    d.spr.setFrame(crouchFrame ?? frame).setFlipX(found.flip);
    if (d.crouch || wasCrouching) {
      // Match the height across the sheet change at the planted feet (20 px upright, 16 px low).
      const height = crouchFrame === 1 ? 16 : 20;
      d.spr.scaleY = d.crouch ? baseOf(d.spr) * (20 - 4 * d.crouch) / height : baseOf(d.spr);
    }
    // the place is free at the screen's pixel (the owner, 15.12: free motion); the drawing stays on the art grid. A bird in flight, and settling from it, is placed unrounded
    const zoom = this.scene.cameras.main.zoom;
    const at4 = (v: number) => (flight || d.ease ? wildGridPx(v, true) : atDevice(v, zoom));
    let bodyX = at4(creatureX(x, found, baseOf(d.spr)));
    if (flight) {
      const height = wildFlightLift(d.flight, tick, now, flightLeadMs, flight.frame_ms);
      let place = wildFlightPlacement(x, y, height);
      if (d.crown && height > 0) {
        const [cx, cy] = d.crown;
        const by = wildCrownPlacement(x, place, this.crowns?.get(cy * this.b.map.width + cx) ?? crownOver(d.crown), d.crown, height / d.flight!.height, T);
        bodyX += by.x - x;
        place = by;
        // one that came out has left the tree behind
        if (by.near === 0 && !(c.state === 'ROOST' && c.cover)) d.crown = undefined;
      }
      const roof = d.roof && this.roofs?.get(d.roof.tile[1] * this.b.map.width + d.roof.tile[0]);
      if (roof) {
        // it leaves the ground, and comes back to it, with the flight's own rise and settling; at the roof's end of the flight it is up already
        const rise = wildFlightLift({ ...d.flight!, end: undefined }, tick, now, flightLeadMs, flight.frame_ms);
        const up = d.roof!.left ? (rise > 0 ? height / rise : 1) : rise / d.flight!.height;
        const by = wildRoofPlacement(x, y, place, roof, d.roof!.tile, up, T);
        bodyX += by.x - x;
        place = by;
        if (d.roof!.left && by.near === 0) d.roof = undefined;
      }
      d.spr.setPosition(bodyX, place.y).setDepth(place.depth);
      this.setFlightGround(d, place.ground, place.lift);
    } else {
      const roof = d.roof && this.roofs?.get(d.roof.tile[1] * this.b.map.width + d.roof.tile[0]);
      if (roof) {
        const by = wildRoofPlacement(x, y, wildFlightPlacement(x, y, 0), roof, d.roof!.tile, 1, T);
        d.spr.setPosition(at4(bodyX + by.x - x), at4(by.y)).setDepth(by.depth);
        this.setFlightGround(d, by.ground, by.lift);
      } else d.spr.setPosition(bodyX, at4(y + (dip ? 0.75 : 0)));
    }
    if (this.drinks && began) {
      if (d.drinkPoint) {
        const quietEnd = c.thunderUp === undefined && (c.state === 'IDLE' || (c.state === 'DRINK' && !!c.drink && !c.drink.water));
        const drop = roeLastDrop(d.drinkPoint, verb, quietEnd, MOTION_ON.has(kind));
        if (drop) this.drinks(drop.x, drop.y, drop.toward, true);
        d.drinkPoint = undefined;
      }
      const muzzle = verb === 'drink' && found.view === 'left' ? DRINK_MUZZLE[kind] : undefined;
      if (muzzle) {
        const at = creaturePoint(x, y, found, muzzle, baseOf(d.spr));
        const toward = found.flip ? 1 : -1;
        this.drinks(at.x, at.y, toward);
        if (kind === 'core/roe') d.drinkPoint = { ...at, toward };
      }
    }
    return dip;
  }
}
