import * as Phaser from 'phaser';
import { paintedFogDepth } from './light';
import { MIST, fieldKept, mistForce, mistShader } from './mist-form';
import { PLANTS, type StandingPiece, TALL, TILE, groundLines, partedAt } from './mist-heights';
import { partedCrown } from './painted-stand';
import { type AlphaCut, HeightMap, type MapAsk, type MapMade, type PictureAsk, type PictureRead, type UnitRead, alphaCut } from './mist-map';
import { MistField } from './painted-mist-field';
import { bandRenderer, type BandStorage } from './tex-bands';

/**
 * The valley's mist on the painted land (public #1307): its one quad over the whole land, its noise tile and the map of how high the trees stand. The look is mist-form.ts's, the heights are
 * mist-heights.ts's. What it costs (docs/team/PERFORMANCE.md): the GPU works its noise out at a quarter of the screen's side in one small pass (painted-mist-field.ts) and draws one quad in the lit
 * fog's place with two reads a pixel, five over a tree, where that one had up to fifteen; the CPU works on change only,
 * when a unit streams in or a tree is felled or grown: a worker makes the tiles of heights (mist-worker.ts, mist-map.ts) and a frame lays those that are back, inside the land's budget (painted.ts
 * budgeted); in a frame where nothing changed it sets the program's uniforms.
 */

/** One byte a scene px: the only texture the mist holds beside its noise. */
const HIGH_KEY = 'painted:mist-high';
const NOISE_KEY = 'painted:mist-noise';
/** The mist stands from the land's first frame. The trees rise out of it together, over this long, ms. */
const RISE_MS = 1200;
/** They begin once all in her view have their heights (tiles within this many scene px of her), or a crown would come out of it a tile at a time; after this long, ms, those that have theirs begin. */
const NEAR = 400;
const WAIT_MS = 8000;
/** She did not walk this far in a frame, scene px: she woke or was carried there, so the trees round her rise anew if theirs are still to come. */
const JUMP = 256;
/** The noise tile until its picture is in: one grey, the three mists' mean, so the land is under an even mist and never bare. */
const EVEN = `rgb(${Array(3).fill(Math.round(MIST.sheets[1]!.mean * 255)).join(',')})`;

/** What the mist needs from the land it lies on, read as it draws. */
export interface MistLand {
  /** scene px */
  width: number;
  height: number;
  /** the fog's clock, seconds */
  drift(): readonly [number, number];
  /** her tile's corner, scene px, y down */
  walker(): readonly [number, number];
  /** whether the land where she stands is in and lit, and the units (by their place in `units`) whose pieces the page is still to hand over (piece) */
  lit(): boolean;
  coming(): readonly number[];
  hold: ReadonlySet<string>;
}

/** A piece of the land's sheet as the scene file gives it. */
interface SheetPiece {
  i: number;
  kind: string;
  x0: number;
  y0: number;
  w: number;
  h: number;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A unit of a land that streams: the box its pieces reach over, scene px, the file with its sheet's alpha if it has one, and its pieces with their place in that sheet. */
export interface MistUnit {
  reach: Box;
  file?: { url: string; w: number; h: number };
  pieces: readonly { o: SheetPiece; sx: number; sy: number }[];
}

type Kit = Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;

export class PaintedMist {
  quad?: Phaser.GameObjects.Shader;
  private tones: { light: [number, number, number]; shade: [number, number, number] } = { light: [1, 1, 1], shade: [0.5, 0.5, 0.5] };
  private force = mistForce(1);
  /** the heights' tiles: which are to be made, with the worker and laid */
  private readonly map: HeightMap;
  private worker?: Worker;
  private reaches: readonly Box[] = [];
  /** the plants' ground rows, by the piece's index: of the sheet alone, so found once */
  private readonly grounds = new Map<number, { foot: number; tall: boolean }>();
  /** a cut crown whose picture holds another tree beside it: the crown's last column, and that tree's own ground, by the piece's index */
  private readonly beside = new Map<number, { x1: number; ground: { foot: number; tall: boolean } }>();
  private store?: BandStorage;
  /** when the land was first seen lit, and when the trees began to rise, by the scene's clock */
  private litAt = -1;
  private roseAt = -1;
  private was: readonly [number, number] = [0, 0];
  /** the hour's tones are known: before that it is not drawn; `drawn`: a frame has shown it with the trees still under it */
  private toned = false;
  private drawn = false;
  /** the kit's trees as they were last read, and each picture's alpha by its key */
  private readonly kits = new Map<Kit, { id: string; was: string }>();
  private readonly kitAlpha = new Map<string, AlphaCut | 'reading' | 'here'>();
  /** a picture of the kit has been read since the last look at its trees; `looked`: they have all been seen once */
  fresh = false;
  private looked = false;

