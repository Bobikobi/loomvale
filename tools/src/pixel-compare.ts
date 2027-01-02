/**
 * Pixel compare of two game builds (a general tool; first use: a speed mend that "draws the same picture" must show 0 wrong pixels).
 *
 *   E2E_GPU=1|E2E_SOFT=1 pnpm pixel:compare --a <dist> --b <dist> [--frames 30] [--scenes a,b,c] [--control | --controls N] [--out DIR] [--max-load N]
 *
 * Each scene is booted in a cold headless browser per build (1920 x 1080, device ratio 1) on the same seed, the same hour and the same standing place, with the
 * page's Math.random replaced by a seeded one before the game loads. After a warm-up the game's frame clock is ours (game/e2e/stepwalk.ts's own recipe:
 * requestAnimationFrame callbacks queue and run once per step, with a virtual time that grows by exactly 1000/60 ms), so what is drawn does not depend on the
 * laptop's load, and the report is the same on a busy machine. After every step a PNG of the page is taken; frame k of build A is compared to frame k of build B,
 * pixel by pixel (any channel), and the report is the number of differing pixels per frame (0 = equal).
 *
 * `--control` also records build A again, three times (`--controls N` for another number), and compares each to A: what that finds is the picture's own noise (anything the page draws
 * that the stepped clock and the seed do not hold: a worker, a texture that loads late, a box that flips between two states). The verdict then is per pixel: B may differ from A only
 * at pixels where some control recording differs from A too (`unexplained` is 0 on every frame), so one noisy control frame can neither hide a real difference nor fake one.
 * A control that differs from A over a whole picture (more than VOID_SHARE of a frame) is another hour or another place, not noise: every difference would lie inside it. It is set
 * aside, named in the output and kept as a picture, and the rest judge; with none left a difference is never called equal (19.12: one of three controls of scene c, 2,073,516 px).
 * Without `--control` the verdict is the strict one: 0 on every frame.
 *
 * `--freeze` also takes the clock the stepped one leaves running (`performance.now`, `Date.now`: virtual, a step's time plus a tick a call; `Math.random` seeded again each step)
 * and holds the layers that move on their own (`hold=` wind, water, air, clock, fog, cloud); `--clock` and `--hold a,b` take the parts alone.
 * With the frozen clock the wild animals are set down again at their anchors during the warm-up (WILD_PIN): they stand idle there,
 * the same on every run, so a change to how an animal moves, or to what it does, is not covered by a frozen run: it needs its own clip or test.
 * Every frame that differs prints where: each clump of pixels the controls do not explain, its box and how many levels it is off, the faint ones (5 levels or fewer) apart; `--out`
 * keeps the two sides of the worst such frame, of the first and of the last differing one.
 * The walk scenes mx, my, we and mn take `hold=nothreads` on every side: the grass's blades are grown and looked over in small time slices, and on a walk they differ between two runs of one
 * build (19.12: on 2 to 44 of 75 frames, up to 3307 px, nearly all of it single blades in the frames that were kept), so the blades of a moving view are NOT covered by this tool.
 * With the blades off a walk still has one noise: a patch beside her where she passes a bush or the stone arch (19 of 75 frames on mx, 35 on my, up to 14328 px). It comes or
 * stays away as a whole from run to run, so a few controls can all miss it. RULE: a walk scene (mx, my, we, mn) is judged with six controls, `--controls 6`. Why (20.12, #1497, mx): with
 * three controls all of them read 0 and B was called DIFFERENT on 19 frames, up to 6970 px; with six, four of them showed those same counts on the same 19 frames and B read 0.
 * The still scenes keep three.
 * `--bisect` runs the control alone, level by level, and prints what is still moving at each (and where in the frame): the first level at 0 shows what the one before it left moving.
 *
 * Measured floor of `--freeze` (develop ca37f3005 against itself, real GPU, 6 frames): scene a 1 px (its own control reads 3), scene b 0, scene c about 35k px
 * (209k over 6 frames). With the animals pinned and the hour held before the waits (19.12, one build, 6 frames): w and n 0, c about 24.4k px a frame (at most 6 of 255, but
 * for 36 px on her body in one frame). c's rest was the camp's unbuilt parts, left by stopped tweens where the laptop's time had them (TWEEN_PIN says why). Pinned since, c
 * differs from itself on one or two frames of 6, by 9 to 171 px, and on none of the others (five runs): use `--control` there. Scene b's own control once read 43 px.
 * Known leftover: in scene w, after the camera is thrown a screen aside for one frame (a patched run, not a scene of this tool), a wood's shade edge differs by 66 to 102 px
 * (x 135-174, y 516-545 of the frame) between two runs of one build.
 *
 * Scenes (the speed sweep's, #1397): a = town square at noon; b = the same at night with the torch lit; c = the camp at night with a built fire.
 * By name only: w and n (the lake at noon and at night), mx and my (a walk to the right and a walk down below the town's walls: a moving view), we (a walk that brings the
 * lake's water into view after the hour has moved; refused when no water comes in), mn (a walk past the town's lamps and back,
 * at night: lights come into view and leave it; refused when none does). The walk to the lake does not catch a picture on the card left behind while its water was out of view: each tile the
 * view moves paints the shadows again (cast-layer.ts SNAP) and sends every unit in view, so the old picture lasts less than a tile, at the frame's edge (24.12: a planted fault read 0 px,
 * from two starts). game/test/waterstill.test.ts counts the uploads instead.
 * Exit codes: 0 equal, 1 differs, 2 bad use, 3 the browser, the load or a scene failed.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { torchFixture } from '../../game/e2e/teleport';
import { cpus, loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { Browser, sleep, type Page } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { ART_PX } from '../../game/src/walking';
import { reportBuilds } from './build-provenance';
import { stillSceneWrite } from './still-scene';

export interface SceneDef {
  id: string;
  what: string;
  minute: number;
  /** the tile she stands on for the capture */
  tile: readonly [number, number];
  /** a fire built on this tile first (she stands on `tile` after) */
  fireAt?: readonly [number, number];
  torch: boolean;
  /** this arrow key is held from the first picture on, and a picture is taken every `every` steps: the view moves with her, by the game's own walk and camera */
  walk?: { key: 'ArrowRight' | 'ArrowLeft' | 'ArrowUp' | 'ArrowDown'; every: number; back?: { key: 'ArrowRight' | 'ArrowLeft' | 'ArrowUp' | 'ArrowDown'; after: number } };
  /** once the picture has settled, the hour moves to this minute and is given MINUTE_STEPS to land before the first picture: what the walk then brings into view must show the new hour's shadows */
  minuteThen?: number;
  /** the walk must bring still water into view: none at the first picture, some at the last (still.shades.inView), else the run is refused. A build from before that count is not asked */
  waterComes?: boolean;
  /** lights of the night pool must come into view and leave it on the walk, one of them from before others that stay in the list, else the run is refused (lightsMissed) */
  lightsTurn?: boolean;
  /** `hold=` levers this scene always takes, on every side (A, B and the controls): a layer its pictures cannot hold still */
  holds?: readonly string[];
}

