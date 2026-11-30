/**
 * pnpm valley:deadmap [--dir <scene folder>]
 *
 * The valley's dead screens (public #1028, F8), offline, on public data only: the painted scene `game/painted/valley-blk2x3.json` names, which `pnpm bundle`
 * places at `game/public/painted/valley-blk2x3/` (`--dir` points elsewhere). The numbers and the formula are in dead-screens.ts. This file reads the pictures and
 * the scene, composes the valley's day picture from the unit layers (ground, then the walls' alpha, then every placed object from its unit's sheet, by foot row),
 * and writes to `.scratch/f8/` (never git): `heat.png` (emptiness over the valley, the route and the ten picks), `windows.csv` (every window), `table.md` (the
 * ten emptiest screens on the route) and `crops/NN-<x>-<y>.png` (each of the ten, 640 x 360). Python's Pillow decodes the WebP layers.
 *
 * The route uses the west-bank opening e2e (game/e2e/opening.ts, steps 2 to 6): wake, keystone, old bridge, campfire and town square. The legs use shortest
 * four-way paths over the core map's terrain, with the bridge passable. This models the main walk between landmarks, leaving out the gathering detours.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { PNG } from 'pngjs';
import { baseOf } from '../../game/src/painted-presence';
import {
  CROSS_CELLS,
  STRIDE,
  WINDOW_H,
  WINDOW_W,
  alphaOver,
  cellsIn,
  centreOf,
  crop,
  edgeDensity,
  emptiest,
  emptiness,
  lumaSpread,
  objectsIn,
  onRoute,
  shortestPath,
  windowGrid,
  type Win,
} from './dead-screens';
import { REPO_ROOT } from './load';
import type { Rgba } from './painted-golden';
import { PAINTED_MANIFESTS, PAINTED_OUT, sha256, type Manifest } from './painted-store';

interface Layer { name: string; file: string; w: number; h: number }
interface Unit { ux: number; uy: number; x: number; y: number; w: number; h: number; layers: Layer[] }
interface SceneObject { x0: number; y0: number; fx: number; fy: number; w: number; h: number }
interface Scene {
  cell: number;
  cols: number;
  rows: number;
  width: number;
  height: number;
  cells: string[];
  objects: SceneObject[];
  tiles: { units: Unit[]; pieces: ([number, number, number] | null)[] };
}
interface Slot { id: string; x: number; y: number; w: number; h: number }
interface MapFile {
  map: {
    width: number;
    height: number;
    ground: string[];
    legend: Record<string, { solid: boolean }>;
    slots: Slot[];
  };
}

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
}

/** Pillow reads the lossless, alpha-bearing WebP tiles. */
function decodeWebp(file: string, w: number, h: number): Rgba {
  const decode = [
    'import sys',
    'from PIL import Image',
    'with Image.open(sys.argv[1]) as image:',
    '    if image.size != tuple(map(int, sys.argv[2:])): raise ValueError(f"unexpected dimensions: {image.size}")',
    '    sys.stdout.buffer.write(image.convert("RGBA").tobytes())',
  ].join('\n');
  const r = spawnSync('python3', ['-c', decode, file, String(w), String(h)], {
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: w * h * 4 + 1024,
  });
  if (r.status !== 0 || r.stdout.length !== w * h * 4) throw new Error(`Pillow could not decode ${file} as ${w} x ${h}: ${r.error?.message ?? String(r.stderr)}`);
  return { width: w, height: h, data: new Uint8Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length) };
}

/** The valley's day picture from its unit layers. */
function compose(verifiedFile: (file: string) => string, scene: Scene): Rgba {
  const out: Rgba = { width: scene.width, height: scene.height, data: new Uint8Array(scene.width * scene.height * 4) };
  const sheets = new Map<string, Rgba>();
  const layer = (u: Unit, name: string): Rgba => {
    const l = u.layers.find((x) => x.name === name);
    if (!l) throw new Error(`unit ${u.ux},${u.uy} has no ${name} layer`);
    let img = sheets.get(l.file);
    if (!img) sheets.set(l.file, (img = decodeWebp(verifiedFile(l.file), l.w, l.h)));
    return img;
  };
  for (const u of scene.tiles.units) alphaOver(out, layer(u, 'ground'), u.x, u.y);
  for (const u of scene.tiles.units) alphaOver(out, layer(u, 'walls'), u.x, u.y);
  const order = scene.objects.map((_, i) => i).sort((a, b) => scene.objects[a]!.fy - scene.objects[b]!.fy);
  for (const i of order) {
    const at = scene.tiles.pieces[i];
    const o = scene.objects[i]!;
    if (!at) continue;
    alphaOver(out, layer(scene.tiles.units[at[0]]!, 'objects'), o.x0, o.y0, [at[1], at[2]], [o.w, o.h]);
  }
  return out;
}

