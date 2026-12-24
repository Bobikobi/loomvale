/**
 * One-off on a rig branch, never merged: the PICTURE of the night by the camp's fire (#2035). Its sound was recorded in real time by night-fire.ts on 24.12
 * (12 pictures a second, too few to show); here the same walk is drawn on a stepped clock at 60 pictures a second, the keys pressed at the recorded times.
 * E2E_GPU=1 pnpm exec tsx tools/rigs/night-fire-picture.ts <dist> <beside dist or -> OUT
 * OUT/ours and OUT/today: picture.mp4 (1920 x 1080, 60 fps, no sound), clip.meta.json, walk.json. Exit 0 and NIGHT-PICTURE DONE = all bars held.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Browser, sleep, type Page } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { CAMERA_DEG } from '../src/clip-gate';
import { SETTLED } from '../src/painted-gate';
import { BUSY, SEEDED_RANDOM } from '../src/pixel-compare';

const [dist, beside, outdir] = process.argv.slice(2);
if (!dist || !beside || !outdir) { console.log('usage: tools/rigs/night-fire-picture.ts <dist> <beside dist or -> <outdir>'); process.exit(2); }
const OUT = resolve(outdir);
const FAR = 22, NEAR = 15, ROW = 14, FPS = 60, dt = 1000 / FPS;
/** seconds of the recorded take: the keys pressed, and when she stood by the fire and back outside */
const TAKE = {"today": {"secs": 14.545, "walkIn": 2.56, "near": 5.16, "walkOut": 9.28, "far": 11.92}, "ours": {"secs": 14.583, "walkIn": 2.61, "near": 5.19, "walkOut": 9.3, "far": 11.91}} as const;
/** the picture may be this far from the sound at the two arrivals */
const APART = 0.25;
const faults: string[] = [];
const js = (page: Page, body: string) => page.eval(`(() => { const g = __game, s = g.session, p = s.state.player, w = g.world; ${body}; return 1; })()`);
/** the clock to an hour of today or tomorrow, always forward */
const hour = (h: number) => `const d = g.bundle.params.day_length_ms, q = Math.floor(d / 2); let t = s.tick - ((s.tick + q) % d) + Math.round(${h} / 24 * d); if (t < s.tick) t += d; s.tick = t`;

