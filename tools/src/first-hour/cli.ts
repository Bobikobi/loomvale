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
 * line is taken out when its mend is in. Two runs of one build differ, because the game runs on its own clock.
 *
 * `--out` keeps run.json (every look), report.txt, a picture from the start of each of the first four hunts and one of the end; without it a new folder under the
 * system's temp folder.
 * Exit codes: 0 every bar held or every red named, 1 a red nobody holds, 2 bad use, 3 no verdict (the browser failed, a box would not close, or the runner hardly
 * walked).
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
import { HAS, NEXT, SHIFT, WATCH } from './in-page';
import { deaths, judge, report, tilesWalked, type Bars, type Frame, type Known, type Run } from './judge';

/** How long one run plays, ms. */
export const PLAY_MS = 16 * 60_000;
/** Under this many tiles the runner stood still, and a run that saw nothing has no verdict. */
export const MIN_TILES = 20;
/** Two minutes in, a runner that has walked fewer tiles than this is stopped: it would only spend the time. */
const EARLY = { ms: 120_000, tiles: 8 };
/** A box still open after this many presses, a second apart, will not close: the run has no verdict. */
const BOX_PRESSES = 60;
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

/** Plays one run into `run`, which holds what was seen so far also when this throws. `say` gets a line when the runner is stopped early. */
export async function play(a: Args, out: string, run: Run, say: (line: string) => void): Promise<void> {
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
    /** One press of the act key, and she stays until the work it began is done: a step taken before that ends a dig of three seconds, and the task with it. */
    const act = async (): Promise<void> => {
      await page.press('Space');
      await sleep(900);
      await page.waitFor(`!window.__game.session.busy || !!document.querySelector('#ui > .layer, .dialog')`, 'the work to end', 20_000, false).catch(() => undefined);
    };
    const tried: string[] = [];
    const began = Date.now();
    let shots = 0, checked = false, hunted = false, boxed = 0, had = '';
    while (Date.now() - began < PLAY_MS) {
      const seen = await drain();
      if (seen.length > 0) {
        const hunt = seen.some((x) => x.hunt);
        if (hunt && !hunted && shots < 4) await page.screenshot(join(out, `hunt-${shots++}.png`));
        hunted = hunt;
      }
      if (await readBox()) {
        if (++boxed > BOX_PRESSES) throw new Error(`a box did not close after ${BOX_PRESSES} presses: "${run.frames.at(-1)?.says ?? ''}"`);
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
      boxed = 0;
      // she went in through a door: she stands on its inner side, and one push down is out
      if (await page.eval<boolean>('!!(window.__game.world.room || window.__game.world.entering)')) {
        await page.waitFor('!window.__game.world.entering', 'the room', 5000);
        await walk.leaveByDoor('the door to open');
        continue;
      }
      // a new kind of thing in the bag or a new task: what refused her before may answer now
      const has = await page.eval<string>(HAS);
      if (has !== had) tried.length = 0;
      had = has;
      const n = await page.eval<Step>(NEXT(tried, rnd(997)));
      // she holds a way to its corner as a player does, not a tile at a time; about every third leg is a run
      const turns = (i: number, p: [number, number], all: [number, number][]): boolean => {
        const from = all[i - 1] ?? p, to = all[i + 1]!;
        return to[0] - p[0] !== p[0] - from[0] || to[1] - p[1] !== p[1] - from[1];
      };
      const legs = n.path.slice(0, 12).filter((p, i, all) => i === all.length - 1 || turns(i, p, all));
      const runs = rnd(3) === 0;
      if (runs) await page.eval(SHIFT('keydown'));
      let there = true;
      for (const tile of legs) {
        there = await walk.holdStep(tile, 'the next corner').catch(() => false);
        if (!there) break;
        const [open, offer] = await page.eval<[boolean, string]>(
          `[!!document.querySelector('#ui > .layer, .dialog'), (() => { const p = document.querySelector('.prompt'); return p && !p.hidden ? p.textContent.trim() + '@' + window.__game.session.pos : ''; })()]`,
        );
        if (open) {
          there = false;
          break;
        }
        if (offer && !tried.includes(offer)) {
          there = false;
          tried.push(offer);
          await act();
          break;
        }
      }
      if (runs) await page.eval(SHIFT('keyup'));
      // only beside the spark: a press from where a walk was cut short would go into a box or the open ground
      if (there && n.goal && n.path.length <= 12) {
        if (n.face) await walk.tapTurn(n.face, 'the spark').catch(() => undefined);
        await act();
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
}

async function main(): Promise<number> {
  const a = parseArgs(process.argv.slice(2));
  if (typeof a === 'string') {
    console.error(a);
    return 2;
  }
  const out = a.out ?? mkdtempSync(join(tmpdir(), 'first-hour-'));
  mkdirSync(out, { recursive: true });
  const run: Run = { frames: [], acts: [], keys: [] };
  try {
    await play(a, out, run, (line) => console.log(line));
  } finally {
    writeFileSync(join(out, 'run.json'), JSON.stringify(run));
  }
  const tiles = tilesWalked(run.frames);
  if (!run.frames.some((f) => f.can) || tiles < MIN_TILES) {
    console.log(`no verdict: the runner walked over ${tiles} tiles, and ${MIN_TILES} are the least (${out})`);
    return 3;
  }
  const bars = readJson<Bars>('./bars.json');
  const s = Math.round((run.frames.at(-1)!.t - run.frames[0]!.t) / 1000);
  const r = report(a.pocket, `${a.race}: ${s} s, ${tiles} tiles, ${run.acts.length} act presses, ${deaths(run.frames).length} deaths`, judge(run, bars), readJson<Known[]>('./known.json'), bars);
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
