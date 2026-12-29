/**
 * The occluders' gate (public #1047): does every solid prop of the painted valley stand clear of the wall behind it, or is the wall drawn over it?
 *
 * A prop is a kit sprite the map places (content/core/map.json `props`); on the valley its pixels are drawn in the depth order of its foot. The land's occluders
 * (game/painted/<scene>.occluders.json) cover what stands behind a wall; what the plate keeps STANDING (cliffs, tall masses: "not yet", DECISIONS 2026-11-30) is listed
 * beside them (`<scene>.standing.json`, read by this gate only, never shipped). For each prop this counts the opaque pixels of its sprite that lie on a plate pixel in front of
 * its foot, and says how many of them a strip covers (the wall is drawn over the prop: right) and how many nothing covers (the prop is drawn over a wall that stands in front
 * of it: the owner's dead tree on the town wall, 29.11). The first group may be any size. The second is held to the baseline `KNOWN` the
 * test carries (none today), and `pnpm check` prints a `!` line for each prop that has any, on every land with a standing list.
 *
 * A prop is drawn on a painted land from its native sheet at the kit's factor (tools/src/kit/cast-scale.ts: the one factor, or the height a hand-cut object is cut to),
 * sampled here nearest-neighbour on the art pixels it covers; it stands at the middle of its tiles' bottom edge, and its foot is the last opaque row. The scene's cell (cx, cy) is map tile (cx + 1, cy + 1 + PAINTED_TOP_ROWS).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { PAINTED_TOP_ROWS } from '../../game/src/map-shift';
import { CONTENT_DIR, REPO_ROOT, type Issue } from './load';
import { CAST_SCALE, cutHeightOf, opaqueHeight } from './kit/cast-scale';

/** The art pixels a sheet of `cw` x `ch` covers at `ratio`: the width an even number (its middle, where it stands, on a pixel edge), the height whole. */
export function drawnSize(cw: number, ch: number, ratio: number): { w: number; h: number } {
  return { w: 2 * Math.ceil((cw * ratio) / 2), h: Math.ceil(ch * ratio) };
}

export type Rect = readonly [number, number, number, number, number];

export interface Prop {
  sprite: string;
  x: number;
  y: number;
  w: number;
  h: number;
  solid?: boolean;
  hazard?: unknown;
}

export interface PropRow {
  /** `<sprite name>@<x>,<y>` */
  name: string;
  /** opaque sprite pixels on a plate pixel that stands in front of the prop's foot, split by what draws them */
  covered: number;
  uncovered: number;
}

const ART_PX = 64;

/** The kit sprite's PNG path: `core/base-kit:props/dead_tree` is `content/kit/core/props/dead_tree.png`. */
export function spritePath(ref: string, content = CONTENT_DIR): string {
  return join(content, 'kit', `${ref.replace(':', '/').replace('/base-kit/', '/')}.png`);
}

export function readRects(path: string): Rect[] {
  return (JSON.parse(readFileSync(path, 'utf8')) as { rects: Rect[] }).rects;
}

/** The rectangle of the list holding (x, y), or undefined. Linear: a prop's few thousand pixels against a few thousand rectangles are fast enough for a gate. */
function at(rects: readonly Rect[], x: number, y: number): Rect | undefined {
  for (const r of rects) if (x >= r[0] && x < r[0] + r[2] && y >= r[1] && y < r[1] + r[3]) return r;
  return undefined;
}

/** The pixels of one solid prop: per opaque sprite pixel, is a plate pixel in front of its foot under it, and does a strip draw it. */
export function checkProp(p: Prop, png: PNG, strips: readonly Rect[], standing: readonly Rect[], ratio = CAST_SCALE): PropRow {
  const src = png.data;
  const { w: W, h: H } = drawnSize(png.width, png.height, ratio);
  const alpha = (x: number, y: number): number => src[(Math.min(png.height - 1, Math.floor(y / ratio)) * png.width + Math.min(png.width - 1, Math.floor(x / ratio))) * 4 + 3] ?? 0;
  const left = Math.round(((p.x - 1) + p.w / 2) * ART_PX - W / 2);
  const top = Math.round((p.y - 1 - PAINTED_TOP_ROWS + p.h) * ART_PX - H);
  let foot = -1;
  for (let y = H - 1; y >= 0 && foot < 0; y--) for (let x = 0; x < W; x++) if (alpha(x, y) === 255) { foot = top + y; break; }
  let covered = 0;
  let uncovered = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (alpha(x, y) < 128) continue;
      const sx = left + x;
      const sy = top + y;
      const s = at(strips, sx, sy);
      if (s && s[4] > foot) { covered++; continue; }
      const t = at(standing, sx, sy);
      if (t && t[4] > foot) uncovered++;
    }
  }
  return { name: `${p.sprite.split('/').pop()}@${p.x},${p.y}`, covered, uncovered };
}