/** the speed sweep's three scenes (REPORT.md of #1397: a, b, c), standing where its anchors were */
export const SCENES: readonly SceneDef[] = [
  { id: 'a', what: 'town square, noon', minute: 780, tile: [18, 8], torch: false },
  { id: 'b', what: 'town square, night, torch lit', minute: 1350, tile: [18, 8], torch: true },
  { id: 'c', what: 'camp, night, fire built', minute: 1350, tile: [13, 16], fireAt: [13, 19], torch: true },
];

/** Scenes a change names by id (`--scenes w,n`) that the defaults leave out: w = the valley's lake from its east shore at noon, n = the same at night without the torch, the open water about two fifths of the frame (the still water's proof, #1484); mx and my = a walk below the town's walls at noon, to the right and then down (a cut or a seam that only a moving view shows). */
export const EXTRA_SCENES: readonly SceneDef[] = [
  { id: 'w', what: 'the lake, east shore, noon', minute: 780, tile: [12, 22], torch: false },
  { id: 'n', what: 'the lake, east shore, night, no torch', minute: 1350, tile: [12, 22], torch: false },
  { id: 'mx', what: 'a walk to the right below the walls, noon', minute: 780, tile: [22, 12], torch: false, walk: { key: 'ArrowRight', every: 2 }, holds: ['nothreads'] },
  { id: 'my', what: 'a walk down from below the town, noon', minute: 780, tile: [33, 16], torch: false, walk: { key: 'ArrowDown', every: 2 }, holds: ['nothreads'] },
  { id: 'we', what: 'a walk to the lake, its water coming into view after the hour has moved', minute: 780, minuteThen: 960, tile: [18, 26], torch: false, walk: { key: 'ArrowLeft', every: 2 }, waterComes: true, holds: ['nothreads'] },
  { id: 'mn', what: 'a walk to the left past the town\'s lamps and back, night, torch lit', minute: 1350, tile: [25, 8], torch: true, walk: { key: 'ArrowLeft', every: 2, back: { key: 'ArrowRight', after: 40 } }, lightsTurn: true, holds: ['nothreads'] },
];
/** the steps an hour that moved gets (`minuteThen`): the light, the cast shadows and their copies are laid within a second; the same count on every run */
export const MINUTE_STEPS = 240;
/** In a walk scene she must have gone at least this far by the last picture, else the run is refused: a walk against a post proves nothing about a moving view. */
export const WALK_MIN_TILES = 3;
/** the fewest pictures a walk scene is asked for with: 75 cover 6.5 tiles, so the default 30 fall short of WALK_MIN_TILES after the whole recording */
export const WALK_MIN_FRAMES = 40;
const ALL_SCENES: readonly SceneDef[] = [...SCENES, ...EXTRA_SCENES];

export const FPS = 60;
/** steps of the clock before the first picture: the streams and the first light settle */
export const WARMUP_STEPS = 180;
/** the same, under the frozen clock: the grass's ring and her idle settle in virtual time (10 s) */
export const FROZEN_WARMUP_STEPS = 600;
/**
 * The steps a frozen run takes between starting her standing loop again and the first picture. The flame in her hand is placed a step behind her frame and the night pool draws her
 * again for three steps after her frame changed, so the picture taken one step after the start showed the frame each side stood on before it: a side under a `--b-hold` lever that
 * asks the clock another number of times stands on another frame there (2027-01-02: woods by night with the torch, 262 px on her in the first picture, up to 72 levels, 0 in the
 * other five; 0 in all six with the loop settled). Both sides take the same steps from the same start, so what they show after them is the same loop.
 */
export const REST_SETTLE_STEPS = 6;
export const DEFAULT_FRAMES = 30;
/** the seed of the page's Math.random (stepwalk.ts's own generator) */
export const RANDOM_SEED = 123456789;
export const SEED_QUERY = '&sky=clear&cloud=0';

export const SEEDED_RANDOM = `(() => { let s = ${RANDOM_SEED}; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; window.__reseed = (n) => { s = (${RANDOM_SEED} ^ Math.imul(n + 1, 0x9E3779B1)) | 0; }; })();`;

/** In the page: the frame clock becomes ours. */
export const STEPPED_CLOCK = `(() => { let q = []; let v = performance.now(); window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
  window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; return 1; })()`;

/**
 * The frozen frame clock (`--freeze`): the stepped clock above, and with it `performance.now` and `Date.now`, which the game reads for work it budgets in
 * milliseconds (the grass chunks grown ahead, the cloud shade's rows, the build slices, an animal's idle frame) and so does a different amount of by the load.
 * Virtual time is the step's time plus 0.0005 ms for every call, so a loop that waits for a budget still ends, after the same count of calls whatever the
 * laptop does. The clock starts at a fixed time (not the page's own), so everything that goes by the time of day (her breath, a loop's phase) starts at the same point on every run. `Math.random` is seeded again at every step from the step's number, so a draw that comes one call early or late in one frame cannot move every
 * later one.
 */
export const FROZEN_CLOCK = `(() => { let q = []; const p0 = 1e7; const d0 = 1.78e12; let v = p0; let calls = 0; let f = 0;
  performance.now = () => v + (calls++) * (window.__tick ?? 0.0005);
  Date.now = () => Math.floor(d0 + (v - p0) + (calls++) * (window.__tick ?? 0.0005));
  window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
  window.__step = (d) => { v += d; calls = 0; if (window.__reseed) window.__reseed(f++); const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; return 1; })()`;

/** The step of the frozen warm-up at which the wild animals are set down again (WILD_PIN) and the endless tweens start again (TWEEN_PIN): past the last frame the page had asked the laptop's own clock for. */
export const PIN_STEP = 60;

