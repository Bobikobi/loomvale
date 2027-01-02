/**
 * The woods of a painted land (the owner's pick of 05.12, "S3": a thinned natural forest with the shade under its crowns; notes of 06.12: trees off the paths, none up
 * toward the town, no bush over a crown). The trees are the land's own: each is one whole painted tree cut out of the plate's objects with its own pixels, the young and
 * the mid ones the same drawing reduced (docs/art/reuse/painted-woods/, no drawing, no model: docs/art/REUSE.md step 3), and three low pines drawn for it (low_pines.py there), packed in a small sheet (`woods.png`) with
 * the places as data (`woods.json`, scene px), both read beside the scene like the occluders. Nothing here touches the kernel or the map: a tree is scenery of the painted
 * land, drawn at its foot's row, lit by the hour and shadowed by the cast pass as every painted piece is; its trunk refuses the body the way the plate's own do (`feet`).
 * The shade under a crown is a soft ellipse in the shadow's own multiply tint (the walls' shade layer's), under everything that stands; the kit's oaks and a few of the plate's
 * own trees take the same shade, so the old trees and the new stand in one light.
 * Pure parts (`woodsFeet`, `shadeBox`, `readWoods`) are tested; `PaintedWoods` is the thin Phaser part.
 */
import * as Phaser from 'phaser';
import { coloursOf, type SheetMaps } from './pool-casters';
import { treePoint } from './painted-fall';

/** the sheet's texture key, which the cast pass reads at the density of the picture it was cut from (painted.ts castDensity) */
export const WOODS_KEY = 'painted:woods';
const SHADE_KEY = 'painted:crown-shade';
/** over the ground (0.5), its wall shade (0.53) and the walls' own layer's edge; under the walls (0.55) and everything that stands */
const SHADE_DEPTH = 0.545;
/** the stone's seat shade is this many times the stone's width (a little wider than the foot it sits under) */
const SEAT_WIDTH = 1.8;

export interface WoodsTree {
  id: string;
  /** the plate object the drawing was cut from, or the name of a drawing made for the land (a record, not read by the game) */
  src: number | string;
  /** what it is called where a tool asks (its relief: tools/src/kit/normals.ts reliefOf); none for a tree cut from the plate */
  kind?: string;
  age: 'young' | 'mid' | 'old';
  /** the foot: the first row under the tree and the middle of its last rows, scene px */
  x: number;
  y: number;
  /** its place on the sheet and its size */
  sx: number;
  sy: number;
  w: number;
  h: number;
  /** the foot inside the cut, px */
  fx: number;
  fy: number;
  /** the crown's width, px */
  cw: number;
  /** the trunk disc's radius, art px */
  r: number;
  /** how it sways where its picture does not say (painted-woods-sway.ts): a shrub with leaves to the ground goes as a bush; a number is the share of its height that stands, its bare trunk */
  sway?: 'bush' | number;
}

/** A fallen stone of the land, or many in one picture, cut from its plate like the trees (docs/art/reuse/painted-woods/stones.py). It lies: no shade of a crown under it and no trunk that stops a body (what stops one there is a line of the blocks file, or the map). */
export type WoodsStone = Omit<WoodsTree, 'src' | 'kind' | 'age' | 'cw' | 'r'> & { src: number[]; kind: string };

export interface WoodsData {
  format: 1;
  scene: string;
  sheet: { w: number; h: number };
  trees: WoodsTree[];
  /** the stones that lie, on the same sheet after the trees; one that a line of the blocks file names in its `pieces` goes with that line's restore */
  stones?: WoodsStone[];
  /** the shade under the crowns: the plate's own trees that take it too (by object index) and its strength, 0 to 1 */
  shade: { objects: number[]; strength: number };
}

export interface WoodsLoad {
  data: WoodsData;
  sheet: HTMLCanvasElement;
  /** the sheet's normal map (`woods_n.png`, one frame a tree: tools/src/kit/normals.ts normalRects), when the land has one: the sun lights each tree by it (#1204 step 4c) */
  normal?: HTMLCanvasElement;
}

/** The trunk discs of the woods, [x, y, r] in scene px: the same list the plate's `feet` is (walking.ts trunkDiscsOf). */
export function woodsFeet(d: WoodsData): [number, number, number][] {
  return d.trees.map((t) => [t.x, t.y - 1, t.r]);
}