/** The opening's walk in core map tiles, from the west-bank phone run. */
function openingRoute(map: MapFile['map'], wake: [number, number]): [number, number][] {
  const slot = (id: string): Slot => {
    const s = map.slots.find((x) => x.id === id);
    if (!s) throw new Error(`no slot ${id} in content/core/map.json`);
    return s;
  };
  const bridge = slot('core/old-bridge');
  const inBridge = (x: number, y: number): boolean => x >= bridge.x && x < bridge.x + bridge.w && y >= bridge.y && y < bridge.y + bridge.h;
  const open = (x: number, y: number): boolean => inBridge(x, y) || map.legend[map.ground[y]![x]!]?.solid === false;
  const size: [number, number] = [map.width, map.height];
  const firstOpen = (s: Slot): [number, number] => {
    for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) if (open(x, y)) return [x, y];
    throw new Error(`no open tile in slot ${s.id}`);
  };
  const camp = slot('core/camp');
  const stops: [number, number][] = [wake, firstOpen(slot('core/keystone')), firstOpen(bridge), [camp.x + 2, camp.y + 2], firstOpen(slot('core/town-square'))];
  const tiles = [wake];
  for (let i = 0; i + 1 < stops.length; i++) {
    const leg = shortestPath(stops[i]!, stops[i + 1]!, size, open);
    if (!leg) throw new Error(`no walk from ${stops[i]!.join(',')} to ${stops[i + 1]!.join(',')}`);
    tiles.push(...leg.slice(1));
  }
  return tiles;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** emptiness 0 to 100 as a colour: blue, through yellow, to red */
function heat(e: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, e / 100));
  const stops: [number, number, number][] = [[40, 70, 190], [250, 220, 60], [225, 40, 40]];
  const [a, b, u] = t < 0.5 ? [stops[0]!, stops[1]!, t * 2] : [stops[1]!, stops[2]!, (t - 0.5) * 2];
  return [Math.round(lerp(a[0], b[0], u)), Math.round(lerp(a[1], b[1], u)), Math.round(lerp(a[2], b[2], u))];
}

function writePng(file: string, img: Rgba): void {
  const png = new PNG({ width: img.width, height: img.height });
  png.data = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.length);
  writeFileSync(file, PNG.sync.write(png));
}

interface Row {
  win: Win;
  empty: number;
  spread: number;
  edges: number;
  objects: number;
  path: boolean;
  river: boolean;
  wall: boolean;
  walkable: number;
  onRoute: boolean;
}

