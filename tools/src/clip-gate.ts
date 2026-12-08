/**
 * `pnpm clip:gate <clip.mp4> [--meta <render-meta.json>] [--body <creature or figure-gait>] [--compare <what>]`
 *
 * Refuses a motion clip that breaks what can be measured, before a person is asked to judge it: the camera, the art
 * pixel scale and the pace against the game's own code, the planted foot against the ground speed and for sliding any way, the facing against
 * the heading, a comparison with today's game, and the clip's size and length. Writes `<clip>.gate.json` (the full file
 * name with its extension, then `.gate.json`) and `<clip>.sheet.png`, twelve frames at one to one.
 * Exit 0 pass, 1 fail, 2 usage.
 *
 * The render meta (a field a check needs and does not find fails it):
 *   body                         a creature's id or name on the map (`core/bank-wolf`, `bank-wolf`, `wolf`), a figure's
 *                                gait (`figure-walk`, `figure-run`, `figure-sneak`, `figure-slow_walk`), or `none` for a
 *                                clip in which no body walks
 *   elev_deg, art_px_scale       the render's camera pitch; art pixels per sheet pixel
 *   pace_ms_per_tile             the pace the clip walks at
 *   poses, cycle_ms              the walk cycle
 *   stride_art_px                ground covered by the planted foot in one cycle: a number, or one per foot
 *   planted_drift_art_px_per_s   how fast a planted foot moves over the ground, every direction, sideways included:
 *                                0 for a foot that stays put; the worst foot's number, or one per foot. Measured on
 *                                the ground plane, as the ground speed is (a squashed screen distance hides depth)
 *   ground_speed_art_px_per_s    how fast the body crosses the ground in the clip
 *   facings, heading_samples[]   the sheet's facings; { heading_deg, facing_deg } through the clip
 *   compare                      what the clip stands beside (or `--compare`)
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { type Bundle, type Hazard, hazardsOf } from '@game/kernel';
import { PNG } from 'pngjs';

import { KIT_ART_PX } from '../../game/src/contact';
import { SQUASH } from '../../game/src/ring';
import { FULL_PX, TILE_PX } from './fauna-count.js';
import { REPO_ROOT } from './load.js';
import { CLIP_LIMITS } from './standards/clip-score.js';

/** The camera's pitch the game draws the ground at: a circle on it shows as an ellipse of this height over width. */
export const CAMERA_DEG = (Math.asin(SQUASH) * 180) / Math.PI;
/** How far a clip's pace may sit from the game's, as a share (the order of 2026-12-08). */
const PACE_TOLERANCE = 0.02;
/** The most the planted foot's speed may differ from the ground speed, as a share: the manager's ruling of 2026-12-08, to recalibrate after five real clips (DECISIONS). */
const SLIP_MAX = 0.1;
/** The length a clip is judged at, seconds (the order of 2026-12-08). */
const SECONDS = { min: 10, max: 16 } as const;
const SHEET = { columns: 4, rows: 3 } as const;
const ORDER = 'the order of 2026-12-08';

export interface Check {
  id: string;
  pass: boolean;
  value: unknown;
  bar: unknown;
  source: string;
}

export interface ClipMeta {
  body?: string;
  elev_deg?: number;
  art_px_scale?: number;
  pace_ms_per_tile?: number;
  poses?: number;
  cycle_ms?: number;
  stride_art_px?: number | Record<string, number>;
  planted_drift_art_px_per_s?: number | Record<string, number>;
  ground_speed_art_px_per_s?: number;
  facings?: number;
  heading_samples?: { heading_deg: number; facing_deg: number }[];
  compare?: string;
}

export const gatePath = (clip: string): string => `${clip}.gate.json`;
export const sheetPath = (clip: string): string => `${clip}.sheet.png`;

