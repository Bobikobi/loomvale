import * as Phaser from 'phaser';
import { npcTile, type Bundle } from '@game/kernel';
import { app } from '../app';
import { sound, type Heard, type Owner } from '../audio';
import type { CastLayer } from '../cast-layer';
import { RICH, T } from '../config';
import { CLOSE_MS, DOOR_BEAT_MS, OPEN_MS } from '../door-leaf';
import { LEFT_OUTSIDE, homeClockJumped, homeFootfalls, homeLamp, homeMove, homeNow, homePace, onWay, wayAt, wayIn, type Point } from '../home-hours';
import { adopt, fitOf, footOrigin, kitImage, kitSprite, retex, unitOf } from '../kitart';
import { doorsOf } from '../room-doors';
import type { GameSession } from '../session-surface';
import { readyToHandIn } from '../text';
import { aliveWith, besideOf, newMind, noticeFireFeed, personOf, sheetPath, step as stepPerson, type Mind, type PersonSpec, type Sheets, type View } from '../townsfolk';
import { TILE_ART_PX, WALK_PACE, walkerAt, type WalkPace } from '../townwalk';
import { ART_PX } from '../walking';

type Standing = Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;

/** A town person with sheets of their own (townsfolk.ts): the sprite that shows them, what they are doing, and what is on screen now so a tick that changes nothing sets nothing. */
interface Alive {
  img: Standing;
  cut: Phaser.GameObjects.Image | undefined;
  spec: PersonSpec;
  mind: Mind;
  prefix: string;
  /** the tile centre in px and the feet's y */
  x: number;
  y: number;
  shown: { ref: string; frame: number; flip: boolean };
  /** the walk to or from their door moves the sprite now (tendHomes), not their own life */
  walking?: boolean;
}

/** the share of a latch's level a character's own door sounds at, beside hers */
const HOME_LATCH = 0.6;

/** A character with a house (home-hours.ts): drawn at their place, or at home and not in the valley at all. */
export interface Homebody {
  id: string;
  img: Standing;
  alive: Alive | undefined;
  /** their place: the tile, and the feet in px */
  tile: string;
  x: number;
  y: number;
  door: readonly [number, number];
  /** what stands on their tile while they are away from it */
  left: Phaser.GameObjects.Image | undefined;
  inside: boolean;
  /** a walk under way: the points, how far along, which way, and the ms the door still needs to open before they come out */
  walk: { way: readonly Point[]; pace: WalkPace; walked: number; home: boolean; wait: number } | undefined;
  /** the tile they are spoken to on while she stands in their way (`npcAt`) */
  stopped: string | undefined;
  /** the tick they came in at, -Infinity for whoever a jump of the clock put there; and the ms their door still needs to fall into its latch behind them */
  cameIn: number;
  shuts: number;
}

export interface TownspeopleWorld {
  readonly scene: Phaser.Scene;
  readonly b: Bundle;
  readonly session: GameSession | undefined;
  readonly player: { x: number; y: number };
  readonly time: { now: number };
  readonly cameras: { main: { worldView: { contains(x: number, y: number): boolean } } };
  readonly room: Phaser.Scene | undefined;
  readonly entering: boolean;
  readonly clockMs: number;
  readonly cast: Pick<CastLayer, 'of'> | undefined;
  readonly people: Standing[];
  readonly fireSide: { img: Standing; cut: Phaser.GameObjects.Image; fire: string }[];
  readonly blinks: { spr: Phaser.GameObjects.Sprite; id: string; closed: boolean }[];
  readonly breathers: { imgs: Standing[]; id: string; height: number; dh: number }[];
  readonly npcAt: Map<string, string>;
  readonly tops: Map<string, number>;
  key(x: number, y: number): string;
  has(ref: string): boolean;
  heardAt(x: number, y: number, owner: Owner): Heard;
  sheetsOf(spec: PersonSpec, prefix: string): Sheets;
}

