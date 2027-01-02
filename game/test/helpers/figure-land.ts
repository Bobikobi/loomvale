/**
 * The figure on the painted valley as the scene draws them, without a browser: the game's own depth steps (`sortPlayer`, `stepLow`, `PaintedStand`, `stepStrips`, `stepFooting`, `stepSeeThrough`) run over
 * the land's own pieces, woods and walls, and the answer is read off pixel by pixel: which pixels of hers a thing is drawn over. Only the engine under them is a stand-in: a sprite is its numbers and a
 * canvas is an array of pixels. A test that imports this mocks `phaser` first (painted.ts extends its classes at load).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

import { CONTENT_DIR } from '../../../tools/src/load';
import { readPng } from '../../../tools/src/pngcache';
import { app } from '../../src/app';
import { T } from '../../src/config';
import { baseScale, feetBelow, footOrigin } from '../../src/kitart';
import { PaintedMount } from '../../src/painted';
import { parseHeights } from '../../src/painted-heights';
import { OccIndex, type Footings, type Occluders } from '../../src/painted-occlude';
import { parsePieces } from '../../src/painted-pieces';
import { parseRests } from '../../src/painted-rests';
import { castScaled } from '../../src/painted-scale';
import { parseStands } from '../../src/painted-stand';
import { PaintedStand } from '../../src/painted-stand-draw';
import { cutSidesOf } from '../../src/see-cut-side';
import { HiddenBody } from '../../src/see-hidden';
import { notStoneOf } from '../../src/see-waist';
import { WorldScene } from '../../src/scenes/world';
import { ART_PX, type Disc } from '../../src/walking';
import { LAND, TOP, type ValleyGround, fixture, painted, scene } from './valley-ground';

const ART = ART_PX / T;
/** the land's first row and column, world units */
const ORIGIN: [number, number] = [T, TOP * T];
/** a pixel this opaque is drawn */
const DRAWN = 128;

interface Pixels { width: number; height: number; data: Uint8Array | Uint8ClampedArray }
/** A canvas that keeps its pixels. */
function canvas(width = 0, height = 0): Pixels & { getContext: () => object; getSourceImage: () => unknown; refresh: () => void } {
  const self = {
    width, height, data: new Uint8ClampedArray(0) as Uint8Array | Uint8ClampedArray,
    getSourceImage: () => self,
    refresh: () => undefined,
    getContext: () => {
      if (self.data.length !== self.width * self.height * 4) self.data = new Uint8ClampedArray(self.width * self.height * 4);
      return {
        drawImage: (img: Pixels, ...at: number[]) => {
          const [sx, sy, w, h, dx, dy] = at.length >= 8 ? [at[0]!, at[1]!, at[2]!, at[3]!, at[4]!, at[5]!] : [0, 0, img.width, img.height, at[0]!, at[1]!];
          for (let y = 0; y < h; y++) self.data.set(img.data.subarray(((sy + y) * img.width + sx) * 4, ((sy + y) * img.width + sx + w) * 4), ((dy + y) * self.width + dx) * 4);
        },
        getImageData: (x: number, y: number, w: number, h: number) => {
          const data = new Uint8ClampedArray(w * h * 4);
          for (let r = 0; r < h; r++) data.set(self.data.subarray(((y + r) * self.width + x) * 4, ((y + r) * self.width + x + w) * 4), r * w * 4);
          return { data, width: w, height: h };
        },
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
        putImageData: (img: Pixels, x: number, y: number) => {
          for (let r = 0; r < img.height; r++) self.data.set(img.data.subarray(r * img.width * 4, (r + 1) * img.width * 4), ((y + r) * self.width + x) * 4);
        },
      };
    },
  };
  return self;
}

