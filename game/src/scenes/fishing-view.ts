/**
 * Fishing in the 2D world (DECISIONS.md, 2026-10-25: fishing): the trout seen from above, circling under each spot
 * that has fish, and, while a cast is on, a rod in the player's hand, an elastic line and a
 * red and white float. The work says which stage the cast is in; fishing.ts says where everything is.
 */
import Phaser from 'phaser';
import { type CreatureSprites, creatureClipFor, creatureFrame } from '../clips';
import { FISH_REEL_MS, type FishPhase, type FishScare, type Pt, type Silhouette, fishPose, floatAt, linePoints, restartFishScare, sagAt, silhouettes } from '../fishing';
import { kitSprite, retex } from '../kitart';

/** The creature that swims under a spot (its sheets are the kit's, seen from above). */
const FISH = 'core/trout';
const SCHOOL_SIZE = 2;

export interface FishingColours {
  ink: number;
  paper: number;
  red: number;
  wood: number;
}

interface Cast {
  node: string;
  phase: FishPhase;
  since: number;
  /** a ring spreads from the float from this time */
  ringAt: number;
  /** the land laid that ring itself (`splash`) */
  rung?: boolean;
}

/** Fish shapes sit just over the water; the line and float over every figure. */
export class FishingView {
  private readonly fish: Phaser.GameObjects.Sprite[] = [];
  private readonly over: Phaser.GameObjects.Graphics;
  private cast: Cast | null = null;
  private scared?: Map<string, FishScare>;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly depths: { under: number; over: number },
    private readonly sprites: CreatureSprites,
    private readonly colours: FishingColours,
    /** a painted land's own ring where the float lands; without it the view draws one */
    private readonly splash?: (x: number, y: number) => void,
  ) {
    this.over = scene.add.graphics().setDepth(depths.over);
  }

  /** The cast moved on: a new stage starts its own clock; the same stage asked again changes nothing. True when the float comes down on the water with it. */
  phase(node: string, phase: FishPhase, now: number): boolean {
    if (this.cast?.node === node && this.cast.phase === phase) return false;
    const ring = this.cast?.phase === 'cast' && phase === 'wait';
    this.cast = { node, phase, since: now, ringAt: ring ? now : (this.cast?.ringAt ?? -1e9) };
    return ring;
  }

  /** Whether a cast is on now. */
  get casting(): boolean {
    return this.cast !== null;
  }

  /** A fresh splash takes over from the school's current positions. */
  startle(id: string, scare: FishScare): void {
    const scared = this.scared ??= new Map();
    const active = scared.get(id);
    const next = active && scare.at < active.until ? restartFishScare(scare, active, SCHOOL_SIZE) : scare;
    scared.set(id, next);
    this.scene.time.delayedCall(next.until - next.at, () => {
      if (scared.get(id) !== next) return;
      scared.delete(id);
      if (scared.size === 0) this.scared = undefined;
    });
  }

  /**
   * One frame. `spots` are the fishing spots in view that have fish, with their centre in px; `rod` is where the
   * rod leaves the hand and `toward` is +1 or -1 for the side the player faces.
   */
  draw(now: number, spots: readonly { id: string; at: Pt }[], hand: Pt, toward: number): void {
    const c = this.colours;
    const cast = this.cast;
    if (cast) {
      const ms = now - cast.since;
      if (cast.phase === 'reel' && ms > FISH_REEL_MS) this.cast = null;
    }
    const live = this.cast;
    const tip = { x: hand.x + toward * 9, y: hand.y - 11 };
    let float: ReturnType<typeof floatAt> | undefined;
    let spotAt: Pt | undefined;
    if (live) {
      spotAt = spots.find((s) => s.id === live.node)?.at;
      if (spotAt) float = floatAt(live.phase, now - live.since, tip, spotAt);
    }

    let used = 0;
    spots.forEach((spot, n) => {
      const hooked = live && spot.id === live.node && live.phase === 'reel' ? float : undefined;
      for (const f of silhouettes(now, spot.at, SCHOOL_SIZE, n + spot.id.length, hooked, this.scared?.get(spot.id))) this.swim(used++, f, now);
    });
    for (let i = used; i < this.fish.length; i += 1) this.fish[i]!.setVisible(false);

    this.over.clear();
    if (!live || !float) return;
    // the rod: a short stick of wood held out over the water
    this.over.lineStyle(1, c.wood, 1).lineBetween(hand.x, hand.y, tip.x, tip.y);
    const sag = sagAt(live.phase, now - live.since);
    const pts = linePoints(tip, float, sag);
    this.over.lineStyle(1, c.ink, 0.85).beginPath();
    this.over.moveTo(pts[0]!.x, pts[0]!.y);
    for (const p of pts.slice(1)) this.over.lineTo(p.x, p.y);
    this.over.strokePath();
    // a ring spreads where the float lands
    const ringMs = now - live.ringAt;
    if (spotAt && ringMs >= 0 && ringMs < 600 && this.splash) {
      if (!live.rung) this.splash(spotAt.x, spotAt.y + 2);
      live.rung = true;
    } else if (spotAt && ringMs >= 0 && ringMs < 600) {
      const k = ringMs / 600;
      this.over.lineStyle(1, c.paper, 0.8 * (1 - k)).strokeEllipse(spotAt.x, spotAt.y + 2, 4 + 10 * k, 2 + 4 * k);
    }
    // the float: red over white, half of it gone under as the catch comes in
    const r = 2;
    this.over.fillStyle(c.paper, 1).fillCircle(float.x, float.y, r * (1 - 0.4 * float.dip));
    if (float.dip < 0.9) this.over.fillStyle(c.red, 1).fillRect(float.x - r, float.y - r, r * 2, r * (1 - float.dip));
  }

  /** The `i`th fish of the frame at its place: the sheet nearest its heading, turned the rest of the way. */
  private swim(i: number, f: Silhouette, now: number): void {
    const { dir, turn } = fishPose(f.heading);
    const found = creatureClipFor(this.sprites, FISH, 'walk', dir);
    if (!found || !this.scene.textures.exists(found.key)) return void this.fish[i]?.setVisible(false);
    const spr = (this.fish[i] ??= kitSprite(this.scene, f.x, f.y, found.key).setDepth(this.depths.under));
    if (spr.texture.key !== found.key) retex(spr, found.key, 0);
    // it turns about the middle of its body: the sheets lay it across the middle row, and their anchor's row is only the tail's end
    const ox = found.anchor[0] / found.w;
    spr.setFrame(creatureFrame(now + i * 170, found)).setFlipX(found.flip).setOrigin(found.flip ? 1 - ox : ox, 0.5).setPosition(f.x, f.y).setRotation(turn).setVisible(true);
    spr.setTint(this.colours.ink).setTintMode(Phaser.TintModes.FILL).setAlpha(0.38).setLighting(false); // a dark shape under the surface: it takes no lamp
  }
}
