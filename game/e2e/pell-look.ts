/**
 * A look at Pell's shop on a machine without a GPU (args: dist, out). A temporary branch holds it; it never lands.
 */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { Browser, sleep, type Page } from './cdp';
import { TAKE_GROUND, carveIn, seedQuery } from './wakes';
import { FreeWalk } from './walk';

const DIST = resolve(process.argv[2]!);
const OUT = resolve(process.argv[3]!);
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const INSIDE = `(() => { const r = window.__game.world.room; return !!(r && r.ready && !r.leaving); })()`;
const T0 = Date.now();
const log = (...a: unknown[]) => console.log(`${Math.round((Date.now() - T0) / 1000)} s`, ...a);

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '')).replace(/^(\.\.[/\\])+/, '');
    let file = join(DIST, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!file.startsWith(DIST) || !existsSync(file)) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const a = server.address();
  const url = `http://127.0.0.1:${typeof a === 'object' && a ? a.port : 0}/`;
  const browser = await Browser.launch();
  let failed = 0;
  // the valley is drawn small, where a software renderer is slow; the room is looked at in the full frame
  const page: Page = await browser.newPage({ width: 640, height: 360, mobile: false });
  const size = (width: number, height: number) => page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const frames = (n: number) => page.eval(`new Promise((ok) => { let n = ${n}; const f = () => (n-- > 0 ? requestAnimationFrame(f) : ok(1)); f(); })`);
  const shot = async (name: string) => { await page.screenshot(join(OUT, `${name}.png`)); log('shot', name); };
  try {
      const walk = new FreeWalk(page, false);
      await page.goto(`${url}?debug${seedQuery('core/north-meadow')}`);
      await page.waitFor(`!!document.querySelector('.title-screen button')`, 'title', 240_000);
      await page.tap('.title-screen button', 'New game');
      const ask = await page.waitFor<string>(`document.querySelector('.card.race') ? 'cards' : [...document.querySelectorAll('.title-screen button')].some((b) => b.textContent.includes('Start a new game')) ? 'ask' : ''`, 'race cards', 60_000);
      if (ask === 'ask') await page.tap('.title-screen button', 'Start a new game');
      await page.waitFor(`!!document.querySelector('.card.race')`, 'race cards', 60_000);
      await page.tap('.card.race', 'Human');
      await page.tap('.title-screen button', 'Wake up');
      await page.waitFor(`!!window.__game?.session?.started`, 'game', 240_000);
      await page.eval(carveIn('Counter'));
      await page.eval(TAKE_GROUND);
      for (let i = 0; i < 40 && await page.eval<boolean>(`!!document.querySelector('.dialog')`); i++) { await page.press('Enter'); await sleep(220); }
      // a day that ends opens its summary over the page and holds the game: it is read and put away, as a player does
      const shut = async (): Promise<void> => {
        for (let i = 0; i < 8; i++) {
          if (!(await page.eval<boolean>(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'On we go'); if (b) b.click(); return !!b || !!window.__game.session.paused; })()`))) return;
          await sleep(350);
        }
        console.log('PAUSED still');
      };
      const at = async (minute: number, sky: string): Promise<void> => {
        await page.eval(`(() => { const g = window.__game, s = g.session, day = g.bundle.params.day_length_ms, half = Math.floor(day / 2); g.world.skyForce = '${sky}';
          const want = Math.ceil(${minute} * day / 1440), now = (s.tick + half) % day; s.tick += (want - now + day) % day; })()`);
        await frames(8);
        for (let i = 0; i < 6 && await page.eval<boolean>(`!!document.querySelector('.dialog')`); i++) { await page.press('Enter'); await sleep(250); }
        await shut();
      };
      const door = await page.eval<[number, number]>(`(() => { const b = window.__game.bundle, n = b.npcs['core/trader'], q = b.map.slots.find((x) => x.id === n.place.slot); return [q.x, q.y]; })()`);
      const place = () => page.eval(`(() => { const g = window.__game, s = g.session; s.pos = [${door[0]}, ${door[1] + 1}]; s.facing = 'up'; g.world.placePlayer(${door[0]}, ${door[1] + 1}); return 1; })()`);
      const enter = async (): Promise<void> => {
        await page.waitFor(`document.querySelector('.prompt')?.textContent.includes('Enter ')`, 'door prompt', 90_000);
        await walk.pushUntil('up', `!!(window.__game.world.entering || window.__game.world.room)`, 'door to open', 90_000);
        await page.waitFor(INSIDE, 'room', 90_000);
        await page.waitFor(`!window.__game.world.entering`, 'fade end', 90_000);
      };
      const stand = (x: number, y: number, dir: string) => page.eval(`(() => { const r = window.__game.world.room; r.body.place([${x}, ${y}]); r.facing = '${dir}'; r.look = '${dir}'; r.drawBody(); r.faceFrame(); return 1; })()`);
      const keeper = () => page.eval(`(() => { const k = window.__game.world.room.keeper, l = window.__game.world.room.life; return [k.texture.key, k.frame.name, k.flipX, k.scaleX, k.scaleY, k.x, k.y, k.displayHeight, l?.mind.view]; })()`);
      for (const side of ['new', 'today'] as const) {
        // without her own front sheet the room draws the still it has today
        if (side === 'today') await page.eval(`(delete window.__game.bundle.sprites['core/base-kit:chars/pell_idle_front'], 1)`);
        await at(720, 'clear');
        await place();
        await frames(6);
        await enter();
        await size(1920, 1080);
        await page.waitFor(`!document.querySelector('.banner')`, 'the banner to go', 60_000);
        for (const [name, x, y, dir] of [['front', 3, 5, 'up'], ['far-left', 0, 5, 'up'], ['far-right', 6, 5, 'up']] as const) {
          await stand(x, y, dir);
          await frames(6);
          await sleep(1200);
          await frames(6);
          await shot(`${side}-${name}`);
          log('KEEPER', side, name, JSON.stringify(await keeper()));
        }
        if (side === 'new') {
          await stand(3, 5, 'up');
          for (let i = 0; i < 6; i++) { await frames(3); log('KEEPER frame', JSON.stringify(await keeper())); }
        }
        await size(640, 360);
        await page.eval(`(window.__game.world.room.leave(), 1)`);
        await page.waitFor(`!window.__game.world.room`, 'out', 90_000);
        await frames(10);
      }
      if (page.errors.length) log('page errors', JSON.stringify(page.errors).slice(0, 1500));
  } catch (e) {
    failed++;
    console.error('FAILED', e instanceof Error ? e.message : e);
    await page.screenshot(join(OUT, 'failed.png')).catch(() => undefined);
  }
  await browser.close().catch((e: unknown) => console.error('closing', e));
  server.close();
  if (failed) process.exitCode = 1;
}
main().catch((e: unknown) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