/**
 * In the page: the wild animals start again from their anchors, at the held hour, on the frozen clock. They are seeded, but their history is not: the kernel's world has taken as
 * many pulses as the wake, the boxes and the waits took on this laptop (other draws, so another place and pose at the same hour), and a drawn animal carries its sheet's start, its
 * facing and its chasing body from real time. `reset()` is the game's own (a new session), the rest is the drawn half it keeps: what is left is what a first frame of that animal has.
 * Returns how many drawn animals were cleared, -1 for a build or a map with no wild layer; a layer without the two parts read here throws, so a rename cannot switch the pin off quietly.
 */
export const WILD_PIN = `(() => { const l = window.__game.world.wild; if (!l) return -1;
  if (typeof l.reset !== 'function' || !(l.drawn instanceof Map)) throw new Error('the wild layer has no reset() or drawn: WILD_PIN of tools/src/pixel-compare.ts needs the new names');
  l.reset(); const now = window.__game.world.time.now;
  for (const d of l.drawn.values()) { for (const k of Object.keys(d)) if (!['spr', 'caster', 'key'].includes(k)) delete d[k]; d.dir = 'down'; d.verb = 'idle'; d.start = now; }
  return l.drawn.size; })()`;

/**
 * In the page: the world's tweens run again, on the frozen clock, and every endless one starts its loop from its first value.
 * Phaser's tween manager reads `Date.now` itself. The frozen clock's date lies before today's, so from the freeze on the manager saw time run backwards and stood still: each tween
 * stayed where the laptop's time had left it. The camp's unbuilt parts swing between 0.3 and 0.6 of full on one: that is the bench and the stall where scene c differed.
 * The manager's own clock is set to the frozen now, so a fade left half way ends in the warm-up. A tween keeps its own start and end; only its place in the loop is set. Returns
 * how many endless tweens were set; a manager without the fields written here throws, so a Phaser update cannot switch the pin off quietly.
 * A tween destroyed since the manager's last step is still on its list with its data gone (`destroy()` nulls it): there is nothing to set, so it is passed over.
 */
export const TWEEN_PIN = `(() => { const m = window.__game.world.tweens; let n = 0;
  for (const k of ['startTime', 'prevTime', 'time', 'nextTime', 'gap']) if (typeof m[k] !== 'number') throw new Error('the tween manager has no ' + k + ': TWEEN_PIN of tools/src/pixel-compare.ts needs the new name');
  m.startTime = m.prevTime = Date.now(); m.time = 0; m.nextTime = m.gap;
  for (const tw of m.getTweens()) if (tw.isInfinite && Array.isArray(tw.data)) { n++;
    for (const d of tw.data) if (d.isPlayingForward() || d.isPlayingBackward()) { d.setPlayingForwardState(); d.elapsed = 0; d.progress = 0; } } return n; })()`;

/** What `--freeze` holds in the page besides the clock: the `hold=` levers of painted.ts that stop a moving layer (wind, water, the air's specks, the day's clock, the fog's clock, the cloud shade). */
export const FREEZE_HOLDS: readonly string[] = ['wind', 'water', 'air', 'clock', 'fog', 'cloud'];

export interface Freeze {
  /** the frozen frame clock (FROZEN_CLOCK) in place of the stepped one */
  clock: boolean;
  /** `hold=` levers of the page */
  holds: readonly string[];
}

export class PixelRunError extends Error {}

/** In the page: the day's clock is held, when `clock` is among the levers (a fire scene is loaded without it, and takes it after the build). Empty when it is not. */
export function clockHoldScript(freeze: Freeze | undefined): string {
  return freeze?.holds.includes('clock') ? `(() => { window.__painted.hold.add('clock'); return 1; })()` : '';
}

/** How many pixels of two equal-sized pictures differ (any of the four channels). Throws when the sizes differ. */
export function diffPixels(a: Uint8Array, b: Uint8Array): number {
  if (a.length !== b.length) throw new PixelRunError(`the pictures differ in size (${a.length} and ${b.length} bytes)`);
  let n = 0;
  for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) n++;
  return n;
}

/** The bytes of a PNG as RGBA. */
export function rgba(png: Buffer): { width: number; height: number; data: Uint8Array } {
  const p = PNG.sync.read(png);
  return { width: p.width, height: p.height, data: p.data };
}

export interface SceneResult {
  scene: string;
  /** differing pixels per frame, B against A */
  ab: number[];
  /** A against each of its own further recordings, when asked for: per frame, the most of any of them */
  aa?: number[];
  /** how many control recordings of A there were */
  controls?: number;
  /** control recordings set aside because they differ from A over a whole picture (VOID_SHARE); `controls` counts the ones that judged */
  voided?: number;
  /** per frame, the pixels where B differs from A and no control recording differs from A: what the picture's own noise does not explain */
  unexplained?: number[];
  /** per frame, where those pixels lie (without a control: every differing pixel) */
  spots?: Spot[][];
}

/** DEFAULT_CONTROLS recordings of A against A are taken with --control (--controls N for another number). */
export const DEFAULT_CONTROLS = 3;

/** A control that differs from A on more than this share of any frame does not judge: the known noise of a scene is at most 2% of one (35k px), a picture of another hour is all of it. */
export const VOID_SHARE = 0.05;

/** Which of the controls (each its differing pixels per frame, against A) may judge on frames of `pixels` pixels. */
export function usableControls(perControl: readonly (readonly number[])[], pixels: number): boolean[] {
  return perControl.map((d) => d.every((n) => n <= pixels * VOID_SHARE));
}

/**
 * The pixels where B differs from A and none of the control recordings differs from A at that pixel (the noise a build has against itself is a set of pixels, the same ones
 * from run to run: a flickering box, a light that settles on one of two states): what B does that A does not do to itself. Equal-sized RGBA pictures.
 */
export function unexplainedPixels(a: Uint8Array, b: Uint8Array, controls: readonly Uint8Array[]): number {
  if (a.length !== b.length || controls.some((c) => c.length !== a.length)) throw new PixelRunError('the pictures differ in size');
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] === b[i] && a[i + 1] === b[i + 1] && a[i + 2] === b[i + 2] && a[i + 3] === b[i + 3]) continue;
    let noisy = false;
    for (const c of controls) {
      if (a[i] !== c[i] || a[i + 1] !== c[i + 1] || a[i + 2] !== c[i + 2] || a[i + 3] !== c[i + 3]) {
        noisy = true;
        break;
      }
    }
    if (!noisy) n++;
  }
  return n;
}

/** A clump of differing pixels: its count, its box on the frame (x0, y0, x1, y1, both ends in) and the most levels of 255 any of its channels is off. */
export interface Spot {
  n: number;
  box: [number, number, number, number];
  level: number;
}
/** a clump whose pixels are all off by this many levels or fewer is printed as faint, apart from the rest: it has another cause than a thing that stands elsewhere */
export const FAINT_LEVELS = 5;
/** differing pixels in the same or in touching squares of this many pixels are one clump */
const SPOT_CELL = 60;

