/**
 * The scripted first hour: a built game played with real keys from a waking place for 16 minutes, the first
 * night's hunts among them, and read against the bars of ./bars.json.
 *
 *   E2E_GPU=1|E2E_SOFT=1 pnpm play:first-hour [--dist DIR] [--pocket core/west-bank|core/slid-bank|core/north-meadow] [--race NAME] [--out DIR]
 *
 * The runner knows only what the screen shows: it goes to a spark of the task inside the view and to what offers itself under the act key, and
 * with neither it wanders. It reads no meaning into words, so it says what the screen gave and never what a person would have done.
 *
 * What it cannot see: a sound (a press answered by a sound alone counts as unanswered), and whether words are understood. "Safe ground is pointed
 * at" is read from the page: whatever shows the way to safety carries `data-points="safe"`.
 *
 * Known reds are held by name in ./known.json with their number and who mends them; one that grows worse than its number speaks again, and a
 * line is taken out when its mend is in. Two runs of one build differ (the game runs on its own clock), so a number moves by some seconds.
 *
 * `--out` keeps run.json (every look), report.txt, a picture of each of the first hunts and the end; without it a new folder under the
 * system's temp folder.
 * Exit codes: 0 every bar held or every red named, 1 a red nobody holds, 2 bad use, 3 no verdict (the browser failed, or the runner hardly walked).
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Browser, sleep } from '../../../game/e2e/cdp';
import { buildFault, serve } from '../../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../../game/e2e/viewports';
import { FreeWalk } from '../../../game/e2e/walk';
import { seedQuery, WAKE_SEEDS, type WakePocket } from '../../../game/e2e/wakes';
import { NEXT, SHIFT, WATCH } from './in-page';
import { deaths, judge, report, tilesWalked, type Bars, type Frame, type Known, type Run } from './judge';

/** How long one run plays, ms. */
export const PLAY_MS = 16 * 60_000;
/** Under this many tiles the runner stood still, and a run that saw nothing has no verdict. */
export const MIN_TILES = 20;
/** Two minutes in, a runner that has walked fewer tiles than this is stopped: it would only spend the time. */
const EARLY = { ms: 120_000, tiles: 8 };
const USAGE = 'usage: E2E_GPU=1 pnpm play:first-hour [--dist DIR] [--pocket NAME] [--race NAME] [--out DIR]';

export interface Args { dist: string; pocket: WakePocket; race: string; out?: string }

export function parseArgs(argv: readonly string[]): Args | string {
  const a: Args = { dist: resolve('game/dist'), pocket: 'core/west-bank', race: 'Human' };
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i]!, v = argv[i + 1];
    if (!v) return `bad use: ${k}\n${USAGE}`;
    if (k === '--dist') a.dist = resolve(v);
    else if (k === '--out') a.out = resolve(v);
    else if (k === '--race') a.race = v;
    else if (k === '--pocket' && Object.hasOwn(WAKE_SEEDS, v)) a.pocket = v as WakePocket;
    else return `bad use: ${k} ${v}\n${USAGE}`;
  }
  const fault = buildFault(a.dist);
  return fault ? `bad use: ${fault}` : a;
}

const readJson = <T,>(f: string): T => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8')) as T;

interface Step { path: [number, number][]; face?: 'up' | 'down' | 'left' | 'right'; goal?: [number, number] }

