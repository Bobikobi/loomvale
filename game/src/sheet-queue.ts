/**
 * Her sheets brought in while she plays, a band a frame (public #1019). The page's loader sent each sheet to the graphics card whole, inside its picture's load event, and the engine's
 * filter calls sent the same picture again: for a human 68 sheets of 103 MB went up three times, many of them in one frame, in the first seconds after the waking. Here a worker fetches
 * and cuts a sheet (sheet-worker.ts), each frame lays one band of it into a storage of its own (tex-bands.ts), and the sheet joins the engine's textures once it is whole, so nothing
 * draws half a sheet and no picture goes up twice.
 *
 * What comes first: the sheets she stands and walks on, then one whose verb the player has pressed and, in the same rank behind it, the run, the jump and the blow she takes (`clipsInTurn`), then the other gaits, then work and fight, then a gait sheet no walk is drawn from. Work, fight and that last sheet wait for the land's first view (`holdRest`). The first two take their turn in every
 * frame; the rest leave a frame to the land or the torch copies when those have laid pixels in it, at most `SKIPS` frames running.
 *
 * A browser or renderer that cannot do this (no worker, no WebGL), `?hold=nosheetqueue`, and a sheet the worker could not have go through the page's loader as before.
 */
import * as Phaser from 'phaser';
import { type BandStorage, adoptStorage, bandRenderer, bandStorage, bandsLaid, filterStorage, layBand } from './tex-bands';
import type { SheetAsk, SheetDrop, SheetMade } from './sheet-worker';

/** The most rows of a band: 2048 x 128 px is about a millisecond's upload. */
export const SHEET_BAND_ROWS = 128;
/** Bands a frame while she cannot move yet (the dark of the waking), and the ms after which such a frame lays no more. */
export const DARK_BANDS = 4;
export const DARK_MS = 3;
/** The most frames running that a sheet not asked for by the moment leaves to others' uploads. */
export const SKIPS = 8;
/** Sheets out at once, each counted until its last band is laid: decoded, a sheet is up to 4 MB. One more for a sheet of the first two ranks, and one more again for a verb the player pressed. */
export const OUT = 2;

/** The longest the sheets of work and fight stay back for the land's first view (`holdRest`), ms: a land that never comes does not keep them for good. */
export const REST_HOLD_MS = 30_000;

/** How long the worker may take over one sheet, ms: past it the page's loader brings it, and the place goes to the next. A request that hangs would hold its place for good. */
export const LATE_MS = 15_000;

/** The order the sheets come in, by what they are for. */
export const RANK = { figure: 0, pressed: 1, gait: 2, rest: 3 } as const;
export type Rank = (typeof RANK)[keyof typeof RANK];

export interface SheetInfo {
  url: string;
  w: number;
  h: number;
}

/** The worker as the queue sees it: a sheet asked for, and an ask that is not wanted any more. */
interface SheetHand {
  ask(a: SheetAsk): void;
  drop(id: number): void;
}

/** What the queue needs of the page; the tests stand in for it. */
export interface SheetPort {
  textures: Phaser.Textures.TextureManager;
  /** a worker, its answers going to `made`, its loss to `lost`; undefined where there is none */
  worker(made: (m: SheetMade) => void, lost: () => void): SheetHand | undefined;
  /** the file as a picture for the page's readers */
  picture(file: Blob): Promise<HTMLImageElement>;
  /** a sheet brought by the page's own loader, as before; `done` once the loader is through, whatever came of it */
  load(key: string, info: SheetInfo, done: () => void): void;
  now(): number;
}

interface Job {
  key: string;
  info: SheetInfo;
  rank: Rank;
  /** waiting its turn, out with the worker, being laid, or with the page's loader */
  at: 'waiting' | 'out' | 'here' | 'page';
  id: number;
  /** when it went out, and which press asked for it last (0: none) */
  since: number;
  press: number;
  made?: SheetMade;
  image?: HTMLImageElement;
  store?: BandStorage;
  next: number;
}

export class SheetQueue {
  /** whether the view is dark and she cannot move: her own sheets then come several bands a frame */
  dark = false;
  private readonly jobs = new Map<string, Job>();
  private waits: { keys: string[]; then: () => void }[] = [];
  private worker: SheetHand | undefined;
  private lost = false;
  private asks = 0;
  private presses = 0;
  private skipped = 0;
  /** until when the sheets nobody asked for by a press (`RANK.rest`) are not sent for; 0: they are */
  private restUntil = 0;
  /** the uploads counted when this queue last looked: more than that is another's */
  private seen = bandsLaid.n;

  constructor(private readonly port: SheetPort) {}

  /** Asks for these sheets, in this order within their rank. One already here is passed over; one already asked for keeps its place and takes the rank where it is the earlier. */
  ask(sheets: Iterable<readonly [key: string, info: SheetInfo]>, rank: Rank): void {
    for (const [key, info] of sheets) {
      const known = this.jobs.get(key);
      if (known) known.rank = Math.min(known.rank, rank) as Rank;
      else if (!this.port.textures.exists(key)) this.jobs.set(key, { key, info, rank, at: 'waiting', id: 0, since: 0, press: 0, next: 0 });
    }
    this.send();
  }