export class Townspeople {
  walker: { img: Phaser.GameObjects.Sprite; pace: WalkPace; ax: number; y: number; len: number; north: boolean; t0: number; ref: string; refBack: string | undefined; shown: { frame: number; flip: boolean } } | undefined;
  /** the town's people who play sheets of their own (townsfolk.ts), and the scene time each was last spoken to */
  alive: Alive[] = [];
  /** the characters with a house, the game minute and the tick they were last looked at, and the door one of them walks through now */
  homes: Homebody[] = [];
  homesMinute = -1;
  private lampsMinute = -1;
  homesTick: number | undefined;
  homeDoor: readonly [number, number] | undefined;
  spokenAt = new Map<string, number>();
  /** the last thunder on that clock, the count of thunders it was read from, and the person the player is in a talk with */
  thunderAt: number | undefined;
  talkingTo: string | undefined;
  /** the talk itself has ended; the lines a finished quest opens after it may still be on the screen */
  private talkOver = false;
  /** the keepers who trade inside, by the door tile that leads to them */
  doors = new Map<string, string>();

  constructor(private readonly world: TownspeopleWorld) {}

  /** The town fire took a log. A giver with a hand-in ready keeps their attention on the player. */
  fireFed(x: number, y: number, s: GameSession): void {
    if (!RICH.motion) return;
    const { b, time } = this.world;
    const { state, tick } = s;
    for (const a of this.alive) {
      if (a.walking || !a.img.visible) continue;
      const unavailable = this.talkingTo === a.mind.id || Object.keys(state.player.quests).some((id) =>
        b.quests[id]?.giver === a.mind.id && readyToHandIn(b, state, id, tick));
      noticeFireFeed(a.mind, time.now, (x - a.x) / T, (y - a.y) / T, unavailable);
    }
  }

  /** What the kit holds of one person's sheets (townsfolk.ts `Sheets`): a sheet counts when the bundle names it and the loader brought it in. */
  sheetsOf(spec: PersonSpec, prefix: string): Sheets {
    const ref = (move: string, view: View) => `${prefix}${sheetPath(spec.person, move, view)}`;
    return {
      has: (move, view) => this.world.has(ref(move, view)),
      frames: (move, view) => this.world.b.sprites[ref(move, view)]?.frames ?? 1,
    };
  }

  talkTo(npc: string): void {
    this.spokenAt.set(npc, this.world.clockMs);
    this.talkingTo = npc;
    this.talkOver = false;
    void app.ui.talk(npc).finally(() => { this.talkOver = true; });
  }

  /** One tick of the people who play their own sheets: decide, then change the picture only when it is another one. */
  livePeople(time: number): void {
    const p = this.world.player;
    if (this.talkOver && !app.ui?.boxed) this.talkingTo = undefined;
    for (const a of this.alive) {
      if (a.walking || !a.img.visible) continue;
      stepPerson(a.spec, a.mind, {
        now: time,
        dx: (p.x - a.x) / T,
        dy: (p.y - (a.y - T / 2)) / T,
        spokenAt: this.spokenAt.get(a.mind.id),
        thunderAt: this.thunderAt,
        talking: this.talkingTo === a.mind.id,
        motion: RICH.motion,
        sheets: this.world.sheetsOf(a.spec, a.prefix),
      });
      const ref = `${a.prefix}${sheetPath(a.spec.person, a.mind.move, a.mind.view)}`;
      const sh = a.shown;
      if (ref === sh.ref && a.mind.frame === sh.frame && a.mind.flip === sh.flip) continue;
      const spr = a.img as Phaser.GameObjects.Sprite;
      if (ref !== sh.ref) retex(spr, ref, a.mind.frame).setOrigin(0.5, footOrigin(ref, spr));
      else spr.setFrame(a.mind.frame);
      spr.setFlipX(a.mind.flip);
      if (a.cut) {
        a.cut.setTexture(ref, a.mind.frame);
        a.cut.setFlipX(a.mind.flip);
      }
      a.shown = { ref, frame: a.mind.frame, flip: a.mind.flip };
    }
  }

