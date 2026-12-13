/**
 * pnpm valley:angles [--print]
 *   Writes docs/design/VALLEY_ANGLES.md and VALLEY_ANGLES.json from the content and the kit and prints the summary line.
 *   With --print it writes nothing and prints the summary and the measured rows.
 * pnpm valley:angles --measure <png> [--frames N]
 *   Reads the camera pitch of one picture that is, or has, a flat round feature (a ring, a pit, a test card's disc): the way to
 *   find out what a generator drew when it was asked for 35 or 50 degrees. Frame 1 of N when the picture is a sheet.
 *   Reads the ALPHA only: a picture with every pixel opaque (a video frame) gets a warning, not a trusted number.
 * pnpm valley:angles --video <clip> [--ring | --invert] [--init cx,cy,a,b] [--every N] [--json]
 *   Reads the camera pitch of a video: every 8th frame, an ellipse fitted to the edge points in an annulus around the ring or the
 *   platform's top edge, two outlier rounds (tools/src/angles/annulus.ts). Raw and calibrated numbers, the frames kept and dropped.
 *   --ring: the start ellipse is the saturated bright ring; default: the lit platform (--invert: a dark one); --init: by hand, in
 *   pixels of the frame (centre x, centre y, semi-long, semi-short). Exit 1 when no frame gives a fit: a pale ring needs a hand fit.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { runCheck } from '../check';
import { REPO_ROOT } from '../load';
import { readPng } from '../pngcache';
import { MD_PATH, JSON_PATH, buildAngles, renderJson, renderMarkdown, summaryLine, RANGE, verdictOf } from './valley-angles';
import { maskOf, readFlatRound } from './ruler';
import { METHOD, readFrames, type Ellipse, type StartMode } from './annulus';
import { sampleFrames } from './video';

const args = process.argv.slice(2);
const mi = args.indexOf('--measure');
const vi = args.indexOf('--video');

/** True when every pixel of the (first frame of the) picture is opaque: the alpha ruler then has nothing to read. */
function opaque(rgba: Uint8Array | Buffer, width: number, height: number, frames: number): boolean {
  const w = frames > 1 ? Math.floor(width / frames) : width;
  for (let y = 0; y < height; y++) for (let x = 0; x < w; x++) if (rgba[((y * width + x) << 2) + 3]! < 255) return false;
  return true;
}

/** `--init cx,cy,a,b` */
function parseInit(s: string | undefined): Ellipse | undefined {
  if (s === undefined) return undefined;
  const v = s.split(',').map(Number);
  if (v.length !== 4 || v.some((x) => !Number.isFinite(x) || x <= 0)) throw new Error('--init takes four numbers: centre x, centre y, semi-long, semi-short (pixels of the frame)');
  return { cx: v[0]!, cy: v[1]!, a: v[2]!, b: v[3]! };
}

async function video(clip: string): Promise<number> {
  const ei = args.indexOf('--every');
  const every = ei >= 0 ? Number(args[ei + 1]) : METHOD.every;
  if (!Number.isInteger(every) || every < 1) throw new Error('--every takes a whole number of frames, 1 or more');
  const ii = args.indexOf('--init');
  if (ii >= 0 && (args[ii + 1] === undefined || args[ii + 1]!.startsWith('--'))) throw new Error('--init takes four numbers: centre x, centre y, semi-long, semi-short (pixels of the frame)');
  const init = parseInit(ii >= 0 ? args[ii + 1] : undefined);
  const start: StartMode = args.includes('--ring') ? 'ring' : args.includes('--invert') ? 'platform-invert' : 'platform';
  const frames = await sampleFrames(clip, every);
  const r = readFrames(frames, { init, start });
  if (r === null) {
    console.log(`no fit: none of ${frames.length} frames gave an ellipse that passes the filters (${init ? 'start ellipse by hand' : `start from the ${start === 'ring' ? 'saturated ring' : 'lit platform'}`}). A pale ring needs a hand fit (good to about 2 degrees): pass --init cx,cy,a,b.`);
    return 1;
  }
  if (args.includes('--json')) {
    console.log(JSON.stringify({ clip, raw: +r.raw.toFixed(2), calibrated: +r.calibrated.toFixed(2), bias: r.bias, spread: r.spread.map((x) => +x.toFixed(2)), tried: r.tried, kept: r.kept, dropped: r.dropped, rms: +r.rms.toFixed(2), start: r.start, warn: r.warn }));
    return 0;
  }
  const verdict = verdictOf(r.calibrated, 0, RANGE);
  const what = init ? 'the ellipse given by hand' : start === 'ring' ? 'the saturated ring' : 'the edge of the lit platform';
  console.log(`pitch ${r.raw.toFixed(1)} raw, ${r.calibrated.toFixed(1)} calibrated (minus ${r.bias} of the method's own bias), middle half ${r.spread[0].toFixed(1)}-${r.spread[1].toFixed(1)}, ${r.kept} of ${r.tried} frames kept (median rms ${r.rms.toFixed(2)} px), read from ${what}, ${verdict} the range ${RANGE.lo}-${RANGE.hi}`);
  const d = r.dropped;
  const why = [d.noStart && `${d.noStart} without a start ellipse`, d.noFit && `${d.noFit} without a fit (under ${METHOD.minPoints} edge points)`, d.tilt && `${d.tilt} tilted over ${METHOD.maxTilt} deg`, d.major && `${d.major} with a long axis over ${METHOD.majorBand * 100}% off the median`].filter(Boolean);
  if (why.length > 0) console.log(`  dropped: ${why.join(', ')}`);
  if (r.start) console.log(`  start ellipse (first frame): centre ${r.start.cx.toFixed(0)},${r.start.cy.toFixed(0)} semi-axes ${r.start.a.toFixed(0)} and ${r.start.b.toFixed(0)}`);
  for (const w of r.warn) console.log(`  warning: ${w}`);
  console.log('Valid for a flat round thing seen level, or a platform\'s top edge; a ring pale against its floor gives no fit and needs a hand fit.');
  return 0;
}