  /** The player asked for what this sheet shows: it goes ahead of everything but the sheets she stands and walks on, the last press first. `held`: said again every frame while she does it (a walk, a stone carried), so it counts once and never overtakes a press that came after it. */
  press(key: string, held = false): void {
    const job = this.jobs.get(key);
    if (!job || job.rank < RANK.pressed || (held && job.press > 0)) return;
    job.press = ++this.presses;
    job.rank = RANK.pressed;
    this.send();
  }

  /** Keeps the sheets of work and fight back, so the land's first view has the line to itself: a human's are 1.9 MB. A press still brings its own at once; until it is here `playClip` keeps today's motion. */
  holdRest(): void {
    this.restUntil = this.port.now() + REST_HOLD_MS;
  }

  /** The first view stands: they come. */
  freeRest(): void {
    if (this.restUntil === 0) return;
    this.restUntil = 0;
    this.send();
  }

  /** Drops every sheet but these (another race, another game), and whatever waited for sheets. */
  keep(keys: Iterable<string>): void {
    const wanted = new Set(keys);
    this.waits = [];
    // all of them first: a place freed goes to a sheet that is wanted
    for (const job of [...this.jobs.values()]) {
      if (wanted.has(job.key)) continue;
      if (job.at === 'out') this.worker?.drop(job.id);
      this.free(job);
      this.jobs.delete(job.key);
    }
    this.send();
  }

  /** Calls `then` once none of these sheets is still to come; now, where none is. */
  whenIn(keys: Iterable<string>, then: () => void): void {
    this.waits.push({ keys: [...keys], then });
    this.settle();
  }

  /** One frame's turn, after everything else of the frame has laid what it lays. */
  pump(): void {
    if (this.jobs.size === 0) return;
    const now = this.port.now();
    if (this.restUntil > 0 && now >= this.restUntil) this.freeRest();
    for (const job of [...this.jobs.values()]) {
      if (job.at !== 'out' || now - job.since <= LATE_MS) continue;
      this.worker?.drop(job.id);
      this.byPage(job);
    }
    const others = bandsLaid.n !== this.seen;
    let laid = 0;
    while (laid < (this.dark ? DARK_BANDS : 1)) {
      const job = this.first('here');
      if (!job) break;
      // only her own standing and walking sheets are worth the dark's longer frames
      if (laid > 0 && job.rank !== RANK.figure) break;
      if (laid === 0 && others && job.rank > RANK.pressed && this.skipped < SKIPS) {
        this.skipped++;
        break;
      }
      this.lay(job);
      laid++;
      if (this.port.now() - now >= DARK_MS) break;
    }
    if (laid > 0) this.skipped = 0;
    this.seen = bandsLaid.n;
  }

  /** The first sheet in line that stands `at` this. */
  private first(at: Job['at']): Job | undefined {
    let best: Job | undefined;
    for (const job of this.jobs.values()) if (job.at === at && (!best || job.rank < best.rank || (job.rank === best.rank && job.press > best.press))) best = job;
    return best;
  }

  /** Hands the next sheets to the worker, as many as may be out. */
  private send(): void {
    for (;;) {
      const job = this.first('waiting');
      if (!job || (this.restUntil > 0 && job.rank === RANK.rest)) return;
      let out = 0;
      for (const j of this.jobs.values()) if (j.at === 'out' || j.at === 'here') out++;
      // a verb really pressed has a place of its own beside the three that only stand like one
      if (out >= OUT + (job.rank <= RANK.pressed ? 1 : 0) + (job.press > 0 ? 1 : 0)) return;
      if (!this.worker && !this.lost) {
        this.worker = this.port.worker((m) => this.arrived(m), () => this.gone());
        this.lost = !this.worker;
      }
      if (!this.worker) return this.gone();
      job.at = 'out';
      job.id = ++this.asks;
      job.since = this.port.now();
      this.worker.ask({ id: job.id, url: job.info.url, rows: SHEET_BAND_ROWS });
    }
  }

  /** The worker is lost: what it has not brought comes by the page's loader. */
  private gone(): void {
    this.lost = true;
    this.worker = undefined;
    for (const job of [...this.jobs.values()]) if (job.at === 'waiting' || job.at === 'out') this.byPage(job);
  }

  private arrived(made: SheetMade): void {
    const job = [...this.jobs.values()].find((j) => j.id === made.id && j.at === 'out');
    // dropped while it was out, or the worker was given up
    if (!job) return close(made);
    if (!made.bands?.length || !made.file) return this.byPage(job);
    job.made = made;
    this.port.picture(made.file).then(
      (image) => {
        if (this.jobs.get(job.key) !== job || job.at !== 'out') return;
        job.image = image;
        job.at = 'here';
      },
      () => {
        if (this.jobs.get(job.key) === job && job.at === 'out') this.byPage(job);
      },
    );
  }