  /** The recording trial (`?debug&walker=<person>[&walkerat=x,y,len][&walkerdir=ns]`): one person from townwalk.ts walks a straight stretch out and back at their own pace. Not part of the game: no NPC, no route. */
  buildWalker(): void {
    this.walker?.img.destroy();
    this.walker = undefined;
    const q = new URLSearchParams(window.location.search);
    const who = q.get('walker');
    if (!q.has('debug') || !who) return;
    const pace = WALK_PACE[who];
    const ref = Object.keys(this.world.b.sprites).find((k) => k.endsWith(`chars/${who}_walk_left`));
    if (!pace || !ref || !this.world.has(ref)) return void console.warn(`walker: no pace or walk sheet for "${who}" (people: ${Object.keys(WALK_PACE).join(', ')})`);
    // x,y,len by position: a value that is not a whole number (or a len under 1) falls back to its own default and never shifts the others
    const given = (q.get('walkerat') ?? '').split(',').filter((v) => v !== '').map(Number);
    const pick = (i: number, fallback: number, min: number): number => (Number.isInteger(given[i]) && given[i]! >= min ? given[i]! : fallback);
    const ax = pick(0, 12, 0), y = pick(1, 3, 0), len = pick(2, 6, 1);
    const img = kitSprite(this.world.scene, (ax + 0.5) * T, (y + 1) * T, ref, 0).setDepth((y + 1) * T);
    img.setOrigin(0.5, footOrigin(ref, img));
    const north = q.get('walkerdir') === 'ns';
    const back = Object.keys(this.world.b.sprites).find((k) => k.endsWith(`chars/${who}_walk_back`));
    if (north && (!back || !this.world.has(back))) {
      console.warn(`walker: "${who}" has no back sheet for walkerdir=ns`);
      return img.destroy();
    }
    this.walker = { img, pace, ax, y, len, north, t0: this.world.time.now, ref, refBack: north ? back : undefined, shown: { frame: 0, flip: false } };
    if (north && back) retex(img, back, 0).setOrigin(0.5, footOrigin(back, img));
    this.world.people.push(img);
  }

  liveWalker(time: number): void {
    const w = this.walker;
    if (!w) return;
    const at = walkerAt(w.pace, time - w.t0, w.len, w.north);
    w.img.setX((w.ax + at.x + 0.5) * T);
    if (w.north) w.img.setY((w.y + at.y + 1) * T).setDepth((w.y + at.y + 1) * T);
    if (at.frame !== w.shown.frame) w.img.setFrame(at.frame);
    if (at.east !== w.shown.flip) w.img.setFlipX(at.east);
    w.shown = { frame: at.frame, flip: at.east };
  }

