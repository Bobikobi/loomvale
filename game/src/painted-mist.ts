import * as Phaser from 'phaser';
import { paintedFogDepth } from './light';
import { MIST, mistShader } from './mist-form';
import { HeightScratch, MARGIN, PLANTS, type StandingPiece, TALL, TILE, groundLines, heightSteps } from './mist-heights';
import { bandRenderer, type BandStorage } from './tex-bands';
import { DEFAULT_WIND } from './wind';

/**
 * The valley's mist on the painted land (public #1307): its one quad over the whole land, its noise tile and the map of how high the trees stand. The look is mist-form.ts's, the heights are
 * mist-heights.ts's. What it costs (docs/team/PERFORMANCE.md): the GPU draws one quad in the lit fog's place with ten reads a pixel where that one had up to fifteen; the CPU works on change only,
 * a tile of heights at a time inside the land's budget (painted.ts budgeted) when a unit streams in or a tree is felled or grown; in a frame where nothing changed it sets the program's uniforms.
 */

/** One byte a scene px: the only texture the mist holds beside its noise. The lit fog's four masks and its wall field (four bytes a px) are not loaded under it. */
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
  time(): number;
  /** her tile's corner, scene px, y down */
  walker(): readonly [number, number];
  /** whether the land where she stands is in and lit, so its pieces begin to come (piece), and the parts of the land whose pieces are still on their way, scene px */
  lit(): boolean;
  coming(): readonly { x: number; y: number; w: number; h: number }[];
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

type Kit = Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;

export class PaintedMist {
  quad?: Phaser.GameObjects.Shader;
  private tones: { light: [number, number, number]; shade: [number, number, number] } = { light: [1, 1, 1], shade: [0.5, 0.5, 0.5] };
  private readonly pieces = new Map<string, StandingPiece>();
  /** the plants' ground rows, by the piece's index: of the sheet alone, so found once */
  private readonly grounds = new Map<number, { foot: number; tall: boolean }>();
  /** the tiles to make again, and those that hold a height, by column + row * columns */
  private readonly stale = new Set<number>();
  private readonly held = new Set<number>();
  /** the tile being made, a slice a frame */
  private making?: { k: number; steps: ReturnType<typeof heightSteps> };
  /** the pieces as a list, made again when one comes or goes */
  private list?: StandingPiece[];
  private readonly cols: number;
  private readonly rows: number;
  private scratch?: HeightScratch;
  private store?: BandStorage;
  /** when the land was first seen lit, and when the trees began to rise, by the scene's clock */
  private litAt = -1;
  private roseAt = -1;
  private was: readonly [number, number] = [0, 0];
  /** the hour's tones are known: before that it is not drawn */
  private toned = false;
  /** the kit's trees as they were last read, and each picture's alpha by its key */
  private readonly kits = new Map<Kit, { id: string; was: string }>();
  private readonly kitAlpha = new Map<string, { w: number; h: number; a: Uint8Array }>();