  /** The sheet's next band, and with the last one the sheet joins the engine's textures. */
  private lay(job: Job): void {
    const { textures } = this.port;
    const { bands, w, h } = job.made!;
    try {
      const r = bandRenderer(textures);
      if (!r) return this.byPage(job);
      // brought by another road meanwhile
      if (textures.exists(job.key)) return this.drop(job);
      job.store ??= bandStorage(r, w, h);
      layBand(r, job.store, bands![job.next]!);
      if (++job.next < bands!.length) return;
      const tex = adoptStorage(textures, job.key, job.store, job.image!, bands![0]!.bitmap);
      if (!tex) return this.byPage(job);
      // the storage is the texture's from here: letting the job go does not free it
      const store = job.store;
      job.store = undefined;
      // the engine's own cut of a sheet (its SpriteSheet parser, no margin and no spacing)
      const cols = Math.floor(w / job.info.w);
      const cells = cols * Math.floor(h / job.info.h);
      for (let i = 0; i < cells; i++) tex.add(i, 0, (i % cols) * job.info.w, Math.floor(i / cols) * job.info.h, job.info.w, job.info.h);
      // the sampling the join asked for (kit-smooth.ts, at the ADD event) reached the texture alone: its uploads are off during the join
      filterStorage(r, store, tex.source[0]!.scaleMode === Phaser.Textures.FilterMode.LINEAR);
    } catch (e) {
      // a throw here would end the frame and with it the game (step-guard.ts)
      console.warn(`sheet-queue: ${job.key} could not be laid by bands (${String(e)})`);
      // a sheet that threw as it joined has no cells yet: it leaves the textures with its storage, or it would stand there as an empty one for good
      if (textures.exists(job.key)) {
        textures.remove(job.key);
        job.store = undefined;
      }
      return this.byPage(job);
    }
    this.drop(job);
  }

  /** Lets go of what the job holds. */
  private free(job: Job): void {
    if (job.made) close(job.made);
    job.store?.destroy();
    job.made = job.store = job.image = undefined;
    job.next = 0;
  }

  private byPage(job: Job): void {
    this.free(job);
    job.at = 'page';
    this.port.load(job.key, job.info, () => {
      if (this.jobs.get(job.key) === job) this.drop(job);
    });
    this.send();
  }

  /** The job is over: laid, brought another way, or not wanted. */
  private drop(job: Job): void {
    this.free(job);
    this.jobs.delete(job.key);
    this.send();
    this.settle();
  }

  private settle(): void {
    const ready = this.waits.filter((w) => !w.keys.some((k) => this.jobs.has(k)));
    if (ready.length === 0) return;
    this.waits = this.waits.filter((w) => !ready.includes(w));
    for (const w of ready) {
      try {
        w.then();
      } catch (e) {
        // the sheets are in all the same, and a throw would end the frame (step-guard.ts)
        console.warn(`sheet-queue: a reader of her sheets failed (${String(e)})`);
      }
    }
  }
}

function close(made: SheetMade): void {
  // a closed bitmap closed again does nothing
  for (const b of made.bands ?? []) b.bitmap.close();
}

const queues = new WeakMap<Phaser.Textures.TextureManager, SheetQueue>();

/** The game's one queue, made at the first ask and given its turn after each frame's update; undefined where the page's loader brings the sheets whole. */
export function sheetQueue(textures: Phaser.Textures.TextureManager, load: SheetPort['load']): SheetQueue | undefined {
  const known = queues.get(textures);
  if (known) return known;
  if (!bandRenderer(textures) || typeof Worker === 'undefined' || typeof createImageBitmap === 'undefined') return undefined;
  if ((new URLSearchParams(location.search).get('hold') ?? '').split(',').includes('nosheetqueue')) return undefined;
  const queue = new SheetQueue({ textures, load, worker: pageWorker, picture, now: () => performance.now() });
  queues.set(textures, queue);
  textures.game.events.on('poststep', () => queue.pump());
  return queue;
}

function pageWorker(made: (m: SheetMade) => void, lost: () => void): SheetHand | undefined {
  try {
    const w = new Worker(new URL('./sheet-worker.ts', import.meta.url), { type: 'module' });
    const end = (): void => {
      w.terminate();
      lost();
    };
    w.onmessage = (e: MessageEvent<SheetMade>) => made(e.data);
    w.onerror = end;
    w.onmessageerror = end;
    return {
      ask: (a) => w.postMessage({ ...a, url: new URL(a.url, location.href).href } satisfies SheetAsk),
      drop: (id) => w.postMessage({ drop: id } satisfies SheetDrop),
    };
  } catch (e) {
    console.warn(`sheet-queue: no worker for her sheets, the page's loader brings them (${String(e)})`);
    return undefined;
  }
}

/** The same kind of picture the loader makes: the browser decodes it when a reader draws from it, and may let the pixels go again. */
function picture(file: Blob): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    const over = (then: () => void) => () => {
      URL.revokeObjectURL(url);
      then();
    };
    img.onload = over(() => ok(img));
    img.onerror = over(() => fail(new Error('no picture')));
    img.src = url;
  });
}
