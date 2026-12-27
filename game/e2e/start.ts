/**
 * Proves the start while the valley is slow, refused or cannot be saved, in a real browser (public #1672).
 *
 *   pnpm build && pnpm e2e:group jump-phone [out-dir]
 *
 * On a phone: while the engine's file is on its way a tap goes through the "Loading the valley" strip, and the first tap on Wake up starts
 * the game once the file is in; a file refused once is asked for again and nobody notices; a file refused every time says so in a line that
 * covers no button of the title, and its Try again starts a game. On a desktop: a browser that keeps no save says so once. The server here
 * holds or refuses the engine's file; every check waits on a condition.
 */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Browser, type Page } from './cdp';
import { DESKTOP, PHONE } from './viewports';
import { seedQuery } from './wakes';

const GAME_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(GAME_DIR, 'dist');
const OUT = resolve(process.argv[2] ?? join(GAME_DIR, '..', '.scratch', 'e2e'));
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

/** the engine's own code, the one start file every build has */
const ENGINE = /\/assets\/game-[^/]*\.js$/;
/** how many more times the engine's file is refused */
let refuse = 0;
let refused = 0;
/** while set, an ask for the engine's file waits here */
let held: (() => void)[] | undefined;

function serve(): Promise<{ server: Server; url: string }> {
  return new Promise((ok) => {
    const server = createServer((req, res) => {
      const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/')).replace(/^(\.\.[/\\])+/, '');
      let file = join(DIST, path);
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
      if (!file.startsWith(DIST) || !existsSync(file)) {
        res.writeHead(404).end('not found');
        return;
      }
      const send = () => {
        res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
        createReadStream(file).pipe(res);
      };
      if (ENGINE.test(path)) {
        if (refuse > 0) {
          refuse--;
          refused++;
          res.writeHead(503, { 'cache-control': 'no-store' }).end('refused');
          return;
        }
        if (held) {
          held.push(send);
          return;
        }
      }
      send();
    });
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      ok({ server, url: `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/` });
    });
  });
}

/** Waits like `waitFor`, over a page change too: an ask that meets one is made again. */
async function until(page: Page, expression: string, what: string, timeoutMs = 30_000): Promise<void> {
  for (const end = Date.now() + timeoutMs; ;) {
    if (await page.eval<boolean>(`location.protocol === 'http:' && !!(${expression})`).catch(() => false)) return;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise<void>((ok) => setTimeout(ok, 50));
  }
}

const TITLE = `document.querySelector('.title-screen button')`;
const FAILED = `document.querySelector('.loading.failed')`;
const STARTED = `window.__game?.session?.started && window.__game.world && !document.querySelector('.loading')`;

/** Opens the page with no save and does not wait for the valley (`goto` does, and here it may never come). */
async function open(page: Page, url: string): Promise<void> {
  await page.send('Page.navigate', { url });
  await until(page, `location.href === ${JSON.stringify(url)} && ${TITLE}`, 'the title');
}

/** From the title to the race cards, with a race chosen. */
async function cards(page: Page): Promise<void> {
  await page.tap('.title-screen button', 'New game');
  await until(page, `document.querySelector('.card.race')`, 'the race cards');
  await page.tap('.card.race', 'Elf');
}

/** One tap on Wake up: a tap that something else took leaves the title standing. */
async function wakeOnce(page: Page): Promise<void> {
  await page.tap('.title-screen button', 'Wake up');
  await until(page, `!document.querySelector('.title-screen')`, 'the first tap on Wake up to be taken', 8000);
}

/** The title's buttons the failed line lies over, by name: a scrolled title is cut at its own top edge. */
const COVERED = `(() => {
  const line = document.querySelector('.loading.failed').getBoundingClientRect();
  const top = document.querySelector('.title-screen').getBoundingClientRect().top;
  return [...document.querySelectorAll('.title-screen button, .title-screen a')].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.bottom > top && r.left < line.right && r.right > line.left && Math.max(r.top, top) < line.bottom && r.bottom > line.top;
  }).map((el) => el.textContent.trim().slice(0, 20));
})()`;

async function coversNothing(page: Page, where: string): Promise<void> {
  const covered = await page.eval<string[]>(COVERED);
  if (covered.length > 0) throw new Error(`the failed line covers ${covered.join(', ')} on ${where}`);
}

/** The waking lines, read to their end by presses beside the box alone, a mouse's or a finger's: each goes on, and none reaches the world. */
async function readBeside(page: Page): Promise<number> {
  const open = `document.querySelector('#ui .dialog-behind')`;
  await until(page, `${STARTED} && ${open}`, 'the waking box');
  const [x, y, from] = await page.eval<[number, number, string]>(`[Math.round(innerWidth * 0.3), Math.round(innerHeight * 0.45), window.__game.session.pos.join()]`);
  let presses = 0;
  while (await page.eval<boolean>(`!!${open}`)) {
    const under = await page.eval<string>(`document.elementFromPoint(${x}, ${y})?.className ?? 'nothing'`);
    if (under !== 'dialog-behind') throw new Error(`a press beside the waking box lands on ${under}`);
    if (++presses > 30) throw new Error('30 presses beside the waking box did not close it');
    await page.tapAt(x, y);
    await new Promise<void>((ok) => setTimeout(ok, 120));
  }
  const now = await page.eval<string>('window.__game.session.pos.join()');
  if (now !== from) throw new Error(`the presses beside the waking box moved her from ${from} to ${now}`);
  return presses;
}

