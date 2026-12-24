// one-off, never lands: a house's windows go dark and its chimney's smoke thins and stops, at the game's own pace; she stands still, the mist held off.
// usage: E2E_GPU=1 pnpm exec tsx game/e2e/rig-chimney-sleeps.ts DIST OUTFOLDER NAME   (NAME: smoke; smoke-day for a trial by daylight; RIG_SECONDS and RIG_SETTLE shorten a trial)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from './cdp';
import { closeBoxes, serve, wake } from './frame-probe';
import { DESKTOP_1080 } from './viewports';

const [dist = '', folder = '', name = 'smoke'] = process.argv.slice(2);
const FPS = 30, SECONDS = Number(process.env.RIG_SECONDS ?? 31), SETTLE = Number(process.env.RIG_SETTLE ?? 8);
/** the house by the terraces (piece a7d128923c96): its windows are out at 23:19, its smoke at 23:49; the film begins at 23:14 */
const HOUSE = 'a7d128923c96', CHIMNEY = [2008, 990], AT = [34, 15], MINUTE = name === 'smoke-day' ? 840 : 1394, T0 = 3_600_000;
if (name !== 'smoke' && name !== 'smoke-day') throw new Error('the name is smoke or smoke-day');
const SEED = `(() => { let s = 123456789; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; window.__reseed = () => { s = 123456789; }; })();`;
const LOOK = `(() => { const g = window.__game, w = g.world, p = window.__painted, c = w.cameras.main, v = c.worldView; const rise = (p.chimneyRising || []).find((q) => q.house === '${HOUSE}');
  const kind = rise && p.air.sourced.get(rise.source.key), [ox, oy] = p.origin, at = (x, y) => [(ox + x / 4 - v.x) * c.zoom, (oy + y / 4 - v.y) * c.zoom];
  return { tick: g.session.tick, minute: Math.round(p.minuteNow() * 100) / 100, window: p.windows.shareOf('${HOUSE}', p.minuteNow()), smoke: rise ? rise.source.gain : -1, puffs: kind ? kind.imgs.filter((i) => i && i.visible && i.alpha > 0.01).length : 0,
    strongest: kind ? Math.max(0, ...kind.imgs.filter((i) => i && i.visible).map((i) => i.alpha)) : 0, chimney: at(${CHIMNEY}), pane: at(1973, 1077), lantern: w.lanternFor !== undefined,
    box: !!document.querySelector('.dialog, #ui > .layer'), pos: g.session.pos.slice() }; })()`;
type Row = { tick: number; minute: number; window: number; smoke: number; puffs: number; strongest: number; chimney: number[]; pane: number[]; lantern: boolean; box: boolean; pos: number[] };