  /** `idOf`: a piece's picture id by its number, which CUT_CROWNS is keyed by */
  constructor(private readonly world: Phaser.Scene, private readonly land: MistLand, objects: readonly SheetPiece[], idOf: (i: number) => string | undefined = () => undefined) {
    this.map = new HeightMap(land.width, land.height, (px, x, y) => this.lay(px, x, y), this.startWorker());
    const plants = objects.filter((o) => PLANTS.has(o.kind));
    const byId = new Map(plants.map((o, k) => [idOf(o.i), k]));
    const parted = plants.map((o) => partedCrown(idOf(o.i), o.h));
    const cut = parted.map((c) => c && byId.get(c.under));
    const boxes = plants.map((o) => ({ x: o.x0, y: o.y0, w: o.w, h: o.h }));
    groundLines(boxes, cut).forEach((g, k) => this.grounds.set(plants[k]!.i, g));
    const own = groundLines(boxes);
    plants.forEach((o, k) => {
      const x1 = parted[k]?.x1;
      if (x1 !== undefined && x1 < o.w - 1 && cut[k] !== undefined) this.beside.set(o.i, { x1, ground: own[k]! });
    });
  }

  /** Lays the mist's quad, before the land's first frame: `texels` is the side of the fog's noise tile (noise), (x, y) the land's origin in world px and `art` its scene px a world px. */
  open(texels: number, x: number, y: number, art: number): void {
    if (this.quad) return;
    const { textures } = this.world;
    const tile = textures.exists(NOISE_KEY) ? undefined : textures.createCanvas(NOISE_KEY, texels, texels);
    if (tile) {
      const ctx = tile.getContext();
      ctx.fillStyle = EVEN;
      ctx.fillRect(0, 0, texels, texels);
      this.smooth(tile);
    }
    this.layHeights();
    const { land } = this;
    // the three mists' fields, kept small; none under `hold=fullmist`, where the quad works them out itself
    const field = fieldKept(land.hold) ? new MistField(this.world, [x, y], art, NOISE_KEY, texels, () => land.drift(), () => !!this.quad?.visible, (key) => this.quad?.setTextures([key, HIGH_KEY])) : undefined;
    this.quad = this.world.add.shader(
      {
        name: field ? 'painted-mist' : 'painted-mist-full',
        fragmentSource: mistShader(texels, !!field),
        setupUniforms: (set: (name: string, value: unknown) => void) => {
          const [wx, wy] = land.walker();
          if (field) {
            set('uField', 0);
            set('uBox', field.box);
          } else {
            set('uNoise', 0);
            set('uDrift', land.drift());
          }
          set('uHigh', 1);
          set('uSize', [land.width, land.height]);
          set('uUnit', [0, 0, 1, 1]);
          set('uWalker', [wx, land.height - wy]);
          set('uShow', land.hold.has('fogmap') ? 1 : 0);
          set('uRise', this.risen());
          set('uForce', this.force);
          set('uLight', this.tones.light);
          set('uShade', this.tones.shade);
        },
      } as unknown as Phaser.Types.GameObjects.Shader.ShaderQuadConfig,
      x,
      y,
      land.width / art,
      land.height / art,
      // the fields' target takes the noise's place before the mist's first frame
      [NOISE_KEY, HIGH_KEY],
    ) as Phaser.GameObjects.Shader;
    this.quad.setOrigin(0).setDepth(paintedFogDepth()).setBlendMode(Phaser.BlendModes.NORMAL);
    this.readLevers();
  }

