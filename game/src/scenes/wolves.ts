import * as Phaser from 'phaser';
import { type Bundle, type GameEvent, type Hazard, isNight, windowOpen } from '@game/kernel';
import { app } from '../app';
import { sound, type Heard, type Owner } from '../audio';
import { RICH, T } from '../config';
import { type Caster } from '../cast-layer';
import { type NormalMaps } from '../normal-maps';
import { NIGHT_LAYERS } from '../light';
import { type Dir } from '../input';
import { type EffectLayer } from '../effect-layer';
import { EFFECTS } from '../effects';
import { BESIDE_LAG, besideDepth } from '../prop-depth';
import { type WildTurn, wildTurnDir } from '../wild-view';
import { type GameSession } from '../session-surface';
import { DRAWN_EYE_AT, headLowAt, type Run, type Spot, WOLF_EYES, bangAt, denHeading, flareAt, huntGround, wolfDrawn, wolfDrawnAt, wolfGlowShown } from '../predator';
import { type Bites, nextBiteAt } from '../telegraph';
import { BITE_EYE, BITE_FRAMES, LAND_HOLD_MS, LEAP_COVERS_MS, TRAIL_MS, airborne, type BitePlan, dropUnstarted, DUST_FROM, holdBite, SINK_PX, SNAP, SNAP_LEAD_MS, WARN_AHEAD_MS, snapAt, biteLead, dueNow, feintAt, leapAt, leapLift, planFor, restBeside, sinkMs, standRow, timingOf, trailShape } from '../bite-plan';
import { type FightOn } from '../fight-on';
import { blowOf, crouchHeld, sinking, windingUp } from '../fight-feel';
import { hitstopMs } from '../feel';
import { frameTime } from '../frame-time';
import { PLANTED_STEP, type Stride, type WalkWatch, creatureFrame, strideOn, besideNow, besideStand, biteStand, easeBack, clipFrame, creatureClipFor, creaturePoint, creatureSheets, creatureX, leapSide, ROOT_EASE_MS, rootHeld, rootShift, viewOfHeading, type CreatureSprites, type FoundCreature } from '../clips';
import { ART_PX } from '../walking';
import { baseOf, feetBelow, kitSprite, retex } from '../kitart';
import { litInPainted, offTheGround } from '../idle-air';

/** How long the answer to whether something covers a wolf's eye is kept while nothing it was asked for has changed, in ms (gazeCovered). */
const GAZE_ASK_MS = 250;

/**
 * the hazard props (G30-G35): a wolf asleep by day and awake at night, a pit that shows at every hour, a trap that shows only by day;
 * a walking wolf's eyes, their glow and their flare, and its run while it hunts
 */
export interface WorldHazard {
  spr: Phaser.GameObjects.Sprite;
  kind: string;
  rule?: Hazard;
  eyes?: Phaser.GameObjects.Image;
  halo?: Phaser.GameObjects.Image;
  flare?: Phaser.GameObjects.Image;
  /** the drawn wolf's eye as a red point over the dark of night (#847): the sheet's own eye is a pixel or two, and the shade takes it */
  gaze?: Phaser.GameObjects.Image;
  /** the last answer to whether something in front covers that eye, and what it was asked for (`gazeCovered`) */
  over?: { x: number; y: number; depth: number; pieces: number; at: number; yes: boolean };
  run?: Run;
  /** the drawn creature this hazard shows when its sheets loaded (#847): its id, where its feet stand when it stands, and what it plays now */
  creature?: string;
  home?: { x: number; y: number };
  art?: {
    watch: WalkWatch; dir: Dir;
    /** the way it looks when nothing calls it, and the turn its picture is in: a half turn goes through the front (`wildTurnDir`) */
    rest: Dir; turn?: WildTurn;
    verb: 'walk' | 'idle'; start: number; stride?: Stride; key?: string; found?: FoundCreature; foot?: { x: number; y: number };
    /** the bite playing now (its sheet and when it began), and the root shift it left in world units, held until it backs off at `freed` */
    bite?: { found: FoundCreature; start: number; plan: BitePlan; stop: number; warn?: boolean; contact?: boolean; landed?: boolean };
    /** a feint under way before the leap: its crouch, its wait and its circle (bite-plan.ts) */
    feint?: { found: FoundCreature; start: number; plan: BitePlan };
    /** the number of the bite already planned in this hunt, and when the last leap or snap began (the kernel's hurt starts one only when none was planned) */
    planned?: number;
    lastLeap?: number;
    /** a wind-up the wolf draws no crouch for (`crouchHeld`), whether it shows as the side crouch or how far it is lowered instead (`sinking`), and whether a wind-up ran at the last frame */
    held?: boolean;
    sidePose?: boolean;
    sunk?: number;
    winding?: boolean;
    /** the front snap under way, which has no sheet (`snapAt`) */
    snap?: { start: number; stop: number; contact?: boolean };
    /** the hold at the figure's blow: nothing of the wolf moves until then (feel.ts hitstopMs) */
    freezeUntil?: number;
    /** where the leap's eye has been, for its trail: world px and when */
    trail?: { x: number; y: number; t: number }[];
    root?: { shift: number; freed: number };
    /** how far the wolf is held back from the kernel's place while it hunts, so its bite ends at the player's neighbour tile (`biteStand`), easing out after */
    back?: [number, number];
    beside?: boolean;
    /** where it stood beside the player at the hunt's last frame, world px: a leap under way when the hunt ends is finished there */
    stood?: [number, number];
  };
  /** what stays of a predator by day: its den mouth and the prints along its round */
  marks?: Phaser.GameObjects.Image[];
}

