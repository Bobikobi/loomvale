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

import data from './held-torch.data.json';
import { type NormalMaps, workStage } from './normal-maps';

export const TORCH_PREFIX = 'torch:';
/** one flame frame, ms */
export const TORCH_FLAME_MS = 100;
export const TORCH_FLAME_FRAMES = 8;
/** a piece cut loose by the box is dropped under this many art pixels */
const LOOSE = 220;
/** the kit's ink, #1b1a2e (tools/src/kit/ink.ts INK_HEX), opaque */
const INK = [27, 26, 46, 255] as const;
/** the flame sprite's foot (its ink line) lies this far under its anchor on the torch's head, art px */
export const FLAME_SEAT = 4;

/** each race's flame sheet, by its drawn height in art px (content: props/torch_flame_<h>) */
const FLAMES: Readonly<Record<string, number>> = { human: 14, elf: 13, skeleton: 18 };

/** The sheet a key shows, its torch copy or itself. */
export const untorched = (key: string): string => (key.startsWith(TORCH_PREFIX) ? key.slice(TORCH_PREFIX.length) : key);

interface Piece {
  /** what the patch replaces, in the stand frame's pixels: left, top, right, bottom (inclusive) */
  box: number[];
  /** the patch's lowest drawn row: a walking frame is its own below it */
  cut: number;
  /** the top of the torch's head, where the flame sits */
  flame: number[];
}

const PIECES = data.pieces as Readonly<Record<string, Piece>>;
const SHEETS = data.sheets as unknown as Readonly<Record<string, readonly (readonly number[])[] | null>>;
/** by sheet and frame: the old swinging hand a walking frame still shows under the cut, rubbed out (left, top, right, bottom, inclusive) */
const RUB = data.rub as unknown as Readonly<Record<string, Readonly<Record<string, readonly number[]>>>>;

export type SpriteTable = Record<string, { url: string; w: number; h: number }>;

/** What a sheet's torch copy is made of, or none for a sheet that takes no torch (carrying, lifting, fishing, a view with no patch). */
export function torchSheetOf(key: string): { race: string; view: string; name: string; kit: string; still: boolean; walking: boolean } | undefined {
  const m = /^(.*chars\/)((human|elf|skeleton)_(hit|idle|jog|slow_walk)_(front|left|back)(_v2)?)$/.exec(key);
  if (!m) return undefined;
  const [, kit, name, race, verb, view] = m as unknown as string[];
  if (!(name! in SHEETS) || !PIECES[`${race}_${view}`]) return undefined;
  return { race: race!, view: view!, name: name!, kit: kit!, still: SHEETS[name!] === null, walking: verb === 'jog' || verb === 'slow_walk' };
}

/** The frame's offset from the stand, art px; past the sheet's drawn frames the last one's. */
export function torchOffset(name: string, frame: number): readonly [number, number] {
  const at = SHEETS[name];
  const p = at?.[Math.min(at.length - 1, Math.max(0, frame))];
  return p ? [p[0]!, p[1]!] : [0, 0];
}

/** Where the flame's foot stands in a frame of the sheet (or of its torch copy), in the frame's own pixels, and which flame; nothing for a sheet with no torch. */
export function torchFlameAt(key: string, frame: number): { flame: string; x: number; y: number } | undefined {
  const s = torchSheetOf(untorched(key));
  if (!s) return undefined;
  const [fx, fy] = PIECES[`${s.race}_${s.view}`]!.flame;
  const [dx, dy] = torchOffset(s.name, frame);
  return { flame: `${s.kit.replace(/chars\/$/, 'props/')}torch_flame_${FLAMES[s.race]}`, x: fx! + dx, y: fy! + dy + FLAME_SEAT };
}

/** Empties the loose pieces of a frame: what is not joined to anything of `LOOSE` pixels or more. */
export function dropLoose(rgba: Uint8ClampedArray, w: number, h: number, limit = LOOSE): void {
  const seen = new Uint8Array(w * h);
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || rgba[start * 4 + 3]! < 128) continue;
    const part = [start];
    seen[start] = 1;
    for (let i = 0; i < part.length; i++) {
      const at = part[i]!;
      const x = at % w;
      const y = (at - x) / w;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(h - 1, y + 1); ny++)
        for (let nx = Math.max(0, x - 1); nx <= Math.min(w - 1, x + 1); nx++) {
          const n = ny * w + nx;
          if (!seen[n] && rgba[n * 4 + 3]! >= 128) {
            seen[n] = 1;
            part.push(n);
          }
        }
    }
    if (part.length < limit) for (const at of part) rgba[at * 4 + 3] = 0;
  }
}

