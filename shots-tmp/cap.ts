/** look-eye's capture: tsx .scratch/cap.ts <plan.json> <outdir>. One browser, one page load per session of the plan. Stills only read the game. */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep, type Page } from '../game/e2e/cdp';
import { serve, closeBoxes } from '../game/e2e/frame-probe';
import { teleport } from './tp';
import { carveIn } from '../game/e2e/wakes';

interface Shot { id: string; tile?: [number, number]; facing?: string; minute?: number; fire?: [number, number]; lantern?: boolean; js?: string; wait?: string; settle?: number; hud?: boolean; what?: string; keep?: boolean }
interface Session { name: string; query?: string; seed?: number; view?: 'desk' | 'phone' | 'short'; race?: string; look?: number; js?: string; plan?: 'grid'; minute?: number; run?: boolean; shots: Shot[] }
const [planFile, outArg] = process.argv.slice(2) as [string, string];
const only = process.env.ONLY?.split(',');
const plan = JSON.parse(readFileSync(planFile, 'utf8')) as Session[];
const OUT = resolve(outArg);
mkdirSync(OUT, { recursive: true });
const DIST = resolve(process.env.DIST ?? `${process.env.HOME}/.local/share/game-dist-develop-1222`);
const BUSY = `(() => { const P = window.__painted; if (!P) return -1; return (P.alphaQueue.length + P.shadeQueue.length + P.laterQ.length + P.bandJobs.size + [P.alphaJob, P.standingJob, P.standingStale, P.windJob, P.coverJob, P.fogNoiseJob].filter(Boolean).length) || (P.deferredDone() ? 0 : 1); })()`;
const VIEW = `(() => { const w = window.__game.world, c = w.cameras.main, v = c.worldView; return { tile: [...window.__game.session.pos], zoom: c.zoom, view: [v.x, v.y, v.width, v.height].map((n) => +(n / ${16}).toFixed(3)), minute: window.__painted ? Math.round(window.__painted.litMinute) : null, night: +(w.night ?? 0).toFixed(2), rain: w.rainNow }; })()`;
const HUD = (on: boolean): string => `(() => { const u = document.getElementById('ui'); if (u) u.style.visibility = '${on ? 'visible' : 'hidden'}'; return 1; })()`;