export interface WolvesWorld {
  readonly scene: Phaser.Scene;
  readonly b: Bundle;
  readonly hazards: readonly WorldHazard[];
  readonly session: GameSession | undefined;
  readonly player: Phaser.GameObjects.Sprite;
  readonly time: { now: number };
  readonly game: { loop: Parameters<typeof frameTime>[0] & { delta: number } };
  readonly cameras: { main: { worldView: { x: number; y: number; right: number; bottom: number } } };
  readonly falling: boolean;
  readonly fightOn: Pick<FightOn, 'fallen'> | undefined;
  readonly walkable: Parameters<typeof huntGround>[2];
  readonly effects: Pick<EffectLayer, 'play' | 'flash'>;
  readonly noKitNormals: boolean;
  readonly normals: Pick<NormalMaps, 'here'> | undefined;
  bittenClip(): void;
  hazardHeard(id: string): Heard | undefined;
  heardAt(x: number, y: number, owner: Owner, cue?: 'landing'): Heard;
  standOnFeet(): void;
}

export class Wolves {
  /** the threat telegraph's drawn bites (NEXT.md 12 c), made with the session's bundle */
  bites: Bites | undefined;
  /** the leap's eye trail is drawn on one layer, cleared each frame (`trailEye`) */
  private trailGfx: Phaser.GameObjects.Graphics | undefined;
  /** the shadow casters of the drawn wolves, by their image: a leap raises the body and the shadow stays down (`Caster.lift`) */
  readonly wolfCast = new Map<Phaser.GameObjects.GameObject, Caster>();
  /** the player's flinch at a bite, in game px, folded into the feet's origin */
  flinch: [number, number] = [0, 0];
  /** the "!" over a predator that has just seen the player */
  bang!: Phaser.GameObjects.Image;
  /** the ground a drawn wolf runs on, and the mends and camp it was worked out for */
  wolfGround: { key: string; walk: (x: number, y: number) => boolean } | undefined;
  /** the wolf that bites from beside the player now (`biteBack`), sorted with them */
  private besideWolf: WorldHazard | undefined;
  /** the dust its landing threw up and the row it lies on, sorted with them too while it lasts; no row when the wolf landed elsewhere */
  private besideDust: Phaser.GameObjects.Image | undefined;
  private dustRow: number | undefined;
  /** the drawn creatures of the hazards whose light maps were asked for, each with its sheets (`askWolves`) */
  readonly wolfSheets = new Map<string, readonly string[]>();

  constructor(private readonly world: WolvesWorld) {}

  resetHunt(): void {
    for (const h of this.world.hazards) {
      h.run = undefined;
      // a leap under way in the last game does not hold the wolf where that game had it
      if (h.art) h.art.back = h.art.stood = h.art.beside = undefined;
    }
    this.besideWolf = undefined;
  }

  /** A wolf beside the player stands on the row of their soles and lies under them. The wolf is placed before the player moves in a frame, so it is asked again each time they are sorted. */
  sortBeside(): void {
    const h = this.besideWolf;
    if (h?.art?.foot && h.art.beside) h.spr.setDepth(this.underPlayer(h.art.foot.y));
    if (this.dustRow === undefined) return;
    if (this.besideDust?.active) this.besideDust.setDepth(this.underPlayer(this.dustRow));
    else this.besideDust = this.dustRow = undefined;
  }

  private underPlayer(row: number): number {
    return besideDepth(row, this.world.player.y + feetBelow(this.world.player), this.world.player.depth);
  }

  /**
   * A felled wolf goes down and stays (game feel mend 10): the kit holds no fall frames for it, so a copy of its drawn frame sinks onto its feet in
   * 120 ms (three frames at 25 a second), lies darkened and still for 1.1 s, then fades over 500 ms. Under reduced motion it lies as it was and fades.
   * Its hazard is shut on this copy right after, which hides the sprite itself; the copy is the body.
   */
  wolfCollapse(id: string): void {
    const h = this.world.hazards.find((x) => x.rule?.id === id);
    const spr = h?.spr;
    if (!h || !spr?.visible) return;
    const ghost = kitSprite(this.world.scene, spr.x, spr.y, spr.texture.key, spr.frame.name).setOrigin(spr.originX, spr.originY).setScale(spr.scaleX, spr.scaleY).setFlip(spr.flipX, spr.flipY).setDepth(spr.depth);
    const reduced = document.documentElement.dataset.motion === 'reduced';
    // the live wolf goes on this very frame, its eye and glow with it: the copy is the one wolf from here on
    spr.setVisible(false);
    h.eyes?.setVisible(false);
    h.halo?.setVisible(false);
    h.gaze?.setVisible(false);
    const done = (): void => void ghost.destroy();
    const lie = reduced ? 0 : 120;
    if (!reduced) {
      this.world.scene.tweens.add({ targets: ghost, scaleY: spr.scaleY * 0.4, scaleX: spr.scaleX * 1.08, duration: lie, ease: 'Quad.easeIn' });
      ghost.setTint(0x8a8a8a);
    }
    this.world.scene.tweens.add({ targets: ghost, alpha: 0, delay: lie + 1100, duration: 500, onComplete: done });
  }

  /** Beat 4 of the telegraph: each `hurt` from a predator starts one drawn bite, and the health meter shows it. */
  biteDrawn(events: readonly GameEvent[]): void {
    const t = this.world.b.params.hazard.predator.telegraph;
    if (!this.bites || !t) return;
    const fresh = this.bites.take(events, this.world.time.now);
    if (fresh.length === 0) return;
    app.ui.meterHit(t.hit_ms);
    this.world.bittenClip();
    for (const bite of fresh) if (!this.leap(bite.id)) sound.sfx('snap', { heard: this.world.hazardHeard(bite.id) });
  }