/** `file:line` of the first line holding `text`, so a record names where a number lives today. */
function at(file: string, text: string): string {
  const line = readFileSync(join(REPO_ROOT, file), 'utf8').split('\n').findIndex((l) => l.includes(text));
  return line < 0 ? file : `${file}:${line + 1}`;
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const positive = (v: unknown): v is number => num(v) && v > 0;

/** The game's creatures with their paces, as the kernel reads them: the map's hazard props over the predator's params. */
function creatures(): { hazard: Hazard; sprite: string }[] {
  const map = JSON.parse(readFileSync(join(REPO_ROOT, 'content/core/map.json'), 'utf8')).map as Bundle['map'];
  const params = JSON.parse(readFileSync(join(REPO_ROOT, 'content/core/params.json'), 'utf8')).params;
  const predator = Object.fromEntries(Object.entries(params.hazard.predator as Record<string, { value: number }>).map(([k, v]) => [k, v.value]));
  return hazardsOf({ map, params: { hazard: { predator } } } as unknown as Bundle)
    .filter((h) => h.kind === 'predator')
    .map((hazard) => ({ hazard, sprite: String(map.props.find((p) => p.id === hazard.id)?.sprite ?? '') }));
}

/** A wild animal that hunts nobody (a deer, a hare) walks one tile a think. */
function wildPace(body: string): { ms: number; source: string } | undefined {
  const kinds = JSON.parse(readFileSync(join(REPO_ROOT, 'content/core/map.json'), 'utf8')).map.creatures.kinds as Record<string, unknown>;
  const kind = Object.keys(kinds).find((id) => id === body || id.split('/').pop() === body);
  if (!kind) return undefined;
  const think = JSON.parse(readFileSync(join(REPO_ROOT, 'content/core/params.json'), 'utf8')).params.wild.think_ms.value as number;
  return { ms: think, source: `${kind}, one tile a think: ${at('content/core/params.json', '"think_ms"')}` };
}

/** The game's pace for a body, ms per tile, with where it came from; or why none can be named. */
export function gamePace(body: string | undefined): { ms: number; source: string } | { why: string } {
  if (!body) return { why: 'no body named (meta "body" or --body)' };
  const gaits: Record<string, number> = {
    'figure-walk': CLIP_LIMITS.PACE_WALK,
    'figure-run': CLIP_LIMITS.PACE_RUN,
    'figure-sneak': CLIP_LIMITS.PACE_SNEAK,
    'figure-slow_walk': CLIP_LIMITS.PACE_SLOW_WALK,
  };
  const gait = gaits[body];
  if (gait !== undefined) return { ms: (TILE_PX * 1000) / gait, source: `content/core/params.json, read as ${at('tools/src/standards/clip-score.ts', 'function pacesFromParams')}` };
  const all = creatures();
  let found = all.filter(({ hazard }) => hazard.id === body || hazard.id.split('/').pop() === body);
  if (found.length === 0) found = all.filter(({ sprite }) => sprite.endsWith(`/hazard_${body}`));
  const paces = [...new Set(found.map(({ hazard }) => hazard.pace))];
  const wild = paces.length === 0 ? wildPace(body) : undefined;
  if (wild) return wild;
  if (paces.length === 0) return { why: `no creature or figure gait "${body}" in the game` };
  if (paces.length > 1) return { why: `"${body}" walks at ${paces.join(' and ')} ms a tile: name the creature (${found.map(({ hazard }) => hazard.id).join(', ')})` };
  return { ms: paces[0]!, source: `${found.map(({ hazard }) => hazard.id).join(', ')} as ${at('kernel/src/danger.ts', 'p.hazard.pace_ms ??')}` };
}

const near = (a: number, b: number, share: number): boolean => Math.abs(a - b) <= share * b + 1e-9;

/** The checks that read the meta alone. */
export function checkMeta(meta: ClipMeta | undefined, body = meta?.body): Check[] {
  if (!meta) return [{ id: 'meta', pass: false, value: 'no --meta', bar: 'a render meta: the camera, the scale and the motion cannot be checked without it', source: ORDER }];
  const checks: Check[] = [];
  const add = (id: string, pass: boolean, value: unknown, bar: unknown, source: string): void => void checks.push({ id, pass, value: value ?? 'missing', bar, source });

  add('camera', num(meta.elev_deg) && Math.abs(meta.elev_deg - CAMERA_DEG) < 1e-6, meta.elev_deg, Number(CAMERA_DEG.toFixed(4)), `asin(SQUASH), ${at('game/src/ring.ts', 'export const SQUASH')}`);
  add('art-px-scale', meta.art_px_scale === KIT_ART_PX, meta.art_px_scale, KIT_ART_PX, at('game/src/contact.ts', 'export const KIT_ART_PX'));
  if (body === 'none') return checks;

  const game = gamePace(body);
  if ('why' in game) {
    add('pace', false, game.why, 'the pace of a body the game has', 'content/core/map.json, content/core/params.json');
  } else {
    const bar = `${Number(game.ms.toFixed(2))} ms a tile, within ${PACE_TOLERANCE * 100}%`;
    add('pace', positive(meta.pace_ms_per_tile) && near(meta.pace_ms_per_tile, game.ms, PACE_TOLERANCE), meta.pace_ms_per_tile, bar, game.source);
    const speed = (TILE_PX * 1000) / game.ms;
    add('ground-speed', positive(meta.ground_speed_art_px_per_s) && near(meta.ground_speed_art_px_per_s, speed, PACE_TOLERANCE), meta.ground_speed_art_px_per_s,
      `${Number(speed.toFixed(2))} art px a second, within ${PACE_TOLERANCE * 100}%`, game.source);
  }

  const { poses, cycle_ms: cycle, ground_speed_art_px_per_s: ground } = meta;
  const posesPerS = positive(poses) && positive(cycle) ? (poses * 1000) / cycle : undefined;
  add('poses-per-second', posesPerS !== undefined && posesPerS <= CLIP_LIMITS.POSES_PER_S_MAX + 1e-9, posesPerS === undefined ? undefined : Number(posesPerS.toFixed(2)),
    `at most ${CLIP_LIMITS.POSES_PER_S_MAX}`, at('tools/src/standards/clip-score.ts', 'POSES_PER_S_MAX:'));

  const strides: [string, unknown][] = typeof meta.stride_art_px === 'object' && meta.stride_art_px !== null ? Object.entries(meta.stride_art_px) : [['stride', meta.stride_art_px]];
  const slips = strides.map(([foot, s]) => [foot, num(s) && positive(cycle) && positive(ground) ? Math.abs((s * 1000) / cycle - ground) / ground : undefined] as const);
  add('foot-slip', slips.length > 0 && slips.every(([, s]) => s !== undefined && s <= SLIP_MAX + 1e-9),
    slips.length > 0 && slips.every(([, s]) => s !== undefined) ? Object.fromEntries(slips.map(([f, s]) => [f, Number(s!.toFixed(3))])) : undefined,
    `at most ${SLIP_MAX} of the ground speed, every foot`, 'the ruling of 2026-12-08 (DECISIONS): to recalibrate after five real clips');

  // the stride reads only along the path: a foot that slides across it keeps up and is still skating
  const given = meta.planted_drift_art_px_per_s;
  const moves: [string, unknown][] = typeof given === 'object' && given !== null
    ? [...new Set([...Object.keys(given), ...strides.map(([foot]) => foot).filter((foot) => foot !== 'stride')])].map((foot) => [foot, given[foot]])
    : [['every foot', given]];
  const drifts = moves.map(([foot, d]) => [foot, num(d) && d >= 0 && positive(ground) ? d / ground : undefined] as const);
  add('foot-drift', drifts.length > 0 && drifts.every(([, d]) => d !== undefined && d <= SLIP_MAX + 1e-9),
    drifts.length > 0 && drifts.every(([, d]) => d !== undefined) ? Object.fromEntries(drifts.map(([f, d]) => [f, Number(d!.toFixed(3))])) : undefined,
    `at most ${SLIP_MAX} of the ground speed, any direction, every foot`, 'the ruling of 2026-12-08 (DECISIONS), and its drift any way the same day');

  const samples = Array.isArray(meta.heading_samples) ? meta.heading_samples : undefined;
  const errors = samples?.map((s) => (num(s?.heading_deg) && num(s?.facing_deg) ? Math.abs(((((s.heading_deg - s.facing_deg) % 360) + 540) % 360) - 180) : Number.NaN));
  const worst = errors && errors.length > 0 && errors.every(num) ? Math.max(...errors) : undefined;
  const half = positive(meta.facings) ? 180 / meta.facings : undefined;
  add('facing', worst !== undefined && half !== undefined && worst <= half + 1e-9, worst === undefined ? undefined : Number(worst.toFixed(2)),
    half === undefined ? 'facings is missing' : `at most ${half} deg, half a facing step`, ORDER);
  return checks;
}

export function checkCompare(meta: ClipMeta | undefined, compare: string | undefined): Check {
  const said: unknown = compare ?? meta?.compare;
  const what = typeof said === 'string' ? said.trim() : '';
  return { id: 'compare', pass: Boolean(what), value: what || 'no comparison', bar: "beside today's in-game version, in the real place", source: ORDER };
}

export interface ClipInfo {
  width: number;
  height: number;
  seconds: number;
}

export function probe(clip: string): ClipInfo {
  const out = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', clip], { encoding: 'utf8' }));
  const stream = out.streams?.[0];
  if (!stream) throw new Error(`no video stream in ${clip}`);
  return { width: stream.width, height: stream.height, seconds: Number(out.format.duration) };
}

export function checkClip({ width, height, seconds }: ClipInfo): Check[] {
  return [
    { id: 'frame-size', pass: width === FULL_PX.w && height === FULL_PX.h, value: `${width}x${height}`, bar: `${FULL_PX.w}x${FULL_PX.h}`, source: at('tools/src/fauna-count.ts', 'export const FULL_PX') },
    { id: 'length', pass: seconds >= SECONDS.min && seconds <= SECONDS.max, value: Number(seconds.toFixed(2)), bar: `${SECONDS.min} to ${SECONDS.max} s`, source: ORDER },
  ];
}

/** Three-by-five digits, a point and an s: the time under a frame needs no font on the machine. */
const GLYPHS: Record<string, string> = {
  '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001', '5': '111100111001111',
  '6': '111100111101111', '7': '111001001001001', '8': '111101111101111', '9': '111101111001111', '.': '000000000000010', s: '000111110011111',
};
const DOT = 6;
const BAND = 7 * DOT;

function write(sheet: PNG, text: string, left: number, top: number): void {
  [...text].forEach((c, i) => {
    [...(GLYPHS[c] ?? '')].forEach((bit, j) => {
      if (bit !== '1') return;
      const x0 = left + i * 4 * DOT + (j % 3) * DOT;
      const y0 = top + Math.floor(j / 3) * DOT;
      for (let y = y0; y < y0 + DOT; y++) {
        for (let x = x0; x < x0 + DOT; x++) if (x < sheet.width && y < sheet.height) sheet.data.writeUInt32BE(0xffffffff, (y * sheet.width + x) * 4);
      }
    });
  });
}

/** Twelve frames spread over the whole clip, one to one, four across, each with its time under it. */
export function writeSheet(clip: string, info: ClipInfo, out = sheetPath(clip)): void {
  const count = SHEET.columns * SHEET.rows;
  const dir = mkdtempSync(join(tmpdir(), 'clip-gate-'));
  try {
    const sheet = new PNG({ width: info.width * SHEET.columns, height: (info.height + BAND) * SHEET.rows });
    for (let i = 0; i < sheet.data.length; i += 4) sheet.data.writeUInt32BE(0x000000ff, i);
    for (let i = 0; i < count; i++) {
      const t = (info.seconds * (i + 0.5)) / count;
      const file = join(dir, `${i}.png`);
      execFileSync('ffmpeg', ['-v', 'error', '-threads', '1', '-ss', t.toFixed(3), '-i', clip, '-frames:v', '1', '-pix_fmt', 'rgba', file]);
      const frame = PNG.sync.read(readFileSync(file));
      const x = (i % SHEET.columns) * info.width;
      const y = Math.floor(i / SHEET.columns) * (info.height + BAND);
      PNG.bitblt(frame, sheet, 0, 0, frame.width, frame.height, x, y);
      write(sheet, `${t.toFixed(2)}s`, x + DOT, y + info.height + DOT);
    }
    writeFileSync(out, PNG.sync.write(sheet));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const USAGE = 'usage: pnpm clip:gate <clip.mp4> [--meta <render-meta.json>] [--body <creature|figure-gait|none>] [--compare <what it is compared with>]';

export function main(argv: string[]): number {
  const flags: Record<string, string> = {};
  const rest: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--meta' || a === '--body' || a === '--compare') {
      const v = argv[++i];
      if (v === undefined) return console.error(USAGE), 2;
      flags[a.slice(2)] = v;
    } else if (a.startsWith('--')) {
      return console.error(`unknown option ${a}\n${USAGE}`), 2;
    } else rest.push(a);
  }
  if (rest.length !== 1) return console.error(USAGE), 2;
  // pnpm runs a root script from the repository's root; a relative path is meant from where the person typed it
  const from = process.env.INIT_CWD ?? process.cwd();
  const clip = resolve(from, rest[0]!);
  let meta: ClipMeta | undefined;
  let info: ClipInfo;
  try {
    // a record of an earlier run must not stand for a file this run could not read
    rmSync(gatePath(clip), { force: true });
    rmSync(sheetPath(clip), { force: true });
    if (flags.meta !== undefined) meta = JSON.parse(readFileSync(resolve(from, flags.meta), 'utf8')) as ClipMeta;
    info = probe(clip);
    writeSheet(clip, info);
  } catch (error) {
    return console.error(`clip:gate could not read the clip or its meta: ${(error as Error).message}`), 2;
  }
  const checks = [...checkMeta(meta, flags.body ?? meta?.body), checkCompare(meta, flags.compare), ...checkClip(info)];
  const pass = checks.every((c) => c.pass);
  writeFileSync(gatePath(clip), `${JSON.stringify({ pass, checks }, null, 2)}\n`);
  for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.id.padEnd(17)} ${JSON.stringify(c.value)}  (bar: ${JSON.stringify(c.bar)}; ${c.source})`);
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${gatePath(clip)}\n      ${sheetPath(clip)}`);
  return pass ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
