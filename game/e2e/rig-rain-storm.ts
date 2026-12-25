// one-off, never lands: a storm day and a rain night of the game's own weather, on develop; nothing holds the sky, the rain or the dark. The world's clock runs faster than in play, by the numbers in PLAN; the drops, the flames and she keep their own pace.
// usage: E2E_GPU=1 pnpm exec tsx game/e2e/rig-rain-storm.ts DIST OUTFOLDER NAME   (NAME: storm, day 3949 from 11:48 to 17:27, or night, day 3663 from 21:48 to 1:42; RIG_SECONDS and RIG_SETTLE shorten a trial, RIG_FROM starts it at a second of the film, RIG_STILLS=0.2,8,15.8 takes stills in place of the film)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from './cdp';
import { closeBoxes, serve, wake } from './frame-probe';
import { DESKTOP_1080 } from './viewports';

type Png = { width: number; height: number; data: Buffer };
const { PNG } = createRequire(new URL('../../tools/package.json', import.meta.url))('pngjs') as { PNG: { sync: { read(b: Buffer): Png } } };

const [dist = '', folder = '', name = 'storm'] = process.argv.slice(2);
const FPS = 60, FROM_S = Number(process.env.RIG_FROM ?? 0), SETTLE = Number(process.env.RIG_SETTLE ?? 8);
/** ticks into the day of the start (the rain at half), the downpour's top and the dry end */
const DAY = 1_200_000, PLAN: Record<string, { day: number; seconds: number; keys: [second: number, tick: number][]; storm: boolean; dry: boolean }> = {
  // dry before noon; the dark comes in from 12:24 to 13:24 and goes from 16:15 to 16:50, and the clock is slower over both than over the hours between
  storm: { day: 3949, seconds: 16, keys: [[0, -10_000], [0.5, 0], [1.6, 20_000], [5.1, 70_000], [8.9, 212_500], [11.9, 241_700], [13.2, 263_000], [16, 272_500]], storm: true, dry: true },
  // the rain of this night began at noon, so it cannot begin in the dry
  night: { day: 3663, seconds: 15.8, keys: [[0, 490_000], [1, 490_000], [14.8, 685_000], [15.8, 685_000]], storm: false, dry: false },
};
const plan = PLAN[name];
if (!plan) throw new Error(`the name is one of ${Object.keys(PLAN).join(', ')}`);
/** by the square's fire, under the house whose windows the storm lights: both in the mist's clear circle */
const AT: [number, number] = [18, 3], T0 = 3_600_000;
/** the world's tick at a second of the film */
const tickAt = (t: number): number => {
  const k = plan.keys, i = Math.max(1, k.findIndex(([at]) => at >= t));
  const [[t0, a], [t1, b]] = [k[i - 1]!, k[i]!];
  return plan.day * DAY + Math.round(a + ((b - a) * Math.min(t1 - t0, Math.max(0, t - t0))) / (t1 - t0));
};
const SECONDS = Number(process.env.RIG_SECONDS ?? plan.seconds), FROM = tickAt(FROM_S);
/** a trial: every moment is stepped and logged, and only these seconds are drawn to a file (no film) */
const STILLS = (process.env.RIG_STILLS ?? '').split(',').filter(Boolean).map((t) => Math.round(Number(t) * FPS));
const SEED = `(() => { let s = 123456789; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; window.__reseed = () => { s = 123456789; }; })();`;
const LOOK = `(() => { const g = window.__game, w = g.world, p = window.__painted, c = w.cameras.main; let sum = 0, live = 0; const f = p.rain && p.rain.field;
  if (f) for (const d of f.drops) if (d.live) { live++; sum += d.x + d.y + d.born; }
  return { tick: g.session.tick, lit: Math.round(p.litMinute * 10) / 10, rain: w.rainAir(), wet: p.rain ? p.rain.wet : 0, live, drops: Math.round(sum * 1000) / 1000, lights: w.rainLights().length, bowls: w.bowls.filter((b) => b.flame.visible).map((b) => [b.post.x, b.wet, b.flame.texture.key, b.flame.frame.name]), fire: (() => { const f = w.fires.get('core/town-fire'); return f ? { stage: f.stage, wet: f.answer && f.answer.wet, flame: f.flame && [f.flame.visible, f.flame.displayHeight, f.flame.alpha, f.flame.texture.key] } : null; })(), gloom: w.air.now.gloom, light: w.air.now.light, cloud: w.air.now.cloud, panes: p.windows ? p.windows.entries.filter((e) => e.img && (e.img.visible || (e.storm && e.storm.visible))).map((e) => Math.round(100 * Math.max(e.storm && e.storm.visible ? e.storm.alpha : 0, e.img.visible ? e.img.alpha : 0))) : null, lantern: w.lanternFor !== undefined, word: g.session.sky(),
    box: !!document.querySelector('.dialog, #ui > .layer'), pos: g.session.pos.slice(), view: [c.worldView.x, c.worldView.y, c.zoom], sx: (w.player.x - c.worldView.x) * c.zoom, sy: (w.player.y - c.worldView.y) * c.zoom }; })()`;