async function draw(browser: Browser, url: string, name: 'ours' | 'today'): Promise<void> {
  const at = TAKE[name];
  const dir = join(OUT, name);
  mkdirSync(dir, { recursive: true });
  const page = await browser.newPage(DESKTOP_1080);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEEDED_RANDOM });
  await wake(page, url, 'core/west-bank', '&sky=clear&cloud=0&hold=clock');
  const renderer = await page.eval<string>(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'no webgl'; })()`);
  if (/swiftshader|llvmpipe|no webgl/i.test(renderer)) throw new Error(`no graphics card draws here: ${renderer}`);
  await page.waitFor('window.__painted.deferredDone()', 'the land', 600_000, false);
  await closeBoxes(page);
  await js(page, `document.getElementById('ui').style.visibility = 'hidden'; p.quests = Object.fromEntries(Object.keys(g.bundle.quests).map((id) => [id, 'done'])); p.camp = ['core/campfire']; p.own = null; w.skyForce = 'clear'; ${hour(22.5)}; s.pos = [${FAR}, ${ROW}]; p.at = [${FAR}, ${ROW}]; w.placePlayer(${FAR}, ${ROW}); s.facing = 'left'; w.bind(s); w.nextWhisper = 1e15; __painted.setMinuteFirstDay(22 * 60 + 30); w.refresh()`);
  await sleep(1500);
  await closeBoxes(page);
  const end = Date.now() + 300_000;
  for (let calm = 0; calm < 4; ) {
    if (Date.now() > end) throw new Error('the land did not settle in five minutes');
    await sleep(500);
    calm = (await page.eval<boolean>(SETTLED)) && (await page.eval<number>(BUSY)) === 0 ? calm + 1 : 0;
  }
  await closeBoxes(page);
  // from here the frame clock is ours, and the game's clock runs on it
  await page.eval(`(() => { let q = []; let v = performance.now(); window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
    window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; __painted.hold.delete('clock'); return 1; })()`);
  for (let i = 0; i < FPS * 6; i++) await page.eval(`window.__step(${dt})`);
  const look = () => page.eval<[number, number, boolean, number]>(`(() => { const s = __game.session, d = __game.bundle.params.day_length_ms; return [s.pos[0], s.pos[1], s.state.player.chase != null, +((((s.tick + d / 2) % d) * 24) / d).toFixed(2)]; })()`);
  const first = await look();
  if (first[0] !== FAR || Math.abs(first[3] - 22.5) > 0.5) throw new Error(`not at the start: ${JSON.stringify(first)}`);
  const n = Math.floor(at.secs * FPS), frames = mkdtempSync(join(tmpdir(), 'night-'));
  const rows: [number, number, number, boolean, number][] = [];
  let near: number | undefined, far: number | undefined;
  for (let i = 0; i < n; i++) {
    if (i === Math.round(at.walkIn * FPS)) await page.key('ArrowLeft', 'keyDown');
    if (i === Math.round(at.walkOut * FPS)) await page.key('ArrowRight', 'keyDown');
    await page.eval(`window.__step(${dt})`);
    const l = await look();
    rows.push([i / FPS, ...l]);
    if (near === undefined && l[0] === NEAR) { near = i / FPS; await page.key('ArrowLeft', 'keyUp'); }
    if (near !== undefined && far === undefined && l[0] === FAR) { far = i / FPS; await page.key('ArrowRight', 'keyUp'); }
    const { data } = await page.send<{ data: string }>('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
    writeFileSync(join(frames, `${String(i).padStart(4, '0')}.png`), Buffer.from(data, 'base64'));
  }
  if (near === undefined || Math.abs(near - at.near) > APART) faults.push(`${name}: by the fire at ${near} s, in the sound at ${at.near} s`);
  if (far === undefined || Math.abs(far - at.far) > APART) faults.push(`${name}: outside at ${far} s, in the sound at ${at.far} s`);
  if (rows.some((r) => r[3])) faults.push(`${name}: the wolf hunted her`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, '%04d.png'), '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv420p', '-c:v', 'libx264', '-crf', '16', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', join(dir, 'picture.mp4')]);
  rmSync(frames, { recursive: true, force: true });
  writeFileSync(join(dir, 'clip.meta.json'), JSON.stringify({ body: 'none', elev_deg: CAMERA_DEG, art_px_scale: 1, fps: FPS, compare: `${name === 'today' ? 'develop before #2035' : 'the night by the fire (#2035)'}: the same walk from ${FAR} to ${NEAR} and back on row ${ROW}, true size; the picture on a stepped clock, the sound of the same walk recorded in real time; the clip is about the sound`, subject_feet_px: [0, n >> 1, n - 1].map((frame) => ({ frame, x: 960, y: 540 })) }));
  writeFileSync(join(dir, 'walk.json'), JSON.stringify({ renderer, near, far, take: at, rows, errors: page.errors.slice(0, 6) }));
  console.log(`${name}: ${n} pictures, by the fire at ${near} s (sound ${at.near}), outside at ${far} s (sound ${at.far}), ${renderer}`);
  page.close();
}

mkdirSync(OUT, { recursive: true });
const browser = await Browser.launch();
try {
  for (const [name, d] of [['ours', dist], ['today', beside]] as const) {
    if (d === '-') continue;
    const local = await serve(resolve(d));
    try { await draw(browser, local.url, name); } catch (e) { faults.push(`${name}: ${String(e)}`); } finally { local.server.close(); }
  }
} finally {
  await browser.close();
}
for (const f of faults) console.log('WRONG', f);
console.log(faults.length ? 'NIGHT-PICTURE FAILED' : 'NIGHT-PICTURE DONE');
process.exit(faults.length ? 1 : 0);