/** Where B differs from A at pixels no control recording explains (all of them without a control), clump by clump, the largest first. */
export function spotsOf(a: { width: number; height: number; data: Uint8Array }, b: { data: Uint8Array }, controls: readonly Uint8Array[] = []): Spot[] {
  const cells = new Map<string, Spot & { cx: number; cy: number }>();
  const off = (d: Uint8Array, i: number): number => Math.max(Math.abs(a.data[i]! - d[i]!), Math.abs(a.data[i + 1]! - d[i + 1]!), Math.abs(a.data[i + 2]! - d[i + 2]!), Math.abs(a.data[i + 3]! - d[i + 3]!));
  for (let y = 0; y < a.height; y++) {
    for (let x = 0; x < a.width; x++) {
      const i = (y * a.width + x) * 4;
      const level = off(b.data, i);
      if (level === 0 || controls.some((c) => off(c, i) > 0)) continue;
      const cx = Math.floor(x / SPOT_CELL);
      const cy = Math.floor(y / SPOT_CELL);
      const c = cells.get(`${cx},${cy}`);
      if (!c) cells.set(`${cx},${cy}`, { n: 1, box: [x, y, x, y], level, cx, cy });
      else {
        c.n++;
        c.box = [Math.min(c.box[0], x), c.box[1], Math.max(c.box[2], x), y];
        c.level = Math.max(c.level, level);
      }
    }
  }
  const out: Spot[] = [];
  for (const first of cells.values()) {
    if (!cells.delete(`${first.cx},${first.cy}`)) continue;
    const spot: Spot = { n: 0, box: [...first.box], level: 0 };
    const todo = [first];
    for (let c = todo.pop(); c; c = todo.pop()) {
      spot.n += c.n;
      spot.level = Math.max(spot.level, c.level);
      spot.box = [Math.min(spot.box[0], c.box[0]), Math.min(spot.box[1], c.box[1]), Math.max(spot.box[2], c.box[2]), Math.max(spot.box[3], c.box[3])];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const k = `${c.cx + dx},${c.cy + dy}`;
          const next = cells.get(k);
          if (next) {
            cells.delete(k);
            todo.push(next);
          }
        }
      }
    }
    out.push(spot);
  }
  return out.sort((p, q) => q.n - p.n);
}

/** One frame's clumps as a line: the plain ones, then the faint ones apart. */
export function spotLine(spots: readonly Spot[]): string {
  const say = (l: readonly Spot[]): string => l.map((s) => `${s.n} px at x ${s.box[0]}-${s.box[2]} y ${s.box[1]}-${s.box[3]}, up to ${s.level} levels`).join('; ') || 'none';
  return `${say(spots.filter((s) => s.level > FAINT_LEVELS))} | faint (${FAINT_LEVELS} levels or fewer): ${say(spots.filter((s) => s.level <= FAINT_LEVELS))}`;
}

export interface Verdict {
  code: 0 | 1;
  lines: string[];
}

const sum = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0);

/**
 * The verdict over the scenes: strict (0 on every frame) without a control. With controls, B may differ from A only where A differs from itself (per pixel, over all the control
 * recordings: `unexplained` is 0 on every frame); results that carry no per-pixel count fall back to B no worse than A against A, frame by frame.
 */
export function judge(results: readonly SceneResult[]): Verdict {
  const lines: string[] = [];
  let bad = false;
  for (const r of results) {
    const worst = Math.max(0, ...r.ab);
    const frames = r.ab.filter((n) => n > 0).length;
    const floor = r.aa ? Math.max(0, ...r.aa) : 0;
    const over = r.unexplained ? r.unexplained.filter((n) => n > 0).length : r.ab.filter((n, i) => n > (r.aa ? r.aa[i] ?? 0 : 0)).length;
    const unjudged = (r.voided ?? 0) > 0 && r.controls === 0 && worst > 0;
    if (over > 0 || unjudged) bad = true;
    const ctl = r.aa ? `; control A vs A (${r.controls ?? 1} runs): worst frame ${floor} px, ${r.aa.filter((n) => n > 0).length} frames with noise` : '';
    const left = r.unexplained ? `; unexplained by the control ${sum(r.unexplained)} px, worst ${Math.max(0, ...r.unexplained)}` : '';
    lines.push(`scene ${r.scene}: ${r.ab.length} frames, B differs from A on ${frames}, worst ${worst} px, total ${sum(r.ab)} px${ctl}${left}${over > 0 ? ` - ${over} frames over the control` : ''}${r.voided ? `; ${r.voided} controls set aside (a whole picture off)${unjudged ? ', none left to judge by: run again' : ''}` : ''}`);
  }
  lines.push(bad ? 'DIFFERENT' : results.some((r) => r.ab.some((n) => n > 0)) ? 'EQUAL within the control (the picture has its own noise: see the control lines)' : 'EQUAL: 0 wrong pixels');
  return { code: bad ? 1 : 0, lines };
}

export interface Args {
  a: string;
  b: string;
  frames: number;
  scenes: string[];
  control: boolean;
  /** how many recordings of A against A the control takes (DEFAULT_CONTROLS unless --controls N) */
  controls: number;
  out?: string;
  maxLoad?: number;
  /** --freeze (the frozen clock and FREEZE_HOLDS) and --hold (more levers, or only those with --clock) */
  freeze?: Freeze;
  /** --bisect: the control alone, level by level, to name the layer that moves */
  bisect: boolean;
  /** --b-hold: levers taken by build B's page only (one build against itself with a lever on: `--a D --b D --b-hold fullwater`) */
  bHold: string[];
}

const USAGE = 'usage: pnpm pixel:compare --a <dist> --b <dist> [--frames 30] [--scenes a,b,c] [--control | --controls N] [--freeze] [--clock] [--hold wind,air,...] [--b-hold fullwater] [--bisect] [--out DIR] [--max-load N]';

/**
 * The levers the page's `hold=` knows: every name a `hold.has('...')` of the game's source asks for, and every name it asks for through a constant (`this.hold.has(ROWS_LEVER)`,
 * `holdOf(query).has(NO_LIT_PAIRS)` with `const ROWS_LEVER = 'nofootrow'`), and the values of hold-levers.ts's `REMOVES` (asked for as `REMOVES[layer]`).
 * A line that mentions `hold` and asks `.has(CONSTANT)` counts when the constant is a lowercase word in the source.
 */