  /** The fog's noise, drawn into its tile when its picture is in. */
  noise(img: CanvasImageSource): void {
    const tile = this.world.textures.get(NOISE_KEY) as Phaser.Textures.CanvasTexture;
    tile.getContext().drawImage(img, 0, 0);
    this.smooth(tile);
  }

  /** Sends the noise tile up. A noise is one read between its cells, so it is the one texture here that is smoothed. */
  private smooth(tile: Phaser.Textures.CanvasTexture): void {
    tile.refresh();
    tile.setFilter(Phaser.Textures.FilterMode.LINEAR);
  }

  /** The measuring lever `nofog`, read again when the levers change. */
  readLevers(): void {
    this.quad?.setVisible(this.toned && !this.land.hold.has('nofog'));
  }

  /** The hour's two tones (mist-form.ts mistTones), and how much of the day it has (mistDayAt). */
  light(tones: { light: [number, number, number]; shade: [number, number, number] }, day: number): void {
    this.tones = tones;
    this.force = mistForce(day);
    this.toned = true;
  }

  /** How far the trees have risen out of it: all the way where the fog's clock is held, so a measure's first frame is its last. */
  private risen(): number {
    if (this.land.hold.has('fog')) return 1;
    const { now } = this.world.time;
    const at = this.land.walker();
    if (Math.hypot(at[0] - this.was[0], at[1] - this.was[1]) > JUMP) {
      this.litAt = -1;
      if (this.waits()) this.roseAt = -1;
    }
    this.was = at;
    if (this.roseAt < 0) {
      if (this.litAt < 0 && this.land.lit()) this.litAt = now;
      if (this.waits() && (this.litAt < 0 || now - this.litAt < WAIT_MS)) {
        this.drawn ||= this.toned;
        return 0;
      }
      // heights that are in before its first frame stand in it from the start
      this.roseAt = this.drawn ? now : now - RISE_MS;
    }
    const k = Math.min(1, (now - this.roseAt) / RISE_MS);
    return k * k * (3 - 2 * k);
  }

  /** Whether a tree in her view may still be without its height. */
  private waits(): boolean {
    if (!this.looked) return true;
    const [wx, wy] = this.land.walker();
    const coming = this.land.coming();
    const lit = this.land.lit();
    for (const [u, { x, y, w, h }] of this.reaches.entries()) {
      const at = this.map.unit(u);
      // the page hands a unit's pieces over once the land is lit
      if (at === 'in' || (at === 'none' && lit && !coming.includes(u))) continue;
      if (Math.hypot(Math.max(x - wx, 0, wx - x - w), Math.max(y - wy, 0, wy - y - h)) < NEAR) return true;
    }
    return this.map.left(NEAR, wx, wy) > 0;
  }

  /** Whether the mist is laid and every height it knows of is in it. */
  get done(): boolean {
    return !!this.quad && this.map.done;
  }

  /** The land's units, told once: the worker reads their pieces from the land's files at once, so the heights do not wait for the pictures. */
  units(units: readonly MistUnit[]): void {
    this.reaches = units.map((u) => u.reach);
    this.map.read(units.map(({ file, pieces }) => file && { ...file, pieces: pieces.flatMap(({ o, sx, sy }) => this.stands(o).map(({ id, dx, stand }) => ({ id, sx: sx + dx, sy, ...stand }))) }));
  }

  /** A piece of the land's sheet that has come in, with its alpha. */
  piece(o: SheetPiece, alpha: Uint8Array): void {
    for (const { id, dx, stand } of this.stands(o)) this.map.set(id, { ...stand, alpha: stand.w === o.w ? alpha : partedAt(alpha, o.w, dx, stand.w) });
  }

