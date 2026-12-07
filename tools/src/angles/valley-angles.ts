/**
 * pnpm valley:angles - the valley's view-angle index (issue #1169): one row per sprite a player meets in the valley, what kind of
 * shape it is, and, for the ones the ruler can read (a flat round feature), the camera pitch it was drawn at against the range.
 *
 * Rows come from the valley inventory (`valley-inventory.ts`), never from a hand list, so the index follows the valley: a sprite that
 * is placed gets a row. The only hand-made part is `classes.json`, which says what each sprite is; a sprite not named there is listed
 * as `unclassified`, and `pnpm valley:angles` says how many.
 *
 * What it does not do, said so the numbers are not read as more than they are: it measures only the flat round features (a ring, a
 * pit); every other sprite is `not measured` and gets no number, because a pitch cannot be read from the outline of a tree, a rock or
 * a body. The valley's painted plate and its own baked trees are not kit sprites and have no row. Whether a measured pitch is right
 * is for the range (`range.json`: the owner's 30 degrees with the ruler's band of 6) and for the owner.
 */
import { join } from 'node:path';
import type { Assembled } from '../assemble';
import { readPng } from '../pngcache';
import { buildInventory, type Row } from '../valley-inventory';
import { REPO_ROOT } from '../load';
import classesFile from './classes.json' with { type: 'json' };
import rangeFile from './range.json' with { type: 'json' };
import { maskOf, readFlatRound } from './ruler';

export const MD_PATH = 'docs/design/VALLEY_ANGLES.md';
export const JSON_PATH = 'docs/design/VALLEY_ANGLES.json';

/** The inventory kinds that put a drawn sprite in the world or in the player's hands. */
const KINDS = new Set(['prop', 'node', 'cover', 'creature', 'stone', 'dig spot', 'camp', 'passage', 'fog', 'node stage', 'npc', 'restore']);

export type Verdict = 'inside' | 'near' | 'outside' | 'not measured' | 'unclassified';

export interface AngleRow {
  /** the sheet under content/kit/, without .png */
  sprite: string;
  sheet: string;
  /** the inventory kinds that place it, and how many places */
  kinds: string[];
  placed: number;
  class: string;
  /** the measured pitch and its band in degrees, for a flat round sprite only */
  pitch: number | null;
  band: number | null;
  fit: number | null;
  warn: string[];
  verdict: Verdict;
  /** the spec file the kit says drew it, `-` when the kit does not say */
  drawn_by: string;
}

export interface Range {
  lo: number;
  hi: number;
  provisional: boolean;
}

export interface Angles {
  range: Range;
  rows: AngleRow[];
  /** sprites and placements per class */
  byClass: Record<string, { sprites: number; placed: number }>;
  measured: { sprites: number; placed: number };
  total: { sprites: number; placed: number };
  unclassified: string[];
}

export const CLASSES = classesFile.classes as Record<string, string>;
const SPRITE_CLASS = classesFile.sprites as Record<string, string>;
export const RANGE: Range = { lo: rangeFile.lo, hi: rangeFile.hi, provisional: rangeFile.provisional };

/** The verdict of a reading against a range: `inside` when the reading is in it, `near` when only its band reaches it. */
export function verdictOf(pitch: number, band: number, range: Range): Verdict {
  if (pitch >= range.lo && pitch <= range.hi) return 'inside';
  if (pitch + band >= range.lo && pitch - band <= range.hi) return 'near';
  return 'outside';
}

export interface Reads {
  root?: string;
  range?: Range;
  /** the class of a sprite key; the default reads classes.json */
  classes?: Record<string, string>;
}

type Kits = Assembled['kits'];

function sourceOf(kits: Kits, sheet: string): string {
  for (const kit of Object.values(kits)) {
    for (const s of Object.values(kit.sprites)) {
      if (`${kit.rel}/${s.file}` === sheet) return s.source?.spec.split('/').pop() ?? '-';
    }
  }
  return '-';
}