async function phone(page: Page, url: string): Promise<void> {
  // the engine is on its way: the strip stands over the title
  held = [];
  await open(page, url);
  await cards(page);
  await until(page, `document.querySelector('.loading.behind')`, 'the loading strip');
  const under = await page.eval<string>(`(() => {
    const r = document.querySelector('.loading.behind').getBoundingClientRect();
    const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return el?.closest('.loading') ? 'loading' : (el?.className || el?.tagName || 'nothing');
  })()`);
  if (under === 'loading') throw new Error('the loading strip takes the taps meant for the title under it');
  await page.screenshot(join(OUT, 'start-loading.png'));
  await wakeOnce(page);
  await until(page, `document.querySelector('.loading:not(.behind)')`, 'the bar a start waits on');
  const waiting = held;
  held = undefined;
  if (waiting.length === 0) throw new Error("the engine's file was never asked for: does its name still start with game-?");
  for (const send of waiting) send();
  await until(page, STARTED, 'the character to wake once the engine is in', 60_000);
  console.log(`start: ${await readBeside(page)} taps beside the waking box read it to its end`);
  console.log(`start: a tap goes through the loading strip (to ${under}), and the first tap on Wake up starts the game`);

  // refused once: asked for again, with nothing said
  await page.eval(`window.__game.session = undefined, localStorage.clear()`);
  refused = 0;
  refuse = 1;
  await open(page, `${url}&once`);
  await until(page, `${FAILED} || !document.querySelector('.loading')`, 'the valley after one refusal', 60_000);
  if (refused !== 1 || await page.eval<boolean>(`!!${FAILED}`)) throw new Error(`one refusal of the engine's file was not made good (refused ${refused})`);
  console.log("start: the engine's file refused once is asked for again");

  // refused every time: the line, no button covered, and Try again
  refuse = Number.POSITIVE_INFINITY;
  await open(page, `${url}&never`);
  await until(page, FAILED, 'the failed line', 60_000);
  await page.eval(`localStorage.clear()`);
  await coversNothing(page, 'the title');
  await page.screenshot(join(OUT, 'start-failed-title.png'));
  await cards(page);
  await coversNothing(page, 'the race cards');
  await page.screenshot(join(OUT, 'start-failed-cards.png'));
  await wakeOnce(page);
  await until(page, `document.querySelector('.loading.failed:not(.behind)')`, 'the failed line in place of the title');
  refuse = 0;
  await page.tap('.loading .btn', 'Try again');
  await until(page, `${TITLE} && !${FAILED} && !document.querySelector('.loading')`, 'the page again, the valley built', 60_000);
  console.log('start: a valley that does not load says so, covers no button, and Try again loads it');
}

async function desktop(page: Page, url: string): Promise<void> {
  await open(page, url);
  await page.eval(`localStorage.clear()`);
  await open(page, `${url}&full`);
  await until(page, `!document.querySelector('.loading')`, 'the valley to be built', 60_000);
  await page.eval(`(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k.includes('save')) throw new Error('quota'); return set.call(this, k, v); }; })()`);
  // every toast as it goes up: the word stands about 3 s from the waking, and a slow machine can come to look after that
  await page.eval(`(() => {
    window.__said = [];
    new MutationObserver((all) => { for (const m of all) for (const el of m.addedNodes) window.__said.push(el.textContent); }).observe(document.querySelector('.toasts'), { childList: true });
  })()`);
  const told = `window.__said.filter((t) => t.includes('could not save the game')).length`;
  await cards(page);
  await wakeOnce(page);
  await until(page, told, 'the word that the game is not saved');
  await page.screenshot(join(OUT, 'start-unsaved.png'));
  console.log(`start: ${await readBeside(page)} clicks beside the waking box read it to its end`);
  await page.eval(`(window.__game.session.save(), window.__game.session.save())`);
  // a second word would wait for a place among the toasts: it goes ahead of a calm one, which takes half a second to fade
  await new Promise<void>((ok) => setTimeout(ok, 1500));
  const said = await page.eval<number>(told);
  if (said !== 1) throw new Error(`the word that the game is not saved was said ${said} times`);
  console.log('start: a browser that keeps no save says so once');
}

async function main(): Promise<void> {
  if (!existsSync(join(DIST, 'index.html'))) throw new Error('no game/dist: run "pnpm build" first');
  mkdirSync(OUT, { recursive: true });
  const { server, url } = await serve();
  const browser = await Browser.launch();
  const address = `${url}?debug&rich=none${seedQuery('core/west-bank')}`;
  try {
    for (const [name, viewport, play] of [['phone', PHONE, phone], ['desktop', DESKTOP, desktop]] as const) {
      const page = await browser.newPage(viewport);
      try {
        await play(page, address);
      } catch (err) {
        await page.screenshot(join(OUT, `start-${name}-stuck.png`)).catch(() => undefined);
        throw err;
      } finally {
        page.close();
      }
    }
  } finally {
    await browser.close();
    server.close();
    server.closeAllConnections();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