  constructor(private readonly world: Phaser.Scene, private readonly land: MistLand, objects: readonly SheetPiece[]) {
    this.cols = Math.ceil(land.width / TILE);
    this.rows = Math.ceil(land.height / TILE);
    const plants = objects.filter((o) => PLANTS.has(o.kind));
    groundLines(plants.map((o) => ({ x: o.x0, y: o.y0, w: o.w, h: o.h }))).forEach((g, k) => this.grounds.set(plants[k]!.i, g));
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
    this.quad = this.world.add.shader(
      {
        name: 'painted-mist',
        fragmentSource: mistShader(DEFAULT_WIND, texels),
        setupUniforms: (set: (name: string, value: unknown) => void) => {
          const [wx, wy] = land.walker();
          set('uNoise', 0);
          set('uHigh', 1);
          set('uSize', [land.width, land.height]);
          set('uUnit', [0, 0, 1, 1]);
          set('uWalker', [wx, land.height - wy]);
          set('uTime', land.time());
          set('uShow', land.hold.has('fogmap') ? 1 : 0);
          set('uRise', this.risen());
          set('uLight', this.tones.light);
          set('uShade', this.tones.shade);
        },
      } as unknown as Phaser.Types.GameObjects.Shader.ShaderQuadConfig,
      x,
      y,
      land.width / art,
      land.height / art,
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

  /** The hour's two tones (mist-form.ts mistTones). */
  light(tones: { light: [number, number, number]; shade: [number, number, number] }): void {
    this.tones = tones;
    this.toned = true;
  }

  /** How far the trees have risen out of it: all the way where the fog's clock is held, so a measure's first frame is its last. */
  private risen(): number {
    if (this.land.hold.has('fog')) return 1;
    const { now } = this.world.time;
    const at = this.land.walker();
    if (Math.hypot(at[0] - this.was[0], at[1] - this.was[1]) > JUMP) {
      this.litAt = -1;
      if (!this.land.lit() || this.waits()) this.roseAt = -1;
    }
    this.was = at;
    if (this.roseAt < 0) {
      if (!this.land.lit()) return 0;
      if (this.litAt < 0) this.litAt = now;
      if (this.waits() && now - this.litAt < WAIT_MS) return 0;
      this.roseAt = now;
    }
    const k = Math.min(1, (now - this.roseAt) / RISE_MS);
    return k * k * (3 - 2 * k);
  }

  /** Whether a tree in her view may still be without its height. */
  private waits(): boolean {
    const [wx, wy] = this.land.walker();
    if (this.land.coming().some((u) => Math.hypot(Math.max(u.x - wx, 0, wx - u.x - u.w), Math.max(u.y - wy, 0, wy - u.y - u.h)) < NEAR)) return true;
    if (this.making && this.far(this.making.k) < NEAR) return true;
    for (const k of this.stale) if (this.far(k) < NEAR) return true;
    return false;
  }

  /** Whether the mist is laid and every height it knows of is in it. */
  get done(): boolean {
    return !!this.quad && this.stale.size === 0 && !this.making;
  }

  /** A piece of the land's sheet that has come in, with its alpha. */
  piece(o: SheetPiece, alpha: { readonly [k: number]: number }): void {
    const g = this.grounds.get(o.i);
    this.set(`sheet:${o.i}`, { x: o.x0, y: o.y0, w: o.w, h: o.h, foot: g?.foot ?? o.y0 + o.h, plant: !!g, tall: g?.tall ?? false, alpha });
  }

  /** A piece whose unit has gone: its heights stay in the map (the land under them has not changed), its alpha is let go. */
  forget(i: number): void {
    this.pieces.delete(`sheet:${i}`);
    this.list = undefined;
  }

  /** A tree drawn over the land by its own picture (painted-woods.ts), its box in scene px. */
  tree(id: string, box: { x: number; y: number; w: number; h: number }, alpha: { readonly [k: number]: number }): void {
    this.set(id, { ...box, foot: box.y + box.h, plant: true, tall: box.h >= TALL, alpha });
  }

  /**
   * The kit's trees, looked at now: one that was felled, grew or was drawn from another picture since the last look changes the map where it stands. `at` gives a world point in scene px.
   */
  kit(trees: readonly Kit[], art: number, at: (x: number, y: number) => readonly [number, number]): void {
    for (const o of trees) {
      const stands = o.active && o.visible && Math.abs(o.angle) < 10 && !!o.frame && o.texture.key !== '__DEFAULT';
      const now = stands ? `${o.texture.key}|${o.frame.name}|${o.x}|${o.y}|${o.flipX}` : '';
      let known = this.kits.get(o);
      if (!known) this.kits.set(o, (known = { id: `kit:${this.kits.size}`, was: '' }));
      if (known.was === now) continue;
      known.was = now;
      const w = Math.round(o.displayWidth * art);
      const h = Math.round(o.displayHeight * art);
      const px = stands && h >= TALL ? this.alphaOf(o, w, h) : undefined;
      if (!px) {
        this.set(known.id, undefined);
        continue;
      }
      const [x, y] = at(o.x - o.displayWidth * o.originX, o.y - o.displayHeight * o.originY);
      this.tree(known.id, { x: Math.round(x), y: Math.round(y), w, h: px.h }, px.a);
    }
  }

  /** A kit picture's alpha at the size it is drawn, cut under its lowest pixel (its picture has room under the root), read once a picture. */
  private alphaOf(o: Kit, w: number, h: number): { w: number; h: number; a: Uint8Array } | undefined {
    const key = `${o.texture.key}|${o.frame.name}|${w}|${h}|${o.flipX}`;
    const had = this.kitAlpha.get(key);
    if (had) return had;
    const f = o.frame;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return undefined;
    ctx.imageSmoothingEnabled = false;
    if (o.flipX) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(f.source.image as CanvasImageSource, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    const a = new Uint8Array(w * h);
    let last = 0;
    for (let i = 0; i < a.length; i++) {
      a[i] = d[i * 4 + 3]!;
      if (a[i]! >= 128) last = Math.floor(i / w) + 1;
    }
    const cut = { w, h: last, a: a.subarray(0, w * last) };
    this.kitAlpha.set(key, cut);
    return cut;
  }

  private set(id: string, p: StandingPiece | undefined): void {
    const was = this.pieces.get(id);
    if (p) this.pieces.set(id, p);
    else this.pieces.delete(id);
    this.list = undefined;
    for (const q of [was, p]) if (q) this.mark(q);
  }

  /** The tiles a piece can change: its box and as far round it as the ground lines are eased. */
  private mark(p: { x: number; y: number; w: number; h: number }): void {
    const c0 = Math.max(0, Math.floor((p.x - MARGIN) / TILE));
    const c1 = Math.min(this.cols - 1, Math.floor((p.x + p.w - 1 + MARGIN) / TILE));
    const r0 = Math.max(0, Math.floor((p.y - MARGIN) / TILE));
    const r1 = Math.min(this.rows - 1, Math.floor((p.y + p.h - 1 + MARGIN) / TILE));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.stale.add(r * this.cols + c);
  }

  /** Makes stale tiles again, the nearest to her first, a slice at a time until `ms` is spent. False when there was nothing to do. */
  step(ms: number): boolean {
    if (!this.quad || (this.stale.size === 0 && !this.making)) return false;
    const t0 = performance.now();
    do {
      const job = (this.making ??= this.next());
      if (!job) break;
      const r = job.steps.next();
      if (!r.done) continue;
      this.making = undefined;
      const { k } = job;
      if (r.value || this.held.has(k)) this.lay(r.value ?? new Uint8Array(TILE * TILE), (k % this.cols) * TILE, Math.floor(k / this.cols) * TILE);
      if (r.value) this.held.add(k);
      else this.held.delete(k);
    } while (performance.now() - t0 < ms);
    if (this.stale.size === 0 && !this.making) this.scratch = undefined;
    return true;
  }

  /** How far the middle of a tile lies from her, scene px. */
  private far(k: number): number {
    const [wx, wy] = this.land.walker();
    return Math.hypot(((k % this.cols) + 0.5) * TILE - wx, (Math.floor(k / this.cols) + 0.5) * TILE - wy);
  }

  /** The stale tile nearest to her, begun; a piece that changes while it is made puts it back among the stale. */
  private next(): { k: number; steps: ReturnType<typeof heightSteps> } | undefined {
    let k = -1;
    let near = Infinity;
    for (const s of this.stale) {
      const d = this.far(s);
      if (d < near) {
        near = d;
        k = s;
      }
    }
    if (k < 0) return undefined;
    this.stale.delete(k);
    return { k, steps: heightSteps((this.list ??= [...this.pieces.values()]), (k % this.cols) * TILE, Math.floor(k / this.cols) * TILE, (this.scratch ??= new HeightScratch())) };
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
    for (const k of this.held) this.stale.add(k);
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