/** The ink line on the edge a rub cut: the kit's own rule (an opaque pixel that touches a transparent one is ink), only round the rubbed rectangle. */
export function inkRubbed(rgba: Uint8ClampedArray, w: number, h: number, rect: readonly number[]): void {
  const [a, b, c, d] = rect as [number, number, number, number];
  const clear = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h || rgba[(y * w + x) * 4 + 3]! < 128;
  for (let y = Math.max(0, b - 1); y <= Math.min(h - 1, d + 1); y++)
    for (let x = Math.max(0, a - 1); x <= Math.min(w - 1, c + 1); x++)
      if (!clear(x, y) && (clear(x - 1, y) || clear(x + 1, y) || clear(x, y - 1) || clear(x, y + 1))) rgba.set(INK, (y * w + x) * 4);
}

function canvasOf(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | undefined {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  return ctx ? [c, ctx] : undefined;
}

type Picture = CanvasImageSource & { width: number; height: number };

/** Whether `p` holds at least one whole `w` x `h` frame. */
const whole = (p: { width: number; height: number }, w: number, h: number): boolean => p.width >= w && p.height >= h;

/**
 * Draws one sheet's torch copy onto `ctx`, cell by cell. `scale` is the picture's pixels per frame pixel (1 for the colours, 0.5 for a normal map), `stand` the
 * sheet a held frame is drawn from. It yields after each cell, so a caller can spread the sheet over frames (`torchPump`).
 */
function* paint(ctx: CanvasRenderingContext2D, sheet: Picture, stand: Picture, patch: Picture, s: NonNullable<ReturnType<typeof torchSheetOf>>, w: number, h: number, scale: number): Generator<void, number> {
  const piece = PIECES[`${s.race}_${s.view}`]!;
  const [x0, y0, x1, y1raw] = piece.box as [number, number, number, number];
  const y1 = s.walking ? Math.min(y1raw, piece.cut) : y1raw;
  const cw = Math.round(w * scale);
  const ch = Math.round(h * scale);
  const cols = Math.max(1, Math.round(ctx.canvas.width / cw));
  const count = cols * Math.max(1, Math.round(ctx.canvas.height / ch));
  const sx = Math.floor(x0 * scale);
  const sy = Math.floor(y0 * scale);
  const sw = Math.ceil((x1 + 1) * scale) - sx;
  const sh = Math.ceil((y1 + 1) * scale) - sy;
  for (let i = 0; i < count; i++) {
    const cx = (i % cols) * cw;
    const cy = Math.floor(i / cols) * ch;
    const [dx, dy] = torchOffset(s.name, i);
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx, cy, cw, ch);
    ctx.clip();
    ctx.clearRect(cx, cy, cw, ch);
    ctx.drawImage(s.still ? stand : sheet, s.still ? 0 : cx, s.still ? 0 : cy, cw, ch, cx, cy, cw, ch);
    const tx = cx + sx + Math.round(dx * scale);
    const ty = cy + sy + Math.round(dy * scale);
    ctx.clearRect(tx, ty, sw, sh);
    ctx.drawImage(patch, sx, sy, sw, sh, tx, ty, sw, sh);
    const rub = RUB[s.name]?.[i];
    if (rub) {
      const [a, b, c, d] = rub as [number, number, number, number];
      ctx.clearRect(cx + Math.floor(a * scale), cy + Math.floor(b * scale), Math.ceil((c + 1) * scale) - Math.floor(a * scale), Math.ceil((d + 1) * scale) - Math.floor(b * scale));
    }
    ctx.restore();
    yield;
  }
  return count;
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

/** The steps that make the copy of the sheet under `key`, or none where the sheet takes no torch or its pictures are not here yet. Nothing runs until the generator is stepped. */
function copyOf(textures: Phaser.Textures.TextureManager, sprites: SpriteTable, normals: NormalMaps, key: string): Steps | undefined {
  const s = torchSheetOf(key);
  if (!s) return undefined;
  const out = `${TORCH_PREFIX}${key}`;
  const info = sprites[key];
  const standKey = `${s.kit}${s.race}_hit_${s.view}`;
  const patchKey = `${s.kit}${s.race}_torch_${s.view}`;
  if (!info || !textures.exists(key) || !textures.exists(standKey) || !textures.exists(patchKey)) return undefined;
  const picture = (k: string) => textures.get(k).getSourceImage() as unknown as Picture;
  // a sheet still on its way is a small stand-in picture (the 32 x 32 grid of a missing texture): a copy made from it would stay under its key for good, so none is made until every picture holds a whole frame
  if (![key, standKey, patchKey].every((k) => whole(picture(k), info.w, info.h))) return undefined;
  return (function* (): Steps {
    const sheet = picture(key);
    const made = canvasOf(sheet.width, sheet.height);
    if (!made) return undefined;
    const [canvas, ctx] = made;
    const count = yield* paint(ctx, sheet, picture(standKey), picture(patchKey), s, info.w, info.h, 1);
    const cols = Math.max(1, Math.round(sheet.width / info.w));
    for (let i = 0; i < count; i++) {
      const x = (i % cols) * info.w;
      const y = Math.floor(i / cols) * info.h;
      const t0 = performance.now();
      const cell = ctx.getImageData(x, y, info.w, info.h);
      const t1 = performance.now();
      dropLoose(cell.data, info.w, info.h);
      const rub = RUB[s.name]?.[i];
      if (rub) inkRubbed(cell.data, info.w, info.h, rub);
      const t2 = performance.now();
      ctx.putImageData(cell, x, y);
      workStage.at = `cell ${info.w}x${info.h} get ${(t1 - t0).toFixed(0)} drop ${(t2 - t1).toFixed(0)} put ${(performance.now() - t2).toFixed(0)}`;
      yield;
    }
    const tex = textures.addCanvas(out, canvas);
    if (!tex) return undefined;
    for (let i = 0; i < count; i++) tex.add(i, 0, (i % cols) * info.w, Math.floor(i / cols) * info.h, info.w, info.h);
    Object.defineProperty(sprites, out, { value: info, enumerable: false, configurable: true });
    // the map is composed the same way, at the maps' half size; until it is here the copy is lit as a flat card
    normals.claim(out);
    const normal = (k: string) => load(sprites[k]!.url.replace(/\.png$/, '_n.png'));
    void Promise.all([normal(key), normal(standKey), normal(patchKey)]).then(([a, b, c]) => {
      // the same guard at the maps' half size: a map that is not whole leaves the copy lit as a flat card
      if (![a, b, c].every((m) => whole(m!, info.w / 2, info.h / 2))) return;
      jobs.set(`${out}:map`, (function* (): Steps {
        const half = canvasOf(a!.width, a!.height);
        if (!half) return undefined;
        yield* paint(half[1], a!, b!, c!, s, info.w, info.h, 0.5);
        yield* normals.giveSteps(out, half[0]);
        return out;
      })());
    });
    return out;
  })();
}

/**
 * The torch copy of the sheet under `key`: its texture key, or none where the sheet takes no torch or its pictures are not here yet. A copy `torchAhead` began is finished here at once; one never begun
 * is made here, in this frame (nothing is wrong when a sheet shows before its turn, only late). The copy stands in the bundle's sprite table under its own key (not listed: no clip is found through it), and its
 * normal map is handed to `normals` when its turn in the queue comes.
 */
export function torchCopy(textures: Phaser.Textures.TextureManager, sprites: SpriteTable, normals: NormalMaps, key: string): string | undefined {
  if (!torchSheetOf(key)) return undefined;
  const out = `${TORCH_PREFIX}${key}`;
  if (textures.exists(out)) return out;
  const job = jobs.get(key) ?? copyOf(textures, sprites, normals, key);
  jobs.delete(key);
  if (!job) return undefined;
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
  }
}

/** Queues the torch copies of every sheet of `race` that takes one, to be made a few steps a frame by `torchPump`; those already made or queued are left. */
export function torchAhead(textures: Phaser.Textures.TextureManager, sprites: SpriteTable, normals: NormalMaps, race: string): void {
  for (const key of Object.keys(sprites)) {
    if (torchSheetOf(key)?.race !== race || jobs.has(key) || textures.exists(`${TORCH_PREFIX}${key}`)) continue;
    const job = copyOf(textures, sprites, normals, key);
    if (job) jobs.set(key, job);
  }
}

/** Runs the queued copies' steps for about `budgetMs` (at least one step while any is waiting); true while work is left. */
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
  return jobs.size > 0;
}