/** The ellipse a crown's shade fills, in world units, from the crown's foot and width: the same figure for a woods tree, a kit oak and a plate tree. */
export function shadeBox(footX: number, footY: number, width: number): { x: number; y: number; w: number; h: number } {
  return { x: footX + width * 0.06, y: footY - width * 0.06, w: width * 1.25, h: width * 0.62 };
}

/** The sun's reach for a crown's shade: the cast shadow's shear (art px right and toward the viewer per art px of height) and its length as a share of the height (cast.ts `Sun`). */
export interface CrownSun {
  sx: number;
  sy: number;
  length: number;
}

/** The reference sun a plain `shadeBox` is drawn for: the land's 13:00 (the standard's noon row), which the caller reads from the land's own table; the valley's default table at 12:00 where it gives none. */
export const CROWN_NOON: CrownSun = { sx: 0, sy: -0.11, length: 0.11 };
/** how far a crown's shade slides along the sun's change from the reference (crown widths per unit of shear), and how much longer its long side grows per unit of the shadow's length */
const SLIDE = 0.6;
const STRETCH = 1.0;
/** the growth of the shadow's length (as a share of the height) over which the long side turns fully along the shadow's slope */
const TURN = 0.5;

/**
 * The crown's shade at the sun's hour (light rule L12: it slides with the sun's direction and stretches toward evening, like the cast shadows). At the reference sun it is `shadeBox` and level;
 * the morning's pushes it left, the evening's right and long, its long side turning toward the shadow's own slope as the shadow lengthens (`rot`, radians, clockwise on screen). The same two
 * numbers the cast shadows are drawn by, so a crown's shade and a trunk's shadow lean one way at every hour. A shadow shorter than the reference's never shrinks the shade below the plain one.
 */
export function shadeBoxAt(footX: number, footY: number, width: number, sun: CrownSun = CROWN_NOON, ref: CrownSun = CROWN_NOON): { x: number; y: number; w: number; h: number; rot: number } {
  const b = shadeBox(footX, footY, width);
  const dx = sun.sx - ref.sx;
  const dy = sun.sy - ref.sy;
  const grow = Math.max(0, sun.length - ref.length);
  const s = sun.sx < 0 ? -1 : 1;
  const slope = Math.atan2(s * sun.sy, Math.abs(sun.sx));
  const rot = slope * Math.min(1, grow / TURN) + 0;
  return { x: b.x + dx * SLIDE * width, y: b.y + dy * SLIDE * width, w: b.w + grow * STRETCH * width, h: b.h, rot };
}

/**
 * The woods of a land, or undefined for a land that has none (the file is absent) or when the page asks for the plain land (`nowoods`). A land whose `woods.json` is there
 * but whose sheet is not has none either: it draws as it did.
 */
export async function readWoods(base: string, off = false): Promise<WoodsLoad | undefined> {
  if (off) return undefined;
  const lost = (why: string): undefined => void console.warn(`painted: the woods did not load, the land has no trees of its own (${why})`);
  try {
    const res = await fetch(`${base}/woods.json`);
    if (!res.ok) return res.status === 404 ? undefined : lost(`woods.json answered ${res.status}`);
    const data = (await res.json()) as WoodsData;
    const png = await fetch(`${base}/woods.png`);
    if (!png.ok) return lost(`woods.png answered ${png.status}`);
    const sheet = await canvasOf(await png.blob());
    // its normal map, when there is one: without it the trees stand as they did
    const normal = await fetch(`${base}/woods_n.png`)
      .then(async (nrm) => (nrm.ok ? canvasOf(await nrm.blob()) : undefined))
      .catch(() => undefined);
    return { data, sheet, normal: normal && normal.width === sheet.width && normal.height === sheet.height ? normal : undefined };
  } catch (e) {
    return lost(String(e));
  }
}

/** A picture drawn onto a canvas of its size. */
export async function canvasOf(blob: Blob): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext('2d')?.drawImage(bmp, 0, 0);
  bmp.close();
  return c;
}

type Host = Phaser.Scene & { noCast: Set<Phaser.GameObjects.GameObject> };

/** How long a crown's shade takes to go or to come, ms, and how long it stays whole after the axe's last blow: the two end with the felled crown, which falls, lies and fades (world.ts `fall`: 520, 400 and 350 ms). */
const CROWN_FADE_MS = 1000;
const CROWN_STAYS_MS = 270;

