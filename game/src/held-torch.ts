/**
 * The torch in her hand (#1204, the owner's #59): a drawn hand-and-torch patch laid over the figure she already is, with no body redrawn. Each of her standing and
 * walking sheets gets a copy under `torch:<sheet>`, composed in the page from the sheet and one patch a view, so everything that copies her texture (her cut-out
 * behind a tree, her echo, her normal maps in the night's pool) shows the torch with her.
 *
 * In each frame the box of the patch is emptied and the patch drawn into it, moved by as far as the frame's head stands from the stand's (held-torch.data.json).
 * A walking frame keeps its own pixels below the torch's foot (her legs), less the old swinging hand marked by frame; what the box cut loose from her body is
 * dropped.
 */
import type * as Phaser from 'phaser';

import { FIRE_ANSWER_LOOK, fireWindLean } from './fire-answer';
import { toward } from './rain-core';
import type { PoolLight } from './painted-pool';
import { type NormalMaps, workStage } from './normal-maps';
import { type Band, adoptStorage, bandRenderer, bandStorage, layBand } from './tex-bands';
import { PIECES, type Picture, cleanCells, composeStage, paint, torchOffset, torchSheetOf, whole } from './torch-compose';
import type { TorchAsk, TorchMade } from './torch-worker';

export { dropLoose, inkRubbed, torchOffset, torchSheetOf } from './torch-compose';

export const TORCH_PREFIX = 'torch:';
/** one flame frame, ms */
export const TORCH_FLAME_MS = 100;
export const TORCH_FLAME_FRAMES = 8;
/** the flame sprite's foot (its ink line) lies this far under its anchor on the torch's head, art px */
export const FLAME_SEAT = 4;

/** each race's flame sheet, by its drawn height in art px (content: props/torch_flame_<h>) */
const FLAMES: Readonly<Record<string, number>> = { human: 14, elf: 13, skeleton: 18 };

/** The name of a race's flame sheet; the human's for a race with none of its own. */
export const flameSheetOf = (race: string): string => `torch_flame_${FLAMES[race] ?? FLAMES.human}`;

/** The sheet a key shows, its torch copy or itself. */
export const untorched = (key: string): string => (key.startsWith(TORCH_PREFIX) ? key.slice(TORCH_PREFIX.length) : key);

/** The held pool and the drawn flame share the same stepped wind answer. */
export class HeldLightWeather {
  private x = NaN;
  private y = NaN;
  private next = -Infinity;
  private last = -Infinity;
  private offset = 0;
  private loss = 0;
  lean: number | undefined;

  reset(): void {
    this.x = this.y = NaN;
    this.next = this.last = -Infinity;
    this.offset = this.loss = 0;
    this.lean = undefined;
  }

  step(ms: number, light: PoolLight, wind: number, rain: number, moving: boolean, sheltered: boolean, motion: boolean): void {
    if (ms < this.last) this.reset();
    const torch = light.kind === 'torch';
    const { flameLean, stormLean, rainHissFrom, breathHz } = FIRE_ANSWER_LOOK;
    const fullLean = flameLean + stormLean;
    const gust = fireWindLean(wind) / fullLean;
    const force = Math.abs(gust) < 0.12 ? 0 : Math.abs(gust);
    const wet = torch ? Math.max(0, Math.min(1, (rain - rainHissFrom) / (1 - rainHissFrom))) : 0;
    if (sheltered || !motion || (!wind && !wet)) {
      this.reset();
      if (motion) this.lean = 0;
      return;
    }
    const moved = light.x !== this.x || light.y !== this.y;
    this.x = light.x;
    this.y = light.y;
    this.last = ms;
    // While moving, spend a weather step on a box the sole has already moved.
    if (ms < this.next || (moving && !moved)) return;
    this.next = ms + (Math.max(force, wet) >= 0.75 ? 250 : 500);
    const phase = ms * Math.PI * breathHz / 1000;
    const swing = Math.sin(phase + 0.6 * Math.sin(phase / 3));
    const aim = force ? Math.round(torch ? 3 * gust : 2 * gust * swing) : 0;
    this.offset = toward(this.offset, aim, 1);
    this.loss = toward(this.loss, Math.min(9, Math.round((torch ? 5 : 2) * force + 6 * wet)), 1);
    this.lean = torch ? this.offset * fullLean / 3 : 0;
  }

