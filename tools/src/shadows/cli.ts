/**
 * `pnpm shadows:check`: the owner's light rules L2, L10, L11 and L12 as numbers on the engine's own frames of the painted valley (public #1071).
 *
 *   pnpm shadows:check dist:/abs/path/to/game/dist [--out DIR] [--views door,bridge,pine]   takes the frames (a headless browser), then measures them
 *   pnpm shadows:check --from DIR [--out DIR] [--mark]                                                  measures frames a run already took (no browser)
 *
 * It writes shadows.json (every piece, every rule, every hour), shadows.txt (the four numbers and the table), worst.md (the ten biggest gaps of wrong or missing shadow, each with a crop at 800 pixels) and the crops,
 * and prints one line (it informs and never fails: the exit code is 0 whatever the numbers, 2 only when it could not measure): `SHADOWS CHECK <L2 %> <L10 %> <L11 %> <L12 count> <worst list path>`. The measure is measure.ts; what it is made of is in its header. Nothing here reads a private file:
 * the pieces and the sun come from the page's own record in the capture, as the occluders check's do.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { PNG } from 'pngjs';
import { captureViews, HOURS, VIEWS, type CapturedView } from './capture';
import { pieceOf, type Piece } from './geometry';
import { layersOf, markedPair, ringed, ringsOf } from './marks';
import { lumaOf, type Gray } from './image';
import { BARS, BIG_KINDS, measureView, PAIR, summarize, type Gap, type HourData, type ViewData, type ViewResult } from './measure';

const usage = 'usage: pnpm shadows:check <https://.../play/ | dist:/abs/path/to/game/dist> | --from DIR   [--out DIR] [--views door,bridge,pine] [--mark]';

function readPng(path: string): PNG {
  return PNG.sync.read(readFileSync(path));
}

/** A capture folder's record of one view, with its frames read as luma (the plates' only at the two hours that need them). */
export function loadView(dir: string, name: string): { data: ViewData; rec: CapturedView } {
  const rec = JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8')) as CapturedView;
  const frame = { w: rec.size[0], h: rec.size[1] };
  const hours: HourData[] = rec.hours.map((h) => {
    const pieces = h.pieces.map((r) => pieceOf(r)).filter((p): p is Piece => !!p);
    const gray = (tag: string): Gray => lumaOf(readPng(join(dir, `${name}-${h.minute}-${tag}.png`)));
    const nPng = PAIR.includes(h.minute) ? readPng(join(dir, `${name}-${h.minute}-N.png`)) : undefined;
    return { minute: h.minute, pageMinute: h.pageMinute, pieces, C: gray('C'), K: gray('K'), N: nPng ? lumaOf(nPng) : undefined, Nrgb: nPng };
  });
  return { data: { name, frame, zoom: rec.zoom, sun: rec.sun, hours }, rec };
}

/** What each class of the picture found in a view, one line a class. */
function classLines(res: ViewResult, rings: Gap[]): string {
  const gaps = res.gaps ?? [];
  const cut = { ground: BARS.ringMin, small: BARS.smallMin, tree: BARS.treeMin } as const;
  const line = (c: Gap['cls'], what: string): string => {
    const mine = gaps.filter((g) => g.cls === c);
    return `${what}: ${mine.length} gaps, ${mine.filter((g) => g.area >= cut[c]).length} over the cut-off of ${cut[c]} px, ${rings.filter((g) => g.cls === c).length} ringed`;
  };
  const sh = res.ground.filter((p) => p.shadow).length;
  const material = res.ground.filter((p) => !p.shadow);
  const small = res.rows.filter((r) => r.counted && !r.tree && !r.mass && !BIG_KINDS.has(r.objKind ?? '') && r.height <= BARS.smallHeight);
  const read = small.filter((r) => r.L2 !== 'na' || r.L10 !== 'na' || r.L11 !== 'na');
  const failing = small.filter((r) => r.failed.length > 0);
  return [
    `${line('ground', 'ground shadow')} (${sh} patches of dark ground at both hours; ${material.length} more read as a change of material and are not counted)`,
    `${line('small', 'small standing pieces')} (${small.length} in the view, ${read.length} read by a rule, ${failing.length} fail one: ${failing.map((r) => r.name).join(', ') || 'none'})`,
    line('tree', 'trees'),
    `canopy dark, INFO only (not counted, not ringed, in no verdict; the owner, 30.11: a tree with a dark top is not a shadow): ${res.canopy.length} patches, ${res.canopy.reduce((a, c) => a + c.px, 0)} px`,
  ].join('\n');
}

const pct = (a: { pass: number; of: number }): string => (a.of ? `${Math.round((100 * a.pass) / a.of)}%` : 'n/a');