  /**
   * The drawn wolf's leap at a bite the kernel tells (DECISIONS 2026-11-22), when none was planned ahead (`planBite` starts it early, so
   * its contact falls on this `hurt`). Only the side sheets exist, so a player more above or below the wolf than beside it, a wolf with no
   * bite sheet and reduced motion keep the code lunge (`Bites.pose`). Display only. Returns whether a leap plays now or is under way.
   */
  private leap(id: string): boolean {
    const h = this.world.hazards.find((x) => x.rule?.id === id);
    const art = h?.art;
    // a wolf that keeps its den never comes to the player: a leap there would shut its jaws on nothing
    if (!h?.rule?.round || !art || !RICH.motion) return false;
    const now = this.world.time.now;
    if (art.bite || art.feint || art.snap || this.leaptNow(h, now)) return true;
    return this.startBite(h, undefined, now);
  }

  /** Whether the drawn wolf's last leap is the one a `hurt` told now belongs to. */
  private leaptNow(h: WorldHazard, now: number): boolean {
    return h.art?.lastLeap !== undefined && now - h.art.lastLeap < LEAP_COVERS_MS;
  }

  /**
   * Starts the leap's sheet on the side the player is on, from where the wolf stands; false when no sheet fits (a player above or below).
   * With no plan the kernel has told the bite already: no crouch, the sink and straight into the strike.
   */
  private startBite(h: WorldHazard, plan: BitePlan | undefined, now: number): boolean {
    const art = h.art;
    if (!art?.foot || !h.creature) return false;
    const dir = leapSide(this.world.player.x - art.foot.x, this.world.player.y - art.foot.y);
    if (!dir) return false;
    const found = creatureClipFor(this.world.b.sprites as CreatureSprites, h.creature, 'bite', dir);
    if (!found) return false;
    art.dir = dir;
    delete art.turn;
    const timing = timingOf(found);
    const shape = plan ?? { ...planFor(h.rule?.id ?? '', 0, timing), tell: sinkMs(timing) };
    art.bite = { found, start: now, plan: shape, stop: hitstopMs(RICH.motion, true), warn: plan !== undefined };
    art.lastLeap = now;
    art.trail = [];
    delete art.root;
    return true;
  }

  /**
   * Plans the drawn bite ahead of the kernel's: while a hunt runs, `lead` ms before the kernel's next bite (nextBiteAt) the wolf begins its
   * crouch or its feint, so the jaws shut on the bite's own tick and the player sees the wind-up. Each bite of the hunt gets its own plan
   * (`planFor`: a leap or a feint, the tell between the sheet's two lengths, the waits varied). `dueNow` says when.
   */
  private planBite(h: WorldHazard, s: GameSession, now: number): void {
    const art = h.art;
    const chase = s.state.player.chase;
    if (!art?.foot || !h.creature || !h.rule?.round || !chase || chase.hazard !== h.rule.id || !RICH.motion) return;
    if (art.bite || art.feint || art.snap || art.planned === chase.bites) return;
    const dir = leapSide(this.world.player.x - art.foot.x, this.world.player.y - art.foot.y);
    const found = dir ? creatureClipFor(this.world.b.sprites as CreatureSprites, h.creature, 'bite', dir) : undefined;
    if (!dir || !found) {
      // no sheet for this side: the snap, planned ahead so its draw back is seen; it starts so that its contact falls on the bite
      const left = nextBiteAt(this.world.b, chase) - s.tick;
      if (left > WARN_AHEAD_MS) return;
      art.planned = chase.bites;
      art.snap = { start: now + left - SNAP_LEAD_MS, stop: hitstopMs(RICH.motion, true) };
      art.lastLeap = now;
      return;
    }
    const timing = timingOf(found);
    const left = nextBiteAt(this.world.b, chase) - s.tick;
    const plan = dueNow(planFor(h.rule.id, chase.bites, timing), left, timing);
    if (!plan) return;
    art.planned = chase.bites;
    // found a frame or so after it fell due: it is counted from when it should have begun, so the jaws shut on the bite's tick
    const start = now - Math.max(0, biteLead(plan, timing) - left);
    if (plan.variant === 'feint') art.feint = { found, start, plan };
    else this.startBite(h, plan, start);
  }

  /** How far toward the player the planned front snap holds the wolf now (`snapAt`), and its sound at the contact; undefined with none. */
  private snapNow(h: WorldHazard, now: number): number | undefined {
    const art = h.art;
    if (!art?.snap) return undefined;
    const elapsed = now - art.snap.start;
    const reach = snapAt(elapsed, art.snap.stop);
    if (!art.snap.contact && elapsed >= SNAP_LEAD_MS) {
      art.snap.contact = true;
      sound.sfx('snap', { heard: this.world.heardAt(h.spr.x, h.spr.y, 'world') });
    }
    if (reach === undefined) delete art.snap;
    return reach;
  }

