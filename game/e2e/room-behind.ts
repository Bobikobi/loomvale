/** Temporary, never lands: what the valley still does behind an open room. The same rows on two pages: `whole` as the game is, `emptied` with the valley's shadows and night pool stopped once the room is ready (args: dist, out, sides). */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { Browser, sleep, type Page } from './cdp';
import { DESKTOP_1080 } from './viewports';
import { TAKE_GROUND, carveIn, seedQuery } from './wakes';
import { FreeWalk } from './walk';
import { RECORDER } from '../../tools/src/feel-record';
const count = (frames: number) => `new Promise((ok) => { const T = window.__feelTotals, rows = []; let last = { ...T }, first = { ...T };
  const L = window.__game.world.game.loop, own = L.callback, ses = window.__game.session, tick0 = ses.tick, t0 = performance.now(); let spent = 0; const ms = [];
  L.callback = function (...a) { const b = performance.now(); own.apply(this, a); spent += performance.now() - b; };
  const f = () => { ms.push(spent); spent = 0; rows.push([T.calls - last.calls, T.binds - last.binds]); last = { ...T }; if (rows.length < ${frames}) return requestAnimationFrame(f);
    const med = (i) => rows.map((r) => r[i]).sort((x, y) => x - y)[${Math.floor(frames / 2)}]; L.callback = own; ms.shift(); ms.sort((x, y) => x - y); const real = performance.now() - t0; ok({ mainMedian: +ms[Math.floor(ms.length / 2)].toFixed(2), mainP90: +ms[Math.floor(ms.length * 0.9)].toFixed(2), realMs: Math.round(real), ticks: ses.tick - tick0, dayMs: window.__game.bundle.params.day_length_ms, frames: rows.length, draws: med(0), drawsMax: Math.max(...rows.map((r) => r[0])), binds: med(1), fbos: T.fbos - first.fbos, uploads: T.ups - first.ups, uploadBytes: T.upb - first.upb }); };
  requestAnimationFrame(f); })`;