  buildNpcs(): void {
    this.world.people.length = 0;
    this.alive.length = 0;
    this.homes.length = 0;
    this.homesTick = undefined;
    this.homeDoor = undefined;
    this.spokenAt.clear(); // the clock starts again with the scene: an old word would read as a new one (review of #1573)
    this.thunderAt = undefined;
    this.doors = doorsOf(this.world.b, (id) => npcTile(this.world.b, id));
    for (const [id, npc] of Object.entries(this.world.b.npcs)) {
      const t = npcTile(this.world.b, id);
      if (!t) continue;
      // a keeper with a shop to walk into stands inside it; their place on the map is the door
      if (this.doors.get(this.world.key(t[0], t[1])) === id) {
        this.world.tops.set(this.world.key(t[0], t[1]), T * 2);
        continue;
      }
      const bottom = (t[1] + 1) * T;
      const cx = t[0] * T + T / 2 + (besideOf(this.world.b, id) * T) / TILE_ART_PX;
      // a blink sheet (frame 0 = the plain sprite, frame 1 = eyes closed) replaces the image when it exists
      const blinkRef = `${npc.sprite}_blink`;
      const spec = personOf(npc.sprite);
      const prefix = npc.sprite.slice(0, npc.sprite.indexOf(':') + 1);
      const own = spec !== undefined && aliveWith(this.world.sheetsOf(spec, prefix));
      let img: Standing;
      if (own) {
        // a person with sheets of their own plays them: the still's breath and blink are not laid over a sheet that breathes and blinks itself
        img = kitSprite(this.world.scene, cx, bottom, `${prefix}${sheetPath(spec.person, 'idle', 'front')}`, 0);
      } else if (RICH.motion && this.world.has(blinkRef) && (this.world.b.sprites[blinkRef]?.frames ?? 1) > 1) {
        const spr = kitSprite(this.world.scene, cx, bottom, blinkRef, 0);
        this.world.blinks.push({ spr, id, closed: false });
        img = spr;
      } else {
        img = kitImage(this.world.scene, cx, bottom, npc.sprite);
      }
      img.setOrigin(0.5, 1).setDepth(bottom);
      const fire = this.world.b.map.props.find((p) => p.fire === true && p.id !== undefined && Math.max(Math.abs(p.x - t[0]), Math.abs(p.y - t[1])) <= 2);
      const cut = fire?.id === undefined ? undefined : adopt(new Phaser.GameObjects.Image(this.world.scene, cx, bottom, img.texture.key, img.frame.name)).setOrigin(0.5, 1).setVisible(false);
      if (cut && fire?.id !== undefined) this.world.fireSide.push({ img, cut, fire: fire.id });
      // a breath so people read as alive: the chest lifts one art px for half a period (feel.ts), and not at all under reduced motion
      const drawn = (unitOf(npc.sprite)?.h ?? 24) * fitOf(npc.sprite);
      if (own) this.alive.push({ img, cut, spec, mind: newMind(id, this.world.time.now), prefix, x: cx, y: bottom, shown: { ref: img.texture.key, frame: 0, flip: false } });
      else if (RICH.motion) this.world.breathers.push({ imgs: cut ? [img, cut] : [img], id, height: drawn * (ART_PX / T), dh: 0 });
      this.world.npcAt.set(this.world.key(t[0], t[1]), id);
      this.world.people.push(img);
      this.world.tops.set(this.world.key(t[0], t[1]), drawn);
      if (npc.home) {
        const left = this.world.has(LEFT_OUTSIDE) ? kitImage(this.world.scene, cx, bottom, LEFT_OUTSIDE).setOrigin(0.5, 1).setDepth(bottom).setVisible(false) : undefined;
        this.homes.push({ id, img, alive: own ? this.alive.at(-1) : undefined, tile: this.world.key(t[0], t[1]), x: cx, y: bottom, door: npc.home.door, left, inside: false, walk: undefined, stopped: undefined, cameIn: -Infinity, shuts: 0 });
      }
    }
  }

  /**
   * The characters with a house, home by their hours or for shelter (home-hours.ts). Looked at once a game minute: any other frame compares the minute and returns, unless one of them is walking. A character
   * at home is not in the valley: no sprite, no edge, circle or night light (`people`), no word to say (`npcAt`), and the pot stands on their tile.
   */
  tendHomes(delta: number): void {
    const s = this.world.session;
    if (!s?.started || this.homes.length === 0) return;
    const walkJumped = this.homeDoor !== undefined && homeClockJumped(this.homesTick, s.tick);
    if (this.homeDoor && !walkJumped) this.walkHomes(delta, s.state.player.restored);
    this.shutHomes(delta);
    const minute = Math.floor(s.tick * 1440 / this.world.b.params.day_length_ms);
    // while she is in a room or on her way into one nobody moves, and the look after it finds a clock that jumped
    if ((minute === this.homesMinute && !walkJumped) || this.world.room || this.world.entering) return;
    const first = this.homesTick === undefined;
    const jumped = walkJumped || homeClockJumped(this.homesTick, s.tick);
    // a talk holds them too, but its minutes are no jump: he walks home after it and does not vanish as the box closes. A jump under a box (a night slept) waits for the box to close
    const held = !first && app.ui.boxed;
    if (held && jumped) return;
    this.homesMinute = minute;
    this.homesTick = s.tick;
    if (held) {
      // the clock runs on under a box, and a window with it: one that closes after his hours finds him leaving a dark house
      this.lightHomes(false);
      return;
    }
    for (const h of this.homes) {
      const want = homeNow(this.world.b, s.state, h.id, s.tick);
      if (jumped) h.cameIn = -Infinity;
      if (h.walk) {
        if (jumped) this.placeHome(h, want);
        continue;
      }
      if (want === h.inside) continue;
      const pace = RICH.motion ? homePace(h.alive?.spec.person, h.alive && this.world.sheetsOf(h.alive.spec, h.alive.prefix)) : undefined;
      const way = this.wayOf(h);
      const move = homeMove({
        want,
        inside: h.inside,
        jumped,
        seen: way.some(([x, y]) => this.world.cameras.main.worldView.contains(x, y) || this.world.cameras.main.worldView.contains(x, y - T)),
        walks: pace !== undefined,
        // one door swings for one character at a time: the next one waits their turn
        clear: !this.homeDoor && !onWay(way, [this.world.player.x, this.world.player.y], T * 0.6),
      });
      if (move === 'place') {
        this.placeHome(h, want);
        // out of her view and not over a jump of the clock: she hears the door behind her, and the lamp takes its moment
        if (!jumped) {
          if (want) h.cameIn = s.tick;
          this.latchHome(h);
        }
      } else if (move === 'walk' && pace) {
        h.walk = { way: want ? way : way.reverse(), pace, walked: 0, home: want, wait: want ? 0 : OPEN_MS + DOOR_BEAT_MS };
        this.homeDoor = h.door;
        this.world.npcAt.delete(h.tile);
        if (h.alive) h.alive.walking = true;
        this.castAs(h.img, 'moving');
        if (!want) this.latchHome(h);
      }
    }
    this.lightHomes(jumped);
  }