  /**
   * What each outcome of a fight does the frame it is told (fight-feel.ts `blowOf`): its sounds, and for the figure's blow that lands on a
   * drawn wolf, the wolf's picture held for the hit-stop and shown white for the flash frames. The bite's snap has one source: a leap or
   * snap drawn for it makes its own.
   */
  hitBeat(events: readonly GameEvent[]): void {
    const now = this.world.time.now;
    for (const e of events) {
      const blow = blowOf(e, RICH.motion);
      if (!blow) continue;
      const wolf = this.world.hazards.find((x) => x.rule?.id === (blow.foe ?? blow.from));
      const drawn = blow.by === 'foe' && wolf !== undefined && this.leaptNow(wolf, now);
      for (const s of blow.sounds) if (!(drawn && s.id === 'snap')) sound.sfx(s.id, { gain: s.gain });
      if (!blow.foe || !wolf?.art || !wolf.spr.visible) continue;
      wolf.art.freezeUntil = now + blow.stopMs;
      if (blow.flashMs > 0) this.world.effects.flash(wolf.spr, blow.flashMs, now);
    }
  }

  /**
   * By day a hazard shows and can be walked around: the wolf sleeps, the trap
   * and the pit are plain to see. At night the wolf is awake, the pit is drawn
   * as by day under the night's own shade, and the trap is lost in the dark
   * (G30). The hour is the kernel's, not the shade's.
   */
  showHazards(s: GameSession): void {
    const night = isNight(this.world.b, s.tick);
    for (const h of this.world.hazards) {
      const { spr, kind, rule, eyes, halo } = h;
      if (kind === 'predator') {
        // the still's two frames are asleep and awake; a drawn wolf's frames are its clip's, set as it is placed (`dressWolf`)
        const frame = night && spr.texture.frameTotal > 2 ? 1 : 0;
        if (!h.art && Number(spr.frame.name) !== frame) spr.setFrame(frame);
        const awake = rule !== undefined && windowOpen(this.world.b, rule, s.tick);
        spr.setVisible(this.wolfShown(h, s));
        eyes?.setVisible(awake);
        // a drawn wolf's glow is shown by `placePredators`, which knows whether this frame has an eye to light and where: here it is only
        // put out, or it showed for a frame where the eye had last been
        const lit = wolfGlowShown(awake, h.art?.bite !== undefined);
        halo?.setVisible(lit);
        if (h.art && !lit) h.gaze?.setVisible(false);
      } else {
        spr.setAlpha(night && kind !== 'pit' ? 0.12 : 1);
      }
    }
  }

  /** Whether a predator is drawn now: by day it is away and only its den and tracks show (`wolfDrawnAt`). */
  wolfShown(h: { rule?: Hazard; run?: Run }, s: GameSession): boolean {
    const chase = s.state.player.chase;
    // a wolf that fell in the fight is drawn by its lying copy (`wolfCollapse`) alone: one wolf in every frame, though the hunt still names it
    if (h.rule && this.world.fightOn?.fallen.has(h.rule.id)) return false;
    const awake = h.rule !== undefined && windowOpen(this.world.b, h.rule, s.tick);
    return wolfDrawnAt(awake, chase !== null && chase.hazard === h.rule?.id, h.run !== undefined);
  }

  /**
   * Draw a walking predator from the kernel's clock and round, and while the kernel's hunt names
   * it, running after the player and then back to its round (`wolfDrawn`): drawn only, as the kernel
   * keeps it on its round and bites by its own clock. The moment a predator sees the player a "!"
   * stands over it, and a walking wolf's eyes flare (`SEEN`).
   */
  placePredators(s: GameSession): void {
    const chase = s.state.player.chase;
    const since = chase ? s.tick - chase.since : -1;
    let alarmed: WorldHazard | undefined;
    let flinch: [number, number] = [0, 0];
    const now = this.world.time.now;
    this.trailGfx?.clear();
    for (const h of this.world.hazards) {
      const { spr, rule, eyes, halo, flare } = h;
      const hunting = chase !== null && chase.hazard === rule?.id;
      if (hunting && bangAt(since)) alarmed = h;
      // a menu holds the kernel's clock, so the drawn bite waits with it
      if (h.art && s.paused) holdBite(h.art, frameTime(this.world.game.loop));
      if (hunting && h.art) this.planBite(h, s, now);
      else if (h.art) {
        dropUnstarted(h.art, now);
        h.art.planned = undefined;
      }
      // a wolf that keeps its den, or any wolf with motion reduced, draws no crouch: it holds the pose on the kernel's own clock
      if (h.art) h.art.held = hunting && (!rule?.round || !RICH.motion) && crouchHeld(nextBiteAt(this.world.b, chase) - s.tick);
      if (!rule?.round) {
        // a wolf that keeps its den stands where it was put, in its idle, looking the way its place says, and at her while it hunts her (`denHeading`)
        if (h.art && h.home) {
          const den: Spot = [rule?.rect.x ?? 0, rule?.rect.y ?? 0];
          const found = this.dressWolf(h, now, den, denHeading(den, h.art.rest, hunting ? s.state.player.at : undefined), h.home.x, h.home.y);
          this.placeGaze(h, found, rule !== undefined && windowOpen(this.world.b, rule, s.tick), hunting && flareAt(since) > 0);
        }
        this.snarl(h);
        continue;
      }
      const awake = windowOpen(this.world.b, rule, s.tick);
      const drawn = wolfDrawn(this.world.b, rule, s.state, s.tick, h.run, this.huntWalk(s));
      h.run = drawn.run;
      const [x, y] = drawn.at;
      const [hx, hy] = drawn.heading;
      const bottom = (y + 1) * T;
      // a bite drawn (the telegraph's act): the wolf lunges at the player and the player flinches away, once
      const pose = hunting && this.bites ? this.bites.pose(rule.id, this.world.time.now, RICH.motion) : undefined;
      const [ux, uy] = this.towardPlayer(x, y);
      if (pose) flinch = [ux * pose.flinch, uy * pose.flinch];
      // the leap is the sheet's own and the planned snap has its own path: no code lunge over either, nor after one for the same bite
      const leapt = h.art?.bite !== undefined || this.leaptNow(h, now);
      const snapped = this.snapNow(h, now);
      const reach = snapped ?? (pose && !leapt ? pose.lunge : 0);
      const lx = ux * reach;
      const ly = uy * reach;
      const [bx, by] = this.biteBack(h, hunting, (x + 0.5) * T, bottom, drawn.heading);
      const px = Math.round((x + 0.5) * T + bx + lx);
      const py = standRow(bottom + by + ly, h.art?.beside === true);
      if (h.art) {
        // the drawn wolf (#847): the sheet of its heading, walk while it moves and idle while it stands; the glow sits on its own eye
        const found = this.dressWolf(h, now, drawn.at, drawn.heading, px, py);
        spr.setDepth(h.art.foot?.y ?? py).setVisible(this.wolfShown(h, s));
        if (hunting) this.besideWolf = h;
        this.sortBeside();
        this.snarl(h);
        this.placeGaze(h, found, awake, hunting && flareAt(since) > 0);
        continue;
      }
      spr.setPosition(px, py).setDepth(py).setVisible(this.wolfShown(h, s));
      if (!eyes) continue;
      const faceY = spr.y - spr.displayHeight * 0.55;
      // steady at full strength while awake (the owner's pick): no pulse, no blink
      eyes.setPosition(Math.round(spr.x + hx * 4), Math.round(faceY + hy * 3)).setAngle(hx === 0 ? 0 : 90).setVisible(awake);
      halo?.setPosition(eyes.x, eyes.y).setAngle(eyes.angle).setVisible(awake);
      const flared = awake && hunting ? flareAt(since) : 0;
      flare?.setPosition(eyes.x, eyes.y).setAngle(eyes.angle).setAlpha(flared).setVisible(flared > 0);
    }
    this.markOver(this.bang, alarmed, 5);
    if (flinch[0] !== this.flinch[0] || flinch[1] !== this.flinch[1]) {
      this.flinch = flinch;
      if (!this.world.falling) this.world.standOnFeet();
    }
  }

