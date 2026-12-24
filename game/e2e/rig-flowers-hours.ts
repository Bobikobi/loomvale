// one-off, never lands: the sunleaf opens at noon and closes at dark (#2014), today's game beside it, at the game's own pace; she stands still, the mist held off.
// usage: E2E_GPU=1 pnpm exec tsx game/e2e/rig-flowers-hours.ts DIST TODAY_DIST OUTFOLDER noon|dark
// writes OUT/branch and OUT/develop: clip.mp4, first.png, rows.json, meta.json, gate.log; and OUT/develop-left-branch-right.mp4, cut around the plants
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from './cdp';
import { closeBoxes, serve, wake } from './frame-probe';
import { DESKTOP_1080 } from './viewports';
import { SQUASH } from '../src/ring';

const [dist = '', today = '', out = '', name = ''] = process.argv.slice(2);
const FPS = 30, SECONDS = 13, SETTLE = 6;
/** the node's hours are 12 to 20; a minute of the game is 0.83 s: the film begins 5 minutes, 4.2 s, before the turn */
const AT = [5, 10], PLANTS = [[3, 9], [3, 11]], MINUTE = name === 'dark' ? 1195 : 715, T0 = 3_600_000;
if (name !== 'noon' && name !== 'dark') throw new Error('the name is noon or dark');
const SEED = `(() => { let s = 123456789; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; window.__reseed = () => { s = 123456789; }; })();`;
const LOOK = `(() => { const g = window.__game, w = g.world, p = window.__painted, c = w.cameras.main, v = c.worldView;
  return { tick: g.session.tick, minute: Math.round(p.minuteNow() * 100) / 100, zoom: c.zoom, view: [v.x, v.y, v.width, v.height], lantern: w.lanternFor !== undefined,
    box: !!document.querySelector('.dialog, #ui > .layer'), pos: g.session.pos.slice() }; })()`;
type Row = { tick: number; minute: number; zoom: number; view: number[]; lantern: boolean; box: boolean; pos: number[] };

async function film(build: string, folder: string): Promise<void> {
mkdirSync(resolve(folder), { recursive: true });
const local = await serve(resolve(build));
const browser = await Browser.launch();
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
  // the plants stand closed or open as the hour has it before the film, and the film begins on the minute
  for (let i = 0; i < SETTLE * FPS; i++) await step();
  await page.eval(hour);
  for (let i = 0; i < 3; i++) await step();
  const raw = page as unknown as { send<R>(m: string, p?: object): Promise<R> };
  const mp4 = join(resolve(folder), 'clip.mp4');
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'slow', '-crf', '12', '-threads', '3', mp4], { stdio: ['pipe', 'inherit', 'inherit'] });
  const ended = new Promise<number | null>((ok) => ff.on('close', ok));
  const rows: Row[] = [];
  const n = Math.round(SECONDS * FPS);
  for (let i = 0; i < n; i++) {
    await step();
    rows.push(await page.eval<Row>(LOOK));
    const png = Buffer.from((await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })).data, 'base64');
    if (i === 0) writeFileSync(join(resolve(folder), 'first.png'), png);
    if (!ff.stdin.write(png)) await new Promise((ok) => ff.stdin.once('drain', ok));
    if (i % 60 === 0) console.log('frame', i, JSON.stringify(rows.at(-1)));
  }
  ff.stdin.end();
  const encoded = await ended;
  writeFileSync(join(resolve(folder), 'rows.json'), JSON.stringify({ fps: FPS, at: AT, start: MINUTE, renderer, rows }));
  // each plant's feet point in the picture, from the camera as drawn (her tile and theirs are on one grid)
  const feet = await page.eval<number[][]>(`(() => { const g = window.__game, w = g.world, c = w.cameras.main, v = c.worldView, near = [...w.nodes.entries()].filter(([id]) => { const q = w.b.instances[id]; return q && ${JSON.stringify(PLANTS)}.some(([x, y]) => q.x === x && q.y === y); }); return near.map(([, m]) => [(m.x - v.x) * c.zoom / c.width * 1920, (m.y - v.y) * c.zoom / c.height * 1080].map(Math.round)).filter(([x, y]) => x > 0 && x < 1920 && y > 0 && y < 1080); })()`);
  console.log('sunleaves in the picture', JSON.stringify(feet));
  writeFileSync(join(resolve(folder), 'meta.json'), JSON.stringify({ body: 'none', fixed_subjects: feet.map(([x, y], i) => ({ name: `sunleaf ${i + 1}`, x, y })), elev_deg: (Math.asin(SQUASH) * 180) / Math.PI, art_px_scale: 1, compare: "today's game: the same two plants at the same hour, in the clip beside it", view: 'front' }, null, 1));
  const gate = spawnSync('pnpm', ['-s', 'clip:gate', mp4, '--meta', join(resolve(folder), 'meta.json')], { encoding: 'utf8', timeout: 600_000 });
  writeFileSync(join(resolve(folder), 'gate.log'), `${gate.stdout ?? ''}${gate.stderr ?? ''}
exit ${gate.status}
`);
  console.log('gate exit', gate.status);
  const bad = [
    feet.length < 2 && `only ${feet.length} sunleaves in the picture`,
    encoded !== 0 && `ffmpeg ended with ${encoded}`,
    rows.some((r) => r.box) && 'a box opened',
    rows.some((r) => r.lantern) && 'her lantern burns',
    rows.some((r) => r.pos[0] !== AT[0] || r.pos[1] !== AT[1]) && 'she is not in her place',
    Math.abs(rows[0]!.minute - MINUTE) > 1 && `the film begins at minute ${rows[0]!.minute}`,
    rows.at(-1)!.minute < MINUTE + 12 && `the film ends at minute ${rows.at(-1)!.minute}, too soon after the turn`,
    feet.some(([x, y]) => x! < 384 || x! > 1536 || y! < 216 || y! > 864) && `a plant is not in the middle: ${JSON.stringify(feet)}`,
    page.errors.length > 0 && `page errors ${JSON.stringify(page.errors.slice(0, 3))}`,
  ].filter(Boolean);
  if (bad.length > 0) throw new Error(bad.join('; '));
  console.log(`good: ${folder}, ${n} frames, minute ${rows[0]!.minute} to ${rows.at(-1)!.minute}`);
} finally {
  await browser.close();
  local.server.close();
}
}

try {
  await film(dist, join(out, 'branch'));
  await film(today, join(out, 'develop'));
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(out, 'develop', 'clip.mp4'), '-i', join(out, 'branch', 'clip.mp4'), '-filter_complex', '[0:v]crop=956:1080:200:0[a];[1:v]crop=956:1080:200:0[b];[a]pad=964:1080:0:0:white[c];[c][b]hstack', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '12', join(out, 'develop-left-branch-right.mp4')], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`the pair: ${r.stderr}`);
  console.log('FLOWERS-DONE', name);
  process.exit(0);
} catch (e) {
  console.error('FAILED', e);
  process.exit(1);
}
