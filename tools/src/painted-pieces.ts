/** Read-only review of the live valley's base object cuts at one pixel per art pixel. */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { inflateSync } from 'node:zlib';
import { PNG } from 'pngjs';
import type { PaintedObject, PaintedScene } from '../../game/src/painted';
import { REPO_ROOT } from './load';
import { openPaintedScene, type PaintedReader } from './painted-store';

const SCENE = 'valley-v1';
const OUT = join('.scratch', 'pieces');
const ALPHA = 128;
const STRAIGHT_PX = 16;
const LINE_TOLERANCE_PX = 1.2;
const GAP_PX = 12;
const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const AROUND = [...SIDES, [-1, -1], [-1, 1], [1, -1], [1, 1]] as const;
const STROKE_PROBES = [3, 5];

export interface PiecePixels {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface Scores {
  straightEdge: number;
  ellipseFit: number;
  neighbourColour: number;
  textLike: number;
}

type Measure = keyof Scores;
type Colour = ArrayLike<number>;
type NeighbourAt = (x: number, y: number) => Colour | undefined;
type Point = readonly [number, number];
type Inside = (x: number, y: number) => boolean;

const MEASURES: Measure[] = ['straightEdge', 'ellipseFit', 'neighbourColour', 'textLike'];

/** Follow the exposed pixel sides clockwise. At a corner shared by two islands, turn right to keep each contour separate. */
function contours(mask: Inside, w: number, h: number): Point[][] {
  const stride = w + 1;
  const edge = new Uint8Array(stride * (h + 1));
  const steps = [1, stride, -1, -stride];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask(x, y)) continue;
      const i = y * stride + x;
      if (!mask(x, y - 1)) edge[i]! |= 1;
      if (!mask(x + 1, y)) edge[i + 1]! |= 2;
      if (!mask(x, y + 1)) edge[i + stride + 1]! |= 4;
      if (!mask(x - 1, y)) edge[i + stride]! |= 8;
    }
  }
  const rings: Point[][] = [];
  for (let start = 0; start < edge.length; start++) {
    while (edge[start]) {
      const ring: Point[] = [];
      let i = start;
      let dir = [0, 1, 2, 3].find((d) => edge[i]! & (1 << d))!;
      const firstDir = dir;
      do {
        ring.push([i % stride, Math.floor(i / stride)]);
        edge[i]! &= ~(1 << dir);
        i += steps[dir]!;
        const turns = [(dir + 1) % 4, dir, (dir + 3) % 4];
        const next = turns.find((d) => (edge[i]! & (1 << d)) || (i === start && d === firstDir));
        if (next === undefined) throw new Error('open mask contour');
        dir = next;
      } while (i !== start || dir !== firstDir);
      rings.push(ring);
    }
  }
  return rings;
}

/** Count native outline sides along line segments, with room for the pixel staircase on a diagonal. */
function straightShare(rings: Point[][]): number {
  let straight = 0;
  let sides = 0;
  for (const ring of rings) {
    const n = ring.length;
    sides += n;
    if (n <= STRAIGHT_PX * 2) continue;
    const farthest = (from: number): number => {
      const [x, y] = ring[from]!;
      let best = from;
      let max = 0;
      ring.forEach(([xx, yy], i) => {
        const d = (xx - x) ** 2 + (yy - y) ** 2;
        if (d > max) { best = i; max = d; }
      });
      return best;
    };
    const a = farthest(0);
    const b = farthest(a);
    const [first, second] = a < b ? [a, b] : [b, a];
    const arcs: Point[] = [[first, second], [second, first + n]];
    for (let k = 0; k < arcs.length; k++) {
      const [lo, hi] = arcs[k]!;
      if (hi - lo <= STRAIGHT_PX) continue;
      const [x, y] = ring[lo % n]!;
      const [xx, yy] = ring[hi % n]!;
      const dx = xx - x;
      const dy = yy - y;
      const length = Math.hypot(dx, dy);
      let split = 0;
      let max = length * LINE_TOLERANCE_PX;
      for (let i = lo + 1; i < hi; i++) {
        const [px, py] = ring[i % n]!;
        const off = Math.abs((px - x) * dy - (py - y) * dx);
        if (off > max) { split = i; max = off; }
      }
      if (split) arcs.push([lo, split], [split, hi]);
      else if (length > STRAIGHT_PX) straight += hi - lo;
    }
  }
  return sides ? straight / sides : 0;
}

