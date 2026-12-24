// one-off, never lands: the rain goes from light to a downpour and back in 20 s; she stands still; the loop is stepped 60 frames a second from one fixed clock and one seed.
// usage: E2E_GPU=1 pnpm exec tsx game/e2e/rig-rain-scale.ts DIST OUTFOLDER NAME   (NAME: stairs-night, stairs-noon, bowls-night, paving-night, paving-noon, bowls-bare with the mist held off, with -s for the smaller splash; RIG_SECONDS and RIG_SETTLE shorten a trial)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from './cdp';
import { closeBoxes, serve, wake } from './frame-probe';
import { DESKTOP_1080 } from './viewports';

const [dist = '', folder = '', name = 'stairs-night'] = process.argv.slice(2);
const FPS = 60, SECONDS = Number(process.env.RIG_SECONDS ?? 20), SETTLE = Number(process.env.RIG_SETTLE ?? 8);
const SCENE: Record<string, { at: [number, number]; minute: number }> = { 'stairs-night': { at: [17, 4], minute: 1350 }, 'stairs-noon': { at: [17, 4], minute: 780 }, 'paving-night': { at: [25, 24], minute: 1350 }, 'paving-noon': { at: [25, 24], minute: 780 }, 'bowls-bare': { at: [21, 12], minute: 1350 }, 'bowls-night': { at: [21, 12], minute: 1350 } };
const TRY = /-(s)$/.exec(name)?.[1], scene = name.replace(/-s$/, '');
if (!(scene in SCENE)) throw new Error(`the name is one of ${Object.keys(SCENE).join(', ')}, with -s for the smaller splash`);
const BARE = scene === 'bowls-bare';
/** the air's rain number at a second of the film: light, up to the downpour, held, and back */
const RAIN: [number, number][] = [[0, 0.2], [1, 0.2], [8, 1], [12, 1], [19, 0.2], [99, 0.2]];
const rainAt = (t: number): number => { const k = RAIN.findIndex((q) => q[0] > t), [a, b] = [RAIN[k - 1]!, RAIN[k]!]; return a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]); };
const AT = SCENE[scene]!.at, MINUTE = SCENE[scene]!.minute, T0 = 3_600_000;
const SEED = `(() => { let s = 123456789; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; window.__reseed = () => { s = 123456789; }; })();`;
const LOOK = `(() => { const g = window.__game, w = g.world, p = window.__painted, c = w.cameras.main; let sum = 0, live = 0; const f = p.rain && p.rain.field;
  if (f) for (const d of f.drops) if (d.live) { live++; sum += d.x + d.y + d.born; }
  return { tick: g.session.tick, lit: Math.round(p.litMinute * 10) / 10, rain: w.rainAir(), wet: p.rain ? p.rain.wet : 0, live, drops: Math.round(sum * 1000) / 1000, lights: w.rainLights().length, bowls: w.bowls.filter((b) => b.flame.visible).map((b) => [b.post.x, b.wet, b.flame.texture.key, b.flame.frame.name]), lantern: w.lanternFor !== undefined,
    box: !!document.querySelector('.dialog, #ui > .layer'), pos: g.session.pos.slice(), view: [c.worldView.x, c.worldView.y, c.zoom], sx: (w.player.x - c.worldView.x) * c.zoom, sy: (w.player.y - c.worldView.y) * c.zoom }; })()`;
type Row = { tick: number; lit: number; rain: number; wet: number; live: number; drops: number; lights: number; bowls: [number, number, string, string][]; lantern: boolean; box: boolean; pos: number[]; view: number[]; sx: number; sy: number };