  /**
   * The red point on a drawn wolf's own eye (one from the side, one on each of the two from the front, none from behind), larger as it sees the player. Every wolf has it, the ones
   * that keep a den too, and it stands over the valley's mist (`NIGHT_LAYERS.eye`): the body is hidden in there and the eye is the one hint of it. That depth is over the trees
   * as well, so an eye behind a crown, a wall or a body is put out (`gazeCovered`).
   */
  private placeGaze(h: WorldHazard, found: FoundCreature | undefined, awake: boolean, seen: boolean): void {
    const { art, gaze, spr } = h;
    // in the leap and the feint's crouch the sheet's own red eye shows, beside her on clear ground, and the point waits
    const leaping = art?.bite !== undefined || (art?.feint !== undefined && found === art.feint.found);
    const eye = found?.head && (DRAWN_EYE_AT[found.key.split('/').pop() ?? '']?.[Number(spr.frame.name)] ?? found.head);
    if (!found || !eye || !art?.foot || found.view === 'back' || !wolfGlowShown(awake, leaping)) {
      gaze?.setVisible(false);
      return;
    }
    const head = creaturePoint(art.foot.x, art.foot.y + (art.sunk ?? 0), found, eye, baseOf(spr));
    const x = Math.round(head.x * 4) / 4;
    const y = Math.round(head.y * 4) / 4;
    gaze
      ?.setTexture(`fx-wolf-${awake && seen ? 'seen' : 'eye'}${found.view === 'front' ? 2 : 1}`)
      .setPosition(x, y)
      .setVisible(!this.gazeCovered(h, x, y));
  }

  /**
   * Whether something that stands in front of the wolf has a pixel over its eye (from the front, over the middle between the two). An eye out of view asks nothing. The answer is
   * kept while the eye, the wolf's row and the land's pieces are the same, and GAZE_ASK_MS at the longest, so a tree that is felled or a body that walks by is seen too. It starts no
   * read of a picture (`standsOver`).
   */
  private gazeCovered(h: WorldHazard, x: number, y: number): boolean {
    const painted = app.painted;
    if (!painted?.baseMode) return false;
    const view = this.world.cameras.main.worldView;
    if (x < view.x - T || x > view.right + T || y < view.y - T || y > view.bottom + T) return false;
    const depth = h.spr.depth;
    const now = this.world.time.now;
    const pieces = painted.piecesVersion;
    const o = (h.over ??= { x: NaN, y: NaN, depth: 0, pieces: 0, at: 0, yes: false });
    if (o.x === x && o.y === y && o.depth === depth && o.pieces === pieces && now - o.at < GAZE_ASK_MS) return o.yes;
    o.x = x;
    o.y = y;
    o.depth = depth;
    o.pieces = pieces;
    o.at = now;
    return (o.yes = painted.standsOver(x, y, depth, true));
  }