  /** What a piece stands as: itself, or a cut crown and the tree beside it in one picture, each on its own ground; `dx` is the part's first column in the picture. */
  private stands(o: SheetPiece): { id: string; dx: number; stand: Omit<StandingPiece, 'alpha'> }[] {
    const g = this.grounds.get(o.i);
    const whole = { x: o.x0, y: o.y0, w: o.w, h: o.h, foot: g?.foot ?? o.y0 + o.h, plant: !!g, tall: g?.tall ?? false };
    const side = this.beside.get(o.i);
    if (!side) return [{ id: `sheet:${o.i}`, dx: 0, stand: whole }];
    const dx = side.x1 + 1;
    return [{ id: `sheet:${o.i}`, dx: 0, stand: { ...whole, w: dx, joined: 1 } }, { id: `sheet:${o.i}:beside`, dx, stand: { ...whole, x: o.x0 + dx, w: o.w - dx, ...side.ground, joined: 0 } }];
  }

  /** A piece whose unit has gone: its heights stay in the map (the land under them has not changed), its alpha is let go. */
  forget(i: number): void {
    this.map.forget(`sheet:${i}`);
    if (this.beside.has(i)) this.map.forget(`sheet:${i}:beside`);
  }

  /** A tree drawn over the land by its own picture (painted-woods.ts), its box in scene px. */
  tree(id: string, box: { x: number; y: number; w: number; h: number }, alpha: Uint8Array): void {
    this.map.set(id, { ...box, foot: box.y + box.h, plant: true, tall: box.h >= TALL, alpha });
  }

  /** Stones of the woods' sheet, which lie in the plain mist as the land's own do; without their alpha they are gone. */
  stones(id: string, box: { x: number; y: number; w: number; h: number }, alpha: Uint8Array | undefined): void {
    this.map.set(id, alpha && { ...box, foot: box.y + box.h, plant: false, tall: false, alpha });
  }

  /**
   * The kit's trees, looked at now: one that was felled, grew or was drawn from another picture since the last look changes the map where it stands. `at` gives a world point in scene px.
   */
  kit(trees: readonly Kit[], art: number, at: (x: number, y: number) => readonly [number, number]): void {
    this.fresh = false;
    let all = true;
    for (const o of trees) {
      const stands = o.active && o.visible && Math.abs(o.angle) < 10 && !!o.frame && o.texture.key !== '__DEFAULT';
      const now = stands ? `${o.texture.key}|${o.frame.name}|${o.x}|${o.y}|${o.flipX}` : '';
      let known = this.kits.get(o);
      if (!known) this.kits.set(o, (known = { id: `kit:${this.kits.size}`, was: '' }));
      if (known.was === now) continue;
      const w = Math.round(o.displayWidth * art);
      const h = Math.round(o.displayHeight * art);
      const px = stands && h >= TALL ? this.alphaOf(o, w, h) : undefined;
      if (px === 'reading') {
        // looked at again when its picture is read; until then the map keeps what stood here
        all = false;
        continue;
      }
      known.was = now;
      if (!px) {
        this.map.set(known.id, undefined);
        continue;
      }
      const [x, y] = at(o.x - o.displayWidth * o.originX, o.y - o.displayHeight * o.originY);
      this.tree(known.id, { x: Math.round(x), y: Math.round(y), w, h: px.h }, px.a);
    }
    if (all) this.looked = true;
  }

  /** A kit picture's alpha at the size it is drawn, read once a picture: by the worker (`reading` until it is back), or here without one. */
  private alphaOf(o: Kit, w: number, h: number): AlphaCut | 'reading' | undefined {
    const f = o.frame;
    const key = `${o.texture.key}|${f.name}|${w}|${h}|${o.flipX}`;
    const had = this.kitAlpha.get(key);
    if (had && had !== 'here' && (had !== 'reading' || this.worker)) return had;
    const img = f.source.image as CanvasImageSource & ImageBitmapSource;
    const { worker } = this;
    if (worker && had !== 'here' && typeof createImageBitmap !== 'undefined' && typeof OffscreenCanvas !== 'undefined') {
      this.kitAlpha.set(key, 'reading');
      createImageBitmap(img, f.cutX, f.cutY, f.cutWidth, f.cutHeight).then(
        (bitmap) => worker.postMessage({ t: 'picture', key, bitmap, w, h, flip: o.flipX } satisfies PictureAsk, [bitmap]),
        () => this.kitAlpha.set(key, 'here'),
      );
      return 'reading';
    }
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return undefined;
    const cut = alphaCut(ctx, w, h, o.flipX, () => ctx.drawImage(img, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, w, h));
    this.kitAlpha.set(key, cut);
    return cut;
  }

