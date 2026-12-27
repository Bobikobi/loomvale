/**
 * Proves the map in a real browser, on a phone and on a desktop: Map opens the pocket chart on demand.
 * The full window draws the ground walked and the places stood in. The stall is placed and lifted at the town's free corner only from there and
 * stays in the save across a reload. Every check waits on a condition, never on a fixed time.
 */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Browser, byText, sleep, type Page, type Viewport } from './cdp';
import { PHONE } from './viewports';
import { TAKE_GROUND, carveIn, seedQuery } from './wakes';

const GAME_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(GAME_DIR, 'dist');
const OUT = resolve(process.argv[2] ?? join(GAME_DIR, '..', '.scratch', 'e2e'));
const CORNER = 'core/town-corner';
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

function serve(): Promise<{ server: Server; url: string }> {
  return new Promise((ok) => {
    const server = createServer((req, res) => {
      const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '')).replace(/^(\.\.[/\\])+/, '');
      let file = join(DIST, path);
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
      if (!file.startsWith(DIST) || !existsSync(file)) {
        res.writeHead(404).end('not found');
        return;
      }
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      ok({ server, url: `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/` });
    });
  });
}

/** Taps the element matching the selector whose text holds `text` (the first when `text` is empty). */
async function tap(page: Page, selector: string, text = ''): Promise<void> {
  await page.tapWhere(byText(selector, text), `${selector} "${text}"`, 10_000);
  await sleep(150);
}

const text = (page: Page, selector: string) => page.eval<string>(`(document.querySelector(${JSON.stringify(selector)})?.textContent ?? '').replace(/\\s+/g, ' ')`);
const rows = (page: Page) => page.eval<string[]>(`[...document.querySelectorAll('.panel.map .map-row')].map((e) => e.textContent.replace(/\\s+/g, ' '))`);

/** How much of the map window's height the drawn land fills where it can be seen, and whether the player's pin is in sight. */
const LAND_SEEN = `(() => {
  const panel = document.querySelector('.panel.map').getBoundingClientRect();
  const svg = document.querySelector('.panel.map .map-chart svg');
  const box = svg.getBoundingClientRect();
  const chart = svg.parentElement.getBoundingClientRect();
  const view = svg.viewBox.baseVal;
  const tall = Math.min(box.height, (box.width * view.height) / view.width);
  const top = box.top + (box.height - tall) / 2;
  const from = Math.max(top, chart.top, panel.top, 0), to = Math.min(top + tall, chart.bottom, panel.bottom, innerHeight);
  const pin = svg.querySelector('path[stroke-width="2.2"]').getBoundingClientRect();
  return { share: (to - from) / panel.height, pin: pin.top >= from && pin.bottom <= to };
})()`;

async function openMap(page: Page): Promise<void> {
  await openMinimap(page);
  await tap(page, '.hud-map', 'THE VALLEY');
  await page.waitFor(`!!document.querySelector('.panel.map .map-chart svg')`, 'the chart');
}

async function openMinimap(page: Page): Promise<void> {
  await page.eval(`window.__game.ui.closeAll()`);
  if (await page.eval<boolean>(`!document.querySelector('.hud-map').hidden`)) throw new Error('the pocket chart is already open');
  await tap(page, '.hud-map-anchor .btn', 'Map');
  await page.waitFor(`!!document.querySelector('.hud-map:not([hidden]) svg')`, 'the pocket chart from Map');
}

async function continueGame(page: Page, url: string): Promise<void> {
  await page.goto(`${url}?debug`);
  await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 30_000);
  await page.tap('.title-screen button', 'Continue');
  await page.waitFor(`!!window.__game?.session?.started`, 'the game', 30_000);
  await sleep(300);
}