  /** The windows of every house whose owner goes home for this player: looked at once a game minute, and as the land's windows are made. */
  lightHomes(atOnce = true): void {
    const s = this.world.session;
    if (!s?.started) return;
    const minute = Math.floor(s.tick * 1440 / this.world.b.params.day_length_ms);
    if (!atOnce && this.lampsMinute === minute) return;
    this.lampsMinute = minute;
    for (const h of this.homes) app.painted?.lightHome(h.door, homeLamp(this.world.b, s.state, h.id, s.tick, h.inside, h.cameIn), atOnce);
  }

  /** A door a character walked in through falls into its latch once it has swung shut. */
  private shutHomes(delta: number): void {
    for (const h of this.homes) {
      if (!(h.shuts > 0)) continue;
      h.shuts -= Math.min(100, delta);
      if (h.shuts <= 0 && !this.world.room && !this.world.entering) this.latchHome(h);
    }
  }

  /** The latch of a character's door, softer than her own, from where the door is. */
  private latchHome(h: Homebody): void {
    const [x, y] = [(h.door[0] + 0.5) * T, (h.door[1] + 1) * T];
    sound.sfx('latch', { gain: HOME_LATCH, heard: this.world.heardAt(x, y, 'world') });
  }

  /** The way from a character's place to the sill of their door, through the middle of the drawn opening where the land draws one. */
  private wayOf(h: Homebody): Point[] {
    const o = app.painted?.doors?.opening(h.door);
    return wayIn([h.x, h.y], o ? (o.left + o.right) / 2 : (h.door[0] + 0.5) * T, o ? o.sill + 1 : (h.door[1] + 1) * T);
  }

