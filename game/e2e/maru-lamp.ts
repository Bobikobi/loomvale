/**
 * Maru's walk home and out again, the door and the window, a still every 0.4 s of the game, on a machine without a GPU (args: dist, out). A temporary branch holds it; it never lands.
 */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { Browser, sleep, type Page } from './cdp';
import { BUSY } from '../../tools/src/pixel-compare';
import { SETTLED } from '../../tools/src/painted-gate';
import { TAKE_GROUND, carveIn, seedQuery } from './wakes';

const DIST = resolve(process.argv[2]!);
const OUT = resolve(process.argv[3]!);
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const NORMALS: string = 'kit';
const T0 = Date.now();
const log = (...a: unknown[]) => console.log(`${Math.round((Date.now() - T0) / 1000)} s`, ...a);


async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '')).replace(/^(\.\.[/\\])+/, '');
    let file = join(DIST, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (NORMALS === 'none' && /(wenna|ketil)_\w+_n\.png$/.test(file)) { res.writeHead(404).end('held off'); return; }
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
      await page.goto(`${url}?debug${seedQuery('core/north-meadow')}&zoom=7&hold=nomist,nofog`);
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
      await page.eval(`(() => { const g = window.__game; g.session.state.player.bag['core/maru-house-key'] = 1; const w = g.world; window.__latch = []; const o = w.latchHome; w.latchHome = function (h) { window.__latch.push(g.session.tick); return o.call(this, h); }; return 1; })()`);
      await page.eval(`(() => { const g = window.__game, s = g.session; s.pos = [15, 2]; s.facing = 'left'; g.world.placePlayer(15, 2); return 1; })()`);
      await frames(12);
      await size(1280, 720);
      // the clock stands but for the rig: 100 ms a drawn frame, as much as a walk takes of one
      await page.eval(`(() => { const s = window.__game.session; s.advance = () => { if (window.__run > 0) { window.__run--; s.tick += 100; } }; return 1; })()`);
      const facts = () => page.eval<string>(`(() => { const g = window.__game, w = g.world, h = w.homes[0], p = window.__painted, d = p.doors; const e = d && d.entries.find((q) => q.door.house === d.houseOf(h.door)); return JSON.stringify({ tick: g.session.tick, minute: p.minuteNow(), inside: h.inside, walking: !!h.walk, seen: h.img.visible, at: [Math.round(h.img.x), Math.round(h.img.y)], share: p.windows.own.get(d.houseOf(h.door)), house: d.houseOf(h.door), door: e && e.shown, latches: window.__latch.length, own: p.windows.own.size }); })()`);
      const settle = async (why: string) => { const t = Date.now(); try { await page.waitFor(SETTLED, why, 420_000); await page.waitFor(`${BUSY} === 0`, why, 180_000); } catch (e) { log('NOT SETTLED', why, String(e), 'busy', await page.eval(BUSY)); } log('settle', why, Math.round((Date.now() - t) / 1000), 's'); };
      await at(1140, 'clear');
      await frames(20); await sleep(12_000); await settle('19:00');
      log('FACTS 1900', await facts()); await shot('1900-with-key');
      for (const [name, minute, steps] of [['evening', 1199, 30]] as const) {
        await at(minute, 'clear');
        await frames(20); await sleep(8_000); await settle(name);
        for (let k = 0; k < steps; k++) {
          // he has no walk drawn yet: he changes place once she looks away, so she steps off at the hour and back at once
          const away = async (x: number, y: number) => { await page.eval(`(() => { const g = window.__game; g.session.pos = [${x}, ${y}]; g.world.placePlayer(${x}, ${y}); return 1; })()`); await frames(3); };
          if (k === 6) { await away(14, 16); for (let n = 0; n < 40 && !(await page.eval<boolean>(`window.__game.world.homes[0].inside === true`)); n++) { for (let i = 0; i < 6 && await page.eval<boolean>(`!!document.querySelector('.dialog')`); i++) { log('box', await page.eval(`document.querySelector('.dialog').textContent`)); await page.press('Enter'); await sleep(250); } await page.eval('window.__run = 1'); await page.waitFor('window.__run === 0', 'away', 120_000); await frames(1); } await away(15, 2); }
          log(`FACTS ${name} ${k}`, await facts());
          await shot(`${name}-${String(k).padStart(2, '0')}`);
          await page.eval('window.__run = 2');
          await page.waitFor('window.__run === 0', 'four frames', 120_000);
          await frames(1);
        }
        await sleep(8_000); await settle(`${name} end`);
        log(`FACTS ${name} end`, await facts()); await shot(`${name}-end`);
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
