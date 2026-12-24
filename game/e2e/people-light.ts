/**
 * The town's people and the player on one tile, at three hours, on a machine without a GPU (args: dist, out). A temporary branch holds it; it never lands.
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
/** `kit`: every map as built; `none`: Wenna and the traveller without theirs, as develop has them */
const NORMALS = process.argv[4] ?? 'kit';
/** `feet`: the figures hidden (cropped to nothing, their shadows and the player's patch kept), on open cobbles, by day */
const FEET = process.argv[5] === 'feet';
/** `night`: 22:00 alone, each picture once the land's lighting is done, at least 12 s and 60 frames after the figure is placed, and again 10 s later */
const NIGHT = process.argv[5] === 'night';
const T0 = Date.now();
const log = (...a: unknown[]) => console.log(`${Math.round((Date.now() - T0) / 1000)} s`, ...a);

/** the night's light on the painted pieces so far: pieces read, turns waited for (the stills tool's own measure) */
const LIT_SO_FAR = `(() => { const c = window.__game.world.pool?.counters, m = window.__painted.pieceMapsOf; return c ? m.size + ' ' + c.steadyWait : ''; })()`;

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
      await page.goto(`${url}?debug${seedQuery('core/north-meadow')}&zoom=12&hold=nomist,nofog&normals=${NORMALS}${FEET ? '&figedge=0' : ''}`);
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
      const people = { wenna: 'chars/wenna_idle_front', maru: 'chars/maru_idle_front', pell: 'chars/pell_idle_front', ketil: 'chars/ketil_idle_front' } as const;
      const [px, py] = FEET ? [20, 2] : [22, 4];
      const put = (x: number, y: number) => page.eval(`(() => { const g = window.__game, s = g.session; s.pos = [${x}, ${y}]; s.facing = 'down'; g.world.placePlayer(${x}, ${y}); return 1; })()`);
      // she stands beside, the shown person's tile in the view (a tile is 192 px of the 1280 x 720 page)
      const [bx, by] = FEET ? [22, 3] : [24, 5];
      await put(bx, by);
      await frames(12);
      await page.eval(`(() => { const w = window.__game.world; window.__who = w.people.find((p) => p.texture.key.includes('wenna_')); w.blinks = w.blinks.filter((b) => b.spr !== window.__who); if (${FEET}) { window.__who.setPosition((${px} + 0.5) * 16, (${py} + 1) * 16).setDepth((${py} + 1) * 16); window.__who.setCrop(0, 0, 0, 0); } return !!window.__who; })()`);
      await size(1280, 720);
      const where = () => page.eval(`(() => { const w = window.__game.world, c = w.cameras.main, v = c.worldView, r = window.devicePixelRatio;
        const of = (o) => ({ key: o.texture.key, frame: o.frame.name, x: (o.x - v.x) * c.zoom, y: (o.y - v.y) * c.zoom, sx: o.scaleX * c.zoom, sy: o.scaleY * c.zoom, ox: o.originX, oy: o.originY, flip: o.flipX, shown: o.visible, lit: o.lighting, tint: o.tintTopLeft, map: !!o.texture.dataSource[0], depth: o.depth });
        return { who: of(window.__who), her: of(w.player), people: w.people.length, contact: w.cast ? [...(w.cast.casters ?? [])].length : -1, day: w.night }; })()`);
      const set = (key: string | undefined) => page.eval(`(() => { const o = window.__who; ${key ? `o.setVisible(true).setTexture('core/base-kit:${key}', 0); if (${FEET}) o.setCrop(0, 0, 0, 0);` : 'o.setVisible(false);'} return 1; })()`);
      for (const [name, minute] of ([['1300', 780], ['1815', 1095], ['2200', 1320]] as const).filter(([n]) => (NIGHT ? n === '2200' : !FEET || n !== '2200'))) {
        for (const pass of (NIGHT ? ['empty', 'wenna', 'her', 'maru', 'empty2'] : ['empty', ...Object.keys(people), 'empty2', 'her']) as string[]) {
          if (NIGHT) await page.eval(`(() => { if (window.__adv) window.__game.session.advance = window.__adv; return 1; })()`);
          await put(pass === 'her' ? px : bx, pass === 'her' ? py : by);
          await set((people as Record<string, string>)[pass]);
          // a minute on and back, so the shadows are laid again for this drawing
          await at(minute - 2, 'clear');
          await at(minute, 'clear');
          if (pass !== 'her') await set((people as Record<string, string>)[pass]);
          // the clock stands while the land is lit: on a slow machine the wait would carry the hour on
          if (NIGHT) await page.eval(`(() => { const s = window.__game.session; window.__adv ??= s.advance; s.advance = () => undefined; return 1; })()`);
          await frames(10);
          await sleep(NIGHT ? 12_000 : 900);
          if (NIGHT) {
            await frames(20);
            // the pieces take the night's light two a frame: waited for until the count of those read and of the turns waited for holds over 30 frames
            const so = () => page.eval<string>(LIT_SO_FAR);
            for (let was = '', now = await so(); was !== now && Date.now() - T0 < 50 * 60_000; now = await so()) { was = now; await frames(15); }
            log('LIGHT', pass, await so());
            await page.waitFor(SETTLED, `the land lit for ${pass}`, 240_000);
            await page.waitFor(`${BUSY} === 0`, `nothing on its way for ${pass}`, 240_000);
          }
          if (FEET) await page.eval(`(() => { const p = window.__game.world.player; if (${pass === 'her'}) p.setCrop(0, 0, 0, 0); else p.setCrop(); return 1; })()`);
          await frames(4);
          const lost = await page.eval<string[]>(`${JSON.stringify(Object.values(people))}.filter((k) => !window.__game.world.textures.exists("core/base-kit:" + k))`);
          if (lost.length) log("SHEETS NOT HERE", lost.join(" "));
          log('WHERE', name, pass, JSON.stringify(await where()));
          await shot(`${name}-${pass}`);
          if (NIGHT) {
            await sleep(10_000);
            await frames(15);
            log('LATE', pass, 'light', await page.eval<string>(LIT_SO_FAR), 'minute', await page.eval<number>('window.__painted.minuteNow()'));
            await shot(`${name}-${pass}-late`);
          }
        }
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
