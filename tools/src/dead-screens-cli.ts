/**
 * pnpm valley:deadmap [--dir <scene folder>] [--out <folder>]
 *
 * The valley's dead screens (public #1028, F8), offline, on public data only: the painted scene `game/painted/valley-blk2x3.json` names, which `pnpm bundle`
 * places at `game/public/painted/valley-blk2x3/` (`--dir` points elsewhere). The numbers and the formula are in dead-screens.ts. This file reads the pictures and
 * the scene, composes the valley's day picture from the unit layers (ground, then the walls' alpha, then every placed object from its unit's sheet, by foot row),
 * and writes to `.scratch/f8/` (never git): `heat.png` (emptiness over the valley, the route and the ten picks), `windows.csv` (every window), `table.md` (the
 * ten emptiest screens on the route) and `crops/NN-<x>-<y>.png` (each of the ten, 640 x 360). Needs `ffmpeg` on the PATH, which decodes the layers' webp.
 *
 * The route is read from the opening e2e (game/e2e/opening.ts, steps 2 to 6): the wake at the map's `spawn`, the keystone, the old bridge, then the town square
 * (slots `core/keystone`, `core/old-bridge`, `core/town-square` of content/core/map.json). Between two waypoints it is the shortest four-way walk over the map's
 * open tiles with the bridge's tiles opened (as mended). The scene lies at tile (1, 1) of that map, one ring round it (game/src/painted-presence.ts `baseOf`).
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { PNG } from 'pngjs';
import {
  STRIDE,
  WINDOW_H,
  WINDOW_W,
  alphaOver,
  cellsIn,
  cellsInWindow,
  centreOf,
  crop,
  edgeDensity,
  emptiest,
  emptiness,
  lumaSpread,
  objectsIn,
  onRoute,
  pathTiles,
  shortestPath,
  windowGrid,
  type Win,
} from './dead-screens';
import { REPO_ROOT } from './load';
import type { Rgba } from './painted-golden';

interface Layer { name: string; file: string; w: number; h: number }
interface Unit { ux: number; uy: number; x: number; y: number; w: number; h: number; layers: Layer[] }
interface SceneObject { i: number; kind: string; x0: number; y0: number; fx: number; fy: number; w: number; h: number }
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
    spawn: { x: number; y: number };
    slots: Slot[];
    plan: { paths: { id: string; via: [number, number][] }[] };
  };
}

/** the scene's one ring of tiles round it in the map */
const RING = 1;

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
}

/** A webp layer as RGBA, decoded by ffmpeg. */
function decodeWebp(file: string, w: number, h: number): Rgba {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: w * h * 4 + 1024 });
  if (r.status !== 0 || r.stdout.length !== w * h * 4) throw new Error(`ffmpeg could not decode ${file} as ${w} x ${h}: ${String(r.stderr)}`);
  return { width: w, height: h, data: new Uint8Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length) };
}