async function settle(page: Page, extra: number): Promise<number> {
  const t0 = Date.now(); let calm = 0;
  while (Date.now() - t0 < 20_000 && calm < 3) { await sleep(250); calm = (await page.eval<number>(BUSY)) === 0 ? calm + 1 : 0; }
  await sleep(extra);
  return calm;
}
const local = await serve(DIST);
const browser = await Browser.launch();
writeFileSync(join(OUT, 'pid'), String((browser as unknown as { proc: { pid: number } }).proc.pid));
let failed = 0;
const DEADLINE = Number(process.env.CAP_UNTIL ?? 0) * 1000 || Infinity;
let late = false;
process.on('SIGTERM', () => { void browser.close().then(() => process.exit(143)); });
try {
  for (const s of plan) {
    if (only && !only.includes(s.name)) continue;
    if (process.env.SKIP_DONE && s.shots.length && s.shots.every((x) => existsSync(join(OUT, `${x.id}.png`)))) continue;
    if (Date.now() > DEADLINE) { late = true; break; }
    const phone = s.view !== 'desk' && s.view !== 'short' && s.view !== undefined;
    const page = await browser.newPage(phone ? { width: 844, height: 390, mobile: true, scale: String(s.view) === 'x3' ? 3 : 2 } : (s.view === 'short' ? { width: 1366, height: 768, mobile: false } : { width: 1920, height: 1080, mobile: false }));
    try {
      const t0 = Date.now();
      await page.send('Storage.clearDataForOrigin', { origin: new URL(local.url).origin, storageTypes: 'all' }); /* an older game kept here asks 'start anew?' */ await page.goto(`${local.url}?debug&seed=${s.seed ?? 6}${s.query ?? '&sky=clear&cloud=0'}`);
      await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 90_000);
      await page.eval('document.fonts.ready.then(() => 1)');
      const gl = await page.eval<string>(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'none'; })()`);
      if (process.env.E2E_SOFT !== '1' && /swiftshader|llvmpipe|none/i.test(gl)) throw new Error(`software renderer: ${gl}`);
      const snap = async (id: string, row: object): Promise<void> => { await page.screenshot(join(OUT, `${id}.png`)); appendFileSync(join(OUT, 'shots.jsonl'), `${JSON.stringify({ id, session: s.name, ...row })}\n`); };
      if (s.name === 'first') { await sleep(2500); await snap('first-title', { what: 'the title screen' }); }
      await page.tap('.title-screen button', 'New game'); await page.waitFor(`!!document.querySelector('.card.race') || /replaces the one saved/.test(document.body.innerText)`, 'the cards or the question', 30_000); if (await page.eval<boolean>(`!document.querySelector('.card.race')`)) await page.tap('.title-screen button', 'Start a new game');
      await page.waitFor(`!!document.querySelector('.card.race')`, 'the race cards', 30_000);
      if (s.name === 'first') { await sleep(1500); await snap('first-races', { what: 'the race cards' }); }
      await page.tap(`.card.race[data-race="${s.race ?? 'core/human'}"]`, '');
      if (s.name === 'first') { await sleep(800); await snap('first-race-picked', { what: 'a race picked' }); }
      await page.tap('.title-screen button', 'Wake up');
      if (s.name === 'first') { await sleep(1500); await snap('first-wake-early', { what: '1.5 s after Wake up' }); }
      await page.waitFor('!!window.__game.session && window.__game.session.started', 'the character to wake', 60_000);
      if (s.name === 'first') { await page.waitFor(`${BUSY} === 0`, 'the land', 90_000); await sleep(1200); await snap('first-wake', { what: 'waking, the first lines', at: await page.eval(VIEW) }); }
      await page.eval(carveIn('Tess'));
      await closeBoxes(page);
      await page.waitFor('!!window.__painted && window.__painted.litMinute >= 0', 'the valley\'s light', 120_000);
      if (!s.run) await page.eval(`(window.__painted.hold.add('clock'), 1)`);
      if (s.js) await page.eval(s.js);
      console.log(`[${s.name}] awake after ${((Date.now() - t0) / 1000).toFixed(1)} s, ${gl.slice(0, 60)}`);
      let shots = s.shots ?? [];
      let minuteNow = -1;
      const minuteTo = async (m: number): Promise<void> => { if (m === minuteNow && !s.run) return; await page.eval(`(window.__painted.setMinute(${m}), 1)`); await page.waitFor(`Math.abs(window.__painted.litMinute - ${m}) <= 6`, `the light at minute ${m}`, 60_000); minuteNow = m; };
      if (s.plan === 'grid') {
        // every tile a player can stand on (flood from both banks), its view by the camera's clamp, then the fewest views that show all of the land any view shows
        await minuteTo(s.minute ?? 720);
        const land = await page.eval<{ tiles: [number, number][]; x0: number; y0: number; cols: number; rows: number }>(`(() => {
          const g = window.__game, w = g.world, ss = g.session, p = window.__painted, seen = new Map(), q = [[6,7],[18,3]];
          for (const [x,y] of q) seen.set(x+','+y,[x,y]);
          for (let i = 0; i < q.length; i++) { const [x,y] = q[i]; for (const [nx,ny] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]) { const k = nx+','+ny; if (seen.has(k) || nx<0||ny<0||nx>=g.bundle.map.width||ny>=g.bundle.map.height) continue; let ok=false; try { ok = !!w.canWalk(ss,nx,ny,[x,y]); } catch {} if (ok) { seen.set(k,[nx,ny]); q.push([nx,ny]); } } }
          return { tiles: [...seen.values()], x0: p.x0, y0: p.y0, cols: p.scene.width/64, rows: p.scene.height/64 }; })()`);
        const VW = 10, VH = 5.625, cl = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
        const Q = 8; // eighths of a tile
        const viewOf = ([x, y]: [number, number]): [number, number] => [cl(x + 0.5 - VW / 2, land.x0, land.x0 + land.cols - VW), cl(y + 0.5 - VH / 2, land.y0, land.y0 + land.rows - VH)];
        const W = 41 * Q, cells = (v: [number, number]): number[] => { const o: number[] = []; for (let r = Math.ceil(v[1] * Q); r < Math.floor((v[1] + VH) * Q); r++) for (let c = Math.ceil(v[0] * Q); c < Math.floor((v[0] + VW) * Q); c++) o.push(r * W + c); return o; };
        const all = land.tiles.map((t) => ({ t, c: cells(viewOf(t)) }));
        const left = new Set(all.flatMap((a) => a.c)); const total = left.size; const picks: [number, number][] = [];
        while (left.size > total * 0.003) { let best = all[0]!, n = -1; for (const a of all) { let k = 0; for (const c of a.c) if (left.has(c)) k++; if (k > n) { n = k; best = a; } } if (n <= 0) break; picks.push(best.t); for (const c of best.c) left.delete(c); }
        picks.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
        const scene = land.cols * Q * land.rows * Q;
        writeFileSync(join(OUT, 'land.json'), JSON.stringify({ ...land, picks, seenShare: total / scene, leftShare: left.size / total }));
        console.log(`grid: ${land.tiles.length} standing tiles, land ${land.cols}x${land.rows} tiles, ${picks.length} screens show ${(100 * (1 - left.size / total)).toFixed(1)}% of what can be seen, which is ${(100 * total / scene).toFixed(1)}% of the painting`);
        shots = picks.map((t) => ({ id: `${s.name}-x${String(t[0]).padStart(2, '0')}y${String(t[1]).padStart(2, '0')}`, tile: t, hud: false }));
        { const five = shots.filter((_, i) => i % 7 === 0); shots = [...five, ...shots.filter((x) => !five.includes(x))]; }
        if (process.env.CAP_LIMIT) { const n = Number(process.env.CAP_LIMIT); shots = shots.filter((_, i) => i % Math.ceil(shots.length / n) === 0).slice(0, n); }
      }
      for (const sh of shots) {
        if (process.env.SKIP_DONE && existsSync(join(OUT, `${sh.id}.png`))) continue;
        const t1 = Date.now();
        if (t1 > DEADLINE) { late = true; break; }
        try {
          if (!sh.keep) await page.eval(`(window.__game.ui.closeAll(), 1)`);
          if (sh.tile) await teleport(page, sh.tile[0], sh.tile[1], sh.facing ? { facing: sh.facing } : {});
          if (sh.minute !== undefined || s.minute !== undefined) await minuteTo(sh.minute ?? s.minute!);
          if (sh.fire) await page.eval(`(() => { const { tick, state } = window.__game.session; state.player.own = { at: [${sh.fire}], lit: tick - 1000, until: tick + 10 * window.__game.bundle.params.day_length_ms, log: 100000 }; return 1; })()`);
          else await page.eval(`(() => { window.__game.session.state.player.own = null; return 1; })()`);
          if (sh.lantern) await page.eval(`(window.__game.world.lightLantern(), 1)`);
          if (!sh.keep) await closeBoxes(page);
          await page.eval(HUD(sh.hud !== false));
          if (sh.js) { const said = await page.eval<unknown>(sh.js); if (typeof said === 'string') console.log(`${sh.id} ${said}`); }
          if (sh.wait) await page.waitFor(sh.wait, sh.id, 400_000);
          let calm = await settle(page, sh.settle ?? 700);
          // a slow machine lets the day end under the shot: its window is closed before the picture
          if (await page.eval<boolean>(`(() => { const b = [...document.querySelectorAll('.panel button')].find((x) => x.textContent.includes('On we go')); if (b) b.click(); return !!b; })()`)) calm = await settle(page, 4000);
          if (s.name.startsWith('p-') || s.plan) { if (await page.eval<boolean>(`!!document.querySelector('.dialog')`)) { await closeBoxes(page); await page.eval('(window.__game.ui.closeAll(), 1)'); calm = await settle(page, 700); } }
          console.log(`MEASURE ${sh.id} ${await page.eval<string>(`(() => { const w = window.__game.world, p = document.querySelector('.prompt'); const r = p && p.getBoundingClientRect(); return JSON.stringify({ figure: w.figureOnPage && w.figureOnPage(), label: r && [r.left, r.top, r.right, r.bottom], left: p && p.style.left, hidden: p && p.hidden, room: w.room ? { x: w.room.player.x, y: w.room.player.y, h: w.room.player.displayHeight, view: [w.room.cameras.main.worldView.x, w.room.cameras.main.worldView.y, w.room.cameras.main.zoom] } : null }); })()`)}`);
          await snap(sh.id, { what: sh.what, at: await page.eval(VIEW), ms: Date.now() - t1, ...(calm < 3 ? { unsettled: true } : {}) });
          console.log(`${sh.id} ${((Date.now() - t1) / 1000).toFixed(1)} s${calm < 3 ? ' UNSETTLED' : ''}`);
        } catch (e) { failed++; console.log(`FAILED ${sh.id}: ${(e as Error).message.slice(0, 300)}`); appendFileSync(join(OUT, 'failed.jsonl'), `${JSON.stringify({ id: sh.id, session: s.name, why: (e as Error).message.slice(0, 300) })}\n`); }
      }
      if (page.errors.length && page.errors.some((e) => /TypeError/.test(e))) console.log(`[${s.name}] the page threw`);
      if (page.errors.length) console.log(`[${s.name}] page errors: ${[...new Set(page.errors)].slice(0, 5).join(' | ').slice(0, 600)}`);
    } catch (e) { failed++; console.log(`FAILED session ${s.name}: ${(e as Error).message.slice(0, 400)}`); await page.screenshot(join(OUT, `FAILED-${s.name}.png`)).catch(() => undefined); }
    page.close();
  }
} finally {
  await browser.close();
  local.server.close();
  console.log(`CAP-DONE failed=${failed}${late ? ' STOPPED-AT-DEADLINE' : ''}`);
}
process.exit(failed ? 1 : 0);