  /**
   * How far a drawn wolf is held back from the kernel's place while it hunts, in world px: it rests where its bite (the leap sheet's
   * root motion and reach, or the code lunge) ends no nearer than the edge of the tile beside the player, and never on their tile
   * (`biteStand`). Held while the hunt lasts, and until its leap is over when the hunt ends in one (a bite that fells the player ends it as the jaws shut: the wolf would jump in front of
   * them and of the trees in that frame), and eased out after it, so the wolf does not jump back onto its round. Display only.
   */
  private biteBack(h: WorldHazard, hunting: boolean, fx: number, fy: number, heading: readonly [number, number]): [number, number] {
    const art = h.art;
    if (!art) return [0, 0];
    if (!hunting) {
      if (art.bite && art.beside && art.stood) return (art.back = [art.stood[0] - fx, art.stood[1] - fy]);
      if (art.back) {
        const k = Math.max(0, 1 - this.world.game.loop.delta / ROOT_EASE_MS);
        art.back = k < 0.02 ? undefined : [art.back[0] * k, art.back[1] * k];
      }
      const back = art.back ?? [0, 0];
      // it stays on the row of their soles, and under them, until it is off them: let go beside them, half a unit of rounding would bring it out in front
      art.beside = art.beside === true && Math.abs(fx + back[0] - this.world.player.x) < 2 * T && fy + back[1] <= this.world.player.y + feetBelow(this.world.player) + BESIDE_LAG;
      return back;
    }
    const dx = fx - this.world.player.x;
    const dy = fy - this.world.player.y;
    const dir = leapSide(-dx, -dy);
    const sheet = dir && h.creature && RICH.motion ? creatureClipFor(this.world.b.sprites as CreatureSprites, h.creature, 'bite', dir) : undefined;
    // once beside, it stays beside while it is less than a tile off the player's row: a step of theirs does not throw it above them
    art.beside = besideNow(dy, T, sheet !== undefined, art.beside === true, art.bite !== undefined);
    if (art.beside) {
      // beside the player: the foot rests where the jaws, at the contact frame, shut on the body's edge (restBeside); the kernel's own place
      // is a tile off, so the wolf is drawn the small step nearer as it comes in (over the last 8 px), and never nearer than that
      // and down or up to the row of their drawn soles as it comes in (their ground point stands over them): a run can stop part way between two rows or on a diagonal, and the jaws would pass over their head
      art.back = easeBack(art.back ?? [0, 0], besideStand(dx, dy, restBeside(baseOf(h.spr)), T, heading, feetBelow(this.world.player)), this.world.game.loop.delta);
      art.stood = [fx + art.back[0], fy + art.back[1]];
      return art.back;
    }
    // above or below, or with no sheet: the code snap rests a tile and `SNAP.rest` off and reaches `SNAP.px` toward her; beside her with no sheet
    // it rests half a tile and the reach of the lunge off
    const lunge = RICH.motion ? SNAP.px : 0;
    art.back = easeBack(art.back ?? [0, 0], biteStand(dx, dy, T / 2 + 2 + lunge, T + SNAP.rest, T, heading), this.world.game.loop.delta);
    return art.back;
  }

  /** The snarl of a wind-up, once as it begins (`windingUp`, or the held crouch), from where the wolf stands; a wolf not shown is silent. */
  private snarl(h: WorldHazard): void {
    const art = h.art;
    if (!art) return;
    const winding = h.spr.visible && (art.held === true || windingUp(art, this.world.time.now));
    if (winding && !art.winding) sound.sfx('snarl', { gain: 0.8, heard: this.world.heardAt(h.spr.x, h.spr.y, 'world') });
    art.winding = winding;
  }

  /** Stands a mark `gap` over a hazard's drawn head, or hides it. */
  private markOver(mark: Phaser.GameObjects.Image, over: WorldHazard | undefined, gap: number): void {
    mark.setVisible(over !== undefined);
    if (!over) return;
    const found = over.art?.found;
    const head = found?.head && over.art?.foot ? creaturePoint(over.art.foot.x, over.art.foot.y, found, found.head, baseOf(over.spr)) : undefined;
    // over the drawn head, not over the frame's empty top
    if (head) mark.setPosition(Math.round(head.x), Math.round(head.y - gap));
    else mark.setPosition(Math.round(over.spr.x), Math.round(over.spr.y - over.spr.displayHeight - 2));
  }