/** The valley's day picture from its unit layers. */
function compose(dir: string, scene: Scene): Rgba {
  const out: Rgba = { width: scene.width, height: scene.height, data: new Uint8Array(scene.width * scene.height * 4) };
  const sheets = new Map<string, Rgba>();
  const layer = (u: Unit, name: string): Rgba => {
    const l = u.layers.find((x) => x.name === name);
    if (!l) throw new Error(`unit ${u.ux},${u.uy} has no ${name} layer`);
    let img = sheets.get(l.file);
    if (!img) sheets.set(l.file, (img = decodeWebp(join(dir, l.file), l.w, l.h)));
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

/** The opening's walk in painted px: wake, keystone, bridge, town square. */
function openingRoute(map: MapFile['map']): { px: [number, number][]; tiles: [number, number][] } {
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
  const stops: [number, number][] = [[map.spawn.x, map.spawn.y], firstOpen(slot('core/keystone')), firstOpen(bridge), firstOpen(slot('core/town-square'))];
  const tiles: [number, number][] = [];
  for (let i = 0; i + 1 < stops.length; i++) {
    const leg = shortestPath(stops[i]!, stops[i + 1]!, size, open);
    if (!leg) throw new Error(`no walk from ${stops[i]!.join(',')} to ${stops[i + 1]!.join(',')}`);
    tiles.push(...leg);
  }
  const px = tiles.map(([x, y]) => [(x - RING + 0.5) * 64, (y - RING + 0.5) * 64] as [number, number]);
  return { px, tiles };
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
  const dir = resolve(arg('dir', join(REPO_ROOT, 'game', 'public', 'painted', 'valley-blk2x3')));
  const out = resolve(arg('out', join(REPO_ROOT, '.scratch', 'f8')));
  const scene = JSON.parse(readFileSync(join(dir, 'scene.json'), 'utf8')) as Scene;
  const { map } = JSON.parse(readFileSync(join(REPO_ROOT, 'content', 'core', 'map.json'), 'utf8')) as MapFile;
  mkdirSync(join(out, 'crops'), { recursive: true });

  const img = compose(dir, scene);
  writePng(join(out, 'valley-day.png'), img);

  const wins = windowGrid(scene.width, scene.height);
  const spread = wins.map((w) => lumaSpread(img, w));
  const edges = wins.map((w) => edgeDensity(img, w));
  const objects = wins.map((w) => objectsIn(scene.objects, w));
  const empty = emptiness(spread, edges, objects);

  const route = openingRoute(map);
  const pathCells = map.plan.paths.flatMap((p) => pathTiles(p.via)).map(([x, y]) => [x - RING, y - RING] as [number, number]);
  const rows: Row[] = wins.map((win, i) => {
    const c = cellsIn(scene.cells, scene.cell, win);
    return {
      win,
      empty: empty[i]!,
      spread: spread[i]!,
      edges: edges[i]!,
      objects: objects[i]!,
      path: cellsInWindow(pathCells, scene.cell, win) >= 2,
      river: c.water >= 2,
      wall: c.wall >= 2,
      walkable: c.total ? Math.round((1000 * c.walkable) / c.total) / 10 : 0,
      onRoute: onRoute(win, route.px),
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
    const tx = cx / 64 + RING;
    const ty = cy / 64 + RING;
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
    table.push(`| ${k + 1} | ${r.win.col},${r.win.row} | ${r.win.x},${r.win.y} | ${Math.floor(cx / 64) + RING},${Math.floor(cy / 64) + RING} | ${r.empty} | ${r.spread} | ${r.edges} | ${r.objects} | ${crossing(r)} | ${r.walkable} | ${nearest(r.win)} | ${name} |`);
  });
  const sortedAll = [...rows].sort((a, b) => b.empty - a.empty);
  const med = (v: number[]): number => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!;
  const head = [
    `# The valley's dead screens (F8)`,
    '',
    `${rows.length} windows of ${WINDOW_W} x ${WINDOW_H} painted px, every ${STRIDE} px, over ${scene.width} x ${scene.height}; ${onWalk.length} of them on the opening's walk.`,
    `Emptiness = 100 x mean(1 - rank(spread), 1 - rank(edges), 1 - rank(objects)), rank = percentile among all ${rows.length} windows (see tools/src/dead-screens.ts).`,
    `Route: wake (spawn ${map.spawn.x},${map.spawn.y}) - keystone - old bridge - town square, ${route.tiles.length} tiles; a window is on it when a step lies within ${STRIDE / 2} px of its centre.`,
    `The ten are ten places: a window within 320 px of a higher one is skipped. Whole valley: median spread ${med(spread)}, median edges ${med(edges)}, median objects ${med(objects)}; the emptiest window of all is ${sortedAll[0]!.win.x},${sortedAll[0]!.win.y} at ${sortedAll[0]!.empty}.`,
    '',
  ];
  writeFileSync(join(out, 'table.md'), `${[...head, ...table].join('\n')}\n`);

  // the heat map: the day picture at half size, each window's emptiness over the 160 x 160 block round its centre, the route, the ten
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
  for (const r of rows) {
    const [cx, cy] = centreOf(r.win);
    paint(cx - STRIDE / 2, cy - STRIDE / 2, cx + STRIDE / 2, cy + STRIDE / 2, heat(r.empty), 0.55);
  }
  for (const [x, y] of route.px) paint(x - 6, y - 6, x + 6, y + 6, [255, 255, 255], 0.95);
  top.forEach((r) => {
    const [cx, cy] = centreOf(r.win);
    const b = STRIDE / 2;
    for (const [x0, y0, x1, y1] of [[cx - b, cy - b, cx + b, cy - b + 8], [cx - b, cy + b - 8, cx + b, cy + b], [cx - b, cy - b, cx - b + 8, cy + b], [cx + b - 8, cy - b, cx + b, cy + b]] as const) paint(x0, y0, x1, y1, [255, 0, 255], 1);
  });
  writePng(join(out, 'heat.png'), hm);

  console.log(readFileSync(join(out, 'table.md'), 'utf8'));
  console.log(`wrote ${out}: heat.png, windows.csv, table.md, valley-day.png, crops/ (${top.length})`);
}

main();
