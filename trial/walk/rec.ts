// Trial only (branch rig/walk-takes, never lands): one stepped-clock take of a held key, for a clip of #1855 beside develop. A copy of game/e2e/stepwalk.ts.
// The game's frame clock is stepped at 60 frames a second (the clock of the game is not held), seven drawn layers are held.
// usage: E2E_GPU=1 pnpm exec tsx trial/walk/rec.ts <dist> <outdir> <col,row> <right|left|up|down> [race card, default Human]
// writes <outdir>/frames/NNNN.jpg (840 of them, removed once clip.mp4 is encoded), rec.json, steps.json (the log clip:gate --steps reads) and, with ffmpeg, clip.mp4
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
const [distArg, outArg, START, DIR, RACE = 'Human'] = process.argv.slice(2);
if (!distArg || !outArg || !START || !DIR) { console.log('usage: trial/walk/rec.ts <dist> <outdir> <col,row> <right|left|up|down>'); process.exit(2); }
const dist = resolve(distArg), out = resolve(outArg); mkdirSync(out, { recursive: true });

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/')).replace(/^(\.\.[/\\])+/, '');
  let file = join(dist, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(dist) || !existsSync(file)) { res.writeHead(404).end('not found'); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }); createReadStream(file).pipe(res);
});
await new Promise<void>((ok) => server.listen(0, '127.0.0.1', () => ok()));
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
const browser = await Browser.launch();
writeFileSync(join(out, 'pid'), String((browser as unknown as { proc: { pid: number } }).proc.pid));
try {
  const page = await browser.newPage({ width: 1920, height: 1080, mobile: false, scale: 1 });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { let s = 123456789; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();` });
  await page.goto(`${url}?debug&seed=7&frame=off&painted=valley-v1&noblades&hold=wind,water,fog,grass,covers,cloud,grade`);
  await page.waitFor(`!!document.querySelector('.title-screen button') || !!window.__fail`, 'the title screen', 60_000);
  await page.tap('.title-screen button', 'New game');
  await page.waitFor(`!!document.querySelector('.card.race')`, 'the race cards', 20_000);
  await page.tap('.card.race', RACE);
  await page.tap('.title-screen button', 'Wake up');
  await page.waitFor(`!!window.__game?.session && !!window.__painted`, 'the session and the painted mount', 30_000);
  for (let k = 0; k < 40; k++) {
    const up = await page.eval<number>(`(() => { const o = document.querySelector('.dialog-options button'); if (o) { o.click(); return 1; } const d = document.querySelector('.dialog, .story-box'); if (d) { d.click(); return 2; } return 0; })()`);
    if (up === 0) break; await sleep(350);
  }
  await page.eval(`(() => { const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; return true; })()`);
  await page.waitFor('(() => { const P = window.__painted; return P.sprites.length > 0 && P.sprites.length === P.scene.objects.length && !!P.shine; })()', 'the pieces and the shine', 300_000, false);
  await sleep(4000);
  const rend = await page.eval(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'n/a'; })()`);
  console.log('renderer', rend);
  if (/swiftshader|llvmpipe|software/i.test(String(rend))) throw new Error('software renderer: ' + rend);
  const frames = async (n: number) => { const f0 = await page.eval(`__game.world.game.loop.frame`) as number; for (let i = 0; i < 400; i++) { await sleep(100); if ((await page.eval(`__game.world.game.loop.frame`) as number) - f0 >= n) break; } };
  const busy = `(() => { const P = __painted; return P.alphaQueue.length + P.shadeQueue.length + P.laterQ.length + P.bandJobs.size + [P.alphaJob, P.standingJob, P.standingStale, P.windJob, P.coverJob, P.fogNoiseJob].filter(Boolean).length; })()`;
  await page.eval(`(() => { const P = __painted; P.setMinuteFirstDay(780); P.seekLook(0); return 1; })()`);
    const x0 = await page.eval(`__painted.x0`) as number, y0 = await page.eval(`__painted.y0`) as number;
  const [sc, sr] = START.split(',').map(Number) as [number, number];
  await page.eval(`(() => { const s = __game.session; s.pos = [${x0 + sc}, ${y0 + sr}]; s.report(s.pos, false, 'walk'); return 1; })()`);
  for (let k = 0; k < 40; k++) { await frames(10); const b = await page.eval(busy) as number; if (b === 0 && k > 3) break; }
  await frames(30);
  const FPS = 60, SECONDS = 14;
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
  const steps: unknown[] = [];
  const stepRow = `(() => { const g = __game, w = g.world, p = w.player, c = w.cameras.main, v = c.worldView; return { take: 0, phase: '${KEY[DIR]}', moving: w.body.moving, tex: p.texture.key, frame: String(p.frame.name), flip: p.flipX,
    x: p.x, y: p.y, dw: p.displayWidth, ox: p.originX, scale: [p.scaleX, p.scaleY], bpx: w.body.x, bpy: w.body.y, speed: w.ramp.speed, facing: g.session.facing, pos: g.session.pos.slice(), tick: g.session.tick,
    sx: (p.x - v.x) * c.zoom, sy: (p.y - v.y) * c.zoom, zoom: c.zoom }; })()`;
  const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
  await page.key(KEY[DIR]!, 'keyDown');
  const t0 = Date.now();
  try {
    for (let i = 0; i < Math.round(FPS * SECONDS); i++) {
      await page.eval(`window.__step(${dt})`);
      rows.push(await page.eval(row)); steps.push(await page.eval(stepRow));
      const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
      writeFileSync(join(out, 'frames', `${String(i).padStart(4, '0')}.jpg`), Buffer.from(r.data, 'base64'));
      if (i % 120 === 0) console.log('frame', i, `${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
  } finally { await page.key(KEY[DIR]!, 'keyUp'); }
  if (DIR === 'left' || DIR === 'right') {
    // a second take of the same session on open ground (take 1, no pictures): the gate's step reader wants a dozen planted feet of the side sheet, and a walk that stops early gives five
    await page.eval(`(() => { const s = __game.session; s.pos = [${x0 + 9}, ${y0 + 25}]; s.report(s.pos, false, 'walk'); return 1; })()`);
    for (let i = 0; i < FPS * 2; i++) await page.eval(`window.__step(${dt})`);
    await page.key('ArrowRight', 'keyDown');
    try { for (let i = 0; i < FPS * 8; i++) { await page.eval(`window.__step(${dt})`); const r = await page.eval(stepRow) as Record<string, unknown>; r.take = 1; r.phase = 'ArrowRight'; steps.push(r); } }
    finally { await page.key('ArrowRight', 'keyUp'); }
  }
  // which build the take was made on, as clip:gate's buildSha reads it (the sha of the page, which names the scripts by content); the page is kept beside it
  copyFileSync(join(dist, 'index.html'), join(out, 'page.html'));
  writeFileSync(join(out, 'steps.json'), JSON.stringify({ build: createHash('sha256').update(readFileSync(join(dist, 'index.html'))).digest('hex'), rows: steps }));
  writeFileSync(join(out, 'rec.json'), JSON.stringify({ fps: FPS, dt, dir: DIR, columns: ['loop_delta_ms', 'her_x_device', 'her_y_device', 'scroll_x_device', 'scroll_y_device', 'shadow_place_x_device', 'zoom'], rows }));
  try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(out, 'frames', '%04d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14', join(out, 'clip.mp4')]);
    rmSync(join(out, 'frames'), { recursive: true, force: true }); // only after a good encode: ~900 MB of frames did not come back from a rented card within its 300 s
  } catch (e) { console.log('ffmpeg failed', String(e).slice(0, 200)); }
  console.log('done', rows.length, 'frames', 'errors', JSON.stringify(page.errors.slice(0, 5)));
} finally { await browser.close(); server.close(); }