  /** Lays the heights that are back from the worker and asks for the next, the nearest to her first, for `ms` at most. False when there was nothing to do. */
  step(ms: number): boolean {
    return !!this.quad && this.map.step(ms, ...this.land.walker());
  }

  /** The worker that makes the heights, for the life of this land; none where the browser has none: they are made here, a slice a frame. */
  private startWorker(): ((ask: MapAsk) => void) | undefined {
    if (typeof Worker === 'undefined') return undefined;
    try {
      const worker = new Worker(new URL('./mist-worker.ts', import.meta.url), { type: 'module' });
      const stop = (): void => {
        worker.terminate();
        this.worker = undefined;
        this.map.lost();
      };
      worker.onmessage = ({ data }: MessageEvent<MapMade | UnitRead | PictureRead>) => {
        if ('k' in data) this.map.made(data);
        else if ('u' in data) this.map.unitRead(data);
        else {
          this.kitAlpha.set(data.key, data.cut);
          this.fresh = true;
        }
      };
      worker.onerror = stop;
      this.world.events.once(Phaser.Scenes.Events.SHUTDOWN, stop);
      this.worker = worker;
      return (ask) => worker.postMessage(ask, ask.t === 'piece' && ask.piece ? [ask.piece.alpha.buffer] : []);
    } catch (e) {
      console.warn(`painted: no worker for the mist's heights, they are made here (${String(e)})`);
      return undefined;
    }
  }

  /** The heights' texture: one byte a scene px, its first row the land's top. Where the renderer offers no such storage it is one empty pixel, and the mist lies over the trees as over the ground. */
  private layHeights(): void {
    const { textures } = this.world;
    if (textures.exists(HIGH_KEY)) textures.remove(HIGH_KEY);
    const r = bandRenderer(textures);
    const store = r?.createTextureFromSource?.(null, this.land.width, this.land.height, 0, true, false);
    if (!r || !store || !textures.addGLTexture(HIGH_KEY, store as unknown as Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper)) {
      store?.destroy();
      textures.createCanvas(HIGH_KEY, 1, 1)?.refresh();
      return;
    }
    this.store = store;
    this.upload((gl) => gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, this.land.width, this.land.height, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array(this.land.width * this.land.height)));
    this.map.relay();
  }

  /** A tile's bytes laid into the map, cut at the land's edge. */
  private lay(px: Uint8Array, x: number, y: number): void {
    const w = Math.min(TILE, this.land.width - x);
    const h = Math.min(TILE, this.land.height - y);
    let cut = px;
    if (w < TILE) {
      cut = new Uint8Array(w * h);
      for (let r = 0; r < h; r++) cut.set(px.subarray(r * TILE, r * TILE + w), r * w);
    }
    this.upload((gl) => gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.LUMINANCE, gl.UNSIGNED_BYTE, cut));
  }

  private upload(put: (gl: WebGLRenderingContext) => void): void {
    const r = bandRenderer(this.world.textures);
    if (!this.store || !r?.gl) return;
    r.glTextureUnits!.bind(this.store, 0);
    r.glWrapper!.updateTexturing({ texturing: { flipY: false, premultiplyAlpha: false } });
    // rows of one byte a pixel are not a multiple of four wide
    r.gl.pixelStorei(r.gl.UNPACK_ALIGNMENT, 1);
    put(r.gl);
    r.gl.pixelStorei(r.gl.UNPACK_ALIGNMENT, 4);
  }
}
