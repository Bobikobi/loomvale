// Stepped-clock walk capture (general tool): the game's frame clock is ours, 1000/FPS ms a step (default 60 fps), so the clip and the per-frame numbers are the
// same on a loaded laptop. A held key walks her; each step is followed by one screenshot and one row of numbers (her place, the scroll, her shadow's place, the
// loop delta). env: DIST (a game build with painted/valley-v1), OUT, SECONDS (default 14), FPS (default 60), START (col,row; default 9,25), DIR (right|left|up|down), MINUTE (default 780). Writes OUT/frames/NNNN.jpg (gone once OUT/clip.mp4 holds them all; KEEP_FRAMES=1 leaves them), OUT/rec.json and, with ffmpeg, OUT/clip.mp4.
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { Browser, sleep } from './cdp';
import { filmOf } from '../../tools/src/film-pictures';
const env = process.env, dist = env.DIST!, out = env.OUT!, sceneFile = env.SCENE ?? ''; mkdirSync(out, { recursive: true });

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/')).replace(/^(\.\.[/\\])+/, '');
  let file = join(dist, path);
  if (sceneFile && path.endsWith('/painted/valley-v1/scene.json')) file = sceneFile;
  else if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if ((!file.startsWith(dist) && file !== sceneFile) || !existsSync(file)) { res.writeHead(404).end('not found'); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }); createReadStream(file).pipe(res);
});
await new Promise<void>((ok) => server.listen(0, '127.0.0.1', () => ok()));
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
/** the page the take is recorded on, kept in rec.json for the meta's `query` (clip:gate, `player-defaults`) */
const PAGE_QUERY = '?debug&pace=brisk&seed=7&frame=off&painted=valley-v1&base=1&seethrough=1&noblades&hold=clock,wind,water,fog,grass,covers,cloud,grade&cloud=0';
const browser = await Browser.launch();
writeFileSync(join(out, 'pid'), String((browser as unknown as { proc: { pid: number } }).proc.pid));
try {
  const page = await browser.newPage({ width: 1920, height: 1080, mobile: false, scale: 1 });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { let s = 123456789; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();` });
  await page.goto(`${url}${PAGE_QUERY}`);
  await page.waitFor(`!!document.querySelector('.title-screen button') || !!window.__fail`, 'the title screen', 60_000);
  await page.tap('.title-screen button', 'New game');
  await page.waitFor(`!!document.querySelector('.card.race')`, 'the race cards', 20_000);
  await page.tap('.title-screen button', 'Wake up');
  await page.waitFor(`!!window.__game?.session && !!window.__painted`, 'the session and the painted mount', 30_000);
  for (let k = 0; k < 40; k++) {
    const up = await page.eval<number>(`(() => { const o = document.querySelector('.dialog-options button'); if (o) { o.click(); return 1; } const d = document.querySelector('.dialog, .story-box'); if (d) { d.click(); return 2; } return 0; })()`);
    if (up === 0) break; await sleep(350);
  }
  await page.eval(`(() => { const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; return true; })()`);
  await page.waitFor('(() => { const P = window.__painted; return P.sprites.length > 0 && P.sprites.length === P.scene.objects.length && !!P.shine && !(P.shine.waiting > 0); })()', 'the pieces and the shine', 300_000, false);
  await sleep(4000);
  const rend = await page.eval(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'n/a'; })()`);
  console.log('renderer', rend, 'scene', sceneFile);
  if (/swiftshader|llvmpipe|software/i.test(String(rend))) throw new Error('software renderer: ' + rend);
  const frames = async (n: number) => { const f0 = await page.eval(`__game.world.game.loop.frame`) as number; for (let i = 0; i < 400; i++) { await sleep(100); if ((await page.eval(`__game.world.game.loop.frame`) as number) - f0 >= n) break; } };
  const busy = `(() => { const P = __painted; return P.alphaQueue.length + P.shadeQueue.length + P.laterQ.length + P.bandJobs.size + [P.alphaJob, P.standingJob, P.standingStale, P.windJob, P.coverJob].filter(Boolean).length; })()`;
  await page.eval(`(() => { const P = __painted; P.setMinuteFirstDay(${Number(env.MINUTE ?? 780)}); P.seekLook(0); return 1; })()`);
    const x0 = await page.eval(`__painted.x0`) as number, y0 = await page.eval(`__painted.y0`) as number;
  const [sc, sr] = (env.START ?? '9,25').split(',').map(Number) as [number, number];
  await page.eval(`(() => { const s = __game.session; s.pos = [${x0 + sc}, ${y0 + sr}]; s.report(s.pos, false, 'walk'); return 1; })()`);
  for (let k = 0; k < 40; k++) { await frames(10); const b = await page.eval(busy) as number; if (b === 0 && k > 3) break; }
  await frames(30);
  const FPS = Number(env.FPS ?? 60), SECONDS = Number(env.SECONDS ?? 14), DIR = env.DIR ?? 'right';
  const KEY: Record<string, string> = { right: 'ArrowRight', left: 'ArrowLeft', up: 'ArrowUp', down: 'ArrowDown' };
  if (!KEY[DIR]) throw new Error('DIR must be right, left, up or down');
  const dt = 1000 / FPS;
  mkdirSync(join(out, 'frames'), { recursive: true });
  // from here the frame clock is ours: rAF callbacks queue and run once per step, with a virtual time that grows by exactly dt
  await page.eval(`(() => { let q = []; let v = performance.now(); window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
    window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; return 1; })()`);
  for (let i = 0; i < FPS * 3; i++) await page.eval(`window.__step(${dt})`);
  const row = `(() => { const w = __game.world, cam = w.cameras.main, z = cam.zoom, p = w.player; let sh = null;
    for (const [c, o] of w.cast.owns) if (c.image === p && o.image.visible) { const k = w.cast.ownTex.get(o.image.texture.key); sh = o.image.x - (k ? k.x : 0) / w.cast.density; }
    return [w.game.loop.delta, p.x * z, p.y * z, cam.scrollX * z, cam.scrollY * z, sh === null ? null : sh * z, z]; })()`;
  const rows: unknown[] = [];
  const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
  await page.key(KEY[DIR]!, 'keyDown');
  const t0 = Date.now();
  try {
    for (let i = 0; i < Math.round(FPS * SECONDS); i++) {
      await page.eval(`window.__step(${dt})`);
      rows.push(await page.eval(row));
      const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
      writeFileSync(join(out, 'frames', `${String(i).padStart(4, '0')}.jpg`), Buffer.from(r.data, 'base64'));
      if (i % 120 === 0) console.log('frame', i, `${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
  } finally { await page.key(KEY[DIR]!, 'keyUp'); }
  writeFileSync(join(out, 'rec.json'), JSON.stringify({ query: PAGE_QUERY, fps: FPS, dt, dir: DIR, columns: ['loop_delta_ms', 'her_x_device', 'her_y_device', 'scroll_x_device', 'scroll_y_device', 'shadow_place_x_device', 'zoom'], rows }));
  const why = filmOf({ dir: join(out, 'frames'), fps: FPS, out: join(out, 'clip.mp4'), crf: 14, keep: env.KEEP_FRAMES === '1' });
  if (why !== undefined) console.log(`no film was put together (${why}); its pictures are kept`);
  console.log('done', rows.length, 'frames', 'errors', JSON.stringify(page.errors.slice(0, 5)));
} finally { await browser.close(); server.close(); }