/** A sprite's numbers, the ones the depth steps read and set. */
class Spr {
  x = 0; y = 0; originX = 0.5; originY = 1; scaleX = 1; scaleY = 1; depth = 0; alpha = 1; visible = true; flipX = false; isCropped = false; tintTopLeft = 0xffffff;
  /** the rows drawn, from the top; all while nothing crops it */
  rows = Infinity;
  name = '';
  private readonly kept = new Map<string, unknown>();
  constructor(public texture: { key: string } & Record<string, unknown>, public frame: { cutX: number; cutY: number; cutWidth: number; cutHeight: number }) {}
  get displayWidth(): number { return this.frame.cutWidth * Math.abs(this.scaleX); }
  get displayHeight(): number { return this.frame.cutHeight * Math.abs(this.scaleY); }
  get width(): number { return this.frame.cutWidth; }
  get height(): number { return this.frame.cutHeight; }
  setPosition(x: number, y: number): this { [this.x, this.y] = [x, y]; return this; }
  setOrigin(x: number, y = x): this { [this.originX, this.originY] = [x, y]; return this; }
  setScale(k: number): this { this.scaleX = this.scaleY = k; return this; }
  setDepth(d: number): this { this.depth = d; return this; }
  setVisible(on: boolean): this { this.visible = on; return this; }
  setAlpha(a: number): this { this.alpha = a; return this; }
  setTint(t: number): this { this.tintTopLeft = t; return this; }
  setLighting(): this { return this; }
  setCrop(_x?: number, _y?: number, _w?: number, h?: number): this { this.isCropped = h !== undefined; this.rows = h ?? Infinity; return this; }
  setData(k: string, v: unknown): this { this.kept.set(k, v); return this; }
  getData(k: string): unknown { return this.kept.get(k); }
  destroy(): void { this.visible = false; }
}

/** One thing drawn on the land that can stand before her or behind her. */
export interface Thing {
  id: string;
  kind: string;
  x0: number; y0: number; w: number; h: number;
  /** its foot, scene px */
  fx: number; fy: number;
  /** whether it has a pixel at a place of the scene; one of its baked ground is none */
  solid: (x: number, y: number) => boolean;
  /** of her points those it is drawn over now, a byte each */
  over: (points: readonly Point[]) => Uint8Array;
  /** how much of it the window takes away at a place of the scene now, 0 to 1 */
  open: (x: number, y: number) => number;
}
export type Point = readonly [number, number];
export type Facing = 'down' | 'up' | 'left' | 'right';

/** A moving body's cast shadow: the box it lies in, scene px, and the row its caster sorts by (hers when none is given). */
export interface Shade { x: number; y: number; w: number; h: number; row?: number }

export interface FigureLand {
  things: readonly Thing[];
  /** the walls' own plate at a place of the scene */
  wall: (x: number, y: number) => boolean;
  /** her body set down (world art px), looking a way, with the shadows that lie round it; what is drawn over what is worked out anew */
  stand: (x: number, y: number, facing?: Facing, shades?: readonly Shade[]) => void;
  /** the next place of a jump: the same, with the row held as in the air and her drawing `up` art px over the ground */
  hop: (x: number, y: number, jump: { from: Point; to: Point }, up: number, facing?: Facing) => void;
  /** her drawn pixels now, scene px, head first; what a wall's ragged foot cuts off her is not among them */
  ink: () => Point[];
  /** her lowest sole, scene px */
  sole: () => Point;
  /** whether the walls are drawn over a body at a place now */
  walled: (x: number, y: number) => boolean;
  /** lets the see-through window open where it opens */
  look: () => void;
  /** whether the scene counts her as hidden */
  hidden: () => boolean;
}

/** One step of the draw order put back to what it was before its mend: a sweep that stays green on it sees nothing. */
export interface Undone {
  /** the pieces' stand readings, as an older file had them */
  stands?: (pieces: Record<string, unknown>) => void;
  /** a lying piece has no foot line */
  heights?: false;
  /** a wall's ragged foot does not cut her */
  footings?: false;
  /** whose cast shadows the walls are not asked about */
  shadows?: 'hers' | 'others';
  /** in a jump she sorts by the ground under her */
  air?: false;
  /** the window counts her body on the walk sheet */
  walkPoints?: true;
  /** the window is cut for a figure of this size */
  figK?: number;
}

interface Mount {
  stepLow(): void; stepStrips(): void; stepFooting(): void; stepSeeThrough(ms: number): void;
  hidden: HiddenBody; stripImgs: Map<number, unknown>;
  seeMasks: Map<Spr, { k: number; sort: string; x: number; y: number; a: number }>;
  seeKey(sort: string): string;
}

