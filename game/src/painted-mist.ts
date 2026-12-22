import * as Phaser from 'phaser';
import { paintedFogDepth } from './light';
import { MIST, mistShader } from './mist-form';
import { PLANTS, TALL, TILE, groundLines } from './mist-heights';
import { HeightMap, type MapAsk, type MapMade } from './mist-map';
import { bandRenderer, type BandStorage } from './tex-bands';
import { DEFAULT_WIND } from './wind';

/**
 * The valley's mist on the painted land (public #1307): its one quad over the whole land, its noise tile and the map of how high the trees stand. The look is mist-form.ts's, the heights are
 * mist-heights.ts's. What it costs (docs/team/PERFORMANCE.md): the GPU draws one quad in the lit fog's place with ten reads a pixel where that one had up to fifteen; the CPU works on change only,
 * when a unit streams in or a tree is felled or grown: a worker makes the tiles of heights (mist-worker.ts, mist-map.ts) and a frame lays those that are back, inside the land's budget (painted.ts
 * budgeted); in a frame where nothing changed it sets the program's uniforms.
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
  /** the heights' tiles: which are to be made, with the worker and laid */
  private readonly map: HeightMap;
  /** the plants' ground rows, by the piece's index: of the sheet alone, so found once */
  private readonly grounds = new Map<number, { foot: number; tall: boolean }>();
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
    this.map = new HeightMap(land.width, land.height, (px, x, y) => this.lay(px, x, y), this.startWorker());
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
    return this.map.left(NEAR, wx, wy) > 0;
  }

  /** Whether the mist is laid and every height it knows of is in it. */
  get done(): boolean {
    return !!this.quad && this.map.done;
  }

  /** A piece of the land's sheet that has come in, with its alpha. */
  piece(o: SheetPiece, alpha: Uint8Array): void {
    const g = this.grounds.get(o.i);
    this.map.set(`sheet:${o.i}`, { x: o.x0, y: o.y0, w: o.w, h: o.h, foot: g?.foot ?? o.y0 + o.h, plant: !!g, tall: g?.tall ?? false, alpha });
  }

  /** A piece whose unit has gone: its heights stay in the map (the land under them has not changed), its alpha is let go. */
  forget(i: number): void {
    this.map.forget(`sheet:${i}`);
  }

  /** A tree drawn over the land by its own picture (painted-woods.ts), its box in scene px. */
  tree(id: string, box: { x: number; y: number; w: number; h: number }, alpha: Uint8Array): void {
    this.map.set(id, { ...box, foot: box.y + box.h, plant: true, tall: box.h >= TALL, alpha });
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
        this.map.set(known.id, undefined);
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
        this.map.lost();
      };
      worker.onmessage = (e: MessageEvent<MapMade>) => this.map.made(e.data);
      worker.onerror = stop;
      this.world.events.once(Phaser.Scenes.Events.SHUTDOWN, stop);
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