/** Plays one run and hands back what was seen. `say` gets a line when the runner is stopped early. */
export async function play(a: Args, out: string, say: (line: string) => void): Promise<Run> {
  const run: Run = { frames: [], acts: [], keys: [] };
  let roll = 7;
  const rnd = (n: number): number => (roll = (roll * 48271) % 2147483647) % n;
  const browser = await Browser.launch();
  let server: Awaited<ReturnType<typeof serve>>['server'] | undefined;
  try {
    const served = await serve(a.dist);
    server = served.server;
    const page = await browser.newPage(DESKTOP_1080);
    await page.goto(`${served.url}?debug${seedQuery(a.pocket)}`);
    await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 60_000);
    await page.tap('.title-screen button', 'New game');
    await page.tap('.card.race', a.race);
    await page.tap('.title-screen button', 'Wake up');
    await page.waitFor('!!window.__game.session && window.__game.session.started', 'the character to wake', 20_000);
    await page.eval(WATCH);
    const walk = new FreeWalk(page, false);
    const drain = async (): Promise<Frame[]> => {
      const r = await page.eval<Run>(`(() => { const r = window.__fh, o = { frames: r.f, acts: r.acts, keys: r.keys }; r.f = []; r.acts = []; r.keys = []; return o; })()`);
      for (const f of r.frames) run.frames.push(f);
      run.acts.push(...r.acts);
      run.keys.push(...r.keys);
      return r.frames;
    };
    /** Reads a box for a second, then goes on: the act key in a talk (its first choice holds the focus), Enter for a name, Escape for any other window. */
    const readBox = async (): Promise<boolean> => {
      if (!(await page.eval<boolean>(`!!document.querySelector('#ui > .layer, .dialog')`))) return false;
      await sleep(1000);
      await page.press(await page.eval<string>(`document.querySelector('#ui > .layer input') ? 'Enter' : document.querySelector('.dialog') ? 'Space' : 'Escape'`));
      return true;
    };
    const tried: string[] = [];
    const began = Date.now();
    let shots = 0, checked = false;
    while (Date.now() - began < PLAY_MS) {
      const seen = await drain();
      if (shots < 4 && seen.some((x) => x.hunt)) await page.screenshot(join(out, `hunt-${shots++}.png`));
      if (await readBox()) {
        await sleep(200);
        continue;
      }
      if (!checked && Date.now() - began > EARLY.ms) {
        checked = true;
        if (tilesWalked(run.frames) < EARLY.tiles) {
          say(`stopped after two minutes: ${tilesWalked(run.frames)} tiles walked`);
          break;
        }
      }
      const n = await page.eval<Step>(NEXT(tried, rnd(997)));
      // she holds a way to its corner as a player does, not a tile at a time; about every third leg is a run
      const turns = (i: number, p: [number, number], all: [number, number][]): boolean => {
        const from = all[i - 1] ?? p, to = all[i + 1]!;
        return to[0] - p[0] !== p[0] - from[0] || to[1] - p[1] !== p[1] - from[1];
      };
      const legs = n.path.slice(0, 12).filter((p, i, all) => i === all.length - 1 || turns(i, p, all));
      const runs = rnd(3) === 0;
      if (runs) await page.eval(SHIFT('keydown'));
      for (const tile of legs) {
        if (!(await walk.holdStep(tile, 'the next corner').catch(() => false))) break;
        const [open, offer] = await page.eval<[boolean, string]>(
          `[!!document.querySelector('#ui > .layer, .dialog'), (() => { const p = document.querySelector('.prompt'); return p && !p.hidden ? p.textContent.trim() + '@' + window.__game.session.pos : ''; })()]`,
        );
        if (open) break;
        if (offer && !tried.includes(offer)) {
          tried.push(offer);
          await page.press('Space');
          await sleep(900);
          break;
        }
      }
      if (runs) await page.eval(SHIFT('keyup'));
      if (n.goal && n.path.length <= 12) {
        if (n.face) await walk.tapTurn(n.face, 'the spark').catch(() => undefined);
        await page.press('Space');
        await sleep(900);
        // three tries at one spark, then she looks elsewhere, as a player gives up
        const k = n.goal.join(',');
        tried.push(tried.filter((x) => x === `try ${k}`).length >= 2 ? k : `try ${k}`);
      }
      if (n.path.length === 0 && !n.goal) await sleep(500);
    }
    await drain();
    await page.screenshot(join(out, 'end.png'));
  } finally {
    await browser.close();
    server?.close();
  }
  return run;
}

async function main(): Promise<number> {
  const a = parseArgs(process.argv.slice(2));
  if (typeof a === 'string') {
    console.error(a);
    return 2;
  }
  const out = a.out ?? mkdtempSync(join(tmpdir(), 'first-hour-'));
  mkdirSync(out, { recursive: true });
  const run = await play(a, out, (line) => console.log(line));
  writeFileSync(join(out, 'run.json'), JSON.stringify(run));
  const tiles = tilesWalked(run.frames);
  if (!run.frames.some((f) => f.can) || tiles < MIN_TILES) {
    console.log(`no verdict: the runner walked over ${tiles} tiles, and ${MIN_TILES} are the least (${out})`);
    return 3;
  }
  const bars = readJson<Bars>('./bars.json');
  const s = Math.round((run.frames.at(-1)!.t - run.frames[0]!.t) / 1000);
  const r = report(`${a.pocket}, ${a.race}: ${s} s, ${tiles} tiles, ${run.acts.length} act presses, ${deaths(run.frames).length} deaths`, judge(run, bars), readJson<Known[]>('./known.json'), bars);
  writeFileSync(join(out, 'report.txt'), `${r.text}\n`);
  console.log(`${r.text}\n${out}`);
  return r.loud ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => process.exit(code), (e: unknown) => {
    console.error(`no verdict: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(3);
  });
}
