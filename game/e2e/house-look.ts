/**
 * A look at Maru's painted house on a machine without a GPU (args: dist, out, look|door). A temporary branch holds it; it never lands.
 * look: the room at noon and at night, and the three races. door: the door in and out, in a clear sky and after a storm seen inside.
 */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { Browser, sleep, type Page } from './cdp';
import { TAKE_GROUND, carveIn, seedQuery } from './wakes';
import { FreeWalk } from './walk';
import { RECORDER } from '../../tools/src/feel-record';

const DIST = resolve(process.argv[2]!);
const OUT = resolve(process.argv[3]!);
const MODE = process.argv[4]!;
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
      const door = await page.eval<[number, number]>(`window.__game.bundle.npcs['core/elder'].home.door`);
      const place = () => page.eval(`(() => { const g = window.__game, s = g.session, p = s.state.player; p.bag['core/maru-house-key'] = 1; if (!p.journal.includes('core/maru-house-key')) p.journal = [...p.journal, 'core/maru-house-key'].sort();
          s.pos = [${door[0]}, ${door[1] + 1}]; s.facing = 'up'; g.world.placePlayer(${door[0]}, ${door[1] + 1}); })()`);
      const enter = async (): Promise<void> => {
        await page.waitFor(`document.querySelector('.prompt')?.textContent.includes('Enter ')`, 'door prompt', 90_000);
        await walk.pushUntil('up', `!!(window.__game.world.entering || window.__game.world.room)`, 'door to open', 90_000);
        await page.waitFor(INSIDE, 'room', 90_000);
        await page.waitFor(`!window.__game.world.entering`, 'fade end', 90_000);
      };
      const stand = (x: number, y: number, dir: string) => page.eval(`(() => { const r = window.__game.world.room; r.body.place([${x}, ${y}]); r.facing = '${dir}'; r.look = '${dir}'; r.drawBody(); r.faceFrame(); })()`);
      const turns = async (what: string): Promise<void> => {
        const f = `window.__game.world.game.loop.frame`;
        const a = await page.eval<number>(f); await sleep(4000); const b = await page.eval<number>(f);
        if (page.errors.length) log("page errors so far", JSON.stringify(page.errors.slice(-4)).slice(0, 800));
        if (b <= a || page.errors.some((e) => /(Type|Reference|Range)Error/.test(e))) throw new Error(`${what}: the game's loop went from ${a} to ${b}, errors ${JSON.stringify(page.errors.slice(-4)).slice(0, 1500)}`);
      };
      const leave = async (): Promise<void> => {
        await stand(6, 10, 'down');
        await walk.pushUntil('down', `!window.__game.world.room`, 'out of the house', 90_000);
      };
      log('in the valley, painted ground', await page.eval(`!!window.__game.painted`));
      await at(720, 'clear');
      await place();
      if (MODE === 'lamps') {
        // the two open doors by night from the square, in the full frame, the player out of the way
        const pell = await page.eval<[number, number]>(`(() => { const b = window.__game.bundle, n = b.npcs['core/trader'], q = b.map.slots.find((x) => x.id === n.place.slot); return [q.x, q.y]; })()`);
        await at(1200, 'clear');
        // a machine without a card draws a full frame in seconds: there the proof is one small pair of stills and a short count
        const brief = process.env.E2E_SOFT === '1';
        await size(brief ? 640 : 1920, brief ? 360 : 1080);
        for (const [name, d] of ([['maru', door], ['pell', pell]] as const).filter(([n]) => !brief || n === 'pell')) {
          await page.eval(`(() => { const g = window.__game, s = g.session; s.pos = [${d[0]} + 2, ${d[1]} + 1]; s.facing = 'down'; g.world.placePlayer(${d[0]} + 2, ${d[1]} + 1); })()`);
          await frames(10);
          // the door's first opening: the longest frame, and the most the doors' own step took (it makes the four pictures of the swing)
          await page.eval(`(() => { const ds = window.__game.painted?.doors ?? window.__painted?.doors ?? Object.values(window.__game.painted ?? {}).concat(Object.values(window.__painted ?? {})).find((v) => v && v.entries && v.hold);
            const O = window.__open = { frame: 0, step: 0, on: true }, step = ds.step; ds.step = (t) => { const a = performance.now(); step.call(ds, t); O.step = Math.max(O.step, performance.now() - a); };
            O.off = () => { O.on = false; delete ds.step; }; let last = performance.now(); const f = (t) => { O.frame = Math.max(O.frame, t - last); last = t; if (O.on) requestAnimationFrame(f); }; requestAnimationFrame((t) => { last = t; requestAnimationFrame(f); }); })(), 1`);
          await frames(60);
          const idle = await page.eval(`(() => { const O = window.__open, r = [O.frame, O.step]; O.frame = O.step = 0; return r; })()`);
          log('DOORS', name, JSON.stringify(await page.eval(`(() => { const all = Object.values(window.__game.painted ?? {}).concat(Object.values(window.__painted ?? {})); const ds = window.__game.painted?.doors ?? window.__painted?.doors ?? all.find((v) => v && v.entries && v.hold); if (!ds) return Object.keys(window.__painted ?? {}); window.__doors = ds; ds.hold([${d[0]}, ${d[1]}], 1); return ds.entries.map((e) => [e.door.house, e.door.tile, e.t]); })()`)));
          await frames(10); await sleep(1500); await frames(4);
          log('FIRST OPENING', name, 'longest frame ms, longest door step ms: before', JSON.stringify(idle), 'opening', JSON.stringify(await page.eval(`(() => { const O = window.__open; O.off(); return [O.frame, O.step]; })()`)));
          log('LIT', name, JSON.stringify(await page.eval(`window.__doors.entries.filter((e) => e.held).map((e) => [e.door.house, e.shown, !!e.glow?.visible, e.glow?.alpha, !!e.room, e.error])`)));
          // each hour with the lamp's pool over the lit room (today) and with the room left out of it (new), in one page
          await page.eval(`(window.__rooms = window.__doors.litRooms, 1)`);
          const pair = async (what: string) => {
            for (const on of [false, true]) {
              await page.eval(`(window.__doors.litRooms = ${on ? 'window.__rooms' : '() => []'}, 1)`);
              await frames(6); await sleep(700); await frames(4);
              log('ROOMS', name, what, on, JSON.stringify(await page.eval(`window.__doors.litRooms().map((r) => [r.x, r.y, r.w, r.h, r.share])`)));
              for (let i = 0; i < 4; i++) { await shut(); await sleep(500); }
              await frames(30);
              log('BOX', name, what, on, JSON.stringify(await page.eval(`(() => { const v = window.__game.world.cameras.main, o = window.__doors.opening([${d[0]}, ${d[1]}]), w = v.worldView, k = v.zoom; return [(o.left - w.x) * k, (o.sill - 7.75 - w.y) * k, (o.right - w.x) * k, (o.sill - w.y) * k, v.width]; })()`)));
              await shot(`lamps-${name}-${what}-${on ? 'new' : 'today'}`);
            }
          };
          if (!brief) {
          await at(1230, 'clear');
          await frames(10); await sleep(1500); await frames(4);
          await pair('2030');
          }
          await at(1320, 'clear');
          await frames(10); await sleep(1500); await frames(4);
          await pair('2200');
          await page.eval(`(() => { const g = window.__game, s = g.session; s.pos = [${d[0]}, ${d[1]} + 1]; s.facing = 'up'; g.world.placePlayer(${d[0]}, ${d[1]} + 1); })()`);
          await frames(10); await sleep(1500); await frames(4);
          if (!brief) await pair('2200-her');
          if (name !== 'pell') continue;
          // what the held-down room costs a frame: the same page without it (develop's own drawing) and with it, twice each, standing and walking; the frames that drew the pool again apart
          await page.eval(`(() => { ${RECORDER}; return 1; })()`);
          const cost = `new Promise((ok) => { const T = window.__feelTotals, C = window.__game.world.pool.counters, rows = []; let t = [T.calls, T.binds, T.ups, T.fbos, C.redraw];
            const f = () => { const u = [T.calls, T.binds, T.ups, T.fbos, C.redraw]; rows.push(u.map((v, i) => v - t[i])); t = u; if (rows.length < ${brief ? 12 : 90}) return requestAnimationFrame(f);
              const med = (l, i) => l.map((r) => r[i]).sort((x, y) => x - y)[l.length >> 1], of = (l) => ({ frames: l.length, draws: med(l, 0), drawsMax: l.length ? Math.max(...l.map((r) => r[0])) : 0, binds: med(l, 1), uploads: med(l, 2), fbos: med(l, 3) });
              ok({ redraws: rows.reduce((n, r) => n + r[4], 0), redrawFrames: of(rows.filter((r) => r[4])), between: of(rows.filter((r) => !r[4])) }); };
            requestAnimationFrame(f); })`;
          await page.eval(`window.__game.world.placePlayer(${d[0]} + 1, ${d[1]} + 1), 1`);
          await frames(brief ? 20 : 120);
          for (const gait of ['standing', 'walking']) {
            if (gait === 'walking') await page.eval(`(() => { let n = 0; const k = (t, c) => window.dispatchEvent(new KeyboardEvent(t, { code: c, key: c, bubbles: true })); window.__pace = setInterval(() => { const c = n++ % 2 ? 'ArrowLeft' : 'ArrowRight'; k('keyup', 'ArrowLeft'); k('keyup', 'ArrowRight'); k('keydown', c); }, 500); })()`);
            for (const on of [false, true, false, true]) {
              await shut();
              await page.eval(`(window.__doors.litRooms = ${on ? 'window.__rooms' : '() => []'}, 1)`);
              await frames(20);
              log('COST', gait, on ? 'new' : 'today', JSON.stringify(await page.eval(cost)));
            }
          }
          await page.eval(`(() => { clearInterval(window.__pace); for (const c of ['ArrowLeft', 'ArrowRight']) window.dispatchEvent(new KeyboardEvent('keyup', { code: c, key: c, bubbles: true })); })()`);
        }
      } else if (MODE === 'feet') {
        // the figure on the boards of both rooms, each still once without the patch under the feet and once with it, in one page
        const pell = await page.eval<[number, number]>(`(() => { const b = window.__game.bundle, n = b.npcs['core/trader'], q = b.map.slots.find((x) => x.id === n.place.slot); return [q.x, q.y]; })()`);
        const go = async (d: [number, number]) => { await page.eval(`(() => { const g = window.__game, s = g.session; s.pos = [${d[0]}, ${d[1] + 1}]; s.facing = 'up'; g.world.placePlayer(${d[0]}, ${d[1] + 1}); })()`); await frames(4); await enter(); };
        const out = async () => { await page.eval(`(() => { const r = window.__game.world.room; r.body.place([r.grid.door, r.grid.rows - 2]); r.facing = 'down'; r.look = 'down'; r.drawBody(); r.faceFrame(); })()`); await walk.pushUntil('down', `!window.__game.world.room`, 'out of the room', 90_000); };
        const counts = () => page.eval(`(() => { const r = window.__game.world.room; return { textures: Object.keys(r.textures.list).length, things: r.children.length, patch: r.contact && [r.contact.x, r.contact.y, r.contact.displayWidth, r.contact.displayHeight], player: [r.player.x, r.player.y] }; })()`);
        for (const race of ['human', 'elf', 'skeleton']) {
          await page.eval(`(() => { window.__game.session.state.player.race = 'core/${race}'; window.__game.world.askFigure('core/${race}', 0); })()`);
          await page.waitFor(`window.__game.world.figureHere(window.__game.session)`, race + "'s own sheets", 90_000);
          for (const [name, d, spot] of [['maru', door, [7, 7]], ['pell', pell, [3, 6]]] as const) {
            await at(720, 'clear');
            await go([d[0], d[1]]);
            log('IN', race, name, JSON.stringify(await counts()));
            await size(1920, 1080); await frames(4);
            await page.waitFor(`!document.querySelector('.banner')`, 'the place banner to go', 60_000).catch(() => undefined);
            for (const [hour, minute] of race !== 'elf' ? [['1200', 720], ['2200', 1320]] as const : [['1200', 720]] as const) {
              await at(minute, 'clear');
              for (const dir of ['down', 'left']) for (const on of [false, true]) {
                await stand(spot[0], spot[1], dir); await page.eval(`window.__game.world.room.contact.setVisible(${on}), 1`); await frames(4);
                await shot(`feet-${name}-${race}-${hour}-${dir}-${on ? 'new' : 'today'}`);
              }
            }
            await size(640, 360); await frames(4);
            await out();
          }
        }
        await at(720, 'clear');
        for (let i = 0; i < 6; i++) { await go([door[0], door[1]]); log('AGAIN', i, JSON.stringify(await counts())); await out(); }
        await turns('the valley after it');
      } else if (MODE === 'look') {
        await enter();
        log('painted room', await page.eval(`!!window.__game.world.room.house`));
        await size(1920, 1080);
        await frames(4);
        await page.waitFor(`!document.querySelector('.banner')`, 'the place banner to go', 60_000).catch(() => undefined);
        for (const [name, minute, sky] of [['1200-clear', 720, 'clear'], ['2200-clear', 1320, 'clear'], ['2030-clear', 1230, 'clear'], ['2200-rain', 1320, 'rain']] as const) {
          await at(minute, sky);
          await stand(7, 7, 'up');
          await frames(6);
          log(name, JSON.stringify(await page.eval(`(() => { const r = window.__game.world.room, c = r.cameras.main; return { dark: window.__game.world.darkness, zoom: c.zoom, view: [c.worldView.x, c.worldView.y, c.worldView.width] }; })()`)));
          await shot(`house-${name}`);
        }
        await at(720, 'clear');
        for (const race of ['human', 'elf', 'skeleton']) for (const dir of ['down', 'left', 'up']) {
          await page.eval(`(() => { window.__game.session.state.player.race = 'core/${race}'; window.__game.world.askFigure('core/${race}', 0); })()`);
          await page.waitFor(`window.__game.world.figureHere(window.__game.session)`, race + "'s own sheets", 90_000);
          await stand(7, 7, dir); await frames(6); await sleep(1500); await stand(7, 7, dir); await frames(4);
          log('RACE', race, dir, JSON.stringify(await page.eval(`(() => { const p = window.__game.world.room.player; return { key: p.texture.key, frame: p.frame.name, scale: p.scaleX, origin: p.originY, y: p.y }; })()`)));
          await shot(`race-${race}-${dir}`);
        }
        // walking: a pose of the step every 6 units of ground, held still for the picture
        for (const race of ['human', 'elf', 'skeleton']) for (const k of [0, 1, 2]) {
          await page.eval(`(() => { window.__game.session.state.player.race = 'core/${race}'; const r = window.__game.world.room; r.walk = () => {}; r.body.place([7, 7]); r.facing = 'left'; r.look = 'left'; r.drawBody(); r.body.moving = true; r.body.walked = ${k * 24}; r.faceFrame(); })()`);
          await frames(6); await sleep(800);
          await page.eval(`(() => { const r = window.__game.world.room; r.body.moving = true; r.body.walked = ${k * 24}; r.faceFrame(); })()`); await frames(3);
          log('WALK', race, k, JSON.stringify(await page.eval(`(() => { const p = window.__game.world.room.player; return { key: p.texture.key, frame: p.frame.name, scale: p.scaleX, origin: p.originY }; })()`)));
          await shot(`walk-${race}-${k}`);
        }
        await turns('the room');
      } else {
        for (const [name, minute, sky] of [['1200-clear', 720, 'clear'], ['2030-clear', 1230, 'clear'], ['2200-clear', 1320, 'clear'], ['2200-storm', 1320, 'rain'], ['after-storm', 1320, 'rain'], ['next-noon', 720, 'clear']] as const) {
          await enter();
          log('IN', name, 'painted room', await page.eval(`!!window.__game.world.room.house`));
          await turns(`${name}, inside`);
          await at(minute, sky);
          if (sky === 'rain') {
            // a real flash of the storm is waited for; a slow machine can miss it between two frames, and then the room is handed one as the valley hands it
            const seen = await page.waitFor(`!!window.__game.world.room.stormTint`, 'a flash', 90_000).then(() => 'the storm gave it', () => 'handed by the rig');
            if (seen !== 'the storm gave it') { await page.eval(`window.__game.world.room.setFlash(0.2)`); await frames(3); }
            log('FLASH', name, seen, await page.eval(`!!window.__game.world.room.stormTint`));
          }
          await leave();
          await shot(`door-${name}-0`);
          await frames(2);
          await shot(`door-${name}-1`);
          await turns(`${name}, outside`);
          const now = await page.eval<{ pos: number[]; shown: boolean }>(`({ pos: [...window.__game.session.pos], shown: window.__game.world.cameras.main.visible })`);
          log('OUT', name, JSON.stringify(now), 'door', JSON.stringify(door));
          if (!now.shown || now.pos[0] !== door[0]) throw new Error(`${name}: not on the doorstep: ${JSON.stringify(now)}`);
          await place();
        }
      }
      log('ALL PASSED', MODE);
  } catch (e) {
    failed++;
    log('FAILED', e instanceof Error ? e.message : e);
    log('ERRORS', JSON.stringify(page.errors.slice(-6)).slice(0, 3000));
    log('STATE', JSON.stringify(await page.eval(`(() => { const g = window.__game, w = g.world; return { entering: w.entering, room: !!w.room, leaving: w.room?.leaving, paused: g.session.paused, pos: [...g.session.pos], prompt: document.querySelector('.prompt')?.textContent, dialog: document.querySelector('.dialog')?.textContent?.slice(0, 120), frame: w.game.loop.frame }; })()`).catch(() => null)));
    await page.screenshot(join(OUT, `${MODE}-failed.png`)).catch(() => undefined);
  }
  await browser.close().catch((e: unknown) => console.error('closing', e));
  server.close();
  if (failed) process.exitCode = 1;
}
main().catch((e: unknown) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