  /** One frame of a character's walk to or from their door, at their own pace with the pose locked to the ground (townwalk.ts); they stop while she stands in the way. */
  private walkHomes(delta: number, restored: readonly string[]): void {
    if (this.world.room || this.world.entering || app.ui.boxed) return;
    const dt = Math.min(100, delta);
    for (const h of this.homes) {
      const w = h.walk;
      if (!w || !h.alive) continue;
      if (w.wait > 0) {
        w.wait -= dt;
        if (w.wait > 0) continue;
        this.showHome(h, true);
      }
      const step = (dt * w.pace.paceArtPxS * T) / (TILE_ART_PX * 1000);
      const ahead = onWay(w.way, [this.world.player.x, this.world.player.y], T * 0.6, w.walked + step);
      if (!ahead && step > 0) {
        const before = w.walked;
        w.walked += step;
        if (h.img.visible) homeFootfalls(w.way, w.pace, before, w.walked, T, (at, foot) => {
          const view = this.world.cameras.main.worldView;
          const shown = view.contains(at.x, at.y) || view.contains(at.x, at.y - T);
          if (shown) sound.townStep(this.world.b, restored, Math.floor(at.x / T), Math.floor((at.y - 1) / T), h.id, foot, this.world.heardAt(at.x, at.y, 'world'));
        });
      }
      const at = wayAt(w.way, w.walked);
      this.speakOnWay(h, ahead ? this.world.key(Math.floor(at.x / T), Math.floor((at.y - 1) / T)) : undefined);
      if (at.done) {
        this.placeHome(h, w.home);
        if (w.home) {
          h.cameIn = this.world.session?.tick ?? -Infinity;
          h.shuts = CLOSE_MS;
        }
        continue;
      }
      const ref = `${h.alive.prefix}${sheetPath(h.alive.spec.person, ahead ? 'idle' : 'walk', at.view)}`;
      const frame = ahead ? 0 : Math.floor((w.walked * TILE_ART_PX) / T / w.pace.stepArtPx) % w.pace.poses;
      const sh = h.alive.shown;
      const spr = h.img as Phaser.GameObjects.Sprite;
      // a walk sheet names its ground point above its last row, the standing sheets stand on theirs
      if (ref !== sh.ref) retex(spr, ref, frame).setOrigin(0.5, footOrigin(ref, spr));
      else if (frame !== sh.frame) spr.setFrame(frame);
      if (at.flip !== spr.flipX) spr.setFlipX(at.flip);
      h.alive.shown = { ref, frame, flip: at.flip };
      spr.setPosition(at.x, at.y).setDepth(at.y);
      // the pot is on the tile once they are off it
      h.left?.setVisible(Math.abs(at.x - h.x) + Math.abs(at.y - h.y) > T * 0.75);
    }
  }

  /** Whoever is stopped on their way answers where they stand; walking on, nobody can speak to them. */
  private speakOnWay(h: Homebody, tile: string | undefined): void {
    if (tile === h.stopped) return;
    if (h.stopped !== undefined) this.world.npcAt.delete(h.stopped);
    if (tile !== undefined) this.world.npcAt.set(tile, h.id);
    h.stopped = tile;
  }

  /** In the valley or not: the sprite, and with it the figure's edge, its circle and its light at night (`people`). */
  private showHome(h: Homebody, shown: boolean): void {
    h.img.setVisible(shown);
    if (!shown) {
      for (const n of this.world.fireSide) {
        if (n.img !== h.img) continue;
        n.cut.setVisible(false);
        n.img.clearTint();
      }
    }
    const i = this.world.people.indexOf(h.img);
    if (shown && i < 0) this.world.people.push(h.img);
    else if (!shown && i >= 0) this.world.people.splice(i, 1);
  }

  /** How a person's shadow is laid: through its own image while they walk, so the layer of the standing shadows is not painted again each frame, and in that layer where they stand, from their sheet's first frame: an idle lays no new paint. */
  castAs(img: Standing, mode: 'moving' | 'rest'): void {
    const caster = this.world.cast?.of(img);
    if (caster) caster.mode = mode;
  }

  /** At home, or back at their place, at once. */
  placeHome(h: Homebody, inside: boolean): void {
    h.inside = inside;
    h.cameIn = -Infinity;
    h.shuts = 0;
    this.speakOnWay(h, undefined);
    if (h.walk) this.homeDoor = undefined;
    h.walk = undefined;
    this.showHome(h, !inside);
    h.img.setPosition(h.x, h.y).setDepth(h.y);
    h.left?.setVisible(inside);
    if (inside) this.world.npcAt.delete(h.tile);
    else this.world.npcAt.set(h.tile, h.id);
    if (h.alive) {
      h.alive.walking = false;
      this.castAs(h.img, 'rest');
      // their own life sets its picture again on the next frame
      h.alive.shown = { ref: '', frame: -1, flip: false };
    }
  }

  /** Whether a character is at home, asked by their room as she steps in: whoever was still on the way is there by then. */
  settleHome(npcId: string): boolean {
    const h = this.homes.find((q) => q.id === npcId);
    const s = this.world.session;
    if (!h || !s) return false;
    const want = homeNow(this.world.b, s.state, npcId, s.tick);
    if (h.walk || want !== h.inside) this.placeHome(h, want);
    return want;
  }
}