mkdirSync(resolve(folder), { recursive: true });
const local = await serve(resolve(dist));
const browser = await Browser.launch();
let code = 1;
try {
  const page = await browser.newPage(DESKTOP_1080);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEED });
  await wake(page, local.url, 'core/west-bank', '&sky=clear&cloud=0&hold=nomist');
  const renderer = String(await page.eval(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'n/a'; })()`));
  console.log('renderer', renderer);
  if (/swiftshader|llvmpipe|software|n\/a/i.test(renderer)) throw new Error('software renderer: set E2E_GPU=1');
  const put = `(() => { const g = window.__game, s = g.session; s.pos = [${AT}]; s.report(s.pos, false, 'walk'); g.world.placePlayer(${AT}); s.facing = 'down'; g.world.lanternFor = undefined; g.sound.setMuted(true); return 1; })()`;
  const hour = `(window.__painted.setMinuteFirstDay(${MINUTE}), 1)`;
  await page.eval(put);
  await page.eval(hour);
  await sleep(3000);
  await closeBoxes(page);
  await page.waitFor('window.__painted.deferredDone()', 'the land whole', 600_000, false);
  // the wait takes minutes: the hour is set again, and the first night's own boxes are closed before the clock is taken
  await page.eval(hour);
  await page.waitFor(`Math.abs(window.__painted.litMinute - ${MINUTE}) <= 8`, 'the light', 60_000);
  await sleep(4000);
  for (let i = 0; i < 6 && (await page.eval<boolean>(`!!document.querySelector('.dialog, #ui > .layer')`)); i++) { await closeBoxes(page); await page.press('Escape'); await sleep(500); }
  if (await page.eval<boolean>(`!!document.querySelector('.dialog, #ui > .layer')`)) throw new Error('a box is still open');
  await page.eval(`(() => { document.getElementById('ui').style.visibility = 'hidden'; return 1; })()`);
  await page.eval(put);
  await page.eval(hour);
  // from here one clock and one seed
  await page.eval(`(() => { const l = window.__game.world.game.loop, p = window.__painted; if (l.now > ${T0}) throw new Error('the page is older than the clock'); l.sleep(); l.smoothStep = false; l.lastTime = window.__t = ${T0}; window.__reseed(); p.fogTime = 400; return 1; })()`);
  const step = () => page.eval(`(window.__t += ${1000 / FPS}, window.__game.world.game.loop.step(window.__t), 1)`);
  // the smoke stands in full before the film, and the film begins on the minute
  for (let i = 0; i < SETTLE * FPS; i++) await step();
  await page.eval(hour);
  for (let i = 0; i < 3; i++) await step();
  const raw = page as unknown as { send<R>(m: string, p?: object): Promise<R> };
  const mp4 = join(resolve(folder), `${name}.mp4`);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'slow', '-crf', '12', '-threads', '3', mp4], { stdio: ['pipe', 'inherit', 'inherit'] });
  const ended = new Promise<number | null>((ok) => ff.on('close', ok));
  const rows: Row[] = [];
  const n = Math.round(SECONDS * FPS);
  for (let i = 0; i < n; i++) {
    await step();
    rows.push(await page.eval<Row>(LOOK));
    const png = Buffer.from((await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })).data, 'base64');
    if (i === 0) writeFileSync(join(resolve(folder), `${name}-first.png`), png);
    if (!ff.stdin.write(png)) await new Promise((ok) => ff.stdin.once('drain', ok));
    if (i % 60 === 0) console.log('frame', i, JSON.stringify(rows.at(-1)));
  }
  ff.stdin.end();
  const encoded = await ended;
  writeFileSync(join(resolve(folder), `${name}.json`), JSON.stringify({ fps: FPS, at: AT, start: MINUTE, renderer, rows }));
  const bad = [
    encoded !== 0 && `ffmpeg ended with ${encoded}`,
    rows.some((r) => r.box) && 'a box opened',
    rows.some((r) => r.lantern) && 'her lantern burns',
    rows.some((r) => r.pos[0] !== AT[0] || r.pos[1] !== AT[1]) && 'she is not in her place',
    rows.some((r) => r.chimney[0]! < 384 || r.chimney[0]! > 1536 || r.chimney[1]! < 216 || r.chimney[1]! > 864) && `the chimney is not in the middle: ${rows[0]!.chimney}`,
    rows.some((r) => r.pane[0]! < 0 || r.pane[0]! > 1920 || r.pane[1]! < 0 || r.pane[1]! > 1040) && `the window is out of the picture: ${rows[0]!.pane}`,
    name === 'smoke' && (rows[0]!.window < 0.9 || rows[0]!.smoke !== 1 || rows[0]!.puffs < 3) && 'the film does not begin with a lit window and a full smoke',
    name === 'smoke' && SECONDS >= 31 && (rows.at(-1)!.window > 0 || rows.at(-1)!.smoke > 0 || rows.at(-1)!.puffs > 0) && 'the smoke is not gone at the end',
    rows.some((r, i) => i > 0 && Math.abs(r.smoke - rows[i - 1]!.smoke) > 0.01) && 'the smoke jumped',
    page.errors.length > 0 && `page errors ${JSON.stringify(page.errors.slice(0, 3))}`,
  ].filter(Boolean);
  if (bad.length > 0) throw new Error(bad.join('; '));
  console.log(`good: ${name}, ${n} frames, minute ${rows[0]!.minute} to ${rows.at(-1)!.minute}, smoke ${rows[0]!.smoke} to ${rows.at(-1)!.smoke}`);
  code = 0;
} catch (e) {
  console.error('FAILED', e);
} finally {
  await browser.close();
  local.server.close();
}
process.exit(code);