export function knownHolds(srcDir = resolve(fileURLToPath(import.meta.url), '../../../game/src')): Set<string> {
  const names = new Set<string>();
  const consts = new Map<string, string>();
  const asked = new Set<string>();
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(dir, e.name));
      else if (e.name.endsWith('.ts')) {
        const text = readFileSync(join(dir, e.name), 'utf8');
        for (const m of text.matchAll(/\bholds?\.has\('([a-z0-9]+)'\)/g)) names.add(m[1]!);
        for (const m of text.matchAll(/\bconst ([A-Z][A-Z0-9_]*)(?::[^=\n]+)? = '([a-z0-9]+)'/g)) consts.set(m[1]!, m[2]!);
        for (const line of text.split('\n')) if (/hold/i.test(line)) for (const m of line.matchAll(/\.has\(([A-Z][A-Z0-9_]*)\)/g)) asked.add(m[1]!);
        const removes = /\bconst REMOVES = \{([^}]*)\}/.exec(text);
        if (removes) for (const m of removes[1]!.matchAll(/'([a-z0-9]+)'/g)) names.add(m[1]!);
      }
    }
  };
  walk(srcDir);
  for (const id of asked) if (consts.has(id)) names.add(consts.get(id)!);
  return names;
}

export function parseArgs(argv: readonly string[], known?: ReadonlySet<string>): Args | string {
  const a: Partial<Args> = { frames: DEFAULT_FRAMES, scenes: SCENES.map((s) => s.id), control: false, controls: DEFAULT_CONTROLS, bisect: false, bHold: [] };
  let clock = false;
  const given = new Set<string>();
  let holds: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]!;
    const v = (): string => argv[++i] ?? '';
    given.add(k);
    if (k === '--a') a.a = v();
    else if (k === '--b') a.b = v();
    else if (k === '--frames') a.frames = Number(v());
    else if (k === '--scenes') a.scenes = v().split(',').filter(Boolean);
    else if (k === '--control') a.control = true;
    else if (k === '--controls') {
      a.control = true;
      a.controls = Number(v());
    }
    else if (k === '--out') a.out = v();
    else if (k === '--max-load') a.maxLoad = Number(v());
    else if (k === '--freeze') {
      clock = true;
      holds = [...new Set([...holds, ...FREEZE_HOLDS])];
    } else if (k === '--clock') clock = true;
    else if (k === '--hold') holds = [...new Set([...holds, ...v().split(',').filter(Boolean)])];
    else if (k === '--bisect') a.bisect = true;
    else if (k === '--b-hold') a.bHold = v().split(',').filter(Boolean);
    else return `bad use: unknown ${k}\n${USAGE}`;
  }
  if (given.has('--out') && !a.out) return `bad use: --out needs a folder\n${USAGE}`;
  if (a.bisect) {
    const clash = ['--b', '--b-hold', '--freeze', '--clock', '--hold', '--control', '--controls'].filter((f) => given.has(f));
    if (clash.length) return `bad use: --bisect runs A against A level by level and takes none of ${clash.join(', ')}\n${USAGE}`;
  }
  if (holds.length || a.bHold!.length) {
    const levers = known ?? knownHolds();
    const unknown = [...holds, ...a.bHold!].filter((h) => !levers.has(h));
    if (unknown.length) return `bad use: no such hold= lever: ${unknown.join(', ')}\n${USAGE}`;
  }
  if (a.bHold!.includes('clock')) return `bad use: --b-hold clock would give build B a held day's clock on a different frame clock than A: use --clock or --freeze for both\n${USAGE}`;
  if (!Number.isInteger(a.controls) || a.controls! < 1) return `bad use: --controls is a whole number from 1\n${USAGE}`;
  if (clock || holds.length) a.freeze = { clock, holds };
  if (a.bisect && !a.b) a.b = a.a;
  if (!a.a || !a.b) return `bad use: --a and --b are needed\n${USAGE}`;
  if (!Number.isInteger(a.frames) || a.frames! < 1) return `bad use: --frames is a whole number from 1\n${USAGE}`;
  const unknown = a.scenes!.filter((s) => !ALL_SCENES.some((d) => d.id === s));
  if (unknown.length || !a.scenes!.length) return `bad use: scenes are ${ALL_SCENES.map((s) => s.id).join(', ')}\n${USAGE}`;
  const walks = a.scenes!.filter((s) => ALL_SCENES.some((d) => d.id === s && d.walk));
  if (walks.length && a.frames! < WALK_MIN_FRAMES) return `bad use: the walk ${walks.join(', ')} needs --frames ${WALK_MIN_FRAMES} or more (75 is the measured length)\n${USAGE}`;
  if (a.maxLoad !== undefined && !(a.maxLoad > 0)) return `bad use: --max-load is a number above 0\n${USAGE}`;
  return a as Args;
}

const RENDERER = `(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'no webgl'; })()`;

/** The streams and jobs the painted page still has queued (stepwalk.ts's own list): the capture starts when they are empty. */
export const BUSY = `(() => { const P = window.__painted; return P.alphaQueue.length + P.shadeQueue.length + P.laterQ.length + P.bandJobs.size + (P.hold.has('noshine') ? 0 : P.shine?.waiting ?? 0) + (P.shadeShare?.waiting ?? 0) + [P.alphaJob, P.standingJob, P.standingStale, P.windJob, P.coverJob].filter(Boolean).length; })()`;

/** In the page: how many units' still water is in view, or null in a build that does not count it. */
export const WATER_IN_VIEW = `(window.__painted?.still?.shades?.inView ?? null)`;
/** What is wrong with a walk that must bring water into view, or null: two pictures without any water are equal too (23.12: the first `we` never reached the lake and passed a planted fault). */
export function waterMissed(before: number | null, after: number | null): string | null {
  if (before === null && after === null) return null;
  if (before !== 0) return `the water of ${before} units is in view before the walk, none should be`;
  return after ? null : 'the walk brought no water into view';
}