/** Every solid prop of the land's map that is not a hazard (those move), checked. `mapProps` is content/core/map.json's `props`. */
export function checkProps(mapProps: readonly Prop[], strips: readonly Rect[], standing: readonly Rect[], content = CONTENT_DIR): PropRow[] {
  const rows: PropRow[] = [];
  for (const p of mapProps) {
    if (!p.solid || p.hazard) continue;
    let png: PNG;
    try { png = PNG.sync.read(readFileSync(spritePath(p.sprite, content))); } catch { continue; }
    const cut = cutHeightOf(p.sprite);
    rows.push(checkProp(p, png, strips, standing, cut === undefined ? CAST_SCALE : cut / opaqueHeight({ width: png.width, height: png.height, data: png.data }, png.width, png.height, 1, 1)));
  }
  return rows;
}

export function readLand(scene: string, repo = REPO_ROOT, content = join(repo, 'content')): { strips: Rect[]; standing: Rect[]; props: Prop[] } {
  const dir = join(repo, 'game', 'painted');
  const map = JSON.parse(readFileSync(join(content, 'core', 'map.json'), 'utf8')) as { map?: { props: Prop[] }; props?: Prop[] };
  return { strips: readRects(join(dir, `${scene}.occluders.json`)), standing: readRects(join(dir, `${scene}.standing.json`)), props: (map.map ?? map).props ?? [] };
}

/**
 * The walls picture against its strips: how many wall pixels neither a strip nor the standing list holds (`bare`), and how many lie in a strip whose foot is further south than
 * the lowest wall pixel of their column (`south`: such a strip is drawn over a figure that stands in front of the wall). `runs` are the walls' opaque pixels as [x, y, length].
 */
export function wallCover(walls: { width: number; height: number; runs: readonly (readonly [number, number, number])[] }, strips: readonly Rect[], standing: readonly Rect[]): { bare: number; south: number } {
  const { width: W, height: H, runs } = walls;
  const foot = new Int32Array(W * H).fill(-1);
  const lay = (rects: readonly Rect[], of: (r: Rect) => number): void => {
    for (const r of rects) for (let y = r[1]; y < r[1] + r[3]; y++) foot.fill(of(r), y * W + r[0], y * W + r[0] + r[2]);
  };
  lay(standing, () => 0);
  lay(strips, (r) => r[4]);
  // a foot is the row under the lowest pixel
  const low = new Int32Array(W);
  for (const [x, y, n] of runs) for (let c = x; c < x + n; c++) low[c] = Math.max(low[c]!, y + 1);
  let bare = 0;
  let south = 0;
  for (const [x, y, n] of runs) for (let c = x; c < x + n; c++) {
    const f = foot[y * W + c]!;
    if (f < 0) bare++;
    else if (f > low[c]!) south++;
  }
  return { bare, south };
}

/** A standing list opts a painted land into the comparison. All inputs are checked-in side files and kit sprites. */
export function checkOccluders(repo = REPO_ROOT, content = join(repo, 'content')): Issue[] {
  const dir = join(repo, 'game', 'painted');
  if (!existsSync(dir)) return [];
  const suffix = '.standing.json';
  const issues: Issue[] = [];
  for (const name of readdirSync(dir).sort()) {
    if (!name.endsWith(suffix)) continue;
    const scene = name.slice(0, -suffix.length);
    const file = `game/painted/${name}`;
    try {
      const land = readLand(scene, repo, content);
      for (const row of checkProps(land.props, land.strips, land.standing, content)) {
        if (row.uncovered > 0) {
          issues.push({ file, where: row.name, message: `${row.uncovered} prop pixels cover a wall in front of the prop's foot`, level: 'warning' });
        }
      }
    } catch (e) {
      issues.push({ file, where: '', message: `could not read the map, occluders or standing rectangles for this painted land: ${e instanceof Error ? e.message : String(e)}`, level: 'warning' });
    }
  }
  return issues;
}
