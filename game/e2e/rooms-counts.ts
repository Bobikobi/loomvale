/** Temporary, never lands: what a room costs, from one build (args: dist, out): openings, standing, walking, noon and 22:00, human and elf, Maru's room and Pell's; then ten times in and out. */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { Browser, sleep, type Page } from './cdp';
import { DESKTOP_1080 } from './viewports';
import { TAKE_GROUND, carveIn, seedQuery } from './wakes';
import { FreeWalk } from './walk';
import { RECORDER } from '../../tools/src/feel-record';
const count = (frames: number) => `new Promise((ok) => { const T = window.__feelTotals, rows = []; let last = { ...T }, first = { ...T };
  const f = () => { rows.push([T.calls - last.calls, T.binds - last.binds]); last = { ...T }; if (rows.length < ${frames}) return requestAnimationFrame(f);
    const med = (i) => rows.map((r) => r[i]).sort((x, y) => x - y)[${Math.floor(frames / 2)}]; ok({ frames: rows.length, draws: med(0), drawsMax: Math.max(...rows.map((r) => r[0])), binds: med(1), fbos: T.fbos - first.fbos, uploads: T.ups - first.ups, uploadBytes: T.upb - first.upb }); };
  requestAnimationFrame(f); })`;
// what the night pool filled meanwhile (its own counters): bodies filled must be 0 while the room stands
const counted = (n: number) => `(async () => { const c = () => ({ ...(window.__game.world.pool?.counters ?? {}) }); const a = c(); const r = await ${count(n)}; const b = c(); r.pool = Object.fromEntries(Object.keys(b).filter((k) => typeof b[k] === 'number' && b[k] !== a[k]).map((k) => [k, b[k] - (a[k] ?? 0)])); return r; })()`;
const DIST = resolve(process.argv[2]!);
const OUT = resolve(process.argv[3]!);
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const INSIDE = `(() => { const r = window.__game.world.room; return !!(r && r.ready && !r.leaving); })()`;
async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const soft = process.env.E2E_SOFT === '1' || process.env.E2E_GPU !== '1';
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
  {
    const page: Page = await browser.newPage(DESKTOP_1080);
    try {
      const walk = new FreeWalk(page, false);
      const gpu = await page.eval<string>(`(() => { const g = document.createElement('canvas').getContext('webgl'); const x = g && g.getExtension('WEBGL_debug_renderer_info'); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'unknown'; })()`);
      console.log('RENDERER', gpu);
      if (!soft && /swiftshader|llvmpipe|software|unknown/i.test(gpu)) throw new Error(`a software renderer: ${gpu}`);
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
        // the day's summary can open some seconds after the hour was moved, so it is put away again until the door answers
        for (let i = 0; ; i++) {
          await shut();
          if (await page.waitFor(`document.querySelector('.prompt')?.textContent.includes('Enter ')`, 'door prompt', 5000).then(() => true, () => false)) break;
          if (i > 20) throw new Error('no door prompt');
        }
        await walk.pushUntil('up', `!!(window.__game.world.entering || window.__game.world.room)`, 'door to open', 90_000);
        await page.waitFor(INSIDE, 'room', 120_000);
        await page.waitFor(`!window.__game.world.entering`, 'fade end');
      };
      // the valley goes on being built behind the room after an opening or a moved hour: a count waits until 60 frames in a row upload nothing, and says how long that took
      const settle = async (what: string): Promise<void> => {
        const t = Date.now(), cap = soft ? 15_000 : 40_000; let n = -1;
        while (Date.now() - t < cap) { n = (await page.eval<{ uploads: number }>(count(60))).uploads; if (n === 0) break; }
        console.log('SETTLE', what, JSON.stringify({ ms: Date.now() - t, uploadsLast60: n }));
        await shut();
      };
      const out = async (): Promise<void> => { await page.eval(`(window.__game.world.room.leave(), 1)`); await page.waitFor(`!window.__game.world.room`, 'out', 120_000); await sleep(500); };
      const level = () => page.eval(`(() => { const r = window.__game.world.room; return { textures: Object.keys(r.textures.list).length, things: r.children.length, painted: !!r.house, patch: !!r.contact }; })()`);
      // what the body (and the patch under it) covers on the screen, in screen pixels: its whole quad, and its opaque pixels alone
      const area = () => page.eval(`(() => { const r = window.__game.world.room, z = r.cameras.main.zoom, of = (o) => { if (!o) return null; const f = o.frame, c = document.createElement('canvas'); c.width = f.cutWidth; c.height = f.cutHeight;
        const x = c.getContext('2d'); x.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight); const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
        const k = Math.abs(o.scaleX * o.scaleY) * z * z; return { key: o.texture.key, scale: o.scaleX, quad: Math.round(f.cutWidth * f.cutHeight * k), opaque: Math.round(n * k) }; };
        return { zoom: z, body: of(r.player), patch: of(r.contact) }; })()`);
      const stand = (x: number, y: number, dir: string) => page.eval(`(() => { const r = window.__game.world.room; r.body.place([${x}, ${y}]); r.facing = '${dir}'; r.look = '${dir}'; r.drawBody(); r.faceFrame(); })()`);
      for (const race of soft ? ['human'] : ['human', 'elf']) {
        await page.eval(`(() => { const g = window.__game; g.session.state.player.race = 'core/${race}'; g.world.askFigure?.('core/${race}', 0); })()`);
        await page.waitFor(`!window.__game.world.figureHere || window.__game.world.figureHere(window.__game.session)`, `${race}'s own sheets`, 90_000);
        await sleep(1500);
        for (const [room, d] of [['maru', maru], ['pell', pell]] as const) {
          await at(720, 'clear');
          for (let i = 0; i < 3; i++) {
            const u = await ups();
            await page.eval(`(() => { let last = performance.now(), worst = 0; window.__long = () => worst; window.__stopLong = false; const f = (t) => { worst = Math.max(worst, t - last); last = t; if (!window.__stopLong) requestAnimationFrame(f); }; requestAnimationFrame((t) => { last = t; requestAnimationFrame(f); }); })()`);
            await enter(d);
            await sleep(700);
            const long = Math.round(await page.eval<number>(`(() => { window.__stopLong = true; return window.__long(); })()`));
            const v = await ups();
            console.log('OPEN', race, room, i, JSON.stringify({ longestMs: long, uploads: v[0]! - u[0]!, uploadBytes: v[1]! - u[1]!, ...(await level() as object) }));
            if (i < 2) await out();
          }
          await page.waitFor(`!document.querySelector('.banner')`, 'the place banner to go', 20_000).catch(() => undefined);
          const house = await page.eval<boolean>(`!!window.__game.world.room.house`);
          for (const [hour, minute] of [['1200', 720], ['2200', 1320]] as const) {
            await at(minute, 'clear');
            if (house) await stand(7, 7, 'left'); else await stand(3, 6, 'left');
            await settle(`${race} ${room} ${hour}`);
            if (race === 'human') await page.screenshot(join(OUT, `${race}-${room}-${hour}.png`));
            console.log('AREA', race, room, hour, JSON.stringify(await area()));
            console.log('COUNT', race, room, hour, 'standing', JSON.stringify(await page.eval(counted(90))));
            await page.eval(`(() => { let n = 0; const k = (t, c) => window.dispatchEvent(new KeyboardEvent(t, { code: c, key: c, bubbles: true })); window.__pace = setInterval(() => { const c = n++ % 2 ? 'ArrowLeft' : 'ArrowRight'; k('keyup', 'ArrowLeft'); k('keyup', 'ArrowRight'); k('keydown', c); }, 500); })()`);
            await sleep(300);
            console.log('COUNT', race, room, hour, 'walking', JSON.stringify(await page.eval(counted(90))));
            await page.eval(`(() => { clearInterval(window.__pace); for (const c of ['ArrowLeft', 'ArrowRight']) window.dispatchEvent(new KeyboardEvent('keyup', { code: c, key: c, bubbles: true })); })()`);
            await sleep(200);
          }
          await out();
        }
      }
      await at(720, 'clear');
      for (let i = 0; i < (soft ? 2 : 10); i++) { await enter(maru); console.log('LEVEL', i, JSON.stringify(await level())); await out(); }
      console.log('ALL DONE');
    } catch (e) {
      failed++;
      console.error('FAILED', e instanceof Error ? e.message : e);
      console.log('ERRORS', JSON.stringify(page.errors.slice(-6)).slice(0, 3000));
      await page.screenshot(join(OUT, `failed.png`)).catch(() => undefined);
    }
    await page.close?.();
  }
  await browser.close().catch((e: unknown) => console.error('closing', e));
  server.close();
  if (failed) process.exitCode = 1;
}
main().catch((e: unknown) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