/** A crown's soft shade. A kit tree's own (`of`) is there while the tree has its crown: `whole` is its share, held over 1 for the time it stays after the last blow. */
interface CrownShade {
  im: Phaser.GameObjects.Image;
  x: number;
  y: number;
  width: number;
  whole: number;
  gone?: boolean;
  size?: number;
  foot?: readonly [number, number];
  of?: { piece: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite; crowned: (key: string) => boolean; key: string; has: boolean };
}

export class PaintedWoods {
  /** the trees, then the stones */
  readonly sprites: Phaser.GameObjects.Sprite[] = [];
  private readonly shades: CrownShade[] = [];
  private readonly plateShades = new Map<number, CrownShade>();
  private sun: CrownSun = CROWN_NOON;
  private ref: CrownSun = CROWN_NOON;
  private readonly feetOf: (WoodsTree | WoodsStone)[] = [];
  /** each tree's alpha, for the see-through window (the figure behind a crown is seen through it, as through the plate's own trees) */
  private readonly alphas = new Map<Phaser.GameObjects.Sprite, { w: number; h: number; a: Uint8Array }>();
  private world?: Host;
  private tint = 0xffffff;
  private on = true;
  /** the sheet's maps for the night's pool, once read (null: the sheet has no normal map) */
  private sheetMaps?: SheetMaps | null;

  constructor(private readonly load: WoodsLoad, private readonly art: number) {}

  get feet(): [number, number, number][] {
    return woodsFeet(this.load.data);
  }

  /** The trees and their shade, once the scene exists. (x, y) is the land's origin in world px. */
  build(world: Host, x: number, y: number, trackDraw?: (sprite: Phaser.GameObjects.Sprite) => void): void {
    this.world = world;
    const { data, sheet } = this.load;
    const tex = world.textures.addCanvas(WOODS_KEY, sheet);
    if (!tex) return;
    // the trees' normal map as the texture's normal data: the sun (Light2D) turns each tree by its own shape, as it does the kit's pieces
    if (this.load.normal) tex.setDataSource(this.load.normal);
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    if (!world.textures.exists(SHADE_KEY)) this.makeShade(world, data.shade.strength);
    for (const t of [...data.trees, ...(data.stones ?? [])]) {
      tex.add(t.id, 0, t.sx, t.sy, t.w, t.h);
      const s = world.add.sprite(x + t.x / this.art, y + t.y / this.art, WOODS_KEY, t.id);
      s.setOrigin(t.fx / t.w, t.fy / t.h).setScale(1 / this.art).setDepth(t.y / this.art + y).setLighting(true);
      s.name = 'age' in t ? 'woods-tree' : 'woods-stone';
      world.noCast.add(s);
      this.sprites.push(s);
      trackDraw?.(s);
      this.feetOf.push(t);
      const px = sheet.getContext('2d')!.getImageData(t.sx, t.sy, t.w, t.h).data;
      const a = new Uint8Array(t.w * t.h);
      for (let i = 0; i < a.length; i++) a[i] = px[i * 4 + 3]!;
      this.alphas.set(s, { w: t.w, h: t.h, a });
      if ('age' in t) this.shade(world, x + t.x / this.art, y + t.y / this.art - 0.5, (t.cw / this.art) * (t.age === 'young' ? 0.9 : 0.95));
    }
  }

  /** The new trees, which sway: each one's row of the file, its sprite, and the pixels of its picture and its relief (none without a relief: a mesh is lit by it). */
  swayers(): { t: WoodsTree; spr: Phaser.GameObjects.Sprite; colour: () => Uint8ClampedArray; normal: () => Uint8ClampedArray }[] {
    const { data, sheet, normal } = this.load;
    if (!normal) return [];
    const of = (c: HTMLCanvasElement, t: WoodsTree): Uint8ClampedArray => c.getContext('2d')!.getImageData(t.sx, t.sy, t.w, t.h).data;
    return data.trees.flatMap((t, k) => (t.kind === 'props/new_tree' && this.sprites[k] ? [{ t, spr: this.sprites[k]!, colour: () => of(sheet, t), normal: () => of(normal, t) }] : []));
  }

  /** Whether this one is a stone that lies, no tree that stands. */
  lies(s: Phaser.GameObjects.GameObject): boolean {
    return this.sprites.indexOf(s as Phaser.GameObjects.Sprite) >= this.load.data.trees.length;
  }