async function run(page: Page, url: string, viewport: Viewport): Promise<void> {
  const log = (msg: string) => console.log(`[${viewport.mobile ? 'phone' : 'desktop'}] ${msg}`);
  let orders: string[];

  await page.goto(`${url}?debug`);
  await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 30_000);
  await page.eval(`localStorage.clear()`);
  await page.goto(`${url}?debug${seedQuery(viewport.mobile ? 'core/west-bank' : 'core/north-meadow')}`);
  await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 30_000);
  await page.tap('.title-screen button', 'New game');
  const ask = await page.waitFor<string>(
    `document.querySelector('.card.race') ? 'cards' : [...document.querySelectorAll('.title-screen button')].some((b) => b.textContent.includes('Start a new game')) ? 'ask' : ''`,
    'the race cards',
  );
  if (ask === 'ask') await page.tap('.title-screen button', 'Start a new game');
  await page.waitFor(`!!document.querySelector('.card.race')`, 'the race cards');
  await page.tap('.card.race', viewport.mobile ? 'Elf' : 'Human');
  await page.tap('.title-screen button', 'Wake up');
  await page.waitFor(`!!window.__game?.session?.started`, 'the game', 30_000);
  // the name is cut at the bridge's stone, and this script is not about the stone: it is cut here
  await page.eval(carveIn('Mapper'));
  // the pocket's tools lie on the ground by the wake: this script tests what comes later, so they are handed over
  await page.eval(TAKE_GROUND);
  for (let i = 0; i < 40; i++) {
    if (!(await page.eval<boolean>(`!!document.querySelector('#ui .dialog')`))) break;
    if (viewport.mobile) await page.tap('.tbtn.a');
    else await page.press('Enter');
    await sleep(220);
  }

  // the corner is not on the chart until the player has stood in it
  const cornerSeen = await page.eval<boolean>(`window.__game.session.seen.has(${JSON.stringify(CORNER)})`);
  if (cornerSeen) throw new Error('the town corner is seen from the spawn');
  await openMap(page);
  if (viewport.mobile) {
    // a phone on its side opens on the land: it fills the window's height and the player's place is in it, with no scroll
    const land = await page.eval<{ share: number; pin: boolean }>(LAND_SEEN);
    if (land.share < 0.8 || !land.pin) throw new Error(`the map does not open on the land: ${JSON.stringify(land)}`);
    log(`the land fills ${Math.round(land.share * 100)}% of the window's height`);
  }
  const strip = await text(page, '.panel.map .map-strip');
  if (/stall/i.test(strip)) throw new Error(`the strip speaks of a stall before the corner is found: "${strip}"`);
  orders = await rows(page);
  if (orders.some((row) => row.includes('The empty corner'))) throw new Error('the corner is named before the player stood in it');
  log(`the map opens: ${orders.length} place(s) the player stood in, none of them the corner`);

  // a place in the player's seen list (M2, G66) is on the chart and in the list, with no walk behind it
  await page.eval(`window.__game.session.state.player.seen = [...(window.__game.session.state.player.seen ?? []), 'core/tangle-heart']`);
  await openMap(page);
  orders = await rows(page);
  if (!orders.some((row) => row.includes('Heart of the tangle'))) throw new Error(`a place entered is not in the list: ${JSON.stringify(orders)}`);
  log('a place entered joins the chart and the list');

  await openMinimap(page);
  const note = await text(page, '.hud-map-note');
  if (/stall/i.test(note)) throw new Error(`the pocket chart speaks of a stall before the corner is found: "${note}"`);
  await tap(page, '.hud-map-anchor .btn', 'Map');
  await page.waitFor(`document.querySelector('.hud-map').hidden`, 'the pocket chart to close from Map');
  log('Map opens and closes the pocket chart');

  // stand at the corner: it joins the map, and the stall can be placed there
  await page.eval(`(() => {
    const s = window.__game.session;
    const slot = window.__game.bundle.map.slots.find((x) => x.id === ${JSON.stringify(CORNER)});
    // the first tile of the corner's rectangle the player can stand on (on the painted valley its top left is a solid bank, and a reload sets the player off a solid tile)
    let at = null;
    for (let y = slot.y; y < slot.y + slot.h; y++) for (let x = slot.x; x < slot.x + slot.w; x++) if (!at && window.__game.world.canWalk(s, x, y)) at = [x, y];
    at ??= [slot.x, slot.y];
    s.pos = at;
    s.state.player.at = [at[0], at[1]];
    s.seeAt();
  })()`);
  await openMap(page);
  orders = await rows(page);
  if (!orders.some((row) => row.includes('The empty corner'))) throw new Error(`the corner did not join the list: ${JSON.stringify(orders)}`);
  const free = await text(page, '.panel.map');
  if (!free.includes('The empty corner is free')) throw new Error('the window does not say the corner is free');
  await tap(page, '.panel.map button', 'Place your stall');
  await page.waitFor(`window.__game.session.stall === ${JSON.stringify(CORNER)}`, 'the stall to stand');
  const placedStrip = await text(page, '.panel.map .map-strip');
  if (!placedStrip.includes('Your stall')) throw new Error(`the strip reads "${placedStrip}"`);
  orders = await rows(page);
  if (!orders.some((row) => row.includes('Your stall'))) throw new Error(`the list does not name the stall: ${JSON.stringify(orders)}`);
  log('placed at the corner, and the list and the strip say so');

  // the save keeps it
  await continueGame(page, url);
  const kept = await page.eval<string | undefined>(`window.__game.session.stall`);
  if (kept !== CORNER) throw new Error(`the reload lost the stall: ${String(kept)}`);
  await openMinimap(page);
  const keptNote = await text(page, '.hud-map-note');
  if (!keptNote.includes('Your stall')) throw new Error(`the pocket chart reads "${keptNote}" after a reload`);
  await tap(page, '.hud-map', 'THE VALLEY');
  await page.waitFor(`!!document.querySelector('.panel.map .map-chart svg')`, 'the chart');
  orders = await rows(page);
  if (!orders.some((row) => row.includes('Your stall'))) throw new Error('the map lost the stall after a reload');
  log('the stall is still standing after a reload');

  // and it can be lifted, from the corner only
  await tap(page, '.panel.map button', 'Lift your stall');
  await page.waitFor(`window.__game.session.stall === undefined`, 'the stall to be lifted');
  const liftedStrip = await text(page, '.panel.map .map-strip');
  if (!liftedStrip.includes('No stall placed')) throw new Error(`the strip reads "${liftedStrip}" after lifting`);
  log('lifted, and the strip says no stall');

  await continueGame(page, url);
  const gone = await page.eval<string | undefined>(`window.__game.session.stall`);
  if (gone !== undefined) throw new Error(`the lifted stall came back: ${String(gone)}`);
  log('still lifted after a reload');
}

async function main(): Promise<void> {
  const remote = process.env.E2E_URL;
  if (!remote && !existsSync(join(DIST, 'index.html'))) throw new Error('no game/dist: run "pnpm build" first');
  mkdirSync(OUT, { recursive: true });
  const local = remote ? null : await serve();
  const browser = await Browser.launch();
  try {
    for (const [name, viewport] of [
      ['phone', PHONE],
      ['desktop', { width: 1440, height: 900, mobile: false }],
    ] as [string, Viewport][]) {
      const page = await browser.newPage(viewport);
      try {
        await run(page, remote ?? local?.url ?? '', viewport);
      } catch (error) {
        await page.screenshot(join(OUT, `map-${name}-failed.png`)).catch(() => undefined);
        throw new Error(`${name}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
      } finally {
        page.close();
        await sleep(300);
      }
      console.log(`map: ${name} passed`);
    }
  } finally {
    // a failing profile removal must not hide the check that failed
    await browser.close().catch((error: unknown) => console.error(`map: closing Chrome: ${error instanceof Error ? error.message : error}`));
    local?.server.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
