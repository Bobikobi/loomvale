/** Temporary, never lands: the fire in the painted house, two rounds of its pictures, by day and at 22:00 (args: dist, out). */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { Browser, sleep, type Page } from './cdp';
import { DESKTOP_1080, PHONE } from './viewports';
import { TAKE_GROUND, carveIn, seedQuery } from './wakes';
import { FreeWalk } from './walk';
import { RECORDER } from '../../tools/src/feel-record';
const COUNT = `new Promise((ok) => { const T = window.__feelTotals, rows = []; let last = { ...T }, first = { ...T };
  const f = () => { rows.push([T.calls - last.calls, T.binds - last.binds]); last = { ...T }; if (rows.length < 90) return requestAnimationFrame(f);
    const med = (i) => rows.map((r) => r[i]).sort((x, y) => x - y)[45]; window.__feel.stop = true; ok({ frames: rows.length, draws: med(0), drawsMin: Math.min(...rows.map((r) => r[0])), drawsMax: Math.max(...rows.map((r) => r[0])), binds: med(1), fbos: T.fbos - first.fbos, uploads: T.ups - first.ups }); };
  requestAnimationFrame(f); })`;

const DIST = resolve(process.argv[2] ?? '.scratch/rooms/dist');
const OUT = resolve(process.argv[3] ?? '.scratch/rooms/still');
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const WHERE = `(() => { const g = window.__game, w = g.world, r = w.room; const p = document.querySelector('.prompt');
  return { inside: !!(r && r.ready && !r.leaving), room: r && r.ready ? { pos: [...r.pos], facing: r.facing } : null, prompt: p && !p.hidden ? p.textContent.slice(1).trim() : '' }; })()`;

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
  console.log('BROWSER PID', (browser as unknown as { proc?: { pid?: number } }).proc?.pid ?? 'unknown');
  let failed = 0;
  try {
    for (const [room, view, vp, minute] of [['maru', 'noon', DESKTOP_1080, 780]] as const) {
      const page: Page = await browser.newPage({ width: 640, height: 360, mobile: false });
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
      for (let i = 0; i < 40; i++) {
        if (!(await page.eval<boolean>(`!!document.querySelector('.dialog')`))) break;
        await page.press('Enter');
        await sleep(220);
      }
      // the hour: the first tick from now whose minute of the day is the one asked, by the bundle's own day length
      const lit = await page.eval<number>(`(() => { const s = window.__game.session, day = window.__game.bundle.params.day_length_ms;
        const at = (Math.ceil(${minute} * day / 1440) + day - Math.floor(day / 2)) % day; s.tick += (at - (s.tick % day) + day) % day; window.__painted?.setMinute?.(${minute});
        return Math.floor(((s.tick + Math.floor(day / 2)) % day) * 1440 / day); })()`);
      console.log(room, view, 'minute', lit);
      await sleep(1500);
      const door = await page.eval<[number, number]>(room === 'maru' ? `window.__game.bundle.npcs['core/elder'].home.door`
        : `(() => { const b = window.__game.bundle, n = b.npcs['core/trader'], s = b.map.slots.find((x) => x.id === n.place.slot); return [s.x, s.y]; })()`);
      const step: [number, number] = [door[0], door[1] + 1];
      await page.eval(`(() => { const g = window.__game, s = g.session, p = s.state.player;
        if (${room === 'maru'}) { p.bag['core/maru-house-key'] = 1; if (!p.journal.includes('core/maru-house-key')) p.journal = [...p.journal, 'core/maru-house-key'].sort(); }
        s.pos = [${step[0]}, ${step[1]}]; s.facing = 'up'; g.world.placePlayer(${step[0]}, ${step[1]}); })()`);
      await page.waitFor(`(() => { const w = ${WHERE}; return w.prompt.startsWith('Enter ') ? w : null; })()`, 'door prompt', 90_000);
      await walk.pushUntil('up', `!!(window.__game.world.entering || window.__game.world.room)`, 'door to open', 90_000);
      await page.waitFor(`(() => { const w = ${WHERE}; return w.inside ? w : null; })()`, 'room', 90_000);
      await page.waitFor(`!window.__game.world.entering`, 'fade end', 90_000);
      await page.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: false });
      await sleep(8000);
      console.log('HOUSE painted', await page.eval(`!!window.__game.world.room.house`));
      await page.waitFor(`!document.querySelector('.banner')`, 'the place banner to go', 120_000);
      // two rounds of the fire's twelve pictures at the game's own pace (75 ms), a picture a step: the room's clock is held, so a slow machine draws the same frames
      for (const [name, later] of [['1300', 0], ['2200', 540]] as const) {
        mkdirSync(join(OUT, name), { recursive: true });
        await page.eval(`(() => { const s = window.__game.session, day = window.__game.bundle.params.day_length_ms; s.tick += Math.round(${later} * day / 1440); })()`);
        await sleep(3000);
        await page.eval(`(() => { const r = window.__game.world.room; r.body.place([7, 7]); r.facing = 'up'; r.look = 'up'; r.drawBody(); r.faceFrame();
          if (!r.__day) { r.__day = r.daylight; r.daylight = function (s, t) { return r.__day.call(r, s, window.__ft ?? t); }; } })()`);
        console.log('ROOM', name, JSON.stringify(await page.eval(`({ dark: window.__game.world.darkness, inside: ${WHERE}.inside, dialog: document.querySelector('.dialog')?.textContent?.slice(0, 120) ?? '' })`)));
        for (let i = 0; i < 24; i++) {
          await page.eval(`new Promise((ok) => { window.__ft = ${900 * 200} + ${i} * 75 + 1; requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(ok))); })`);
          await page.screenshot(join(OUT, name, `${String(i).padStart(2, '0')}.png`));
        }
        await page.eval(`(window.__ft = undefined, 1)`);
      }
      console.log('ALL PASSED flame');
      } catch (e) {
        failed++;
        console.error(room, view, 'FAILED', e instanceof Error ? e.message : e);
        await page.screenshot(join(OUT, `${room}-${view}-failed.png`)).catch(() => undefined);
      }
      await page.close?.();
    }
  } finally {
    await browser.close().catch((e: unknown) => console.error('closing', e));
    server.close();
  }
  if (failed) process.exitCode = 1;
}
main().catch((e: unknown) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