/** In the page: the night pool's lights of this frame in their order, but for what she holds: each its kind and place. */
export const POOL_LIGHTS = `window.__game.world.pool.lastLights.filter((l) => !l.held).map((l) => l.kind + '@' + l.x + ',' + l.y)`;
/** What came and went over the pictures' lists of lights, and how many that stayed took another place in the list. */
export function lightTurns(lists: readonly (readonly string[])[]): { came: number; went: number; moved: number } {
  const t = { came: 0, went: 0, moved: 0 };
  for (let k = 1; k < lists.length; k++) {
    const was = lists[k - 1]!;
    const now = lists[k]!;
    t.came += now.filter((l) => !was.includes(l)).length;
    t.went += was.filter((l) => !now.includes(l)).length;
    t.moved += now.filter((l, i) => was.includes(l) && was.indexOf(l) !== i).length;
  }
  return t;
}
/** What is wrong with a walk past the lamps, or null: a walk on which the same lights stay in view says nothing of a light that comes or leaves. */
export function lightsMissed(t: { came: number; went: number; moved: number }): string | null {
  if (!t.came) return 'no light came into view on the walk';
  if (!t.went) return 'no light left the view on the walk';
  return t.moved ? null : 'no light that stayed took another place in the list';
}

/** In the page: null when the camera follows her and the view holds her, else what is wrong. */
export const VIEW_AWAY = `(() => {
  const w = window.__game.world, v = w.cameras.main.worldView, p = w.player;
  if (w.stoneHeld) return 'the camera is held on a stone, not on her';
  return p.x > v.x && p.x < v.right && p.y > v.y && p.y < v.bottom ? null : 'she is not in the view (' + [p.x, p.y, v.x, v.y, v.right, v.bottom].map(Math.round) + ')';
})()`;

/**
 * Closes the boxes a first fire's reward opens one after another, and waits until three seconds pass with none open and the camera back on her: one of them glides the camera to the stone by
 * the bridge and holds it there, and a clock frozen in that hold takes every picture of the bridge.
 */
async function boxesOver(page: Page): Promise<void> {
  let calm = 0;
  for (let k = 0; k < 120 && calm < 6; k++) {
    await closeBoxes(page);
    await sleep(500);
    calm = (await page.eval<boolean>(`!document.querySelector('.dialog') && !window.__game.world.stoneHeld`)) ? calm + 1 : 0;
  }
  if (calm < 6) throw new PixelRunError('the boxes after the build did not end in a minute');
}

/** One scene in one cold browser: `frames` pictures at the stepped clock. */
export async function captureScene(dist: string, scene: SceneDef, frames: number, label: string, freeze?: Freeze): Promise<Buffer[]> {
  const local = await serve(resolve(dist));
  let browser: Browser | undefined;
  try {
    browser = await Browser.launch();
    const page: Page = await browser.newPage(DESKTOP_1080);
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEEDED_RANDOM });
    // a scene that builds a fire needs the game's clock to run until the build is done: `clock` is held after it
    const loadHolds = [...new Set([...(freeze?.holds ?? []), ...(scene.holds ?? [])])].filter((h) => !(scene.fireAt && h === 'clock'));
    await wake(page, local.url, 'core/west-bank', SEED_QUERY + (loadHolds.length ? `&hold=${loadHolds.join(',')}` : ''));
    const renderer = await page.eval<string>(RENDERER);
    if (process.env.E2E_GPU === '1' && /swiftshader|llvmpipe|no webgl/i.test(renderer)) throw new PixelRunError(`E2E_GPU=1 asked for a real GPU and the renderer is ${renderer}`);
    process.env.E2E_NO_MAIN = '1';
    await page.eval((await import('../../game/e2e/opening')).IN_PAGE);
    await closeBoxes(page);
    const stand = (t: readonly [number, number]): Promise<unknown> => page.eval(`(() => { const s = window.__game.session; s.pos = [${t[0]}, ${t[1]}]; s.report(s.pos, false, 'walk'); return 1; })()`);
    if (scene.fireAt) {
      await stand(scene.fireAt);
      await page.eval(`(() => { const p = window.__game.session.state.player; p.bag['core/log'] = (p.bag['core/log'] ?? 0) + 4; return 1; })()`);
      const built = await page.eval<boolean>(`(() => { const r = window.__game.session.act({ t: 'build', camp: 'core/campfire', at: window.__game.session.pos }); return !!r && r.ok !== false; })()`);
      if (!built) throw new PixelRunError(`scene ${scene.id}: the fire was not built`);
      await page.waitFor('!window.__game.session.busy', 'the build to finish', 30_000);
      await boxesOver(page);
    }
    // the day's clock is held before the hour is set, so the held tick is the hour's own: a fire scene loaded without the hold (it needs the clock to build) takes it here.
    // Held after the waits below, its tick was the hour plus what the waits took on this laptop, up to a game minute or two (833 ms each) of other light over the whole frame.
    const holdClock = clockHoldScript(freeze);
    if (holdClock) await page.eval(holdClock);
    await stand(scene.tile);
    await page.eval(stillSceneWrite({ minute: scene.minute }));
    if (scene.torch) await page.eval(torchFixture(true));
    await page.waitFor(`Math.abs(window.__painted.litMinute - ${scene.minute}) <= 6`, `the light at minute ${scene.minute}`, 60_000);
    await closeBoxes(page);
    // the UI is DOM over the canvas: a clock, a bar, a box would differ for reasons that are not the picture
    await page.eval(`(() => { const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; return 1; })()`);
    if (freeze?.clock) {
      // her idle clip, her blink, the birds, the eyes and the whispers are rolled on the page's own random after seconds of the real wait below: none of them plays in a frozen run, so it is set before the wait; the phases of every light, fire and glow were rolled on the page's random as they were made (how many draws came before them depends on the real time), so they are set to fixed ones
      await page.eval(`(() => { const w = window.__game.world; for (const k of ['nextIdleClip', 'nextBlink', 'nextBird', 'nextEyes', 'nextWhisper']) w[k] = 1e15; let n = 0; for (const l of w.light ? w.light.lights : []) l.phase = 0.37 * ++n; for (const f of w.fires.values()) f.phase = 0.9 + 0.5 * ++n; for (const g of w.glows) g.phase = 0.21 * ++n; return 1; })()`);
    }
    // the queues drain in real time (workers and uploads), then the clock is ours
    for (let k = 0; k < 60; k++) {
      await sleep(500);
      if ((await page.eval<number>(BUSY)) === 0 && k > 6) break;
    }
    if (freeze?.clock && process.env.PC_TICK) await page.eval(`(window.__tick = ${Number(process.env.PC_TICK)}, 1)`);
    await page.eval(freeze?.clock ? FROZEN_CLOCK : STEPPED_CLOCK);
    const dt = 1000 / FPS;
    // a frozen run grows the ahead-ring of the grass in virtual time too, so it warms up longer
    for (let i = 0; i < (freeze?.clock ? FROZEN_WARMUP_STEPS : WARMUP_STEPS); i++) {
      if (freeze?.clock && i === PIN_STEP) {
        await page.eval(WILD_PIN);
        await page.eval(TWEEN_PIN);
      }
      await page.eval(`window.__step(${dt})`);
    }
    if (scene.minuteThen !== undefined) {
      await page.eval(stillSceneWrite({ minute: scene.minuteThen }));
      for (let i = 0; i < MINUTE_STEPS; i++) await page.eval(`window.__step(${dt})`);
      const lit = await page.eval<number>('window.__painted.litMinute');
      if (Math.abs(lit - scene.minuteThen) > 6) throw new PixelRunError(`scene ${scene.id}: the light stands at minute ${lit}, not at ${scene.minuteThen}, after ${MINUTE_STEPS} steps`);
    }
    // her standing loop counts from the real moment she stopped: it starts again from the (virtual) now, the same on every run. The first picture waits REST_SETTLE_STEPS after that:
    // the two sides come to the start from different frames of her loop, and what follows her frame a step behind would carry the frame before it into that picture
    if (freeze?.clock) {
      await page.eval(`(() => { const w = window.__game.world; if (w.restLoop) w.restLoop.from = w.time.now; return 1; })()`);
      for (let i = 0; i < REST_SETTLE_STEPS; i++) await page.eval(`window.__step(${dt})`);
    }
    const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
    const out: Buffer[] = [];
    const body = (): Promise<[number, number]> => page.eval<[number, number]>(`[window.__game.world.body.x / ${ART_PX}, window.__game.world.body.y / ${ART_PX}]`);
    // two pictures of the wrong place are equal too: the view must hold her before the first one and after the last (a late box can still take the camera)
    const holdsHer = async (when: string): Promise<void> => {
      const away = await page.eval<string | null>(VIEW_AWAY);
      if (away) throw new PixelRunError(`scene ${scene.id}, ${when}: ${away}`);
    };
    await holdsHer('before the first picture');
    const from = scene.walk ? await body() : undefined;
    const water = scene.waterComes ? await page.eval<number | null>(WATER_IN_VIEW) : null;
    const lights: string[][] = scene.lightsTurn ? [await page.eval<string[]>(POOL_LIGHTS)] : [];
    if (scene.walk) await page.key(scene.walk.key, 'keyDown');
    let turn: [number, number] | undefined;
    for (let i = 0; i < frames; i++) {
      if (scene.walk?.back?.after === i) {
        turn = await body();
        await page.key(scene.walk.key, 'keyUp');
        await page.key(scene.walk.back.key, 'keyDown');
      }
      for (let k = 0; k < (scene.walk?.every ?? 1); k++) await page.eval(`window.__step(${dt})`);
      const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
      out.push(Buffer.from(r.data, 'base64'));
      if (scene.lightsTurn) lights.push(await page.eval<string[]>(POOL_LIGHTS));
    }
    await holdsHer('after the last picture');
    if (scene.lightsTurn) {
      const t = lightTurns(lights);
      console.log(`[${label}] scene ${scene.id}: ${lights[0]!.length} lights before the walk, ${t.came} came, ${t.went} left, ${t.moved} that stayed took another place in the list`);
      const missed = lightsMissed(t);
      if (missed) throw new PixelRunError(`scene ${scene.id}: ${missed}`);
    }
    if (scene.waterComes) {
      const now = await page.eval<number | null>(WATER_IN_VIEW);
      console.log(`[${label}] scene ${scene.id}: units with water in view ${water ?? 'not counted'} before the walk, ${now ?? 'not counted'} after it`);
      const missed = waterMissed(water, now);
      if (missed) throw new PixelRunError(`scene ${scene.id}: ${missed}`);
    }
    if (from) {
      const to = turn ?? (await body()); // a walk that turns back is measured to its turn
      const gone = Math.hypot(to[0] - from[0], to[1] - from[1]);
      console.log(`[${label}] scene ${scene.id}: she walked ${gone.toFixed(2)} tiles, ${from.map((v) => v.toFixed(2)).join(',')} to ${to.map((v) => v.toFixed(2)).join(',')}`);
      if (gone < WALK_MIN_TILES) throw new PixelRunError(`scene ${scene.id}: she walked ${gone.toFixed(2)} tiles in ${frames} pictures, at least ${WALK_MIN_TILES} are needed (more --frames, or something stands in the way)`);
    }
    console.log(`[${label}] scene ${scene.id} (${scene.what}): ${out.length} frames, renderer ${renderer}`);
    return out;
  } finally {
    if (browser) await browser.close();
    await new Promise<void>((ok) => local.server.close(() => ok()));
  }
}