mkdirSync(resolve(folder), { recursive: true });
const local = await serve(resolve(dist));
const browser = await Browser.launch();
let code = 1;
try {
  const page = await browser.newPage(DESKTOP_1080);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEED });
  await wake(page, local.url, 'core/west-bank', `&sky=rain&cloud=3&rain=0.2${TRY ? '&spread=1.2' : ''}${BARE ? '&hold=nomist' : ''}`);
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
  if (!BARE) await page.waitFor('!!(window.__painted.mist && window.__painted.mist.done)', 'the mist and its heights', 120_000);
  // the wait takes minutes: the hour is set again, and the first night's own boxes are closed before the clock is taken
  await page.eval(hour);
  await page.waitFor(`Math.abs(window.__painted.litMinute - ${MINUTE}) <= 8`, 'the light', 60_000);
  await sleep(4000);
  for (let i = 0; i < 6 && (await page.eval<boolean>(`!!document.querySelector('.dialog, #ui > .layer')`)); i++) { await closeBoxes(page); await page.press('Escape'); await sleep(500); }
  if (await page.eval<boolean>(`!!document.querySelector('.dialog, #ui > .layer')`)) throw new Error('a box is still open');
  await page.eval(`(() => { document.getElementById('ui').style.visibility = 'hidden'; return 1; })()`);
  await page.eval(put);
  await page.eval(hour);
  // from here one clock and one seed for every build: the rain is made anew on it
  await page.eval(`(() => { const l = window.__game.world.game.loop, p = window.__painted; if (l.now > ${T0}) throw new Error('the page is older than the clock'); l.sleep(); l.smoothStep = false; l.lastTime = window.__t = ${T0}; window.__reseed(); p.fogTime = 400; if (p.rain) { p.rain.hide(); p.rain = undefined; } return 1; })()`);
  let rain = rainAt(0);
  const step = () => page.eval(`(window.__rain = ${rain}, window.__t += ${1000 / FPS}, window.__game.world.game.loop.step(window.__t), 1)`);
  for (let i = 0; i < SETTLE * FPS; i++) await step();
  const raw = page as unknown as { send<R>(m: string, p?: object): Promise<R> };
  const mp4 = join(resolve(folder), `${name}.mp4`);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'slow', '-crf', '12', '-threads', '3', mp4], { stdio: ['pipe', 'inherit', 'inherit'] });
  const ended = new Promise<number | null>((ok) => ff.on('close', ok));
  const rows: Row[] = [];
  const n = Math.round(SECONDS * FPS);
  for (let i = 0; i < n; i++) {
    rain = rainAt(i / FPS);
    await step();
    rows.push(await page.eval<Row>(LOOK));
    const png = Buffer.from((await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })).data, 'base64');
    if (i === 0) writeFileSync(join(resolve(folder), `${name}-first.png`), png);
    if (!ff.stdin.write(png)) await new Promise((ok) => ff.stdin.once('drain', ok));
    if (i % 60 === 0) console.log('frame', i, JSON.stringify(rows.at(-1)));
  }
  ff.stdin.end();
  const encoded = await ended;
  writeFileSync(join(resolve(folder), `${name}.json`), JSON.stringify({ fps: FPS, at: AT, minute: MINUTE, renderer, rows }));
  const bad = [
    encoded !== 0 && `ffmpeg ended with ${encoded}`,
    rows.some((r) => r.box) && 'a box opened',
    rows.some((r) => r.lantern) && 'her lantern burns',
    rows.some((r) => r.pos[0] !== AT[0] || r.pos[1] !== AT[1]) && 'she is not at the stairs',
    SECONDS >= 20 && (Math.max(...rows.map((r) => r.wet)) < 0.97 || rows[0]!.wet > 0.25 || rows.at(-1)!.wet > 0.4) && 'the rain did not go up to the downpour and back',
    rows.some((r, i) => i > 0 && Math.abs(r.wet - rows[i - 1]!.wet) > 0.01) && 'the rain jumped',
    rows.some((r) => Math.abs(r.lit - MINUTE) > 45) && 'the hour is off',
    page.errors.length > 0 && `page errors ${JSON.stringify(page.errors.slice(0, 3))}`,
  ].filter(Boolean);
  if (bad.length > 0) throw new Error(bad.join('; '));
  console.log(`good: ${name}, ${n} frames, first tick ${rows[0]!.tick}, drops ${rows[0]!.drops} to ${rows.at(-1)!.drops}`);
  code = 0;
} catch (e) {
  console.error('FAILED', e);
} finally {
  await browser.close();
  local.server.close();
}
process.exit(code);