function main(): void {
  const manifest = JSON.parse(readFileSync(join(PAINTED_MANIFESTS, 'valley-blk2x3.json'), 'utf8')) as Manifest;
  const dir = resolve(arg('dir', join(PAINTED_OUT, manifest.scene)));
  const out = join(REPO_ROOT, '.scratch', 'f8');
  const listed = new Map(manifest.files.map((f) => [f.path, f]));
  const verifiedFile = (file: string): string => {
    const entry = listed.get(file);
    if (!entry) throw new Error(`${file} is outside the public painted manifest`);
    const path = join(dir, file);
    const bytes = readFileSync(path);
    if (bytes.length !== entry.bytes || sha256(bytes) !== entry.sha256) throw new Error(`${file} does not match the public painted manifest`);
    return path;
  };
  const scene = JSON.parse(readFileSync(verifiedFile('scene.json'), 'utf8')) as Scene;
  const { map } = JSON.parse(readFileSync(join(REPO_ROOT, 'content', 'core', 'map.json'), 'utf8')) as MapFile;
  const { pocket: { wake } } = JSON.parse(readFileSync(join(REPO_ROOT, 'content', 'core', 'pockets', 'west-bank.json'), 'utf8')) as { pocket: { wake: { x: number; y: number } } };
  const { x0, y0 } = baseOf(map, scene);
  const ground = map.ground.slice(y0, y0 + scene.rows).map((row) => row.slice(x0, x0 + scene.cols));
  mkdirSync(join(out, 'crops'), { recursive: true });

  const img = compose(verifiedFile, scene);
  const wins = windowGrid(scene.width, scene.height);
  const spread = wins.map((w) => lumaSpread(img, w));
  const edges = wins.map((w) => edgeDensity(img, w));
  const objects = wins.map((w) => objectsIn(scene.objects, w));
  const empty = emptiness(spread, edges, objects);

  const tiles = openingRoute(map, [wake.x, wake.y]);
  const route = tiles.map(([x, y]) => [(x - x0 + 0.5) * scene.cell, (y - y0 + 0.5) * scene.cell] as const);
  const cameraRoute = route.map(([x, y]) => [
    Math.max(WINDOW_W / 2, Math.min(scene.width - WINDOW_W / 2, x)),
    Math.max(WINDOW_H / 2, Math.min(scene.height - WINDOW_H / 2, y)),
  ] as const);
  const rows: Row[] = wins.map((win, i) => {
    const c = cellsIn(scene.cells, ground, scene.cell, win);
    return {
      win,
      empty: empty[i]!,
      spread: spread[i]!,
      edges: edges[i]!,
      objects: objects[i]!,
      path: c.path >= CROSS_CELLS,
      river: c.water >= CROSS_CELLS,
      wall: c.wall >= CROSS_CELLS,
      walkable: c.total ? Math.round((1000 * c.walkable) / c.total) / 10 : 0,
      onRoute: onRoute(win, cameraRoute),
    };
  });

  const onWalk = rows.filter((r) => r.onRoute);
  const top = emptiest(onWalk, 10);

  // every window, as a table
  const csv = ['col,row,x,y,emptiness,spread,edges_per_1000px,objects,path,river,wall,walkable_pct,on_route'];
  for (const r of rows) csv.push([r.win.col, r.win.row, r.win.x, r.win.y, r.empty, r.spread, r.edges, r.objects, +r.path, +r.river, +r.wall, r.walkable, +r.onRoute].join(','));
  writeFileSync(join(out, 'windows.csv'), `${csv.join('\n')}\n`);

  // the ten, each as one crop, and the table
  const nearest = (win: Win): string => {
    const [cx, cy] = centreOf(win);
    const tx = cx / scene.cell + x0;
    const ty = cy / scene.cell + y0;
    let best = '';
    let dist = Infinity;
    for (const s of map.slots) {
      const d = Math.hypot(s.x + s.w / 2 - tx, s.y + s.h / 2 - ty);
      if (d < dist) { dist = d; best = s.id.replace('core/', ''); }
    }
    return `${best} (${dist.toFixed(1)} tiles)`;
  };
  const crossing = (r: Row): string => [r.path && 'path', r.river && 'river', r.wall && 'wall'].filter(Boolean).join(' + ') || '-';
  const table = [
    '| # | window (col,row) | top-left px | centre tile | emptiness | spread | edges / 1,000 px | objects | crosses | walkable % | nearest slot | crop |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  top.forEach((r, k) => {
    const name = `crops/${String(k + 1).padStart(2, '0')}-${r.win.x}-${r.win.y}.png`;
    writePng(join(out, name), crop(img, r.win));
    const [cx, cy] = centreOf(r.win);
    table.push(`| ${k + 1} | ${r.win.col},${r.win.row} | ${r.win.x},${r.win.y} | ${Math.floor(cx / scene.cell) + x0},${Math.floor(cy / scene.cell) + y0} | ${r.empty} | ${r.spread} | ${r.edges} | ${r.objects} | ${crossing(r)} | ${r.walkable} | ${nearest(r.win)} | ${name} |`);
  });
  const sortedAll = [...rows].sort((a, b) => b.empty - a.empty);
  const med = (v: number[]): number => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!;
  const head = [
    `# The valley's dead screens (F8)`,
    '',
    `${rows.length} windows of ${WINDOW_W} x ${WINDOW_H} painted px over ${scene.width} x ${scene.height}, at a ${STRIDE} px stride with the last window aligned to each far edge. ${onWalk.length} of them lie along the opening walk.`,
    `Emptiness = 100 x mean(1 - rank(spread), 1 - rank(edges), 1 - rank(objects)), rank = percentile among all ${rows.length} windows (see tools/src/dead-screens.ts).`,
    `Route from the opening e2e, steps 2–6. West-bank wake (${wake.x},${wake.y}) → keystone → old bridge → campfire → town square. The ${route.length} tile centres give camera centres clamped to the block. Windows qualify within ${STRIDE / 2} px on each axis.`,
    `Heat colours run blue (0), yellow (50) and red (100). White dots mark the walk and magenta outlines mark the ten picks.`,
    `The whole valley has a median spread of ${med(spread)}, median edge density of ${med(edges)} and median object count of ${med(objects)}. Its highest emptiness score is ${sortedAll[0]!.empty} at (${sortedAll[0]!.win.x},${sortedAll[0]!.win.y}).`,
    '',
  ];
  writeFileSync(join(out, 'table.md'), `${[...head, ...table].join('\n')}\n`);

  // The heat map colours each point by the nearest sample centre on the grid.
  const half = 2;
  const hm: Rgba = { width: Math.ceil(scene.width / half), height: Math.ceil(scene.height / half), data: new Uint8Array(Math.ceil(scene.width / half) * Math.ceil(scene.height / half) * 4) };
  for (let y = 0; y < hm.height; y++) {
    for (let x = 0; x < hm.width; x++) {
      const s = (y * half * scene.width + x * half) * 4;
      const l = 0.299 * img.data[s]! + 0.587 * img.data[s + 1]! + 0.114 * img.data[s + 2]!;
      const d = (y * hm.width + x) * 4;
      hm.data[d] = hm.data[d + 1] = hm.data[d + 2] = Math.round(l * 0.6);
      hm.data[d + 3] = 255;
    }
  }
  const paint = (x0: number, y0: number, x1: number, y1: number, rgb: readonly [number, number, number], a: number): void => {
    for (let y = Math.max(0, Math.floor(y0 / half)); y < Math.min(hm.height, Math.ceil(y1 / half)); y++) {
      for (let x = Math.max(0, Math.floor(x0 / half)); x < Math.min(hm.width, Math.ceil(x1 / half)); x++) {
        const d = (y * hm.width + x) * 4;
        for (let k = 0; k < 3; k++) hm.data[d + k] = Math.round(rgb[k]! * a + hm.data[d + k]! * (1 - a));
      }
    }
  };
  const columns = wins.at(-1)!.col + 1;
  const midpoint = (a: number, b: number): number => (a + b) / 2;
  const areas = rows.map((r, i) => {
    const [cx, cy] = centreOf(r.win);
    return [
      r.win.col > 0 ? midpoint(cx, centreOf(wins[i - 1]!)[0]) : 0,
      r.win.row > 0 ? midpoint(cy, centreOf(wins[i - columns]!)[1]) : 0,
      r.win.col + 1 < columns ? midpoint(cx, centreOf(wins[i + 1]!)[0]) : scene.width,
      i + columns < wins.length ? midpoint(cy, centreOf(wins[i + columns]!)[1]) : scene.height,
    ] as const;
  });
  rows.forEach((r, i) => paint(...areas[i]!, heat(r.empty), 0.55));
  for (const [x, y] of route) paint(x - 6, y - 6, x + 6, y + 6, [255, 255, 255], 0.95);
  top.forEach((r) => {
    const [left, top, right, bottom] = areas[r.win.row * columns + r.win.col]!;
    for (const rect of [[left, top, right, top + 8], [left, bottom - 8, right, bottom], [left, top, left + 8, bottom], [right - 8, top, right, bottom]] as const) paint(...rect, [255, 0, 255], 1);
  });
  writePng(join(out, 'heat.png'), hm);

  console.log(readFileSync(join(out, 'table.md'), 'utf8'));
  console.log(`wrote ${out}: heat.png, windows.csv, table.md, crops/ (${top.length})`);
}

main();