if (vi >= 0) {
  const clip = args[vi + 1];
  if (clip === undefined) {
    console.error('usage: pnpm valley:angles --video <clip> [--ring | --invert] [--init cx,cy,a,b] [--every N] [--json]');
    process.exit(2);
  }
  video(clip).then(
    (code) => process.exit(code),
    (e: unknown) => {
      console.error(e instanceof Error ? e.message : String(e));
      process.exit(2);
    },
  );
} else if (mi >= 0) {
  const file = args[mi + 1];
  if (file === undefined) {
    console.error('usage: pnpm valley:angles --measure <png> [--frames N]');
    process.exit(2);
  }
  const fi = args.indexOf('--frames');
  const frames = fi >= 0 ? Number(args[fi + 1]) : 1;
  const png = readPng(file);
  const r = readFlatRound(maskOf(png.data, png.width, png.height, frames > 1 ? { x: 0, w: Math.floor(png.width / frames) } : undefined));
  if (r === null) {
    console.log('too small or too thin to read: no flat round feature found');
    process.exit(1);
  }
  console.log(`pitch ${r.pitch.toFixed(1)} degrees, band +-${r.band}, ${verdictOf(r.pitch, r.band, RANGE)} the range ${RANGE.lo}-${RANGE.hi}${RANGE.provisional ? ' (provisional)' : ''}, fit ${r.fit.toFixed(2)}`);
  for (const w of r.warn) console.log(`  warning: ${w}`);
  if (opaque(png.data, png.width, png.height, frames)) console.log('  warning: every pixel is opaque, so this is the canvas\'s own ellipse and not a feature in the picture (a 640 x 360 frame always reads 34.2). For a video, or any frame with no cutout, use `pnpm valley:angles --video <clip>`.');
  console.log('Valid only when the picture is a flat round thing seen level (a ring, a pit, a disc): for anything with height the reading runs high.');
} else {
  const result = runCheck();
  if (!result.assembled.bundle) {
    console.error('The content does not assemble; run "pnpm check" first.');
    process.exit(1);
  }
  const x = buildAngles(result.assembled);
  if (args.includes('--print')) {
    console.log(summaryLine(x));
    for (const r of x.rows.filter((p) => p.pitch !== null)) console.log(`  ${r.sprite}: ${r.pitch} +-${r.band} (${r.verdict}, fit ${r.fit}${r.warn.length ? `; ${r.warn.join('; ')}` : ''})`);
    for (const [c, n] of Object.entries(x.byClass).sort()) console.log(`  class ${c}: ${n.sprites} sprites, ${n.placed} placements`);
  } else {
    for (const [file, text] of [[MD_PATH, renderMarkdown(x)], [JSON_PATH, renderJson(x)]] as const) {
      const abs = join(REPO_ROOT, file);
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, text);
      console.log(`wrote ${file}`);
    }
    console.log(summaryLine(x));
  }
}
