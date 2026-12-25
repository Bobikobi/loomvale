/**
 * A browser with no WebGL gets words, never a frozen valley (the owner's report of 25.12: Continue loaded the valley and nothing moved).
 *
 *   pnpm build && pnpm e2e:group jump-phone [out-dir]
 *
 * A normal browser wakes a new game and keeps its save. A browser started with WebGL off (`--disable-3d-apis`) then opens the game with no
 * save and with that one: each time the title's frame says what is off, offers neither New game nor Continue, its button loads the page
 * again, and the save is left as it was. Where the game is offered all the same, the script presses on and prints what the page throws.
 * In the browser that draws, one frame is made to throw: the valley says that it stopped and offers a reload.
 */
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Browser, sleep, type Page, type Viewport } from './cdp';
import { serve, wake } from './frame-probe';
import { DESKTOP, DESKTOP_1080, PHONE } from './viewports';

const GAME_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(GAME_DIR, 'dist');
const OUT = resolve(process.argv[2] ?? join(GAME_DIR, '..', '.scratch', 'e2e'));

const TITLE_BUTTONS = `[...document.querySelectorAll('.title-screen button')].map((b) => b.textContent.trim())`;
const NOTICE = `document.querySelector('.title-screen.notice')`;
/** how long a game offered without WebGL is watched for what it throws */
const WATCH_MS = 8000;

/** Waits over a page change too: an ask that meets one is made again. */
async function until(page: Page, expression: string, what: string, timeoutMs = 60_000): Promise<void> {
  for (const end = Date.now() + timeoutMs; ;) {
    if (await page.eval<boolean>(`!!(${expression})`).catch(() => false)) return;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(100);
  }
}

async function open(page: Page, url: string): Promise<void> {
  await page.send('Page.navigate', { url });
  await until(page, `location.href === ${JSON.stringify(url)} && document.querySelector('.title-screen button')`, `the title at ${url}`);
}

/** A frame made to throw once, with the valley drawn and the bag open over it. Returns what is wrong, if anything. */
async function stopped(page: Page): Promise<string | undefined> {
  page.errors.length = 0;
  await page.press('KeyI');
  await until(page, `document.querySelector('#ui > .layer')`, 'the bag');
  await page.eval(`(window.__game.game.events.once('step', () => { throw new Error('thrown on purpose'); }), 1)`);
  try {
    await until(page, NOTICE, 'words over the valley', 20_000);
  } catch {
    const frame = () => page.eval<number>('window.__game.game.loop.frame');
    const before = await frame();
    await sleep(2000);
    return `a frame threw and nothing was said; the engine's frame went from ${before} to ${await frame()}`;
  }
  const words = await page.eval<string>(`${NOTICE}.textContent`);
  if (!words.includes('Something broke') || !words.includes('your save is safe')) return `the words over a stopped valley: ${JSON.stringify(words)}`;
  if (!page.errors.some((e) => e.includes('thrown on purpose'))) return 'what was thrown is not in the console';
  await page.screenshot(join(OUT, 'valley-broke.png'));
  await page.eval('window.__before = 1');
  // the keyboard's button is the words' own, whatever window was open under them
  await page.press('Enter');
  await until(page, `window.__before === undefined && document.querySelector('.title-screen button')`, 'the title again after Reload');
  return undefined;
}

/** In a browser that draws: a game woken and saved, then a frame that throws. */
async function drawn(url: string): Promise<{ save: Record<string, string>; wrong: string[] }> {
  const browser = await Browser.launch();
  try {
    const page = await browser.newPage(DESKTOP);
    await wake(page, url);
    await page.eval('window.__game.session.save()');
    const save = await page.eval<Record<string, string>>('Object.fromEntries(Object.entries(localStorage))');
    const broke = await stopped(page);
    return { save, wrong: broke ? [broke] : [] };
  } finally {
    await browser.close();
  }
}

