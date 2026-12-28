/**
 * The valley's patches of deep grass, which hide a figure's feet (the owner's yes, 23.12: `decisions/2026-12-23-deep-grass-patches.md`; `?deepgrass=0` takes them out, `all` fills the whole meadow, a
 * measure's), and one trial, off unless the address asks: a wave of wind one can see roll over the meadow (`?grasswave=1`, `=rest` for gusts with a rest between them, `=band` for broad gusts, or `=field` for smooth shear).
 * `&grasstone=0.06` lets the blades lighten in the stepped trials; `&grassat=20` stops the wave at that second, `&grasslean=0.6` scales the wind's lean, and `&grasspace=0.6` slows the threads' wind. Pure: no Phaser, no browser.
 */
import { GUST_WAVES } from './look';
import { DEFAULT_WIND, TILE_PX, type Wind } from './wind';
import { hash, vnoise } from './painted-blades-core';

/** A patch of deep grass: its middle and its reach, art px from the picture's corner (a tile is 64, the picture starts one tile in). */
export interface DeepPlace {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

export type Deep = 'off' | 'places' | 'all';

export interface GrassTrial {
  deep: Deep;
  wave?: { rest: number; tone: number; at?: number; band?: GrassBand; field?: true };
  /** the share of the wind's lean the threads keep, 0 to 1; absent, the whole of it */
  lean?: number;
  /** how fast the threads' wind runs, 0.1 to 1 of the clock; absent, the clock itself */
  pace?: number;
}

/** On the way of the first quests, in open meadow no tree's crown covers, clear of the road, the camp's slot and every item: from the axe down the west bank, from the camp to the road, and from the camp to the logs and herbs in the south-east. */
export const DEEP_PLACES: readonly DeepPlace[] = [
  { x: 214, y: 531, rx: 61, ry: 32 },
  { x: 930, y: 928, rx: 67, ry: 32 },
  { x: 1316, y: 934, rx: 70, ry: 48 },
];

/** the heights a deep blade stands, px: a few, for every height is a row of shapes on the sheet */
export const DEEP_H: readonly number[] = [13, 15, 17, 19];
/** the share of a deep blade's height that hides a body: the feet and no more (the owner's pick: 6 to 8 of the 50 px, both knees in view); the blades before it stand over the shin */
export const DEEP_HIDE = 0.45;
/** the narrowest piece of a body the deep grass's cut leaves hanging, art px */
export const DEEP_STRIP = 3;

/**
 * Takes the hanging strips off a body cut by the deep grass. Where the grass's edge falls between two blades just at a leg's own side, a strip of shin one or two px wide hung below the rest of the
 * cut. From the lowest row up: a piece of the body still in view that is under `least` px wide, where the body itself is wider, is cut from that row down, and so is the dark edge `side` px beside it.
 * `rows` holds the first hidden row of each column of the frame and is changed in place; `body` is the frame's drawn px. A part of the body that is narrow by itself stays.
 */
export function cutStrips(rows: Int32Array, body: Uint8Array, w: number, h: number, least: number, side: number): void {
  let from = h;
  for (let c = 0; c < w; c++) from = Math.min(from, rows[c]!);
  for (let y = h - 1; y >= from; y--) {
    const at = y * w;
    for (let c = 0; c < w; ) {
      if (!body[at + c]) {
        c++;
        continue;
      }
      let end = c;
      while (end < w && body[at + end]) end++;
      if (end - c >= least) {
        for (let k = c; k < end; ) {
          if (rows[k]! <= y) {
            k++;
            continue;
          }
          let to = k;
          while (to < end && rows[to]! > y) to++;
          if (to - k < least) for (let q = Math.max(0, k - side); q < Math.min(w, to + side); q++) rows[q] = Math.min(rows[q]!, y);
          k = to;
        }
      }
      c = end;
    }
  }
}

/** the widest piece of a foot, art px, that is not left lying by itself before a leg the grass has cut */
export const DEEP_CRUMB = 6;

/**
 * Takes off a crumb of the body that the cut has parted from the rest: at a patch's rim a toe's end lay alone in the open, 3 to 5 px before the leg it belongs to. Only the rows under the cut's highest
 * one are read: a piece still in view there that nothing joins to the body above, and that is `most` px wide or less, is hidden whole. `rows` is changed in place, as `cutStrips` does.
 */
export function cutCrumbs(rows: Int32Array, body: Uint8Array, w: number, h: number, most: number): void {
  let from = h;
  for (let c = 0; c < w; c++) from = Math.min(from, rows[c]!);
  if (from <= 0 || from >= h) return;
  const seen = new Uint8Array(w * (h - from));
  const open = (c: number, y: number): boolean => c >= 0 && c < w && y >= from && y < rows[c]! && y < h && !!body[y * w + c] && !seen[(y - from) * w + c];
  const crumbs: [number, number][] = [];
  for (let y0 = from; y0 < h; y0++) {
    for (let c0 = 0; c0 < w; c0++) {
      if (!open(c0, y0)) continue;
      const piece: [number, number][] = [[c0, y0]];
      seen[(y0 - from) * w + c0] = 1;
      let joined = false;
      let left = c0;
      let right = c0;
      for (let k = 0; k < piece.length; k++) {
        const [c, y] = piece[k]!;
        left = Math.min(left, c);
        right = Math.max(right, c);
        if (y === from && (body[(y - 1) * w + c] || (c > 0 && body[(y - 1) * w + c - 1]) || (c + 1 < w && body[(y - 1) * w + c + 1]))) joined = true;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (open(c + dx, y + dy)) {
          seen[(y + dy - from) * w + c + dx] = 1;
          piece.push([c + dx, y + dy]);
        }
      }
      if (!joined && right - left < most) crumbs.push(...piece);
    }
  }
  for (const [c, y] of crumbs) rows[c] = Math.min(rows[c]!, y);
}

/**
 * The blades' tips on the deep grass's cut, art px over its line (never under it, or a sliver of toe hangs out again), by the world's column alone, so they stand still while a body passes. `cutStrips` takes every tooth narrower than
 * `DEEP_STRIP` off the line, so a foot no blade stands before ended in one ruled edge.
 */
export const deepTip = (x: number): number => Math.floor(hash(x, 0, 138) * 3);

/** Lays the tips on a frame's cut, in place: `left`, `sx` and `sy` as `maskRows` takes them, and `flip` too, so a mirrored figure asks the column of the world its px stands on. */
export function tipRows(rows: Int32Array, left: number, sx: number, sy: number, h: number, flip: boolean): void {
  const w = rows.length;
  for (let c = 0; c < w; c++) if (rows[c]! < h) rows[c] = Math.max(0, Math.min(h, rows[c]! - Math.round(deepTip(Math.floor(left + ((flip ? w - 1 - c : c) + 0.5) * sx)) / sy)));
}

/**
 * Hides the figure's edge where the body it goes round is hidden. The edge is the body's own copies, `rim` px out on every side, under this same cut: over a toe the cut had just taken, the copy's
 * px still stood above the cut, a dark dash alone in the open. A column is seen no further down than `rim` px under the lowest body px in view beside it, so nothing the body shows loses its edge.
 */
export function cutRims(rows: Int32Array, body: Uint8Array, w: number, h: number, rim: number): void {
  if (!rows.some((r) => r < h)) return;
  const low = new Int32Array(w).fill(-1);
  for (let c = 0; c < w; c++) for (let y = Math.min(rows[c]!, h) - 1; y >= 0; y--) if (body[y * w + c]) {
    low[c] = y;
    break;
  }
  for (let c = 0; c < w; c++) {
    let end = -1;
    for (let k = Math.max(0, c - rim); k <= Math.min(w - 1, c + rim); k++) end = Math.max(end, low[k]!);
    // a column with no body in view beside it shows nothing of the edge either
    rows[c] = Math.min(rows[c]!, end < 0 ? 0 : end + rim + 1);
  }
}

/**
 * A figure's cut in deep grass, in place: no strip of it left hanging, then the blades' tips, then the crumbs, for a tip can part a toe that hung on by a px or two, and last the edge round what is
 * hidden now. `rows` holds the first hidden row of each column of the frame, `body` its drawn px; the rest as `tipRows` takes it.
 */
export function cutFoot(rows: Int32Array, body: Uint8Array, h: number, left: number, sx: number, sy: number, flip: boolean): void {
  const w = rows.length;
  cutStrips(rows, body, w, h, Math.ceil(DEEP_STRIP / sx), Math.ceil(1 / sx));
  tipRows(rows, left, sx, sy, h, flip);
  cutCrumbs(rows, body, w, h, Math.ceil(DEEP_CRUMB / sx));
  cutRims(rows, body, w, h, Math.ceil(1 / sx));
}

/** the rows of a deep blade, from its foot, that ask for clean ground. A short blade that would cross a pebble or a petal is left out; so tall a blade stands before them, or every daisy opens a hole a foot shows through (20 to 24% of the columns under a figure in two of the patches, 2 to 4% so) */
export const DEEP_ROOT = 1;

/** the share of its cells a deep patch fills at the least (the meadow's own is 0.3 to 0.9, 0.6 in the middle): where few stand, a figure's cut legs end over bare ground and it floats */
export const DEEP_FULL = 0.8;

let deep: Deep = 'off';

/** Set once, before the first blade is made, on the main thread and in the worker alike. */
export function setDeep(to: Deep): void {
  deep = to;
}

export const deepNow = (): Deep => deep;

/** Whether deep grass grows at a place: inside a patch, whose rim wanders by about a sixth of its reach. */
export function deepAt(x: number, y: number): boolean {
  if (deep === 'off') return false;
  if (deep === 'all') return true;
  for (const p of DEEP_PLACES) {
    const d = Math.hypot((x - p.x) / p.rx, (y - p.y) / p.ry);
    if (d < 0.8 || (d < 1.2 && d < 1 + (vnoise(x / 17, y / 12, 61) - 0.5) * 0.34)) return true;
  }
  return false;
}

/** The nearest height a deep blade may have. */
export const deepHeight = (h: number): number => DEEP_H.reduce((a, b) => (Math.abs(b - h) < Math.abs(a - h) ? b : a));

/** The wave: its length (4.1 times the figure's 50 px) and its time from crest to crest, which make its speed, and the way it goes, 24 degrees under the screen's right. */
export const WAVE = { length: 205, period: 2.05, x: 0.914, y: 0.407, amp: 0.8, phase: 0 } as const;
/**
 * A blade takes the front up to `lag` s later than its place says (0.35 today) and keeps `sway` of its own movement (0.2 today). Of two neighbours 27 in 100 then stand at different lean steps at a
 * moment, against 35 today and 21 at 0.09 and 0.09: the front reads as one, and the meadow is not one sheet.
 */
export const WAVE_OWN = { lag: 0.15, sway: 0.12 } as const;
/** from one gust to the next where they rest, s */
export const WAVE_REST = 8;
/** Horizontal art px per row above the root at the strongest point of the field wave. */
const FIELD_LEAN = 0.08;

/**
 * The three waves the shader sums, as rows of size, period and phase: one alone, or the same one with a neighbour on each side. The three go over the ground at one speed, so together they are a
 * train of gusts that swells and dies away every `rest` seconds and keeps its form as it travels.
 */
export function waveRows(rest: number): readonly (readonly [number, number, number])[] {
  if (!(rest > 0)) return [[WAVE.amp, WAVE.period, WAVE.phase], [0, WAVE.period, 0], [0, WAVE.period, 0]];
  const turns = 1 / WAVE.period;
  return [
    [WAVE.amp / 2, WAVE.period, WAVE.phase],
    [WAVE.amp / 4, 1 / (turns - 1 / rest), WAVE.phase],
    [WAVE.amp / 4, 1 / (turns + 1 / rest), WAVE.phase],
  ];
}

interface GrassBand {
  length: number;
  speed: number;
  x: number;
  y: number;
  /** How far the front curves, in radians, and how fast that curve changes across the field. */
  warp: number;
  ripple: number;
}

const BAND: GrassBand = { length: 980, speed: 85, x: 0.026, y: 0.9997, warp: 0.08, ripple: 0.006 };
/** The quiet meadow rounds to step 0. Even the weakest crest reaches step 2 in the valley’s default wind. */
const BAND_LEAN = { rest: 0.08, lag: 0.035, sway: 0.025, strength: 0.86, variation: 0.11, repeat: 3, phase: 0.5 };
const LEAN = { rest: 0.3, gust: 0.62, lag: 0.35, sway: 0.2, steps: 2, round: 0.5 };
const OWN = { x: 12.9898, y: 78.233, hash: 43758.5453, rate: 2.1, turn: 6.283 };

export function bladeOwn(x: number, y: number): number {
  const n = Math.sin(Math.floor(x) * OWN.x + Math.floor(y) * OWN.y) * OWN.hash;
  return n - Math.floor(n);
}

/** The rows and the blade's individual lag and sway, picked once per choice. In a band or field, row 1 varies the strength of row 0. */
export function grassWindOf(trial: Pick<GrassTrial, 'wave' | 'pace'>) {
  const { wave } = trial;
  const band = wave?.band;
  const period = band ? band.length / band.speed : WAVE.period;
  const rows: ReturnType<typeof waveRows> = band
    ? [[BAND_LEAN.strength, period, 0], [BAND_LEAN.variation, period * BAND_LEAN.repeat, BAND_LEAN.phase], [0, period, 0]]
    : wave?.field ? [[FIELD_LEAN, WAVE.period, WAVE.phase], [0.5, WAVE_REST, 0], [0, WAVE.period, 0]]
      : wave ? waveRows(wave.rest) : GUST_WAVES;
  return {
    rows, wave, pace: trial.pace ?? 1,
    speed: band?.speed ?? WAVE.length / WAVE.period,
    way: band ?? WAVE,
    lag: band ? BAND_LEAN.lag : wave?.field ? 0 : wave ? WAVE_OWN.lag : LEAN.lag,
    sway: band ? BAND_LEAN.sway : wave?.field ? 0 : wave ? WAVE_OWN.sway : LEAN.sway,
  };
}

/** Fill the wind uniforms already sent for every grass draw. Time is in seconds. */
export function writeGrassWind(grass: ReturnType<typeof grassWindOf>, wind: Wind, now: number, waves: Float32Array, own: Float32Array, windNow: Float32Array): void {
  const on = wind.k !== 0 && wind.speed > 0;
  const t = (grass.wave?.at ?? now) * grass.pace;
  const speed = grass.wave ? grass.speed : wind.speed * TILE_PX;
  const way = grass.wave ? grass.way : wind;
  grass.rows.forEach(([amp, period, phase], i) => {
    const per = (2 * Math.PI) / period;
    const px = on ? per / speed : 0;
    waves.set([amp, ((t / period) % 1) * 2 * Math.PI + phase, px * way.x, px * way.y], i * 4);
    own[i] = per * grass.lag;
  });
  windNow.set([on ? wind.k : 0, t % 3600]);
}

/** Wind at a blade's root, from the draw's uniforms. The field returns art px per row above the root, the other modes a frame step. */
export function grassLeanAt(time: number, trial: GrassTrial, wind = DEFAULT_WIND): (x: number, y: number, own: number) => number {
  const grass = grassWindOf(trial);
  const waves = new Float32Array(12);
  const lag = new Float32Array(3);
  const windNow = new Float32Array(2);
  writeGrassWind(grass, wind, time, waves, lag, windNow);
  const angle = (row: number, x: number, y: number, own: number): number => {
    const k = row * 4;
    return waves[k + 1]! - (x * waves[k + 2]! + y * waves[k + 3]!) - own * lag[row]!;
  };
  const band = trial.wave?.band;
  const sway = trial.wave ? Math.fround(grass.sway) : grass.sway;
  const share = Math.fround(trial.lean ?? 1);
  return (x, y, own) => {
    const first = angle(0, x, y, own);
    const second = angle(1, x, y, own);
    if (trial.wave?.field) {
      return waves[0]! * Math.sin(first) * (1 + Math.cos(second)) * waves[4]! * windNow[0]! * share;
    }
    const signal = band
      ? (BAND_LEAN.rest + Math.max(0, Math.cos(first + band.warp * Math.sin(x * band.ripple))) * (waves[0]! + waves[4]! * Math.cos(second))) * windNow[0]!
      : (LEAN.rest + LEAN.gust * (waves[0]! * Math.sin(first) + waves[4]! * Math.sin(second) + waves[8]! * Math.sin(angle(2, x, y, own)))) * windNow[0]!;
    const step = LEAN.steps * share * (signal + sway * Math.sin((OWN.rate + own) * windNow[1]! + own * OWN.turn));
    return Math.floor(Math.max(-LEAN.steps, Math.min(LEAN.steps, step)) + LEAN.round);
  };
}

const glsl = (n: number): string => Number.isInteger(n) ? n.toFixed(1) : String(n);
const angleOf = (row: number, field = false): string =>
  `uWave[${row}].y - dot(art, uWave[${row}].zw)${field ? '' : ` - own * uOwn.${'xyz'[row]}`}`;
const ownSway = `sin((${OWN.rate} + own) * uWind.y + own * ${OWN.turn})`;

function rowSignal(wave: GrassTrial['wave']): string {
  return `  float g = 0.0;
  g += uWave[0].x * sin(${angleOf(0)});
  g += uWave[1].x * sin(${angleOf(1)});
  g += uWave[2].x * sin(${angleOf(2)});
  float signal = (${LEAN.rest} + ${LEAN.gust} * g) * uWind.x + ${wave ? 'uOwnWave.x' : LEAN.sway} * ${ownSway};`;
}

function bandSignal(band: GrassBand): string {
  return `  float crest = max(0.0, cos(${angleOf(0)} + ${glsl(band.warp)} * sin(art.x * ${glsl(band.ripple)})));
  float strength = uWave[0].x + uWave[1].x * cos(${angleOf(1)});
  float g = crest * strength;
  float signal = (${BAND_LEAN.rest} + g) * uWind.x + uOwnWave.x * ${ownSway};`;
}

export function threadLeanShader(maxBends: number, wave?: GrassTrial['wave']): string {
  const field = wave?.field;
  const lean = `${field ? 'float frame = inFrame.x;\nfloat shear;\nfloat bodyPush;' : 'float frame = animate(inFrame);'}
{
  vec2 root = vec2(positionX, positionY);
  vec2 art = (root - uLand.xy) * uLand.z;${field ? `
  float signal = uWave[0].x * sin(${angleOf(0, true)}) * (1.0 + cos(${angleOf(1, true)})) * uWave[1].x * uWind.x;` : `
  float own = fract(sin(dot(floor(art), vec2(${OWN.x}, ${OWN.y}))) * ${OWN.hash});
${wave?.band ? bandSignal(wave.band) : rowSignal(wave)}`}
  float push = 0.0;
  for (int i = 0; i < ${maxBends}; i++) {
    vec4 b = uBend[i];
    if (b.z <= 0.0) continue;
    vec2 d = root - b.xy;
    float q = 1.0 - length(d / uReach);
    if (q <= 0.0) continue;
    float to = (d.x >= 0.0 ? 2.0 : -2.0) * min(1.0, q * 1.5) * b.z;
    if (abs(to) > abs(push)) push = to;
  }
  ${field ? 'shear = signal;\n  bodyPush = push;' : `frame += floor(clamp(${glsl(LEAN.steps)} * signal + push, -${glsl(LEAN.steps)}, ${glsl(LEAN.steps)}) + ${LEAN.round});`}
}`;

  if (!wave || field) return lean;
  return lean
    .replace('float frame = animate(inFrame);', 'float frame = animate(inFrame);\nfloat front = 0.0;')
    .replace('  float push = 0.0;', '  front = g * uWind.x;\n  float push = 0.0;');
}

/** What the address asks. */
export function grassTrialOf(search: string): GrassTrial {
  const q = new URLSearchParams(search);
  const d = q.get('deepgrass');
  const w = q.get('grasswave');
  const tone = Number(q.get('grasstone') ?? 0);
  const at = Number(q.get('grassat') ?? NaN);
  const lean = Number(q.get('grasslean') || NaN);
  const pace = Number(q.get('grasspace') || NaN);
  return {
    deep: d === '0' ? 'off' : d === 'all' ? 'all' : 'places',
    ...(Number.isFinite(lean) ? { lean: Math.max(0, Math.min(1, lean)) } : {}),
    ...(Number.isFinite(pace) ? { pace: Math.max(0.1, Math.min(1, pace)) } : {}),
    ...(w === '1' || w === 'rest' || w === 'band' || w === 'field' ? {
      wave: {
        rest: w === 'rest' ? WAVE_REST : 0,
        ...(w === 'band' ? { band: BAND } : {}),
        ...(w === 'field' ? { field: true as const } : {}),
        tone: w !== 'field' && Number.isFinite(tone) ? Math.max(0, Math.min(0.3, tone)) : 0,
        ...(Number.isFinite(at) ? { at } : {}),
      },
    } : {}),
  };
}