export function buildAngles(a: Assembled, reads: Reads = {}): Angles {
  const root = reads.root ?? REPO_ROOT;
  const range = reads.range ?? RANGE;
  const classOf = reads.classes ?? SPRITE_CLASS;
  const inv = buildInventory(a, { paintedBase: true, ...(reads.root === undefined ? {} : { root: reads.root }) });
  const bySheet = new Map<string, Row[]>();
  for (const r of inv.rows) {
    if (r.sheet === null || !KINDS.has(r.kind)) continue;
    const list = bySheet.get(r.sheet) ?? [];
    list.push(r);
    bySheet.set(r.sheet, list);
  }
  const rows: AngleRow[] = [];
  for (const [sheet, placed] of [...bySheet].sort(([x], [y]) => (x < y ? -1 : 1))) {
    const key = sheet.replace(/^content\/kit\//, '').replace(/\.png$/, '');
    const cls = classOf[key] ?? 'unclassified';
    const row: AngleRow = {
      sprite: key,
      sheet,
      kinds: [...new Set(placed.map((p) => p.kind))].sort(),
      placed: placed.length,
      class: cls,
      pitch: null,
      band: null,
      fit: null,
      warn: [],
      verdict: cls === 'unclassified' ? 'unclassified' : 'not measured',
      drawn_by: sourceOf(a.kits, sheet),
    };
    if (cls === 'flat-round') {
      const png = readPng(join(root, sheet));
      const frames = placed[0]!.frames ?? 1;
      const m = maskOf(png.data, png.width, png.height, frames > 1 ? { x: 0, w: Math.floor(png.width / frames) } : undefined);
      const r = readFlatRound(m);
      if (r === null) row.warn.push('too small or too thin to read');
      else {
        row.pitch = Math.round(r.pitch * 10) / 10;
        row.band = r.band;
        row.fit = Math.round(r.fit * 100) / 100;
        row.warn = r.warn;
        row.verdict = verdictOf(r.pitch, r.band, range);
      }
    }
    rows.push(row);
  }
  const byClass: Angles['byClass'] = {};
  for (const r of rows) {
    const c = (byClass[r.class] ??= { sprites: 0, placed: 0 });
    c.sprites++;
    c.placed += r.placed;
  }
  const measuredRows = rows.filter((r) => r.pitch !== null);
  return {
    range,
    rows,
    byClass,
    measured: { sprites: measuredRows.length, placed: measuredRows.reduce((n, r) => n + r.placed, 0) },
    total: { sprites: rows.length, placed: rows.reduce((n, r) => n + r.placed, 0) },
    unclassified: rows.filter((r) => r.class === 'unclassified').map((r) => r.sprite),
  };
}

export function summaryLine(x: Angles): string {
  const out = x.rows.filter((r) => r.verdict === 'outside').length;
  return `valley angles: ${x.total.sprites} sprites, ${x.measured.sprites} measured (${x.measured.placed} of ${x.total.placed} placements), ${out} outside ${x.range.lo}-${x.range.hi} degrees${x.range.provisional ? ' (range provisional)' : ''}, ${x.unclassified.length} unclassified`;
}

export function renderJson(x: Angles): string {
  return `${JSON.stringify({ generated_by: 'pnpm valley:angles', summary: summaryLine(x), range: x.range, measured: x.measured, total: x.total, by_class: x.byClass, unclassified: x.unclassified, rows: x.rows }, null, 1)}\n`;
}

export function renderMarkdown(x: Angles): string {
  const L: string[] = [];
  L.push('# Valley view angles', '');
  L.push('<!-- generated by `pnpm valley:angles`; do not edit by hand -->', '');
  L.push(`${summaryLine(x)}.`, '');
  L.push(
    'One row per sprite the valley shows (the same sprites as [the valley inventory](VALLEY_INVENTORY.md)). The ruler reads the camera pitch of a drawing from a flat round feature in it (a ring, a pit): the short axis over the long axis of that ellipse is sin(pitch), with a band of 6 degrees. It reads nothing else: a tree, a rock, a box or a body has no ground circle in its outline, so those rows say `not measured` and carry no number. The value `pitch` is from the horizon: 0 level, 90 straight down. The figures and creatures that come from the render pipeline are set at 35 degrees by `elev` in `tools/anim/anim.json`; that is a setting, not a reading of the picture.',
    '',
    `Range: **${x.range.lo} to ${x.range.hi} degrees**${x.range.provisional ? ' (provisional: the owner sets it in `tools/src/angles/range.json`)' : ''}. \`inside\`: the reading is in the range; \`near\`: only its band reaches it; \`outside\`: not even the band does.`,
    '',
    'Not covered: the painted plate and the trees and rocks baked into it, the worn sets, the UI. Method and its limits: [ANGLE_RULER.md](../art/ANGLE_RULER.md).',
    '',
  );
  L.push('## By class', '', '| class | sprites | placements | what it is |', '|---|---|---|---|');
  for (const [c, n] of Object.entries(x.byClass).sort()) L.push(`| ${c} | ${n.sprites} | ${n.placed} | ${CLASSES[c] ?? 'not looked at yet'} |`);
  L.push('', '## Sprites', '', '| sprite | class | placed by | pitch | verdict | drawn by |', '|---|---|---|---|---|---|');
  for (const r of [...x.rows].sort((p, q) => (p.class === q.class ? (p.sprite < q.sprite ? -1 : 1) : p.class < q.class ? -1 : 1))) {
    const pitch = r.pitch === null ? '-' : `${r.pitch} ± ${r.band}${r.warn.length ? ` (${r.warn.join('; ')})` : ''}`;
    L.push(`| ${r.sprite} | ${r.class} | ${r.kinds.join(', ')} (${r.placed}) | ${pitch} | ${r.verdict} | ${r.drawn_by} |`);
  }
  if (x.unclassified.length > 0) L.push('', `Unclassified (add them to \`tools/src/angles/classes.json\`): ${x.unclassified.join(', ')}.`);
  return `${L.join('\n')}\n`;
}
