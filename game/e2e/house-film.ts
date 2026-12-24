// one-off (rig branch, never merged): the houses from noon through the evening to night; each filmed frame waits until every light has reached every piece. pnpm exec tsx game/e2e/house-film.ts DIST OUTDIR
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Browser, sleep } from './cdp';
import { closeBoxes, serve, wake } from './frame-probe';
import { BUSY } from '../../tools/src/stepped-clock';
import { DESKTOP_1080 } from './viewports';

const [dist, outDir] = process.argv.slice(2) as [string, string]; const dry = undefined;
const out = `${outDir}/house-evening.mp4`; // usage: tsx game/e2e/house-evening-clip.ts DIST OUTDIR
const START = (process.env.START ?? '16,2').split(',').map(Number) as [number, number];
// seconds, key held (none: she stands)
const ROUTE: [number, string][] = (process.env.ROUTE ?? '2,;1.2,ArrowDown;2.5,;0.5,ArrowUp;6.8,').split(';').map((s) => s.split(',') as [string, string]).map(([s, k]) => [Number(s), k]);
const FPS = 60, dt = 1000 / FPS;
const local = await serve(resolve(dist));
const browser = await Browser.launch();
const pid = (browser as unknown as { proc: { pid: number } }).proc.pid;
console.log('browser pid', pid);
try {
  const page = await browser.newPage(DESKTOP_1080);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { let s = 123456789; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();` });
  await wake(page, local.url, 'core/west-bank', `&sky=clear&cloud=0${process.env.QUERY ?? ''}`);
  const rend = String(await page.eval(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'n/a'; })()`));
  console.log('renderer', rend);
  if (/swiftshader|llvmpipe|software/i.test(rend)) throw new Error('software renderer');
  await page.eval(`(() => { const s = __game.session; s.pos = [${START}]; s.report(s.pos, false, 'walk'); s.state.player.at = [${START}]; __game.world.placePlayer(${START}); s.facing = 'right'; __painted.setMinuteFirstDay(720); return 1; })()`);
  await page.eval(`(() => { const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; return 1; })()`);
  await sleep(3000);
  await page.waitFor('window.__painted.deferredDone()', 'the land and its grass', 600_000, false);
  await closeBoxes(page);
  await sleep(4000);
  console.log('at', JSON.stringify(await page.eval(`[__game.session.pos, [__game.world.player.x, __game.world.player.y], __painted.wind, __painted.groundBakes ?? null, __painted.bakeFailed ?? null]`)));
  await page.eval(`(() => { let q = []; let v = performance.now(); window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
    window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; return 1; })()`);
  for (let i = 0; i < FPS * 2; i++) await page.eval(`window.__step(${dt})`);
  const busy = async () => { for (let k = 0; k < 60; k++) { const b = await page.eval<number>(BUSY); if (b === 0 && k > 1) return; await page.eval("window.__step(0)"); await sleep(12); } };
  const raw = page as unknown as { send<R>(m: string, p?: object): Promise<R> };
  const shot = async (): Promise<Buffer> => Buffer.from((await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })).data, 'base64');
  mkdirSync(resolve(out, '..'), { recursive: true });
  const ff = dry ? undefined : spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'slow', '-crf', '12', '-threads', '3', resolve(out)], { stdio: ['pipe', 'inherit', 'inherit'] });
  const ended = ff && new Promise<number | null>((ok) => ff.on('close', ok));
  const rows: { key: string; at: (number | string)[] }[] = [];
  const t0 = Date.now();
  let n = 0;
  const set = (m: number) => page.eval(`(window.__painted.setMinuteFirstDay(${m}), 1)`);
  if (process.env.STILLS) {
    for (const spot of process.env.STILLS.split(';')) { const [x, y] = spot.split(',').map(Number);
      await page.eval(`(() => { const s = __game.session; s.pos = [${spot}]; s.state.player.at = [${spot}]; __game.world.placePlayer(${spot}); return 1; })()`);
      for (const m of [720, 1320]) { await set(m); for (let i = 0; i < 60; i++) await page.eval(`window.__step(${dt})`); await busy(); await closeBoxes(page); await busy(); writeFileSync(`${resolve(out)}.${x}-${y}.${m}.png`, await shot()); console.log('still', spot, m); } }
  } else {
    const minutes = [...Array(120).fill(720), ...Array.from({ length: 660 }, (_, i) => 1005 + (570 * i) / 660), ...Array(120).fill(1575)];
    for (const m of minutes) { if (n === 0 || m !== minutes[n - 1]) await set(m % 1440); await page.eval(`window.__step(${dt})`); if (n === 0 || (n >= 120 && n < 780)) { for (let k = 0, w = -1; k < 80; k++) { const now = await page.eval<number>(`__game.world.pool?.counters?.steadyWait ?? 0`); if (now === w) break; w = now; await page.eval('window.__step(0)'); if (k === 79) console.log('not settled', m); } await busy(); if (await page.eval<boolean>(`!!document.querySelector('.dialog')`)) await closeBoxes(page); }
      const b = await shot(); if (!ff!.stdin.write(b)) await new Promise((ok) => ff!.stdin.once('drain', ok)); n++; if (n % 120 === 0) console.log('frame', n, m, ((Date.now() - t0) / 1000).toFixed(0)); }
  }
  if (ff) { ff.stdin.end(); console.log('ffmpeg', await ended); }
  writeFileSync(`${resolve(out)}.rec.json`, JSON.stringify({ fps: FPS, route: ROUTE, start: START, rows }));
  console.log('frames', n, 'errors', JSON.stringify(page.errors.slice(0, 5)));
} finally { await browser.close(); local.server.close(); }