/** Fit the centre, rotation and radii from the filled mask's second moments, then score all its outline sides. */
function ellipseFit(mask: Inside, width: number, height: number, rings: Point[][]): number {
  let n = 0;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask(x, y)) continue;
      n++;
      sx += x + 0.5;
      sy += y + 0.5;
      sxx += (x + 0.5) ** 2;
      syy += (y + 0.5) ** 2;
      sxy += (x + 0.5) * (y + 0.5);
    }
  }
  if (!n) return 0;
  const cx = sx / n;
  const cy = sy / n;
  const xx = sxx / n - cx * cx + 1 / 12;
  const yy = syy / n - cy * cy + 1 / 12;
  const xy = sxy / n - cx * cy;
  const det = xx * yy - xy * xy;
  const minorRadius = Math.sqrt(2 * (xx + yy - Math.hypot(xx - yy, 2 * xy)));
  // A few pixels across cannot distinguish an ellipse from the pixel grid.
  if (minorRadius < 4) return 0;
  let error = 0;
  let sides = 0;
  for (const ring of rings) {
    for (const [i, [x, y]] of ring.entries()) {
      const [nx, ny] = ring[(i + 1) % ring.length]!;
      const dx = (x + nx) / 2 - cx;
      const dy = (y + ny) / 2 - cy;
      const r = Math.sqrt((yy * dx * dx + xx * dy * dy - 2 * xy * dx * dy) / (4 * det));
      error += Math.abs(r - 1);
      sides++;
    }
  }
  return 1 / (1 + 8 * error / sides);
}

function colourDistance(a: Colour, b: Colour): number {
  return (a[0]! - b[0]!) ** 2 + (a[1]! - b[1]!) ** 2 + (a[2]! - b[2]!) ** 2;
}

/** A rim pixel votes only when it looks more like the next object across a visible gap than its own inward pixels. */
function neighbourShare(mask: Inside, pixel: (x: number, y: number) => Colour, w: number, h: number, other: NeighbourAt): number {
  let rim = 0;
  let foreign = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask(x, y)) continue;
      const outward = SIDES.filter(([dx, dy]) => !mask(x + dx, y + dy));
      if (!outward.length) continue;
      rim++;
      const at = pixel(x, y);
      for (const [dx, dy] of outward) {
        if (!mask(x - 6 * dx, y - 6 * dy) || !mask(x - 4 * dx, y - 4 * dy)) continue;
        const own = Math.min(colourDistance(at, pixel(x - 4 * dx, y - 4 * dy)), colourDistance(at, pixel(x - 6 * dx, y - 6 * dy)));
        if (own < 45 ** 2 || other(x + dx, y + dy)) continue;
        let across: Colour | undefined;
        for (let gap = 2; gap <= GAP_PX && !mask(x + gap * dx, y + gap * dy); gap++) {
          across = other(x + gap * dx, y + gap * dy);
          if (across) break;
        }
        if (!across) continue;
        const distance = colourDistance(at, across);
        if (distance <= 36 ** 2 && distance * 4 < own) {
          foreign++;
          break;
        }
      }
    }
  }
  return rim ? foreign / rim : 0;
}