  /** The kind the window before the player reads (see-waist.ts windowSort): the land's own word for its fallen stones, none for a tree. */
  windowKind(s: Phaser.GameObjects.GameObject): string | undefined {
    return this.lies(s) ? 'ruin' : undefined;
  }

  /** Each one's name in the mist's map, whether it lies, its box in scene px and its alpha, for what lies round them (the valley's mist). */
  boxes(): { id: string; lies: boolean; x: number; y: number; w: number; h: number; a: Uint8Array }[] {
    return this.sprites.map((s, k) => {
      const t = this.feetOf[k]!;
      return { id: t.id, lies: !('age' in t), x: Math.round(t.x - t.fx), y: Math.round(t.y - t.fy), w: t.w, h: t.h, a: this.alphas.get(s)!.a };
    });
  }

  /** The plate's own trees that take the shade under their crowns too (the scene's objects, by index). */
  shadePlate(objects: readonly { i: number; fx: number; fy: number; w: number }[], x: number, y: number): void {
    const world = this.world;
    if (!world) return;
    for (const i of this.load.data.shade.objects) {
      const o = objects[i];
      if (!o) continue;
      this.plateShades.set(o.i, this.shade(world, x + o.fx / this.art, y + o.fy / this.art, (o.w / this.art) * 0.9));
    }
  }

  /** A tree of the plate falls or is grown again: the ellipse under its crown, if it has one, goes and comes back with it. */
  plateShade(i: number, size: number, foot: readonly [number, number]): void {
    const q = this.plateShades.get(i);
    if (!q) return;
    q.gone = size === 0;
    q.size = size;
    q.foot = foot;
    if (size > 0) this.place(q);
    q.im.setVisible(this.on && size > 0);
  }

  /** A kit oak (a prop of the game's own) takes the same shade: its bounds give the crown. `crowned` says of a drawing whether it has one: felled, the tree is a stump and then a young tree, and has no such shade until it stands grown again. */
  shadeKit(o: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, crowned: (key: string) => boolean): void {
    const world = this.world;
    if (!world) return;
    const b = o.getBounds();
    this.shade(world, b.centerX, b.bottom - 0.5, b.width * 0.85).of = { piece: o, crowned, key: o.texture.key, has: true };
  }

  /** A kit standing stone's seat (owner 19.12, public #1553: it looks pasted on): the same soft shade under its foot, 1.8 times as wide as the stone (SEAT_WIDTH), so the grass about its foot is darker like the plate's own rocks'. */
  shadeStone(o: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): void {
    const world = this.world;
    if (!world) return;
    const b = o.getBounds();
    this.shade(world, b.centerX, b.bottom - 0.5, b.width * SEAT_WIDTH);
  }

  /** The hour's shadow colour (the multiply tint the walls' shade has), whether the sun is up (no shade at night, none with the shadows held off), the sun's reach now and the land's 13:00 one the plain shade was drawn for: the shade slides and stretches with the difference. */
  light(tint: number, visible: boolean, sun: CrownSun = CROWN_NOON, ref: CrownSun = CROWN_NOON): void {
    this.tint = tint;
    this.on = visible;
    this.sun = sun;
    this.ref = ref;
    for (const q of this.shades) {
      this.place(q);
      q.im.setTint(tint).setVisible(visible && !q.gone);
    }
  }

  private standing = false;

  /** A game is shown on this land: the next frame takes every kit tree as it stands, so a tree felled before this visit shows no shade that goes. */
  crownsStand(): void {
    this.standing = true;
  }

  /** One frame of the kit trees' shades: each goes as its felled crown goes and comes back when the tree stands grown. `fade` lays the share, so it runs after this. */
  stepCrowns(delta: number): void {
    const stays = 1 + CROWN_STAYS_MS / CROWN_FADE_MS;
    for (const q of this.shades) {
      const of = q.of;
      if (!of?.piece.active) continue;
      const key = of.piece.texture.key;
      if (key !== of.key) {
        of.key = key;
        of.has = of.crowned(key);
      }
      if (this.standing) q.whole = of.has ? stays : 0;
      else if (of.has ? q.whole < stays : q.whole > 0) q.whole = Math.max(0, Math.min(stays, q.whole + (of.has ? delta : -delta) / CROWN_FADE_MS));
    }
    this.standing = false;
  }