type Row = { tick: number; lit: number; rain: number; wet: number; live: number; drops: number; lights: number; bowls: [number, number, string, string][]; fire: unknown; gloom: number; light: number; cloud: number; panes: number[] | null; lantern: boolean; word: string; box: boolean; pos: number[]; view: number[]; sx: number; sy: number };

mkdirSync(resolve(folder), { recursive: true });
const local = await serve(resolve(dist));
const browser = await Browser.launch();
let code = 1;
try {
  const page = await browser.newPage(DESKTOP_1080);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEED });
  await wake(page, local.url, 'core/west-bank', '');
  const renderer = String(await page.eval(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'n/a'; })()`));
  console.log('renderer', renderer);
  if (/swiftshader|llvmpipe|software|n\/a/i.test(renderer)) throw new Error('software renderer: set E2E_GPU=1');
  const put = `(() => { const g = window.__game, s = g.session; s.pos = [${AT}]; s.report(s.pos, false, 'walk'); g.world.placePlayer(${AT}); s.facing = 'down'; s.state.player.fires['core/town-fire'] = { lit: ${FROM} - 1000, until: ${FROM} + ${10 * DAY} }; g.world.lanternFor = undefined; g.sound.setMuted(true); return 1; })()`;
  const hour = `(window.__game.session.tick = ${FROM}, window.__painted.litMinute = -1, 1)`;
  await page.eval(put);
  await page.eval(hour);
  await sleep(3000);
  await closeBoxes(page);
  await page.waitFor('window.__painted.deferredDone()', 'the land whole', 600_000, false);
  await page.waitFor('!!(window.__painted.mist && window.__painted.mist.done)', 'the mist and its heights', 120_000);
  // the wait takes minutes: the hour is set again, and the first night's own boxes are closed before the clock is taken
  await page.eval(hour);
  const minute = Math.floor(720 + ((FROM % DAY) / DAY) * 1440) % 1440;
  await page.waitFor(`Math.abs(window.__painted.litMinute - ${minute}) <= 12`, 'the light', 60_000);
  await sleep(4000);
  for (let i = 0; i < 6 && (await page.eval<boolean>(`!!document.querySelector('.dialog, #ui > .layer')`)); i++) { await closeBoxes(page); await page.press('Escape'); await sleep(500); }
  if (await page.eval<boolean>(`!!document.querySelector('.dialog, #ui > .layer')`)) throw new Error('a box is still open');
  await page.eval(`(() => { document.getElementById('ui').style.visibility = 'hidden'; return 1; })()`);
  await page.eval(put);
  await page.eval(hour);
  // from here one clock and one seed for every build: the rain is made anew on it
  await page.eval(`(() => { const l = window.__game.world.game.loop, p = window.__painted; if (l.now > ${T0}) throw new Error('the page is older than the clock'); l.sleep(); l.smoothStep = false; l.lastTime = window.__t = ${T0}; window.__reseed(); p.fogTime = 400; if (p.rain) { p.rain.hide(); p.rain = undefined; } return 1; })()`);
  // the lightning's strokes run on performance.now: left on the wall clock, a flash of a tenth of a second was one frame of the film
  await page.eval(`(() => { let calls = 0, at = 0; performance.now = () => { if (at !== window.__t) { at = window.__t; calls = 0; } return at + Math.min(16, 0.002 * calls++); }; return 1; })()`);
  let tick = FROM;
  // the sky is read four times a second, about three times in a minute of the game; on a faster clock that is once in three minutes and the dark goes in fifths, so here it is read at every frame
  const step = () => page.eval(`(window.__game.session.tick = ${tick}, window.__game.world.shadeFor(window.__game.session), window.__t += ${1000 / FPS}, window.__game.world.game.loop.step(window.__t), 1)`);
  for (let i = 0; i < SETTLE * FPS; i++) await step();
  const raw = page as unknown as { send<R>(m: string, p?: object): Promise<R> };
  const mp4 = join(resolve(folder), `${name}.mp4`);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'slow', '-crf', '12', '-threads', '2', mp4], { stdio: ['pipe', 'inherit', 'inherit'] });
  const ended = new Promise<number | null>((ok) => ff.on('close', ok));
  const rows: Row[] = [];
  const n = Math.round(SECONDS * FPS);
  const seen: { frame: number; share: number }[] = [];
  const shot = async (): Promise<Buffer> => Buffer.from((await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })).data, 'base64');
  /** the share of her that is seen: the same moment drawn again without her sprite, over her drawing's own ink */
  const seenAt = async (frame: number, png: Buffer): Promise<void> => {
    const draw = `const gm = window.__game.world.game; gm.renderer.preRender(); gm.scene.render(gm.renderer); gm.renderer.postRender();`;
    const [x, y, w, h, ink] = await page.eval<number[]>(`(() => { const wd = window.__game.world, pl = wd.player, c = wd.cameras.main, f = pl.frame, b = pl.getBounds(); const cv = document.createElement('canvas'); cv.width = f.cutWidth; cv.height = f.cutHeight; const x2 = cv.getContext('2d'); x2.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight); const d = x2.getImageData(0, 0, f.cutWidth, f.cutHeight).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 127) n++; const k = Math.abs(pl.scaleX * pl.scaleY) * c.zoom * c.zoom; pl.setVisible(false); ${draw} return [(b.x - c.worldView.x) * c.zoom, (b.y - c.worldView.y) * c.zoom, b.width * c.zoom, b.height * c.zoom, n * k]; })()`);
    const a = PNG.sync.read(png), b = PNG.sync.read(await shot());
    await page.eval(`(() => { window.__game.world.player.setVisible(true); ${draw} return 1; })()`);
    let changed = 0;
    for (let j = Math.max(0, Math.floor(y!)); j < Math.min(a.height, y! + h!); j++) for (let i = Math.max(0, Math.floor(x!)); i < Math.min(a.width, x! + w!); i++) {
      const k = (j * a.width + i) * 4;
      if (Math.abs(a.data[k]! - b.data[k]!) + Math.abs(a.data[k + 1]! - b.data[k + 1]!) + Math.abs(a.data[k + 2]! - b.data[k + 2]!) > 6) changed++;
    }
    seen.push({ frame, share: Math.round((changed / ink!) * 1000) / 1000 });
    console.log('seen', JSON.stringify(seen.at(-1)));
  };
  for (let i = 0; i < n; i++) {
    tick = tickAt(FROM_S + i / FPS);
    await step();
    rows.push(await page.eval<Row>(LOOK));
    if (STILLS.length > 0 && i === Math.round(n / 2)) await seenAt(i, await shot());
    if (STILLS.length > 0) {
      if (STILLS.includes(i)) writeFileSync(join(resolve(folder), `${name}-${(i / FPS).toFixed(1)}.png`), await shot());
      if (i % 60 === 0) console.log('frame', i, JSON.stringify(rows.at(-1)));
      continue;
    }
    const png = await shot();
    if (i === 0) writeFileSync(join(resolve(folder), `${name}-first.png`), png);
    if (!ff.stdin.write(png)) await new Promise((ok) => ff.stdin.once('drain', ok));
    if ([0.1, 0.3, 0.5, 0.7, 0.9].some((k) => i === Math.round(k * n))) await seenAt(i, png);
    if (i % 60 === 0) console.log('frame', i, JSON.stringify(rows.at(-1)));
  }
  ff.stdin.end();
  const encoded = await ended;
  writeFileSync(join(resolve(folder), `${name}.json`), JSON.stringify({ query: await page.eval<string>('location.search'), fps: FPS, at: AT, day: plan.day, keys: plan.keys, renderer, rows }));
  const lapse = plan.keys.slice(1).map(([t, k], i) => Math.round((k - plan.keys[i]![1]) / ((t - plan.keys[i]![0]) * 100)) / 10);
  writeFileSync(join(resolve(folder), `${name}.meta.json`), JSON.stringify({ body: 'none', elev_deg: (Math.asin(0.5) * 180) / Math.PI, art_px_scale: 1, compare: `the game's own weather of day ${plan.day}, the day's clock at ${Math.min(...lapse.filter((l) => l > 0))} to ${Math.max(...lapse)} times its pace`, lapse, keys: plan.keys, query: await page.eval<string>('location.search'), subject_feet_px: rows.flatMap((r, i) => (i % 60 === 0 ? [{ frame: i, x: r.sx, y: r.sy + 35 }] : [])), figure_seen: seen }));
  const whole = SECONDS >= 15 && FROM_S === 0;
  const bad = [
    STILLS.length === 0 && encoded !== 0 && `ffmpeg ended with ${encoded}`,
    rows.some((r) => r.box) && 'a box opened',
    rows.some((r) => r.lantern) && 'her lantern burns',
    rows.some((r) => r.pos[0] !== AT[0] || r.pos[1] !== AT[1]) && 'she is not in her place',
    rows.some((r) => r.word !== 'rain') && `the day's word is ${rows[0]!.word}, not rain`,
    whole && (Math.max(...rows.map((r) => r.wet)) < 0.88 || rows.at(-1)!.wet > 0.02 || rows.at(-1)!.live > 0) && 'the rain did not go up to the downpour and stop',
    whole && plan.dry && rows.slice(0, FPS / 2).some((r) => r.wet > 0 || r.live > 0) && 'it does not begin in the dry',
    whole && rows.slice(-FPS).some((r) => r.wet > 0 || r.live > 0) && 'less than a dry second at the end',
    whole && plan.storm && (Math.max(...rows.map((r) => r.gloom)) < 0.99 || rows[0]!.gloom > 0 || rows.at(-1)!.gloom > 0) && 'the storm did not come in whole and go out',
    whole && rows.some((r, i) => i > 0 && (Math.abs(r.wet - rows[i - 1]!.wet) > 0.02 || Math.abs(r.gloom - rows[i - 1]!.gloom) > 0.08 || Math.abs(r.light - rows[i - 1]!.light) > 0.051)) && 'the rain, the dark or the light jumped',
    rows.some((r) => !r.fire) && 'no fire on the square',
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