/** Count compact light or dark stroke clusters with a contrasting, even surround inside the mask. */
function textPixels(mask: Inside, pixel: (x: number, y: number) => Colour, w: number, h: number): number {
  const contrast = 62;
  const luma = new Uint8Array(w * h);
  const strokes = new Int8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask(x, y)) continue;
      const rgb = pixel(x, y);
      luma[y * w + x] = Math.round((54 * rgb[0]! + 183 * rgb[1]! + 19 * rgb[2]!) / 256);
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask(x, y)) continue;
      const i = y * w + x;
      let light = 0;
      let dark = 0;
      for (const [dx, dy] of AROUND) {
        for (const d of STROKE_PROBES) {
          if (!mask(x + dx * d, y + dy * d)) continue;
          const diff = luma[i]! - luma[i + (dy * w + dx) * d]!;
          if (diff >= contrast) light++;
          if (diff <= -contrast) dark++;
        }
      }
      if (light >= 4 && dark <= 1) strokes[i] = 1;
      if (dark >= 4 && light <= 1) strokes[i] = -1;
    }
  }
  const seen = new Uint8Array(strokes.length);
  let total = 0;
  for (let start = 0; start < strokes.length; start++) {
    const sign = strokes[start]!;
    if (!sign || seen[start]) continue;
    const queue = [start];
    seen[start] = 1;
    let xmin = w;
    let ymin = h;
    let xmax = 0;
    let ymax = 0;
    let sum = 0;
    const border = new Set<number>();
    for (let k = 0; k < queue.length; k++) {
      const i = queue[k]!;
      const x = i % w;
      const y = Math.floor(i / w);
      xmin = Math.min(xmin, x);
      xmax = Math.max(xmax, x);
      ymin = Math.min(ymin, y);
      ymax = Math.max(ymax, y);
      sum += luma[i]!;
      for (let yy = y - 1; yy <= y + 1; yy++) {
        for (let xx = x - 1; xx <= x + 1; xx++) {
          if (!mask(xx, yy)) continue;
          const next = yy * w + xx;
          if (strokes[next] !== sign) border.add(next);
          else if (!seen[next]) { seen[next] = 1; queue.push(next); }
        }
      }
    }
    const width = xmax - xmin + 1;
    const height = ymax - ymin + 1;
    const count = queue.length;
    if (count < 10 || width < 3 || width > 22 || height < 5 || height > 25
      || width > height * 1.6 || width < height * 0.22 || count > width * height * 0.85) continue;
    const mean = sum / count;
    const background = [...border].map((i) => luma[i]!).sort((a, b) => a - b);
    if (background.length < Math.max(8, count / 3)) continue;
    const median = background[Math.floor(background.length / 2)]!;
    const spread = (values: number[], centre: number): number => values.filter((v) => Math.abs(v - centre) <= 18).length / values.length;
    const difference = (mean - median) * sign;
    const uniformStroke = spread(queue.map((i) => luma[i]!), mean);
    // Strong ink can cross painted texture or run off the cut, with only part of its backdrop visible.
    if ((difference >= 88 && spread(background, median) >= 0.7 && uniformStroke >= 0.8)
      || (difference >= 128 && uniformStroke >= 0.75)) total += count;
  }
  return total;
}

export function measurePiece({ width, height, data }: PiecePixels, other?: NeighbourAt): Scores {
  const offset = (x: number, y: number): number => (y * width + x) * 4;
  const mask: Inside = (x, y) => x >= 0 && y >= 0 && x < width && y < height && data[offset(x, y) + 3]! >= ALPHA;
  const pixel = (x: number, y: number): Colour => data.subarray(offset(x, y), offset(x, y) + 3);
  const rings = contours(mask, width, height);
  return {
    straightEdge: straightShare(rings),
    ellipseFit: ellipseFit(mask, width, height, rings),
    neighbourColour: other ? neighbourShare(mask, pixel, width, height, other) : 0,
    textLike: textPixels(mask, pixel, width, height),
  };
}

interface Piece extends PiecePixels {
  object: PaintedObject;
  unit: string;
  atlas: { file: string; x: number; y: number };
}