/** Where two pictures differ: the count of differing pixels in a 4 x 4 grid of the frame, row by row (what moved: the sky's corner, the ground under her, the whole picture?). */
export function gridOf(a: { width: number; height: number; data: Uint8Array }, b: { data: Uint8Array }, cells = 4): number[] {
  const out = new Array<number>(cells * cells).fill(0);
  for (let y = 0; y < a.height; y++) {
    const row = Math.min(cells - 1, Math.floor((y * cells) / a.height));
    for (let x = 0; x < a.width; x++) {
      const i = (y * a.width + x) * 4;
      if (a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1] || a.data[i + 2] !== b.data[i + 2] || a.data[i + 3] !== b.data[i + 3]) out[row * cells + Math.min(cells - 1, Math.floor((x * cells) / a.width))]!++;
    }
  }
  return out;
}

/** The levels of `--bisect`: what is held after each, so the first level at 0 names the layer that moved (the level before it). */
export const BISECT_LEVELS: readonly { name: string; freeze?: Freeze }[] = [
  { name: 'nothing held (the stepped clock only)' },
  { name: '+ the frozen clock and a seed per step', freeze: { clock: true, holds: [] } },
  ...FREEZE_HOLDS.map((h, i) => ({ name: `+ hold=${h}`, freeze: { clock: true, holds: FREEZE_HOLDS.slice(0, i + 1) } })),
];

/** Frame by frame, the differing pixels of two recordings of one scene. */
export function compareRuns(a: readonly Buffer[], b: readonly Buffer[], onFrame?: (i: number, n: number) => void): number[] {
  if (a.length !== b.length) throw new PixelRunError(`the recordings differ in length (${a.length} and ${b.length} frames)`);
  return a.map((png, i) => {
    const n = diffPixels(rgba(png).data, rgba(b[i]!).data);
    onFrame?.(i, n);
    return n;
  });
}