  /**
   * Puts the drawn wolf's image where its feet stand (`x`, `y`, world units): the sheet of the way it faces (a right-facing wolf is the
   * left sheet flipped), the walk while its drawn place moves and the idle while it stands, the frame of the clock, and the origin and
   * the shift that put the sheet's foot point on the feet and the middle of the frame under the shadow layer's reading. Display only.
   */
  private dressWolf(h: WorldHazard, now: number, at: readonly [number, number], heading: readonly [number, number], x: number, y: number): FoundCreature | undefined {
    const art = h.art;
    if (!art || !h.creature) return undefined;
    // the hold at the figure's blow: the wolf's picture stays as it is until it is over
    if (art.freezeUntil !== undefined) {
      if (now < art.freezeUntil && art.found) return art.found;
      art.freezeUntil = undefined;
    }
    // a feint first: the crouch, then standing and waiting, then the circle (the wolf paces out and back, a walk), then the leap
    let circle = 0;
    let crouch: { found: FoundCreature; frame: number } | undefined;
    if (art.feint) {
      const f = art.feint;
      const ph = feintAt(now - f.start, f.plan);
      if (ph.phase === 'done') {
        art.feint = undefined;
        const from = f.start + f.plan.feintCrouch + f.plan.wait + f.plan.circle;
        // the player stepped above or below while it feinted: the snap takes the same bite, its contact where the leap's would be
        if (!this.startBite(h, f.plan, from)) {
          art.snap = { start: from + f.plan.tell + timingOf(f.found).strike - SNAP_LEAD_MS, stop: hitstopMs(RICH.motion, true) };
          art.lastLeap = now;
        }
      } else if (ph.phase === 'crouch') crouch = { found: f.found, frame: Math.min(BITE_FRAMES.low, Math.floor(((now - f.start) / sinkMs(timingOf(f.found))) * BITE_FRAMES.crouch)) };
      else circle = ph.offset;
    }
    y += circle;
    // only the side sheets crouch: they show when the player is beside it, and otherwise it keeps its own facing
    const dirTo = art.held ? leapSide(this.world.player.x - x, this.world.player.y - y) : undefined;
    const side = dirTo ? creatureClipFor(this.world.b.sprites as CreatureSprites, h.creature, 'bite', dirTo) : undefined;
    if (side) crouch = { found: side, frame: BITE_FRAMES.low };
    art.sidePose = side !== undefined;
    // backing off after a landing is a walk too
    const backing = art.root !== undefined && now > art.root.freed;
    // and so is the snap's lunge: the legs move while the picture does
    const lunging = art.snap !== undefined && now - art.snap.start >= SNAP.windup && now - art.snap.start < SNAP_LEAD_MS;
    const verb = art.watch.walking(now, [at[0], at[1] + circle / T]) || backing || lunging ? 'walk' : 'idle';
    const face = viewOfHeading(heading, art.dir);
    // a bite playing keeps the side it began on; once its last frame has had its time the wolf stands where it landed (root motion)
    let leap = art.bite;
    let frame: number | undefined;
    let lift = 0;
    if (leap) {
      const at = leapAt(now - leap.start, leap.plan.tell, timingOf(leap.found), leap.stop, leap.found.frames);
      if (at >= leap.found.frames) {
        art.root = { shift: rootShift(leap.found, baseOf(h.spr)), freed: now + LAND_HOLD_MS };
        art.bite = leap = undefined;
      } else {
        frame = Math.floor(at);
        lift = leapLift(at);
        // the jaws shut: the snap; the paws land: the thud and the drawn puff of dust where they come down
        if (!leap.contact && at >= BITE_FRAMES.contact) {
          leap.contact = true;
          sound.sfx('snap', { heard: this.world.heardAt(x, y, 'world') });
        }
        if (!leap.landed && at >= BITE_FRAMES.down) {
          leap.landed = true;
          sound.sfx('thud', { gain: 0.5, heard: this.world.heardAt(x, y, 'world', 'landing') });
          // the sheet is drawn at the rich pixel size, so a painted land keeps it (it hides the 16 px air: painted.ts `hideAir`)
          const { ms, frame: size, pivot } = EFFECTS['landing-dust'];
          const dust = (this.besideDust = this.world.effects.play('landing-dust', x + rootShift(leap.found, baseOf(h.spr)), y, now - DUST_FROM * ms, art.beside ? this.underPlayer(y + 0.5) : y + 0.5));
          this.dustRow = art.beside ? y + 0.5 : undefined;
          dust?.setFrame(DUST_FROM).setCrop(0, 0, size[0], pivot[1]).setAlpha(0.9);
          if (app.painted) litInPainted(dust);
        }
      }
    }
    if (face && !leap && !crouch) {
      if (art.turn?.to !== face.dir) art.turn = { from: art.dir, to: face.dir, start: now };
      art.dir = wildTurnDir(art.turn, now);
    }
    const found = leap ? leap.found : crouch ? crouch.found : creatureClipFor(this.world.b.sprites as CreatureSprites, h.creature, verb, art.dir);
    if (!found) return undefined;
    if (verb !== art.verb) {
      art.verb = verb;
      art.start = now;
    }
    if (art.key !== found.key) {
      retex(h.spr, found.key, 0);
      h.spr.setOrigin(0.5, found.anchor[1] / found.h);
      art.key = found.key;
    }
    h.spr.setFrame((leap ? frame : crouch ? crouch.frame : clipFrame(now - art.start, found.frames, found.frame_ms, Infinity)) ?? 0).setFlipX(found.flip);
    // the stand after a leap sits where the leap landed for a beat, then the wolf backs off to where it rests (the shift eases out)
    if (art.root && !leap) {
      const held = rootHeld(now - art.root.freed);
      if (held <= 0) delete art.root;
      else x += art.root.shift * held;
    }
    // a quarter of a world unit is one art pixel: the image is placed on that grid; in the leap the body rides over the ground and the shadow stays on it
    const at4 = (v: number) => Math.round(v * 4) / 4;
    const low = sinking(art, now, RICH.motion);
    art.sunk = low ? SINK_PX * baseOf(h.spr) : 0;
    h.spr.setPosition(at4(creatureX(x, found, baseOf(h.spr))), y - lift + art.sunk);
    // the rows that would go under the ground are cut, so the paws stay on their line; a wind-up that stands still holds one frame
    if (low) h.spr.setCrop(0, 0, found.w, found.anchor[1] + 1 - SINK_PX);
    else if (h.spr.isCropped) h.spr.setCrop();
    if ((low || (art.held && !art.sidePose)) && verb === 'idle') h.spr.setFrame(headLowAt(found.key.split('/').pop() ?? ''));
    const caster = this.wolfCast.get(h.spr);
    // the sink moves the picture down and not the ground: it is taken back out, as the leap's height is added back
    if (caster) caster.lift = lift - art.sunk;
    if (airborne(frame)) offTheGround.add(h.spr);
    else offTheGround.delete(h.spr);
    if (leap && frame !== undefined) this.trailEye(h, found, frame, x, y - lift, now, y);
    // the walk goes by the ground covered, so the paws hold it at the hunt's pace, the circle's and the backing off
    const step = verb === 'walk' && !leap && !crouch ? PLANTED_STEP[h.creature] : undefined;
    art.stride = step ? strideOn(art.stride, [x, y], now, step, baseOf(h.spr)) : undefined;
    if (art.stride) h.spr.setFrame(creatureFrame(art.stride.poses * found.frame_ms, found));
    art.found = found;
    art.foot = { x, y };
    return found;
  }