function pillow(script: string, args: string[], bytes: Uint8Array): Buffer {
  const dir = mkdtempSync(join(tmpdir(), 'painted-pieces-'));
  try {
    const input = join(dir, 'input');
    const output = join(dir, 'output');
    writeFileSync(input, bytes);
    const run = spawnSync('python3', ['-c', script, input, output, ...args], { stdio: 'inherit' });
    if (run.error) throw run.error;
    if (run.status !== 0) throw new Error('Pillow could not read or write the piece pixels');
    return readFileSync(output);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function loadPieces(read: PaintedReader): Promise<{ scene: PaintedScene; pieces: Piece[] }> {
  const scene = JSON.parse(Buffer.from(await read('scene.json')).toString('utf8')) as PaintedScene;
  const tiles = scene.tiles;
  if (tiles?.format !== 1 || tiles.pieces.length !== scene.objects.length) throw new Error(`${SCENE}: missing streamed piece placements`);
  const atlases = await Promise.all(tiles.units.map(async (unit) => {
    const layer = unit.layers.find((l) => l.name === 'objects');
    if (!layer) throw new Error(`${unit.ux}-${unit.uy}: missing object atlas`);
    const bytes = await read(layer.file);
    const image = layer.file.endsWith('.png') ? PNG.sync.read(Buffer.from(bytes)) : undefined;
    const data = image?.data ?? pillow(`
from PIL import Image
from pathlib import Path
import sys
source, target, width, height = sys.argv[1:]
with Image.open(source) as im:
    if im.size != (int(width), int(height)):
        raise ValueError('object atlas dimensions differ from the index')
    Path(target).write_bytes(im.convert('RGBA').tobytes())
`, [String(layer.w), String(layer.h)], bytes);
    if (data.length !== layer.w * layer.h * 4 || (image && (image.width !== layer.w || image.height !== layer.h))) {
      throw new Error(`${layer.file}: object atlas dimensions differ from the index`);
    }
    const alpha = unit.alpha ? inflateSync(await read(unit.alpha)) : undefined;
    if (alpha && alpha.length !== layer.w * layer.h) throw new Error(`${unit.alpha}: mask dimensions differ from the object atlas`);
    return { unit: `${unit.ux}-${unit.uy}`, layer, data, alpha };
  }));
  const pieces = scene.objects.map((object, index): Piece => {
    const at = tiles.pieces[index];
    if (!at) throw new Error(`piece ${object.i}: no streamed placement`);
    const [ui, x, y] = at;
    const atlas = atlases[ui];
    const { w: width, h: height } = object;
    if (!atlas || x < 0 || y < 0 || x + width > atlas.layer.w || y + height > atlas.layer.h || width <= 0 || height <= 0) {
      throw new Error(`piece ${object.i}: crop outside its object atlas`);
    }
    const data = new Uint8Array(width * height * 4);
    for (let row = 0; row < height; row++) {
      const src = (y + row) * atlas.layer.w + x;
      const dst = row * width;
      data.set(atlas.data.subarray(src * 4, (src + width) * 4), dst * 4);
      if (atlas.alpha) for (let col = 0; col < width; col++) data[(dst + col) * 4 + 3] = atlas.alpha[src + col]!;
    }
    return { object, unit: atlas.unit, atlas: { file: atlas.layer.file, x, y }, width, height, data };
  });
  return { scene, pieces };
}

/** Index the visible object pixels in scene coordinates. Atlas packing does not preserve neighbourhood. */
function sceneColours({ width, height }: PaintedScene, pieces: Piece[]): (piece: Piece) => NeighbourAt {
  const owners = new Uint32Array(width * height);
  const sorted = [...pieces].sort((a, b) => a.object.fy - b.object.fy || a.object.i - b.object.i);
  sorted.forEach(({ object, data }, index) => {
    for (let y = Math.max(0, object.y0); y < Math.min(height, object.y0 + object.h); y++) {
      for (let x = Math.max(0, object.x0); x < Math.min(width, object.x0 + object.w); x++) {
        const i = (y - object.y0) * object.w + x - object.x0;
        if (data[i * 4 + 3]! >= ALPHA) owners[y * width + x] = index + 1;
      }
    }
  });
  return (piece) => (px, py) => {
    const x = px + piece.object.x0;
    const y = py + piece.object.y0;
    if (x < 0 || x >= width || y < 0 || y >= height) return undefined;
    const owner = sorted[owners[y * width + x]! - 1];
    if (!owner || owner === piece) return undefined;
    const i = ((y - owner.object.y0) * owner.width + x - owner.object.x0) * 4;
    return owner.data.subarray(i, i + 3);
  };
}

// Clean references identified by eye on the manifest's native atlas crops. The wall sections are tagged "ruin" in V1.
const GOOD = {
  houses: [18, 24, 67, 85],
  walls: [177, 224, 307, 571],
  wells: [69],
  stalls: [31, 32, 52, 91],
  townOaks: [106, 147],
};
// V1 also tags cut stone, crates and lanterns as "rock". They can legitimately have long straight sides.
const HARD_EDGE_KINDS = new Set(['arch', 'house', 'hut', 'rock', 'ruin', 'stall', 'terrace', 'wall', 'well']);
const TREE_KINDS = new Set(['oak', 'pine', 'snag']);

interface Row {
  unit: string;
  id: number;
  kind: string;
  group: 'trees' | 'other';
  position: { x: number; y: number; w: number; h: number; fx: number; fy: number };
  atlas: Piece['atlas'];
  scores: Scores;
}

interface Calibration {
  measure: Measure;
  appliesTo: 'hard-edged' | 'organic' | 'all';
  samples: number;
  min: number;
  median: number;
  max: number;
  threshold: number;
  why: string;
}

type ScoredRow = Row & { verdicts: Record<Measure, 'PASS' | 'FAIL'> };
const hasHardEdges = (row: Row): boolean => HARD_EDGE_KINDS.has(row.kind);

function calibrate(rows: Row[]): Calibration[] {
  const referenceIds = Object.values(GOOD).flat();
  const good = rows.filter((row) => referenceIds.includes(row.id));
  if (good.length !== referenceIds.length) throw new Error('some V1 calibration pieces are missing');
  const hardEdged = good.filter(hasHardEdges);
  const organic = good.filter((row) => !hasHardEdges(row));
  const calibration = (
    measure: Measure, appliesTo: Calibration['appliesTo'], reference: Row[], margin: number, why: string,
  ): Calibration => {
    const values = reference.map((r) => r.scores[measure]).sort((a, b) => a - b);
    const mid = Math.floor(values.length / 2);
    const max = values[values.length - 1]!;
    return {
      measure, appliesTo, samples: values.length, min: values[0]!,
      median: values.length % 2 ? values[mid]! : (values[mid - 1]! + values[mid]!) / 2,
      max, threshold: max + margin, why,
    };
  };
  return [
    calibration('straightEdge', 'hard-edged', hardEdged, 0.01, 'Stonework and other props can have intentional straight edges. Allow one percentage point above the built references.'),
    calibration('straightEdge', 'organic', organic, 0.01, 'Use the lone town oaks as the reference for organic outlines. Allow one percentage point above their maximum.'),
    calibration('ellipseFit', 'all', good, 0.01, 'Allow 0.01 above the best ellipse fit among the clean pieces.'),
    calibration('neighbourColour', 'hard-edged', hardEdged, 0.01, 'Props share recurring timber and stone colours. Allow one percentage point beyond the built references.'),
    calibration('neighbourColour', 'organic', organic, 0.01, 'Allow one percentage point beyond the largest rim share in the clean town oaks.'),
    calibration('textLike', 'all', good, 1, 'Allow one native stroke pixel beyond the clean maximum.'),
  ];
}

function scoreRows(rows: Row[], calibration: Calibration[]): ScoredRow[] {
  return rows.map((row) => {
    const profile = hasHardEdges(row) ? 'hard-edged' : 'organic';
    const verdicts = {} as ScoredRow['verdicts'];
    for (const { measure, appliesTo, threshold } of calibration) {
      if (appliesTo === 'all' || appliesTo === profile) verdicts[measure] = row.scores[measure] > threshold ? 'FAIL' : 'PASS';
    }
    return { ...row, verdicts };
  });
}

function writeContactSheet(path: string, pieces: Piece[]): void {
  let x = 8;
  let y = 8;
  let height = 26;
  const width = Math.max(1400, ...pieces.map((piece) => piece.width + 16));
  const layout = pieces.map((piece) => {
    const cellWidth = Math.max(piece.width, 82) + 8;
    if (x + cellWidth > width) {
      x = 8;
      y += height;
      height = 26;
    }
    const cell = { x, y, w: piece.width, h: piece.height, id: `${piece.unit} / ${piece.object.i}` };
    x += cellWidth;
    height = Math.max(height, piece.height + 26);
    return cell;
  });
  const png = pillow(`
from PIL import Image, ImageDraw
import json
import sys
source, target, width, height, layout = sys.argv[1:]
cells = json.loads(layout)
sheet = Image.new('RGBA', (int(width), int(height)), '#ff00ff')
draw = ImageDraw.Draw(sheet)
with open(source, 'rb') as pixels:
    for cell in cells:
        x, y, w, h = (cell[key] for key in ('x', 'y', 'w', 'h'))
        draw.text((x, y), cell['id'], fill='black')
        sprite = Image.frombytes('RGBA', (w, h), pixels.read(w * h * 4))
        sheet.alpha_composite(sprite, (x, y + 16))
if not cells:
    draw.text((8, 8), 'No failing pieces', fill='black')
sheet.convert('RGB').save(target, format='PNG')
`, [String(width), String(y + height), JSON.stringify(layout)], Buffer.concat(pieces.map((piece) => piece.data)));
  writeFileSync(path, png);
}

const format = (n: number): string => Number.isInteger(n) ? String(n) : n.toFixed(4);

function table(rows: ScoredRow[]): string {
  return [
    ['Unit', 'Piece', 'Kind', 'Position (x,y,w,h)', 'Straight edge', 'Ellipse fit', 'Neighbour colour', 'Text-like px'].join('\t'),
    ...rows.map((row) => [
      row.unit, row.id, row.kind, [row.position.x, row.position.y, row.position.w, row.position.h].join(','),
      ...MEASURES.map((measure) => `${format(row.scores[measure])} ${row.verdicts[measure]}`),
    ].join('\t')),
  ].join('\n');
}

async function main(args: string[]): Promise<void> {
  const { values } = parseArgs({ args, options: { json: { type: 'boolean' } } });
  const { scene, pieces } = await loadPieces(openPaintedScene(SCENE));
  const colours = sceneColours(scene, pieces);
  const raw = pieces.map((piece): Row => {
    const { i, kind, x0, y0, w, h, fx, fy } = piece.object;
    return {
      unit: piece.unit, id: i, kind, group: TREE_KINDS.has(kind) ? 'trees' : 'other',
      position: { x: x0, y: y0, w, h, fx, fy }, atlas: piece.atlas,
      scores: measurePiece(piece, colours(piece)),
    };
  });
  const calibration = calibrate(raw);
  const rows = scoreRows(raw, calibration).sort((a, b) => a.unit.localeCompare(b.unit) || a.id - b.id);
  const failing = rows.filter((row) => MEASURES.some((measure) => row.verdicts[measure] === 'FAIL'));
  const out = join(REPO_ROOT, OUT);
  mkdirSync(out, { recursive: true });
  const byId = new Map(pieces.map((piece) => [piece.object.i, piece]));
  const contactSheet = join(OUT, 'contact.png');
  const failingList = join(OUT, 'failures.tsv');
  writeContactSheet(join(REPO_ROOT, contactSheet), failing.map((row) => byId.get(row.id)!));
  writeFileSync(join(REPO_ROOT, failingList), `${table(failing)}\n`);
  const report = {
    scene: scene.id, alphaCutoff: ALPHA, straightRunOverPx: STRAIGHT_PX, straightTolerancePx: LINE_TOLERANCE_PX, neighbourReachPx: GAP_PX,
    goodSet: GOOD, calibration, contactSheet, failingList, total: rows.length, failing: failing.length, rows,
  };
  const json = JSON.stringify(report, null, 2);
  writeFileSync(join(out, 'pieces.json'), `${json}\n`);
  if (values.json) {
    console.log(json);
    return;
  }
  console.log(`${scene.id} at native resolution (straight runs > ${STRAIGHT_PX} px). ${rows.length} pieces, ${failing.length} flagged.`);
  console.log('Reference piece IDs', GOOD);
  console.log('Measure\tApplies to\tSamples\tGood min\tGood median\tGood max\tThreshold\tWhy');
  for (const c of calibration) {
    console.log([c.measure, c.appliesTo, c.samples, ...[c.min, c.median, c.max, c.threshold].map(format), c.why].join('\t'));
  }
  console.log(table(rows));
  console.log(`Failing list ${failingList}\nContact sheet ${contactSheet}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
  });
}