  apply(light: PoolLight, art: number): void {
    if (this.offset) light.x += this.offset / art;
    if (this.loss) light.weatherGain = (50 - this.loss) / 50;
    if (this.loss && light.kind === 'torch') light.weatherReach = Math.ceil(this.loss / 5);
  }
}

export type SpriteTable = Record<string, { url: string; w: number; h: number }>;

/** Where the flame's foot stands in a frame of the sheet (or of its torch copy), in the frame's own pixels, and which flame; nothing for a sheet with no torch. */
export function torchFlameAt(key: string, frame: number): { flame: string; x: number; y: number } | undefined {
  const s = torchSheetOf(untorched(key));
  if (!s) return undefined;
  const [fx, fy] = PIECES[`${s.race}_${s.view}`]!.flame;
  const [dx, dy] = torchOffset(s.name, frame);
  return { flame: `${s.kit.replace(/chars\/$/, 'props/')}${flameSheetOf(s.race)}`, x: fx! + dx, y: fy! + dy + FLAME_SEAT };
}

function canvasOf(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | undefined {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  return ctx ? [c, ctx] : undefined;
}

const load = (url: string): Promise<HTMLImageElement> =>
  new Promise((done, failed) => {
    const img = new Image();
    img.onload = () => void img.decode().then(() => done(img), () => done(img));
    img.onerror = () => failed(new Error(url));
    img.src = url;
  });

type Steps = Generator<void, string | undefined>;

/** The copies being made, by sheet key, each a generator that yields between its steps (a cell's drawing, a cell's clean-up): `torchAhead` queues them, `torchPump` runs them, `torchCopy` finishes one that is asked for early. */
const jobs = new Map<string, Steps>();

/** The longest step so far and how many ran, for the proof rig (a step is the unit a frame's budget is spent in). */
export const torchWork: { steps: number; maxMs: number; worst: string; at: Record<string, number>; slow: string[]; ms: number[] } = { steps: 0, maxMs: 0, worst: '', at: {}, slow: [], ms: [] };

/** What the copies are made against: the game's textures, the bundle's sprite table and the normal maps (kept from the first ask, for a worker lost mid-way). */
interface Where {
  textures: Phaser.Textures.TextureManager;
  sprites: SpriteTable;
  normals: NormalMaps;
}

/** The pictures a copy is made of, or none where the sheet takes no torch or its pictures are not here yet. */
function partsOf({ textures, sprites }: Where, key: string) {
  const s = torchSheetOf(key);
  if (!s) return undefined;
  const info = sprites[key];
  const standKey = `${s.kit}${s.race}_hit_${s.view}`;
  const patchKey = `${s.kit}${s.race}_torch_${s.view}`;
  if (!info || !textures.exists(key) || !textures.exists(standKey) || !textures.exists(patchKey)) return undefined;
  const picture = (k: string) => textures.get(k).getSourceImage() as unknown as Picture;
  // a sheet still on its way is a small stand-in picture (the 32 x 32 grid of a missing texture): a copy made from it would stay under its key for good, so none is made until every picture holds a whole frame
  if (![key, standKey, patchKey].every((k) => whole(picture(k), info.w, info.h))) return undefined;
  return { s, info, out: `${TORCH_PREFIX}${key}`, keys: [key, standKey, patchKey] as const, picture };
}

/** The copy's texture made (`make`: from a canvas, or a storage laid by bands) and given its frames, its place in the sprite table and its claim on a normal map. */
function adoptCopy({ sprites, normals }: Where, key: string, out: string, width: number, count: number, make: () => Phaser.Textures.Texture | null): boolean {
  const info = sprites[key]!;
  const tex = make();
  if (!tex) return false;
  const cols = Math.max(1, Math.round(width / info.w));
  for (let i = 0; i < count; i++) tex.add(i, 0, (i % cols) * info.w, Math.floor(i / cols) * info.h, info.w, info.h);
  Object.defineProperty(sprites, out, { value: info, enumerable: false, configurable: true });
  normals.claim(out);
  return true;
}

/** The steps that make the copy of the sheet under `key` on the main thread (the road without a worker, and a sheet asked for before its copy came back), or none where it cannot be made yet. Nothing runs until the generator is stepped. */
function copyOf(where: Where, key: string, mapHere: boolean): Steps | undefined {
  const parts = partsOf(where, key);
  if (!parts) return undefined;
  const { s, info, out, keys, picture } = parts;
  return (function* (): Steps {
    const sheet = picture(key);
    const made = canvasOf(sheet.width, sheet.height);
    if (!made) return undefined;
    const [canvas, ctx] = made;
    const count = yield* paint(ctx, sheet, picture(keys[1]), picture(keys[2]), s, info.w, info.h, 1);
    yield* stagedSteps(cleanCells(ctx, s, info.w, info.h, count));
    if (!adoptCopy(where, key, out, canvas.width, count, () => where.textures.addCanvas(out, canvas))) return undefined;
    if (mapHere) mapOf(where, key);
    return out;
  })();
}

/** The copy's map made on the main thread: composed the same way at the maps' half size and queued for the pump; until it is here the copy is lit as a flat card. */
function mapOf(where: Where, key: string): void {
  const parts = partsOf(where, key);
  if (!parts) return;
  const { s, info, out, keys } = parts;
  const normal = (k: string) => load(where.sprites[k]!.url.replace(/\.png$/, '_n.png'));
  void Promise.all(keys.map(normal)).then(([a, b, c]) => {
    // the same guard at the maps' half size: a map that is not whole leaves the copy lit as a flat card
    if (![a, b, c].every((m) => whole(m!, info.w / 2, info.h / 2))) return;
    jobs.set(`${out}:map`, (function* (): Steps {
      const half = canvasOf(a!.width, a!.height);
      if (!half) return undefined;
      yield* paint(half[1], a!, b!, c!, s, info.w, info.h, 0.5);
      yield* where.normals.giveSteps(out, half[0]);
      return out;
    })());
  });
}

/** A sheet the worker could not make, made here: the whole copy, or only its map where the copy was made here already (a sheet shown before the worker's answer). */
function makeHere(where: Where, key: string): void {
  if (!where.textures.exists(`${TORCH_PREFIX}${key}`)) {
    const job = copyOf(where, key, true);
    if (job) jobs.set(key, job);
  } else mapOf(where, key);
}

/** Runs a compose generator, carrying its label to the pump's (`workStage`) at each step. */
function* stagedSteps(steps: Generator<void>): Generator<void> {
  for (;;) {
    const r = steps.next();
    workStage.at = composeStage.at;
    if (r.done) return;
    yield;
  }
}

/** the worker that makes the copies (torch-worker.ts): undefined until the first ask, null where there is none (no workers in the browser, `?hold=notorchworker`, or it failed) */
let worker: Worker | null | undefined;
let asks = 0;
/** the sheets out with the worker, by key: what they are made against */
const sent = new Map<string, Where>();

/** Whether the page's `?hold=` names `what` (the A/B switches of the proof rigs). */
const held = (what: string): boolean => typeof location !== 'undefined' && (new URLSearchParams(location.search).get('hold') ?? '').split(',').includes(what);

function workerOf(): Worker | undefined {
  if (worker !== undefined) return worker ?? undefined;
  if (held('notorchworker') || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') {
    worker = null;
    return undefined;
  }
  try {
    const w = new Worker(new URL('./torch-worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<TorchMade>) => arrived(e.data);
    w.onerror = () => lost();
    w.onmessageerror = () => lost();
    worker = w;
  } catch (e) {
    console.warn(`held-torch: no worker for the torch copies, they are made here (${String(e)})`);
    worker = null;
  }
  return worker ?? undefined;
}

/** The worker is lost: it is never asked again, and every sheet that was out with it is made here, a few steps a frame. */
function lost(): void {
  worker?.terminate();
  worker = null;
  // a sheet whose bytes came back is laid by its own job, worker or none
  for (const [key, where] of sent) if (!jobs.has(`${TORCH_PREFIX}${key}:made`)) makeHere(where, key);
  sent.clear();
}

/** Hands the sheet under `key` to the worker; false where there is no worker or its pictures are not here yet. */
function askWorker(where: Where, key: string): boolean {
  if (sent.has(key)) return true;
  const w = workerOf();
  const parts = w && partsOf(where, key);
  if (!w || !parts || !parts.keys.every((k) => where.sprites[k]?.url)) return false;
  const url = (k: string) => new URL(where.sprites[k]!.url, location.href).href;
  const urls = parts.keys.map(url) as unknown as TorchAsk['urls'];
  const ask: TorchAsk = {
    id: ++asks,
    key,
    s: parts.s,
    w: parts.info.w,
    h: parts.info.h,
    urls,
    maps: urls.map((u) => u.replace(/\.png$/, '_n.png')) as unknown as TorchAsk['maps'],
    // as bands where the renderer lays them (`?hold=notorchbands`: as bytes laid on a canvas, the A/B of the on-screen check)
    bands: !held('notorchbands') && !!bandRenderer(where.textures),
  };
  sent.set(key, where);
  w.postMessage(ask);
  return true;
}

/** rows of cells laid on the copy's canvas a step: a 2048 px wide sheet's row of cells is half a megabyte */
const ROWS_A_STEP = 1;

/**
 * A copy is back from the worker: its bands laid into the texture's storage one a step (a row of frames each), or its bytes laid on a canvas a row of cells a step and
 * the canvas added (its upload one step); then its map given to the normal maps in one step (their bytes are made already).
 */
function arrived(made: TorchMade): void {
  const out = sent.get(made.key);
  if (!out) return;
  const where: Where = out;
  const key = made.key;
  const name = `${TORCH_PREFIX}${key}`;
  if (!made.copy && !made.bands) {
    // the worker could not have its pictures whole: the sheet is made here, as without a worker
    sent.delete(key);
    makeHere(where, key);
    return;
  }
  const { cw, ch, count } = made;
  // the sheet stays out (`sent`) until its bytes are laid, so it is not asked again meanwhile
  jobs.set(`${name}:made`, (function* (): Steps {
    try {
      return yield* lay();
    } finally {
      sent.delete(key);
    }
  })());
  function* lay(): Steps {
    if (where.textures.exists(name)) closeBands(made);
    else if (made.bands) {
      if (!(yield* layBands(made.bands, made.image!))) return undefined;
    } else {
      const c = canvasOf(cw, ch);
      if (!c) return undefined;
      const info = where.sprites[key]!;
      const px = new ImageData(made.copy! as Uint8ClampedArray<ArrayBuffer>, cw, ch);
      for (let y = 0; y < ch; y += info.h * ROWS_A_STEP) {
        workStage.at = `lay ${cw}x${Math.min(ch - y, info.h * ROWS_A_STEP)} at ${y}`;
        c[1].putImageData(px, 0, 0, 0, y, cw, Math.min(ch - y, info.h * ROWS_A_STEP));
        yield;
      }
      const t0 = performance.now();
      if (!adoptCopy(where, key, name, cw, count, () => where.textures.addCanvas(name, c[0]))) return undefined;
      workStage.at = `adopt ${cw}x${ch} ${(performance.now() - t0).toFixed(1)}`;
      yield;
    }
    if (made.map && made.alpha) {
      const half = canvasOf(made.nw, made.nh);
      if (!half) return name;
      workStage.at = `map ${made.nw}x${made.nh}`;
      half[1].putImageData(new ImageData(made.map as Uint8ClampedArray<ArrayBuffer>, made.nw, made.nh), 0, 0);
      where.normals.giveMade(name, half[0], { normal: made.map, nw: made.nw, nh: made.nh, alpha: made.alpha, aw: cw, ah: ch, colours: made.colours });
    }
    return name;
  }
  /** The bands laid one a step into a storage the manager does not hold yet (no sprite shows a half-laid copy), then the storage added whole; false where it is refused. */
  function* layBands(bands: Band[], image: ImageBitmap): Generator<void, boolean> {
    const r = bandRenderer(where.textures);
    if (!r) {
      // the renderer is gone or has no bands (a context lost, a renderer switched): the worker sent no bytes, so the sheet is made here, as without a worker
      closeBands(made);
      makeHere(where, key);
      return false;
    }
    const store = bandStorage(r, cw, ch);
    let adopted = false;
    try {
      for (let i = 0; i < bands.length; i++) {
        if (i > 0) yield;
        workStage.at = `band ${cw}x${bands[i]!.bitmap.height} at ${bands[i]!.y}`;
        layBand(r, store, bands[i]!);
      }
      const t0 = performance.now();
      adopted = adoptCopy(where, key, name, cw, count, () => adoptStorage(where.textures, name, store, image, bands[0]!.bitmap));
      if (!adopted) return false;
      workStage.at = `adopt ${cw}x${ch} ${(performance.now() - t0).toFixed(1)}`;
      yield;
      return true;
    } finally {
      // a step dropped half way (the page left), a band that threw, or a refused key closes what it did not lay and frees the storage it made
      for (const b of bands) b.bitmap.close();
      if (!adopted) {
        store.destroy();
        image.close();
      }
    }
  }
}

/** Closes the bitmaps of a copy that is not laid (made already, or refused). */
function closeBands(made: TorchMade): void {
  for (const b of made.bands ?? []) b.bitmap.close();
  made.image?.close();
}

/**
 * The torch copy of the sheet under `key`: its texture key, or none where the sheet takes no torch or its pictures are not here yet. A copy `torchAhead` began on the main
 * thread is finished here at once; one never begun, or still out with the worker, is made here, in this frame (nothing is wrong when a sheet shows before its turn, only
 * late), and its normal map comes from the worker when its turn comes. The copy stands in the bundle's sprite table under its own key (not listed: no clip is found
 * through it), and its normal map is handed to `normals` when its turn in the queue comes.
 */
export function torchCopy(textures: Phaser.Textures.TextureManager, sprites: SpriteTable, normals: NormalMaps, key: string): string | undefined {
  if (!torchSheetOf(key)) return undefined;
  const name = `${TORCH_PREFIX}${key}`;
  if (textures.exists(name)) return name;
  // bytes back from the worker and being laid: laid now, in this frame
  const laying = jobs.get(`${name}:made`);
  if (laying) {
    jobs.delete(`${name}:made`);
    for (let r = laying.next(); !r.done; r = laying.next());
    if (textures.exists(name)) return name;
  }
  const where = { textures, sprites, normals };
  // the worker still makes its map; a sheet never asked for is asked now, for its map
  const withWorker = sent.has(key) || askWorker(where, key);
  const job = jobs.get(key) ?? copyOf(where, key, !withWorker);
  jobs.delete(key);
  if (!job) return undefined;
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
  }
}

/** Queues the torch copies of every sheet of `race` that takes one: with the worker, or where there is none to be made a few steps a frame by `torchPump`; those already made or queued are left. */
export function torchAhead(textures: Phaser.Textures.TextureManager, sprites: SpriteTable, normals: NormalMaps, race: string): void {
  const where = { textures, sprites, normals };
  for (const key of Object.keys(sprites)) {
    if (torchSheetOf(key)?.race !== race || jobs.has(key) || sent.has(key) || textures.exists(`${TORCH_PREFIX}${key}`)) continue;
    if (askWorker(where, key)) continue;
    const job = copyOf(where, key, true);
    if (job) jobs.set(key, job);
  }
}

/** Runs the queued copies' steps for about `budgetMs` (at least one step while any is waiting); true while work is left, here or with the worker. */
export function torchPump(budgetMs: number): boolean {
  const t0 = performance.now();
  while (jobs.size) {
    const [key, job] = jobs.entries().next().value!;
    const a = performance.now();
    workStage.at = '';
    const r = job.next();
    const now = performance.now();
    torchWork.steps++;
    if (torchWork.ms.length < 20000) torchWork.ms.push(now - a);
    const n = (torchWork.at[key] = (torchWork.at[key] ?? 0) + 1);
    if (now - a > torchWork.maxMs) torchWork.worst = `${key}#${n}`;
    if (now - a > 8 && torchWork.slow.length < 40) torchWork.slow.push(`${key}#${n} ${(now - a).toFixed(0)}ms ${workStage.at}`);
    torchWork.maxMs = Math.max(torchWork.maxMs, now - a);
    if (r.done) jobs.delete(key);
    if (now - t0 >= budgetMs) break;
  }
  return jobs.size > 0 || sent.size > 0;
}