  /**
   * The eye's trail on the leap (the owner's liked demo, 07.12): a thin streak in the eye's own colour along where the red eye has been, gone
   * within `TRAIL_MS`, never a square. Points are taken on the way in, from the crouch to the contact: on the way down the head drops
   * almost straight, and a streak there stands up over it. The layer lies over the trees, as the eye's point does, so a stretch of it behind a crown, a wall or a body is left out
   * by the question the eye asks (`standsOver`), from the wolf's own row (`row`), at the places it is drawn at. Points under an art px apart share an answer, so the asks go by the
   * streak's length and not by the screen's rate: under ten a frame, while the leap lasts.
   */
  private trailEye(h: WorldHazard, found: FoundCreature, frame: number, x: number, y: number, now: number, row: number): void {
    const art = h.art;
    if (!art) return;
    const trail = (art.trail ??= []);
    const eye = BITE_EYE[frame];
    if (eye && frame >= BITE_FRAMES.crouch && frame <= BITE_FRAMES.contact) {
      const p = creaturePoint(x, y, found, eye, baseOf(h.spr));
      const last = trail[trail.length - 1];
      if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 0.05) trail.push({ x: p.x, y: p.y, t: now });
    }
    while (trail.length > 0 && now - trail[0]!.t > TRAIL_MS) trail.shift();
    this.trailGfx ??= this.world.scene.add.graphics().setDepth(NIGHT_LAYERS.pool + 0.25).setBlendMode(Phaser.BlendModes.ADD);
    const drawn = trailShape(trail);
    const painted = app.painted?.baseMode && drawn.length > 1 ? app.painted : undefined;
    let asked: { x: number; y: number } | undefined;
    let answer = false;
    const covered = (p: { x: number; y: number }): boolean => {
      if (!painted || (asked && Math.hypot(p.x - asked.x, p.y - asked.y) < T / ART_PX)) return answer;
      asked = p;
      return (answer = painted.standsOver(p.x, p.y, row, true));
    };
    let before = drawn[0] !== undefined && covered(drawn[0]);
    for (let i = 1; i < drawn.length; i++) {
      const a = drawn[i - 1]!;
      const b = drawn[i]!;
      const behind = before;
      before = covered(b);
      if (behind || before) continue;
      const age = (now - b.t) / TRAIL_MS;
      this.trailGfx.lineStyle(0.4, WOLF_EYES.red, 0.85 * (1 - age));
      this.trailGfx.lineBetween(a.x, a.y, b.x, b.y);
    }
  }

  /** The unit step from a spot drawn at (x, y) in tiles toward the drawn player, or straight down when they meet. */
  private towardPlayer(x: number, y: number): [number, number] {
    const dx = this.world.player.x / T - 0.5 - x;
    const dy = this.world.player.y / T - 1 - y;
    const d = Math.hypot(dx, dy);
    return d < 1e-6 ? [0, 1] : [dx / d, dy / d];
  }

  /** The ground a drawn wolf runs on (`huntGround`), worked out again only when a mend or the camp changes it. */
  private huntWalk(s: GameSession): (x: number, y: number) => boolean {
    const p = s.state.player;
    const key = `${p.restored.join()}|${p.camp.join()}|${p.quarried ? Object.entries(p.quarried).join() : ''}`;
    if (this.wolfGround?.key !== key) this.wolfGround = { key, walk: huntGround(this.world.b, s.state, this.world.walkable) };
    return this.wolfGround.walk;
  }

  /**
   * Wants the light maps of every sheet of a drawn wolf, once, when one first comes into view or begins to hunt: all of them then, a few steps a frame (normal-maps.ts `pump`), so none is
   * read for the first time in the leap.
   */
  askWolves(n: NormalMaps): void {
    if (!app.painted?.baseMode || this.world.noKitNormals) return;
    for (const h of this.world.hazards) {
      if (!h.creature || !h.art || !h.spr.visible || this.wolfSheets.has(h.creature)) continue;
      const view = this.world.cameras.main.worldView;
      const seen = h.spr.x > view.x - T && h.spr.x < view.right + T && h.spr.y > view.y - T && h.spr.y < view.bottom + 2 * T;
      if (!seen && this.world.session?.state.player.chase?.hazard !== h.rule?.id) continue;
      const sheets = creatureSheets(this.world.b.sprites as CreatureSprites, h.creature);
      this.wolfSheets.set(h.creature, sheets);
      n.also(sheets);
    }
  }

  /**
   * The drawn wolves the night's pool lights as a body, with a shade under them, like the wild animals: every one that shows, hunting or not, so its light does not change as a hunt begins
   * or ends. All of its sheets' maps are here first, or it would be lit in one pose and not in the next: a wolf with a map that could not be had stays as it was. A felled wolf's lying copy
   * (`wolfCollapse`) is not one of them: it is darkened and fades, and the pool draws a body at its full strength.
   */
  wolfCasters(): Map<Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, WorldHazard> {
    const out = new Map<Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, WorldHazard>();
    const n = this.world.normals;
    if (!n || !app.painted?.baseMode || this.world.noKitNormals) return out;
    for (const h of this.world.hazards) {
      const sheets = h.creature && h.art && h.spr.visible ? this.wolfSheets.get(h.creature) : undefined;
      if (sheets?.every((k) => n.here(k))) out.set(h.spr, h);
    }
    return out;
  }
}
