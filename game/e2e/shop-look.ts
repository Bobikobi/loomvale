/** Temporary, never lands: Pell's shop (and Maru's house at noon) seen and counted from one build (args: dist, out, then the scenes): standing, 180 frames each, and one going-in. */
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
    const page: Page = await browser.newPage(soft ? { width: 640, height: 360, mobile: false } : DESKTOP_1080);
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
      // a body, a place and an hour each; the picture is taken first, then the count
      const picked = process.argv.slice(4);
      const SCENES = [['pell', 'noon', 720, 'clear'], ['pell', '2200', 1320, 'clear'], ['pell', 'rain', 720, 'rain'], ['pell', '1700', 1020, 'clear'], ['maru', 'noon', 720, 'clear']] as const;
      let inside = '';
      for (const [room, name, minute, sky] of SCENES.filter((x) => !picked.length || picked.includes(`${x[0]}-${x[1]}`))) {
        if (inside && inside !== room) { await out(); inside = ''; }
        await at(minute, sky);
        if (!inside) {
          const u = await ups();
          await page.eval(`(() => { let last = performance.now(), worst = 0; window.__long = () => worst; window.__stopLong = false; const f = (t) => { worst = Math.max(worst, t - last); last = t; if (!window.__stopLong) requestAnimationFrame(f); }; requestAnimationFrame((t) => { last = t; requestAnimationFrame(f); }); })()`);
          await enter(room === 'maru' ? maru : pell);
          inside = room;
          await sleep(700);
          const long = Math.round(await page.eval<number>(`(() => { window.__stopLong = true; return window.__long(); })()`)), v = await ups();
          console.log('OPEN', room, JSON.stringify({ longestMs: long, uploads: v[0]! - u[0]!, uploadBytes: v[1]! - u[1]!, ...(await level() as object) }));
          if (soft) await page.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
          await page.waitFor(`!document.querySelector('.banner')`, 'the place banner to go', 120_000).catch(() => undefined);
        }
        const house = await page.eval<boolean>(`!!window.__game.world.room.house`);
        if (!house) await stand(3, 6, 'up'); else if (room === 'pell') await stand(5.75, 8, 'up'); else await stand(7, 7, 'left');
        await settle(`${room} ${name}`);
        await sleep(5000); // the hour was just moved: the room stands some seconds before its picture
        await page.screenshot(join(OUT, `${room}-${name}.png`));
        console.log('SCENE', room, name, JSON.stringify(await page.eval(`(() => { const w = window.__game.world, r = w.room, h = r.house; return { house: !!h, look: r.shown ?? null, dark: w.darkness, sky: w.skyForce, shaft: h?.shaft?.alpha ?? null, prompt: document.querySelector('.prompt')?.textContent ?? '' }; })()`)));
        console.log('COUNT', room, name, JSON.stringify(await page.eval(counted(180))));
      }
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