export async function main(argv: readonly string[]): Promise<number> {
  const args = parseArgs(argv);
  if (typeof args === 'string') {
    console.error(args);
    return 2;
  }
  if (!reportBuilds(args.a, args.bisect ? undefined : args.b)) return 2;
  const cores = cpus().length;
  const out = args.out ? resolve(args.out) : undefined;
  if (out) mkdirSync(out, { recursive: true });
  const results: SceneResult[] = [];
  const load = (): string => loadavg().map((v) => v.toFixed(2)).join(' ');
  // the stepped clock makes the picture independent of the load; the limit is for the laptop's other jobs, and a run of many cold browsers is checked before each of them
  const capture = (dist: string, scene: SceneDef, label: string, freeze?: Freeze): Promise<Buffer[]> => {
    if (args.maxLoad !== undefined && loadavg()[0]! > args.maxLoad) throw new PixelRunError(`the 1-minute load ${loadavg()[0]!.toFixed(2)} is over --max-load ${args.maxLoad} (before ${label})`);
    return captureScene(dist, scene, args.frames, label, freeze);
  };
  let lastBisect = 0;
  for (const id of args.scenes) {
    const scene = ALL_SCENES.find((s) => s.id === id)!;
    console.log(`[scene ${id}] load ${load()} on ${cores} cores`);
    if (args.bisect) {
      // the control alone, level by level: the first level that reads 0 shows what the level before it left moving
      for (const level of BISECT_LEVELS) {
        const x = await capture(args.a, scene, `bisect ${level.name}`, level.freeze);
        const y = await capture(args.a, scene, `bisect ${level.name} again`, level.freeze);
        const d = compareRuns(x, y);
        lastBisect = sum(d);
        const grid = gridOf(rgba(x[0]!), rgba(y[0]!));
        console.log(`[bisect ${id}] ${level.name}: A vs A worst ${Math.max(0, ...d)} px, total ${sum(d)}; first frame by 4 x 4 region ${grid.join(' ')}`);
        if (out && sum(d) > 0) {
          const f = d.findIndex((n) => n > 0);
          writeFileSync(join(out, `${id}-bisect-${BISECT_LEVELS.indexOf(level)}-${String(f).padStart(3, '0')}-A.png`), x[f]!);
          writeFileSync(join(out, `${id}-bisect-${BISECT_LEVELS.indexOf(level)}-${String(f).padStart(3, '0')}-B.png`), y[f]!);
        }
      }
      continue;
    }
    const a = await capture(args.a, scene, 'A', args.freeze);
    const freezeB: Freeze | undefined = args.bHold.length ? { clock: args.freeze?.clock ?? false, holds: [...new Set([...(args.freeze?.holds ?? []), ...args.bHold])] } : args.freeze;
    const b = await capture(args.b, scene, 'B', freezeB);
    const ctl: Buffer[][] = [];
    if (args.control) for (let k = 0; k < args.controls; k++) ctl.push(await capture(args.a, scene, `A again ${k + 1}`, args.freeze));
    const ab = compareRuns(a, b);
    const perControl = ctl.map((c) => compareRuns(a, c));
    const usable = usableControls(perControl, a.length ? rgba(a[0]!).width * rgba(a[0]!).height : 0);
    const judges = ctl.filter((_, k) => usable[k]);
    perControl.forEach((d, k) => {
      console.log(`[scene ${id}] control ${k + 1}, differing pixels per frame: ${d.join(' ')}${usable[k] ? '' : ' - SET ASIDE, a whole picture off'}`);
      if (!usable[k] && out) writeFileSync(join(out, `${id}-control-${k + 1}-set-aside.png`), ctl[k]![d.indexOf(Math.max(...d))]!);
    });
    const result: SceneResult = {
      scene: id,
      ab,
      ...(ctl.length
        ? {
            aa: ab.map((_, f) => Math.max(0, ...perControl.filter((_d, k) => usable[k]).map((d) => d[f]!))),
            controls: judges.length,
            voided: ctl.length - judges.length,
            unexplained: ab.map((n, f) => (n === 0 ? 0 : unexplainedPixels(rgba(a[f]!).data, rgba(b[f]!).data, judges.map((c) => rgba(c[f]!).data)))),
          }
        : {}),
    };
    result.spots = ab.map((n, f) => (n === 0 ? [] : spotsOf(rgba(a[f]!), rgba(b[f]!), judges.map((c) => rgba(c[f]!).data))));
    results.push(result);
    if (out) {
      // the frame with the most pixels the controls do not explain, for the eye
      const left = result.unexplained ?? result.ab;
      const worst = left.indexOf(Math.max(...left));
      if (left[worst]! > 0) {
        writeFileSync(join(out, `${id}-worst-${String(worst).padStart(3, '0')}-A.png`), a[worst]!);
        writeFileSync(join(out, `${id}-worst-${String(worst).padStart(3, '0')}-B.png`), b[worst]!);
      }
      // the first frame where B differs is kept, with its two sides, for the eye
      const first = result.ab.findIndex((n) => n > 0);
      if (first >= 0) {
        writeFileSync(join(out, `${id}-${String(first).padStart(3, '0')}-A.png`), a[first]!);
        writeFileSync(join(out, `${id}-${String(first).padStart(3, '0')}-B.png`), b[first]!);
        const last = result.ab.findLastIndex((n) => n > 0);
        if (last > first) {
          writeFileSync(join(out, `${id}-${String(last).padStart(3, '0')}-A.png`), a[last]!);
          writeFileSync(join(out, `${id}-${String(last).padStart(3, '0')}-B.png`), b[last]!);
        }
      }
    }
    console.log(`[scene ${id}] differing pixels per frame, B against A: ${result.ab.join(' ')}`);
    result.spots.forEach((l, f) => {
      if (l.length) console.log(`[scene ${id}] frame ${f}, ${ctl.length ? 'not explained by the controls' : 'differing'}: ${spotLine(l)}`);
    });
    const f0 = result.ab.findIndex((n) => n > 0);
    if (f0 >= 0) console.log(`[scene ${id}] frame ${f0} by 4 x 4 region (row by row): ${gridOf(rgba(a[f0]!), rgba(b[f0]!)).join(' ')}`);
  }
  // the bisect finds what still moves at its last level (everything held): a find is exit 1, so a script can tell
  if (args.bisect) return lastBisect > 0 ? 1 : 0;
  const v = judge(results);
  for (const l of v.lines) console.log(l);
  if (out) writeFileSync(join(out, 'pixel-compare.json'), JSON.stringify({ args, results, verdict: v }, null, 2));
  return v.code;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err: unknown) => {
      console.error(`FAIL (exit 3): ${err instanceof Error ? err.message : String(err)}`);
      process.exit(3);
    },
  );
}