/** What a player meets who is offered a game all the same: it is started, and what the page throws is read. */
async function pressOn(page: Page, start: 'New game' | 'Continue'): Promise<string> {
  page.errors.length = 0;
  await page.tap('.title-screen button', start);
  if (start === 'New game') {
    await until(page, `document.querySelector('.card.race')`, 'the race cards');
    await page.tap('.card.race', 'Human');
    await page.tap('.title-screen button', 'Wake up');
  }
  const frame = () => page.eval<number>('window.__game?.game?.loop?.frame ?? -1');
  await sleep(WATCH_MS / 2);
  const [errors, frames] = [page.errors.length, await frame()];
  await sleep(WATCH_MS / 2);
  return `${errors} errors after ${WATCH_MS / 2000} s and ${page.errors.length} after ${WATCH_MS / 1000} s; the engine's frame went from ${frames} to ${await frame()}; `
    + `the first: ${page.errors[0]?.split('\n').slice(0, 3).join(' | ') ?? 'none'}`;
}

/** The message stands where the game would be offered; its button loads the page again. Returns what is wrong, if anything. */
async function judge(page: Page, start: 'New game' | 'Continue', shot: string): Promise<string | undefined> {
  const offers = await page.eval<string[]>(TITLE_BUTTONS);
  if (offers.includes('New game') || offers.includes('Continue')) return `WebGL is off and the title offers ${offers.join(', ')}. ${await pressOn(page, start)}`;
  const words = await page.eval<string>(`${NOTICE}?.textContent ?? ''`);
  if (!words.includes('WebGL') || !words.includes('Your save is safe')) return `no message about WebGL and the save: ${JSON.stringify(words)}, buttons ${offers.join(', ')}`;
  await page.screenshot(join(OUT, shot));
  await page.eval('window.__before = 1');
  await page.tap('.title-screen button', 'Try again');
  await until(page, `window.__before === undefined && ${NOTICE}`, 'the page loaded again by Try again');
  return undefined;
}

async function visit(url: string, view: Viewport, save: Record<string, string>): Promise<string[]> {
  const wrong: string[] = [];
  const browser = await Browser.launch(['--disable-3d-apis']);
  try {
    const page = await browser.newPage(view);
    await open(page, `${url}?debug&none`);
    const drawn = await page.eval<boolean>(`['webgl2', 'webgl'].some((kind) => !!document.createElement('canvas').getContext(kind))`);
    if (drawn) throw new Error('--disable-3d-apis left WebGL on: this run would prove nothing');
    const at = `${view.width}x${view.height}`;
    const first = await judge(page, 'New game', `no-webgl-${at}.png`);
    if (first) wrong.push(`${at}, no save: ${first}`);
    await page.eval(`(() => { localStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify(save)})) localStorage.setItem(k, v); })()`);
    await open(page, `${url}?debug&saved`);
    const second = await judge(page, 'Continue', `no-webgl-saved-${at}.png`);
    if (second) wrong.push(`${at}, a saved game: ${second}`);
    else {
      const kept = await page.eval<Record<string, string>>('Object.fromEntries(Object.entries(localStorage))');
      const moved = Object.keys(save).filter((k) => kept[k] !== save[k]);
      if (moved.length > 0) wrong.push(`${at}: the visit changed ${moved.join(', ')} in the browser's store`);
    }
  } finally {
    await browser.close();
  }
  return wrong;
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const { server, url } = await serve(DIST);
  try {
    const { save, wrong } = await drawn(url);
    if (Object.keys(save).length === 0) throw new Error('the new game left nothing in the browser: Continue would not be offered anyway');
    wrong.push(...await visit(url, DESKTOP_1080, save), ...await visit(url, PHONE, save));
    if (wrong.length > 0) throw new Error(wrong.join('\n'));
    console.log('no-webgl: a frame that throws is told; with WebGL off the title says why, offers no game, and leaves the save as it was (1920x1080 and 844x390)');
  } finally {
    server.close();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