// what the night pool filled meanwhile (its own counters): bodies filled must be 0 while the room stands
const counted = (n: number) => `(async () => { const c = () => ({ ...(window.__game.world.pool?.counters ?? {}) }); const a = c(); const r = await ${count(n)}; const b = c(); r.pool = Object.fromEntries(Object.keys(b).filter((k) => typeof b[k] === 'number' && b[k] !== a[k]).map((k) => [k, b[k] - (a[k] ?? 0)])); return r; })()`;
const DIST = resolve(process.argv[2]!);
const OUT = resolve(process.argv[3]!);
const SIDES = (process.argv[4] ?? 'whole,emptied').split(',');
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const INSIDE = `(() => { const r = window.__game.world.room; return !!(r && r.ready && !r.leaving); })()`;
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
  for (const side of SIDES) {
    const page: Page = await browser.newPage(DESKTOP_1080);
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
        await page.eval(`(() => { const g = window.__game, s = g.session, day = g.bundle.params.day_length_ms, half = Math.floor(day / 2); g.world.skyForce = '${sky}'; g.world.cloudForce = ${minute} === 720 ? 2 : null;
          const want = Math.ceil(${minute} * day / 1440), now = (s.tick + half) % day; s.tick += (want - now + day) % day; })()`);
        await sleep(1300);
        for (let i = 0; i < 6 && await page.eval<boolean>(`!!document.querySelector('.dialog')`); i++) { await page.press('Enter'); await sleep(250); }
        await shut();
      };
      await at(390, 'clear');
      await shut();
      const maru = await page.eval<[number, number]>(`window.__game.bundle.npcs['core/elder'].home.door`);
      const pell = await page.eval<[number, number]>(`(() => { const b = window.__game.bundle, n = b.npcs['core/trader'], q = b.map.slots.find((x) => x.id === n.place.slot); return [q.x, q.y]; })()`);
      await page.eval(`(() => { ${RECORDER}; return 1; })()`);
      const ups = () => page.eval<number[]>(`(() => { const T = window.__feelTotals; return [T.ups, T.upb, T.fbos]; })()`);
      const enter = async (d: [number, number]): Promise<void> => {
        await page.eval(`(() => { const g = window.__game, s = g.session, p = s.state.player; p.bag['core/maru-house-key'] = 1; if (!p.journal.includes('core/maru-house-key')) p.journal = [...p.journal, 'core/maru-house-key'].sort();
          s.pos = [${d[0]}, ${d[1] + 1}]; s.facing = 'up'; g.world.placePlayer(${d[0]}, ${d[1] + 1}); })()`);
        await page.waitFor(`document.querySelector('.prompt')?.textContent.includes('Enter ')`, 'door prompt', 120_000);
        await walk.pushUntil('up', `!!(window.__game.world.entering || window.__game.world.room)`, 'door to open', 120_000);
        await page.waitFor(INSIDE, 'room', 120_000);
        await page.waitFor(`!window.__game.world.entering`, 'fade end', 120_000);
      };
      const out = async (): Promise<void> => { await page.eval(`window.__game.world.room.leave()`); await page.waitFor(`!window.__game.world.room`, 'out', 120_000); await sleep(500); };
      const level = () => page.eval(`(() => { const r = window.__game.world.room; return { rests: window.__game.world.valleyRests ?? null, textures: Object.keys(r.textures.list).length, things: r.children.length, painted: !!r.house, patch: !!r.contact }; })()`);
      const stand = (x: number, y: number, dir: string) => page.eval(`(() => { const r = window.__game.world.room; r.body.place([${x}, ${y}]); r.facing = '${dir}'; r.look = '${dir}'; r.drawBody(); r.faceFrame(); })()`);
      const empty = () => page.eval(`(() => { const w = window.__game.world, p = window.__painted, none = () => {};
        const out = { cast: !!w.cast?.update, pool: !!w.pool?.update, shade: typeof p?.copyShade === 'function', units: typeof p?.copyShadeUnits === 'function' };
        if (w.cast) w.cast.update = none; if (w.pool) w.pool.update = none; if (p) { p.copyShade = none; p.copyShadeUnits = none; } return out; })()`);
      const back = () => page.eval(`(() => { const w = window.__game.world, p = window.__painted; if (w.cast) delete w.cast.update; if (w.pool) delete w.pool.update; if (p) { delete p.copyShade; delete p.copyShadeUnits; } return 1; })()`);
      // ordinary play: standing where the player woke, in the meadow's grass; how often the grass takes its shadows anew (PaintedThreads.passes), beside uploads and bytes
      if (side === 'meadow') {
        const passes = () => page.eval<number>(`(() => { const t = [...Object.values(window.__painted.blades ?? {}), ...Object.values(window.__painted)].find((v) => v && typeof v.passes === 'number' && Array.isArray(v.stale)); return t ? t.passes : -1; })()`);
        for (const [hour, minute] of [['1200', 720], ['1700', 1020]] as const) {
          for (let i = 0; i < 2; i++) {
            // each round from the same hour: 600 frames of a busy machine are over an hour of the game's, and the evening's word would hold its clock
            await at(minute, 'clear');
            await sleep(20_000);
            await shut();
            await sleep(1500);
            await page.screenshot(join(OUT, `${side}-${hour}-${i}.png`));
            const was = await passes();
            const row = await page.eval<Record<string, unknown>>(counted(600));
            const now = await passes();
            if (was < 0) { failed++; console.log('NO GRASS on this page'); }
            console.log('COUNT', side, hour, i, JSON.stringify({ passes: now - was, ...row }));
            if (await page.eval<boolean>(`!!window.__game.session.paused`)) { failed++; console.log('HELD CLOCK, no row', side, hour, i); }
          }
        }
        console.log('SIDE DONE', side);
        await page.close?.();
        continue;
      }
      for (const [room, d] of [['pell', pell], ['maru', maru]] as const) {
        await at(720, 'clear');
        await enter(d);
        await page.waitFor(`!document.querySelector('.banner')`, 'the place banner to go', 60_000).catch(() => undefined);
        const house = await page.eval<boolean>(`!!window.__game.world.room.house`);
        for (const [hour, minute] of [['1200', 720], ['2200', 1320]] as const) {
          await at(minute, 'clear');
          if (house) await stand(7, 7, 'left'); else await stand(3, 6, 'left');
          if (side === 'emptied') console.log('EMPTIED', room, hour, JSON.stringify(await empty()));
          // the clock was moved: what that asks for is let through first, the same wait on both pages
          await sleep(process.env.E2E_SOFT === '1' ? 2000 : 20_000);
          // a day's summary may open late, in that wait: it holds the clock, and a held valley is no row
          await shut();
          await sleep(1500);
          console.log('LEVEL', side, room, hour, JSON.stringify(await level()));
          await page.screenshot(join(OUT, `${side}-${room}-${hour}.png`));
          for (let i = 0; i < 2; i++) console.log('COUNT', side, room, hour, i, JSON.stringify(await page.eval(counted(process.env.E2E_SOFT === '1' ? 20 : 180))));
          if (await page.eval<boolean>(`!!window.__game.session.paused`)) { failed++; console.log('HELD CLOCK, no row', side, room, hour); }
          if (side === 'emptied') await back();
        }
        await out();
      }
      console.log('SIDE DONE', side);
    } catch (e) {
      failed++;
      console.error('FAILED', e instanceof Error ? e.message : e);
      console.log('ERRORS', JSON.stringify(page.errors.slice(-6)).slice(0, 3000));
      await page.screenshot(join(OUT, `failed-${side}.png`)).catch(() => undefined);
    }
    await page.close?.();
  }
  await browser.close().catch((e: unknown) => console.error('closing', e));
  server.close();
  if (failed) process.exitCode = 1; else console.log('ALL DONE');
}
main().catch((e: unknown) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
