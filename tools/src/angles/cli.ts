/**
 * pnpm valley:angles [--print]
 *   Writes docs/design/VALLEY_ANGLES.md and VALLEY_ANGLES.json from the content and the kit and prints the summary line.
 *   With --print it writes nothing and prints the summary and the measured rows.
 * pnpm valley:angles --measure <png> [--frames N]
 *   Reads the camera pitch of one picture that is, or has, a flat round feature (a ring, a pit, a test card's disc): the way to
 *   find out what a generator drew when it was asked for 35 or 50 degrees. Frame 1 of N when the picture is a sheet.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { runCheck } from '../check';
import { REPO_ROOT } from '../load';
import { readPng } from '../pngcache';
import { MD_PATH, JSON_PATH, buildAngles, renderJson, renderMarkdown, summaryLine, RANGE, verdictOf } from './valley-angles';
import { maskOf, readFlatRound } from './ruler';

const args = process.argv.slice(2);
const mi = args.indexOf('--measure');
if (mi >= 0) {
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
