/** Temporary, never lands: the cottage by day (the room when a house has no painting); the finished rooms at 1920x1080, noon and night, from a build of the branch: at the door, and at the back (args: dist, out). */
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
    // the house's own painting is held back, so the room falls back to the cottage
    if (/rooms\/maru-house\./.test(file) || !file.startsWith(DIST) || !existsSync(file)) { res.writeHead(404).end('not found'); return; }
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
      const cam = `(() => { const c = window.__game.world.room.cameras.main; return { zoom: c.zoom, dark: window.__game.world.darkness, view: [c.worldView.x, c.worldView.y, c.worldView.width, c.worldView.height], feet: window.__game.world.room.player?.y, keeper: (() => { const k = window.__game.world.room.keeper; return k && [k.y, k.displayHeight * 96 / 128]; })(), hour: Math.floor((((window.__game.session.tick + Math.floor(window.__game.bundle.params.day_length_ms / 2)) % window.__game.bundle.params.day_length_ms) * 24) / window.__game.bundle.params.day_length_ms), button: document.querySelector('.prompt')?.getBoundingClientRect().top }; })()`;
      if (minute > 1100) {
        // the clock alone first; if that ends the visit, the scene's own darkness is held at night instead and the log says so
        await page.eval(`(() => { const s = window.__game.session, day = window.__game.bundle.params.day_length_ms; s.tick += Math.round(${minute - 780} * day / 1440); })()`);
        await sleep(1500);
        const st = `(() => { const w = window.__game.world; return { inside: ${WHERE}.inside, dark: w.darkness, dialog: document.querySelector('.dialog')?.textContent?.slice(0, 160) ?? '' }; })()`;
        const now = await page.eval<{ inside: boolean; dark: number; dialog: string }>(st);
        console.log(room, view, 'after the clock moved', JSON.stringify(now));
        if (!now.inside || now.dialog || now.dark < 0.9) {
          await page.screenshot(join(OUT, `${room}-${view}-clock.png`));
          throw new Error('the clock did not give a night inside the room');
        }
      }
      await page.waitFor(`!document.querySelector('.banner')`, 'the place banner to go', 120_000);
      await page.screenshot(join(OUT, `${room}-${view}-1-door.png`));
      console.log(room, view, 'door', JSON.stringify(await page.eval(cam)));
      const back: [number, number] = room === 'maru' ? [2, 4] : [3, 5];
      await page.eval(`(() => { const r = window.__game.world.room; r.body.place([${back[0]}, ${back[1]}]); r.facing = 'up'; r.look = 'up'; r.drawBody(); r.faceFrame(); })()`);
      await sleep(8000);
      await page.waitFor(`!document.querySelector('.banner')`, 'the place banner to go', 120_000);
      await page.screenshot(join(OUT, `${room}-${view}-2-back.png`));
      await page.eval(`(() => { ${RECORDER}; return 1; })()`);
      await sleep(400);
      console.log('COUNT', room, view, JSON.stringify(await page.eval(COUNT)), 'shades', await page.eval(`Object.keys(window.__game.world.room.textures.list).filter((k) => k.startsWith('room-shade')).join(',')`));
      console.log(room, view, 'back', JSON.stringify(await page.eval(cam)), JSON.stringify(await page.eval(WHERE)));
      if (minute > 780 && room === 'maru' && await page.eval<boolean>(`!!window.__game.world.room.textures.exists('core/base-kit:props/maru_stairs')`)) {
        // down the stairs: the cellar under the same shade
        await walk.holdTo([1, 6], 'beside the stairs');
        await walk.turnTo('left', [1, 6], 'the stairs');
        await page.waitFor(`/cellar/.test(document.querySelector('.prompt')?.textContent ?? '')`, 'the stairs prompt', 5000);
        await page.press('Space');
        await page.waitFor(`(() => { const r = window.__game.world.room; return !!r && r.cellar && r.ready; })()`, 'the cellar', 8000);
        await sleep(900);
        for (let i = 0; i < 6 && await page.eval<boolean>(`!!document.querySelector('.dialog')`); i++) { await page.press('Enter'); await sleep(250); }
        await page.waitFor(`!document.querySelector('.banner')`, 'the banner to go', 120_000);
        await page.screenshot(join(OUT, `${room}-${view}-4-cellar.png`));
        await walk.holdTo([3, 5], 'before the bed');
        await sleep(400);
        await page.screenshot(join(OUT, `${room}-${view}-5-cellar-bed.png`));
      }
      if (minute < 0) {
        // out again: the house door stands open behind the player for a moment
        await walk.holdTo([await page.eval<number>(`window.__game.world.room.door ?? 3`), 7], 'the door column');
        await walk.pushUntil('down', `!window.__game.world.room`, 'out of the house');
        for (const [i, ms] of [150, 350, 600].entries()) { await sleep(ms); await page.screenshot(join(OUT, `${room}-${view}-3-outside-${i}.png`)); }
      }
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