/** A frame cropped to a window and scaled (nearest) by `scale`. */
function panel(png: PNG, box: { x0: number; y0: number; x1: number; y1: number }, scale: number): PNG {
  const w = Math.max(1, Math.round((box.x1 - box.x0) * scale));
  const h = Math.max(1, Math.round((box.y1 - box.y0) * scale));
  const out = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = Math.min(png.width - 1, box.x0 + Math.floor(x / scale));
      const sy = Math.min(png.height - 1, box.y0 + Math.floor(y / scale));
      const si = (sy * png.width + sx) * 4;
      const di = (y * w + x) * 4;
      out.data[di] = png.data[si]!;
      out.data[di + 1] = png.data[si + 1]!;
      out.data[di + 2] = png.data[si + 2]!;
      out.data[di + 3] = 255;
    }
  }
  return out;
}

/** The crop of a gap at 10:00 and 16:00, side by side, no wider than 800 pixels, its rings drawn on (magenta stays, cyan does not move, yellow off the sun's direction). */
function cropOf(dir: string, view: string, gap: Gap, frame: { w: number; h: number }): PNG {
  let x0 = frame.w;
  let y0 = frame.h;
  let x1 = 0;
  let y1 = 0;
  for (const i of [...gap.stay, ...gap.still, ...gap.stray]) {
    const x = i % frame.w;
    const y = Math.floor(i / frame.w);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const box = { x0: Math.max(0, x0 - 40), y0: Math.max(0, y0 - 40), x1: Math.min(frame.w, x1 + 41), y1: Math.min(frame.h, y1 + 41) };
  const scale = Math.min(4, 396 / (box.x1 - box.x0), 400 / (box.y1 - box.y0));
  const layers = layersOf([gap], frame.w, frame.h);
  const a = panel(ringed(readPng(join(dir, `${view}-${PAIR[0]}-C.png`)), layers), box, scale);
  const b = panel(ringed(readPng(join(dir, `${view}-${PAIR[1]}-C.png`)), layers), box, scale);
  const out = new PNG({ width: a.width + 4 + b.width, height: Math.max(a.height, b.height) });
  out.data.fill(40);
  PNG.bitblt(a, out, 0, 0, a.width, a.height, 0, 0);
  PNG.bitblt(b, out, 0, 0, b.width, b.height, a.width + 4, 0);
  return out;
}

const cell = (v: string): string => (v === 'pass' ? 'ok' : v === 'fail' ? 'FAIL' : '-');

function table(results: readonly ViewResult[]): string {
  const lines = ['view    piece                       foot         L2    L10   L11   L12   stays  severity'];
  for (const r of results) {
    for (const p of r.rows) {
      lines.push(`${r.view.padEnd(7)} ${(p.name + (p.kind === 'figure' ? ' (control)' : p.kind === 'kit' ? ' (kit)' : p.mass ? ' (mass)' : p.tree ? ' (tree)' : '')).padEnd(27)} ${`${p.foot[0]},${p.foot[1]}`.padEnd(12)} ${cell(p.L2).padEnd(5)} ${cell(p.L10).padEnd(5)} ${cell(p.L11).padEnd(5)} ${cell(p.L12).padEnd(5)} ${String(p.stays).padStart(6)} ${String(p.severity).padStart(9)}`);
    }
  }
  return lines.join('\n');
}

export async function run(argv: string[]): Promise<{ line: string; worstPath: string }> {
  const parsed = parseArgs({ args: argv, allowPositionals: true, options: { out: { type: 'string' }, from: { type: 'string' }, views: { type: 'string' }, mark: { type: 'boolean' } } });
  const out = resolve(parsed.values.out ?? '.scratch/shadows-out');
  const names = (parsed.values.views ?? VIEWS.map((v) => v.name).join(',')).split(',').filter(Boolean);
  let dir = parsed.values.from ? resolve(parsed.values.from) : '';
  if (!dir) {
    const target = parsed.positionals[0];
    if (!target) throw new Error(usage);
    dir = join(out, 'frames');
    await captureViews(target, dir, VIEWS.filter((v) => names.includes(v.name)), HOURS);
  }
  rmSync(join(out, 'crops'), { recursive: true, force: true });
  mkdirSync(join(out, 'crops'), { recursive: true });
  const results: ViewResult[] = [];
  const frames = new Map<string, { w: number; h: number }>();
  const gapsOf = new Map<string, Gap[]>();
  for (const name of names) {
    if (!existsSync(join(dir, `${name}.json`))) throw new Error(`no capture of view ${name} in ${dir}`);
    const { data } = loadView(dir, name);
    frames.set(name, data.frame);
    const res = measureView(data, { keep: true });
    gapsOf.set(name, res.gaps ?? []);
    const rings = ringsOf(res.gaps ?? []);
    if (parsed.values.mark) {
      mkdirSync(join(out, 'marks'), { recursive: true });
      const at = (min: number) => readPng(join(dir, `${name}-${min}-C.png`));
      writeFileSync(join(out, 'marks', `${name}.png`), PNG.sync.write(markedPair(at(PAIR[0]), at(PAIR[1]), layersOf(rings, data.frame.w, data.frame.h))));
      const share = (g: Gap): string => `${g.area} px (${((100 * g.area) / (data.frame.w * data.frame.h)).toFixed(2)}% of the frame): dark that stays ${g.stay.length}, does not move ${g.still.length}, off the sun ${g.stray.length}`;
      writeFileSync(join(out, 'marks', `${name}.txt`), `${rings.map((g, k) => `${k + 1}. ${g.name}${g.tree ? ' (tree)' : ''} at ${g.foot.join(',')}: ${share(g)}`).join('\n') || 'no gap over the cut-off'}\n${classLines(res, rings)}\n`);
    }
    res.maps = undefined;
    res.gaps = undefined;
    results.push(res);
  }
  const sum = summarize(results);
  const ranked = [...gapsOf].flatMap(([view, gs]) => gs.map((g) => ({ view, g }))).sort((a, b) => b.g.area - a.g.area).slice(0, 10);
  const worstLines = [
    '# Worst gaps',
    '',
    'The biggest area of wrong or missing shadow first (dark that stays, dark that does not move, dark off the sun, dark no piece owns), not the count of pieces. Crops: 10:00 left, 16:00 right; magenta stays, cyan does not move, yellow off the sun.',
    '',
  ];
  ranked.forEach(({ view, g }, k) => {
    const file = `crops/${String(k + 1).padStart(2, '0')}-${view}-${g.name.replace(/[^a-z0-9]+/gi, '-')}.png`;
    writeFileSync(join(out, file), PNG.sync.write(cropOf(dir, view, g, frames.get(view)!)));
    const row = results.find((r) => r.view === view)!.rows.find((r) => r.name === g.name);
    worstLines.push(`${k + 1}. **${view} ${g.name}${g.tree ? ' (tree)' : ''}** at ${g.foot.join(',')}: ${g.area} px (${Math.round(g.area / 9)} art px); stays ${g.stay.length}, does not move ${g.still.length}, off the sun ${g.stray.length}${row ? `; failed ${row.failed.join(', ') || '-'}` : ''}; ![](${file})`);
  });
  const text = [
    `L2  a cast is present        ${pct(sum.L2)}  (${sum.L2.pass} of ${sum.L2.of} pieces that could be read)`,
    `L10 the shadow moves         ${pct(sum.L10)}  (${sum.L10.pass} of ${sum.L10.of})`,
    `L11 one sun                  ${pct(sum.L11)}  (${sum.L11.pass} of ${sum.L11.of})`,
    `L12 nothing dark stays       ${sum.L12.fail} pieces fail, of ${sum.L12.of} that are not trees  (trees: ${sum.L12.trees} of ${sum.L12.treesOf}, listed here and ringed in the pictures)`,
    `plate trees: ${sum.treesScored.all} in the spots, ${sum.treesScored.inView} with the foot in view; read by L2 ${sum.treesScored.L2}, L10 ${sum.treesScored.L10}, L11 ${sum.treesScored.L11}`,
    `pieces counted ${sum.pieces}; read by no rule ${sum.unmeasurable}; straight plate cuts the detector took out (not validated) ${sum.joins}; dark regions no piece owns ${sum.orphans}`,
    ...results.flatMap((r) => r.warnings.map((w) => `warning (${r.view}): ${w}`)),
    '',
    table(results),
  ].join('\n');
  writeFileSync(join(out, 'shadows.txt'), `${text}\n`);
  writeFileSync(join(out, 'shadows.json'), JSON.stringify({ summary: sum, views: results }, null, 1));
  writeFileSync(join(out, 'worst.md'), `${worstLines.join('\n')}\n`);
  console.log(text);
  const worstPath = relative(process.cwd(), join(out, 'worst.md'));
  const line = `SHADOWS CHECK ${pct(sum.L2)} ${pct(sum.L10)} ${pct(sum.L11)} ${sum.L12.fail} ${worstPath}`;
  console.log(`\n${line}`);
  return { line, worstPath };
}

if (process.argv[1]?.endsWith('shadows/cli.ts')) {
  run(process.argv.slice(2)).then(
    () => process.exit(0),
    (e) => {
      console.error((e as Error).message);
      process.exit(2);
    },
  );
}