  /** Each crown's shade fades by the share of the sun a cloud takes away where it lies (`at` reads a world point: 0 in the open sun, up to the lift under the cloud's heart); null puts them all back. */
  fade(at: ((x: number, y: number) => number) | null): void {
    for (const q of this.shades) q.im.setAlpha(Math.min(1, q.whole) * (at && q.whole > 0 ? 1 - at(q.im.x, q.im.y) : 1));
  }

  /**
   * The sheet's maps for the night's pool (pool-casters.ts SheetMaps): the normal map the sun already turns the trees by, the sheet's alpha and colours, read once. The normal map is the sheet's own size, one normal a pixel (`full`), not a kit map's half. So a
   * lamp lights a tree by its relief and lays its shadow, as it does every other standing piece (#1204, the contact gate). None without a normal map: the tree stays as before.
   */
  maps(): SheetMaps | undefined {
    if (this.sheetMaps !== undefined) return this.sheetMaps ?? undefined;
    const { sheet, normal } = this.load;
    const a = sheet.getContext('2d')?.getImageData(0, 0, sheet.width, sheet.height).data;
    const n = normal?.getContext('2d')?.getImageData(0, 0, normal.width, normal.height).data;
    if (!normal || !a || !n) {
      this.sheetMaps = null;
      return undefined;
    }
    const alpha = new Uint8Array(sheet.width * sheet.height);
    for (let i = 0; i < alpha.length; i++) alpha[i] = a[i * 4 + 3]!;
    this.sheetMaps = { normal: n, nw: normal.width, nh: normal.height, alpha, aw: sheet.width, ah: sheet.height, colours: coloursOf(a, alpha.length), full: true };
    return this.sheetMaps;
  }

  /** A tree's size in sheet px, and its alpha at a row and column of its own frame (0 outside it). */
  sizeOf(s: Phaser.GameObjects.Sprite): [number, number] {
    const q = this.alphas.get(s);
    return q ? [q.w, q.h] : [0, 0];
  }

  alphaAt(s: Phaser.GameObjects.Sprite, ly: number, lx: number): number {
    const q = this.alphas.get(s);
    return q && lx >= 0 && ly >= 0 && lx < q.w && ly < q.h ? q.a[ly * q.w + lx]! : 0;
  }

  /** Each shows once the ground under its foot is a texture (a streamed land's unit may not have come in yet): `lit` says so for a scene px. One that is `cleared` went with a restore (painted-blocks.ts clearedPieces). */
  step(lit: (x: number, y: number) => boolean, cleared: ReadonlySet<string>): void {
    this.sprites.forEach((s, k) => {
      const t = this.feetOf[k]!;
      s.setVisible(!cleared.has(t.id) && lit(t.x, t.y - 1));
    });
  }

  private shade(world: Host, wx: number, wy: number, width: number): CrownShade {
    const im = world.add.image(wx, wy, SHADE_KEY).setDepth(SHADE_DEPTH).setBlendMode(Phaser.BlendModes.MULTIPLY).setTint(this.tint).setVisible(this.on);
    world.noCast.add(im);
    const q: CrownShade = { im, x: wx, y: wy, width, whole: 1 + CROWN_STAYS_MS / CROWN_FADE_MS };
    this.place(q);
    this.shades.push(q);
    return q;
  }

  private place(q: CrownShade): void {
    const size = q.size ?? 1;
    const [x, y] = q.foot && size !== 1 ? treePoint(q.x, q.y, ...q.foot, size) : [q.x, q.y];
    const b = shadeBoxAt(x, y, q.width * size, this.sun, this.ref);
    q.im.setPosition(b.x, b.y).setDisplaySize(b.w, b.h).setRotation(b.rot);
  }

  /** A white soft disc: its alpha is the share of the shadow's tint laid over the ground (full in the middle, fading to nothing at the rim). */
  private makeShade(world: Host, strength: number): void {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(64, 64, 8, 64, 64, 63);
    g.addColorStop(0, `rgba(255,255,255,${strength})`);
    g.addColorStop(0.62, `rgba(255,255,255,${strength * 0.78})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    world.textures.addCanvas(SHADE_KEY, c)?.setFilter(Phaser.Textures.FilterMode.LINEAR);
  }
}