/** The land with her on it. `race`: whose sheets she is drawn with. */
export function figureLand(ground: ValleyGround, race = 'core/human', undone: Undone = {}): FigureLand {
  const { b, state, discs } = ground;
  const sprites = castScaled({ ...b.sprites });
  const bundle = { ...b, sprites };
  (app as { bundle?: unknown }).bundle = bundle;
  (app as { painted?: unknown }).painted = {};
  (globalThis as { document?: unknown }).document = { createElement: () => canvas() };
  (globalThis as { window?: unknown }).window ??= { location: { search: '' } };

  const made = new Map<string, Record<string, unknown> & { key: string }>();
  const texture = (key: string) => {
    let t = made.get(key);
    if (!t) {
      const info = sprites[key]!;
      const [, creator, , ...file] = info.url.split('/');
      const png = readPng(join(CONTENT_DIR, 'kit', creator!, ...file));
      const source = { image: png };
      const frames = Array.from({ length: info.frames }, (_, n) => {
        const across = Math.max(1, Math.floor(png.width / info.w));
        return { cutX: (n % across) * info.w, cutY: Math.floor(n / across) * info.h, cutWidth: info.w, cutHeight: info.h, source };
      });
      made.set(key, (t = { key, get: (n?: number | string) => frames[Number(n ?? 0)] ?? frames[0], getFrameNames: () => frames.map((_, n) => String(n)), getSourceImage: () => png }));
    }
    return t;
  };
  // the land's own sheet: a rectangle cut from it is named and sized by the one who cuts it (painted-stand-draw.ts)
  const cuts = new Map<string, Spr['frame']>();
  const objects = { key: 'painted:objects', has: (n: string) => cuts.has(n), add: (n: string, _: number, cutX: number, cutY: number, cutWidth: number, cutHeight: number) => cuts.set(n, { cutX, cutY, cutWidth, cutHeight }), get: (n: string) => cuts.get(n) };
  made.set('painted:objects', objects);
  const textures = {
    exists: (key: string) => made.has(key) || !!sprites[key],
    get: texture,
    createCanvas: (key: string, w: number, h: number) => {
      const c = Object.assign(canvas(w, h), { key });
      made.set(key, c as never);
      return c;
    },
  };

  // the land's pieces, each with its alpha
  const sheets = scene.tiles.units.map((u) => ({ wide: u.layers.find((l) => l.name === 'objects')!.w, alpha: inflateSync(readFileSync(join(LAND, u.alpha))) }));
  const pieceAlpha = new Map<number, Uint8Array>();
  const pictureIds = parsePieces(painted('pieces'), 'valley-v1')!;
  const pieces = scene.objects.map((o, k) => {
    const [unit, sx, sy] = scene.tiles.pieces[k]!;
    const { wide, alpha } = sheets[unit]!;
    const a = new Uint8Array(o.w * o.h);
    for (let y = 0; y < o.h; y++) a.set(alpha.subarray((sy + y) * wide + sx, (sy + y) * wide + sx + o.w), y * o.w);
    pieceAlpha.set(o.i, a);
    // as painted.ts builds it
    const spr = new Spr(objects, { cutX: 0, cutY: 0, cutWidth: o.w, cutHeight: o.h });
    return spr.setPosition(ORIGIN[0] + (o.x0 + o.w / 2) / ART, ORIGIN[1] + (o.y0 + o.h) / ART).setScale(1 / ART).setDepth((o.fy + 1) / ART + ORIGIN[1]).setData('kind', o.kind);
  });
  // the woods' trees and stones, as painted-woods.ts builds them
  interface Laid { id: string; x: number; y: number; sx: number; sy: number; w: number; h: number; fx: number; fy: number }
  const { trees, stones } = painted<{ trees: Laid[]; stones: Laid[] }>('woods');
  const png = readPng(join(LAND, '..', '..', '..', 'painted', 'valley-v1.woods.png'));
  const laid = [...trees, ...stones].map((t, k) => {
    const a = new Uint8Array(t.w * t.h);
    for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) a[y * t.w + x] = png.data[((t.sy + y) * png.width + t.sx + x) * 4 + 3]!;
    const spr = new Spr({ key: 'painted:woods' }, { cutX: t.sx, cutY: t.sy, cutWidth: t.w, cutHeight: t.h })
      .setPosition(ORIGIN[0] + t.x / ART, ORIGIN[1] + t.y / ART).setOrigin(t.fx / t.w, t.fy / t.h).setScale(1 / ART).setDepth(t.y / ART + ORIGIN[1]);
    return { t, a, spr, stone: k >= trees.length };
  });
  const laidOf = new Map(laid.map((l) => [l.spr, l]));
  const woods = {
    sprites: laid.map((l) => l.spr),
    sizeOf: (s: Spr) => [laidOf.get(s)!.t.w, laidOf.get(s)!.t.h],
    alphaAt: (s: Spr, r: number, c: number) => laidOf.get(s)!.a[r * laidOf.get(s)!.t.w + c] ?? 0,
    windowKind: (s: Spr) => (laidOf.get(s)!.stone ? 'ruin' : undefined),
    lies: (s: Spr) => laidOf.get(s)!.stone,
  };

  const rests = parseRests(painted('rests'), 'valley-v1');
  const standFile = painted<{ pieces: Record<string, unknown> }>('stand');
  undone.stands?.(standFile.pieces);
  const stands = parseStands(standFile, 'valley-v1')!;
  const frame = (key: string): Spr => new Spr(texture(key) as never, (texture(key).get as (n: number) => Spr['frame'])(0));
  const player = frame(bundle.races[race]!.sprite);
  const body = { x: 0, y: 0, moving: false, walked: 0 };
  const session = { facing: 'down', state: { ...state, player: { ...state.player, race } } };
  let shades: readonly Shade[] = [];
  const at = (row: number): number => ORIGIN[1] + (row + 1) / ART;
  const world = Object.assign(Object.create(WorldScene.prototype) as object, {
    player, body, session, b: bundle, textures, hop: null as { from: Point; to: Point } | null, kitFeet: () => discs as readonly Disc[], noCast: new Set(), children: { list: [player] }, falling: false, footCut: undefined,
    add: { image: (x: number, y: number, key: string, name: string) => new Spr({ key }, cuts.get(name)!).setPosition(x, y) },
    cast: {
      eachOwnShadow: (visit: (caster: { depth: number }, shade: object) => void) => {
        for (const s of shades) if (undone.shadows !== (s.row === undefined ? 'hers' : 'others')) visit(s.row === undefined ? player : { depth: at(s.row) }, { x: ORIGIN[0] + s.x / ART, y: ORIGIN[1] + s.y / ART, displayWidth: s.w / ART, displayHeight: s.h / ART });
      },
    },
  }) as unknown as { sortPlayer(): void; restStand(s: object): { key: string; flip?: boolean } | undefined; hop: { from: Point; to: Point } | null };

  const stand = new PaintedStand(world as never, ORIGIN, ART, Math.max(ORIGIN[1] + 0.5, 3.6), () => undefined, () => undefined);
  scene.objects.forEach((o, k) => {
    const st = stands.pieces[pictureIds.pieces[String(o.i)]!];
    if (st) stand.add(o, pieces[k] as never, st);
  });
  // each rectangle the size its picture is cut to
  const alphaOf = (o: { i: number; w: number }) => (x: number, y: number): boolean => pieceAlpha.get(o.i)![y * o.w + x]! > 0;
  stand.step(alphaOf);

  const strip = (): Spr => new Spr({ key: 'painted:walls' }, { cutX: 0, cutY: 0, cutWidth: 0, cutHeight: 0 });
  const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
    hold: new Set<string>(), world: undone.walkPoints ? Object.create(world, { restStand: { value: () => undefined } }) as typeof world : world, bundle, session, scene, tiles: { units: scene.tiles.units }, origin: ORIGIN, y0: TOP, sprites: pieces, spriteObj: scene.objects, pieceAlpha, woods, stand, rests, pictureIds, heights: undone.heights === false ? undefined : parseHeights(painted('heights'), 'valley-v1'),
    lowDone: false, lowList: [], lowPieces: 0, meshes: new Map(), figK: undone.figK ?? 0, edge: [], footed: false, footings: undone.footings === false ? undefined : painted<Footings>('footings'),
    occ: new OccIndex(painted<Occluders>('occluders'), scene.tiles.units), stripWant: new Set(), stripAsk: new Set(), stripImgs: new Map(), actorKeys: new Map(), actorAsks: new WeakMap(), unitImgs: { has: () => true }, boxes: new Map(), opaqueBox: () => undefined, poolOf: () => [], newStrip: strip,
    seeThrough: true, seeAmount: 0, seeMasks: new Map(), treeSways: new Map(), standSee: new Map(), hidden: new HiddenBody(), seePoints: [], seeLand: [], figPts: [], figTop: 0, shareOf: { key: '', k: 1 }, bodies: new Map(), bodyFor: { sheet: '', facing: '' },
    seeFade: 0.95, seeGrow: 1, seeEdge: 8.5, cutSides: cutSidesOf(pictureIds), notStone: notStoneOf(painted('notstone'), pictureIds, 'valley-v1'),
    // the window's own picture, laid where the scene lays it; the filter that draws it is the engine's
    addSeeMask(this: { seeTexture(sort: string): boolean; seeMasks: Map<unknown, unknown> }, s: unknown, sort: string) {
      if (!this.seeTexture(sort)) return undefined;
      const m = { k: 0, sort, padX: 0, padY: 0, x: 0, y: 0, a: 0, img: { scaleX: 1 } };
      this.seeMasks.set(s, m);
      return m;
    },
    seeMaskAt: (m: { x: number; y: number; a: number }, x: number, y: number, a: number) => { Object.assign(m, { x, y, a }); },
    dropSeeMask(this: { seeMasks: Map<unknown, unknown> }, s: unknown) { this.seeMasks.delete(s); },
  }) as unknown as Mount;

  /** the share of a sprite its window takes at a place of the scene */
  const openAt = (spr: Spr, X: number, Y: number): number => {
    const m = mount.seeMasks.get(spr);
    if (!m) return 0;
    const pic = textures.get(mount.seeKey(m.sort)) as unknown as Pixels;
    const [px, py] = [Math.floor(X - (spr.x - ORIGIN[0] - spr.displayWidth * spr.originX) * ART - m.x + pic.width / 2), Math.floor(Y - (spr.y - ORIGIN[1] - spr.displayHeight * spr.originY) * ART - m.y + pic.height / 2)];
    return px < 0 || py < 0 || px >= pic.width || py >= pic.height ? 0 : (pic.data[(py * pic.width + px) * 4 + 3]! / 255) * m.a;
  };
  const everywhere = (n: number, on: boolean): Uint8Array => new Uint8Array(n).fill(on ? 1 : 0);
  const things: Thing[] = [
    ...scene.objects.map((o, k): Thing => {
      const spr = pieces[k]!;
      const a = pieceAlpha.get(o.i)!;
      const g = stand.groundOf(o.i);
      const has = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < o.w && y < o.h && a[y * o.w + x]! >= DRAWN;
      const rects = stand.shown().find((e) => e.o.i === o.i)?.imgs as unknown as Spr[] | undefined;
      return {
        id: pictureIds.pieces[String(o.i)]!, kind: o.kind, x0: o.x0, y0: o.y0, w: o.w, h: o.h, fx: o.fx, fy: o.fy,
        solid: (x, y) => has(x - o.x0, y - o.y0) && !(g && g[(y - o.y0) * o.w + x - o.x0]! < 0),
        over: (points) => {
          const out = everywhere(points.length, false);
          if (!g) {
            if (spr.depth > player.depth) points.forEach(([x, y], q) => { if (has(x - o.x0, y - o.y0)) out[q] = 1; });
          } else stand.covered(o.i, points, player.depth, { mark: (q) => { out[q] = 1; } });
          return out;
        },
        open: (x, y) => (rects ? Math.max(0, ...rects.map((r) => (mount.seeMasks.has(r) ? openAt(r, x, y) : 0))) : openAt(spr, x, y)),
      };
    }),
    ...laid.map(({ t, a, spr, stone }): Thing => {
      const [x0, y0] = [Math.round(t.x - t.fx), Math.round(t.y - t.fy)];
      const has = (x: number, y: number): boolean => x >= x0 && y >= y0 && x < x0 + t.w && y < y0 + t.h && a[(y - y0) * t.w + x - x0]! >= DRAWN;
      return {
        id: t.id, kind: stone ? 'ruin' : 'tree', x0, y0, w: t.w, h: t.h, fx: t.x, fy: t.y, solid: has,
        over: (points) => { const out = everywhere(points.length, false); if (spr.depth > player.depth) points.forEach(([x, y], q) => { if (has(x, y)) out[q] = 1; }); return out; },
        open: (x, y) => openAt(spr, x, y),
      };
    }),
  ];

  const plate = new Uint8Array(scene.width * scene.height);
  for (const [x, y, n] of fixture<{ runs: [number, number, number][] }>('valley-walls-alpha.json').runs) plate.fill(1, y * scene.width + x, y * scene.width + x + n);
  const wall = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < scene.width && y < scene.height && plate[y * scene.width + x] === 1;
  const rects = (mount as unknown as { occ: OccIndex<never> }).occ.rects;

  // her drawing's pixels from its place, per sheet and side, at one a scene px
  const drawn = new Map<string, Point[]>();
  const offsets = (): Point[] => {
    const key = `${player.texture.key}${player.flipX}`;
    let list = drawn.get(key);
    if (!list) {
      list = [];
      const img = (player.texture.getSourceImage as () => Pixels)();
      const { cutX, cutY, cutWidth, cutHeight } = player.frame;
      const step = player.scaleX * ART;
      const [left, top] = [-player.originX * cutWidth * step, -player.originY * cutHeight * step];
      for (let y = Math.ceil(top); y < top + cutHeight * step; y++) for (let x = Math.ceil(left); x < left + cutWidth * step; x++) {
        let c = Math.floor((x - left) / step);
        if (player.flipX) c = cutWidth - 1 - c;
        if (img.data[((cutY + Math.floor((y - top) / step)) * img.width + cutX + c) * 4 + 3]! >= DRAWN) list.push([x, y]);
      }
      drawn.set(key, list);
    }
    return list;
  };
  let lift = 0;
  const set = (x: number, y: number, facing: Facing, hop: typeof world.hop): void => {
    session.facing = facing;
    const { key, flip } = world.restStand(session)!;
    if (player.texture.key !== key) Object.assign(player, { texture: texture(key), frame: (texture(key).get as (n: number) => Spr['frame'])(0) });
    player.setScale(baseScale(key));
    player.flipX = !!flip;
    [body.x, body.y] = [x, y];
    // as drawBody and standOnFeet place her
    player.setPosition(x / ART, y / ART + T / 2).setOrigin(0.5, footOrigin(key, player as never));
    world.hop = undone.air === false ? null : hop;
    world.sortPlayer();
    mount.stepLow();
    mount.stepStrips();
    mount.stepFooting();
  };
  return {
    things, wall,
    stand: (x, y, facing = 'down', round = []) => { lift = 0; shades = round; set(x, y, facing, null); },
    hop: (x, y, jump, up, facing = 'down') => { lift = up; shades = []; set(x, y, facing, world.hop?.from === jump.from ? world.hop : { from: jump.from, to: jump.to }); },
    ink: () => {
      const [x, y] = [Math.round((player.x - ORIGIN[0]) * ART), Math.round((player.y - ORIGIN[1]) * ART - lift)];
      const last = player.rows === Infinity ? Infinity : y + (player.rows - player.originY * player.frame.cutHeight) * player.scaleY * ART;
      return offsets().map(([dx, dy]): Point => [x + dx, y + dy]).filter(([, py]) => py < last);
    },
    sole: () => [(player.x - ORIGIN[0]) * ART, (player.y + feetBelow(player as never) - ORIGIN[1]) * ART],
    walled: (x, y) => wall(x, y) && [...mount.stripImgs.keys()].some((id) => { const r = rects[id]!; return x >= r[0] && x < r[0] + r[2] && y >= r[1] && y < r[1] + r[3]; }),
    look: () => {
      // a new place: nothing of the last one's windows stays
      mount.seeMasks.clear();
      (mount as unknown as { standSee: Map<number, number> }).standSee.clear();
      mount.hidden = new HiddenBody();
      for (let f = 0; f < 4; f++) {
        mount.stepSeeThrough(400);
        mount.hidden.settle((mount as unknown as { figPts: Point[] }).figPts);
      }
      mount.stepSeeThrough(400);
    },
    hidden: () => mount.hidden.now,
  };
}
