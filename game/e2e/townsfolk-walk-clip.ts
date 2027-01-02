// The townsfolk walk clip (public #1523, step 2's first clip): one townsperson walks a straight stretch of the town square at their own pace (townwalk.ts, the recording-only lever
// `?debug&walker=<person>&walkerat=x,y,len[&walkerdir=ns]`), the player walking beside for scale (the game's own walk, keys held on the stepped clock; PLAYER=0 leaves her standing; RACE picks the card, Human by default), recorded in one go on a stepped frame clock at 1920 x 1080, the game's zoom, noon, clear.
//
//   DIST=<a game build with painted/valley-v1 and the walker> OUT=<dir> WHO=wenna|ketil|pell [DIR=ew|ns] [AX=12 AY=4 LEN=4] [SECS=12] [FPS=30] E2E_GPU=1 tsx game/e2e/townsfolk-walk-clip.ts
//
// Writes OUT/frames/NNNNN.jpg (gone once the clip holds them all; KEEP_FRAMES=1 leaves them), OUT/clip.mp4 (ffmpeg), OUT/take.json (a row every 15 frames: the time, the walker's place, the pose), OUT/feet.json, the walker's feet in clip pixels,
// at each sampled frame (the gate's subject_feet_px). The render meta is built by the lane's script from the sheet's own numbers (footspeed.py), not here.
// Needs the browser slot (one browser at a time, E2E_GPU=1) and ffmpeg. Closes its own browser, by the pid it started (OUT/pid).
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { Browser, sleep } from './cdp';
import { moveExpression } from './teleport';
import { filmOf } from '../../tools/src/film-pictures';

const env = process.env;
const dist = env.DIST ? resolve(env.DIST) : '';
const out = env.OUT!;
if (!dist || !out) throw new Error('DIST and OUT are needed');
if (!existsSync(join(dist, 'index.html'))) throw new Error(`DIST has no index.html: ${dist}`); // a wrong build folder says so at once, not after minutes of waiting on a 404
mkdirSync(join(out, 'frames'), { recursive: true });

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/')).replace(/^(\.\.[/\\])+/, '');
  let file = join(dist, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(dist) || !existsSync(file)) { res.writeHead(404).end('not found'); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise<void>((ok) => server.listen(0, '127.0.0.1', () => ok()));
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
const browser = await Browser.launch();
writeFileSync(join(out, 'pid'), String((browser as unknown as { proc: { pid: number } }).proc.pid));

const FPS = Number(env.FPS ?? 30);
const dt = 1000 / FPS;
/** [who, id of the npc in the map] */
const WHO = env.WHO ?? 'wenna';
const DIR = env.DIR === 'ns' ? 'ns' : 'ew';
const AX = Number(env.AX ?? 12), AY = Number(env.AY ?? 4), LEN = Math.max(2, Number(env.LEN ?? 4)), SECS = Number(env.SECS ?? 12);
/** the page the take is recorded on, kept in take.json for the meta's `query` (clip:gate, `player-defaults`) */
const PAGE_QUERY = `?debug&pace=brisk&seed=7&frame=off&painted=valley-v1&base=1&seethrough=1&noblades&hold=clock,wind,water,fog,grass,covers,cloud,grade&sky=clear&cloud=0&walker=${WHO}&walkerat=${AX},${AY},${LEN}${DIR === 'ns' ? '&walkerdir=ns' : ''}`;

try {
  const page = await browser.newPage({ width: 1920, height: 1080, mobile: false, scale: 1 });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { let s = 123456789; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })()` });
  await page.goto(`${url}${PAGE_QUERY}`);
  await page.waitFor(`!!document.querySelector('.title-screen button') || !!window.__fail`, 'the title screen', 60_000);
  await page.tap('.title-screen button', 'New game');
  await page.waitFor(`!!document.querySelector('.card.race')`, 'the race cards', 20_000);
  // RACE: the card to pick (default Human, the 50 art px figure the pace and size rulings call "the player"; the elf's own sheet is taller, 81-84 rows against 66-69)
  await page.tap('.card.race', env.RACE ?? 'Human');
  await page.tap('.title-screen button', 'Wake up');
  await page.waitFor(`!!window.__game?.session && !!window.__painted`, 'the session and the painted mount', 30_000);
  for (let k = 0; k < 40; k++) {
    const up = await page.eval<number>(`(() => { const o = document.querySelector('.dialog-options button'); if (o) { o.click(); return 1; } const d = document.querySelector('.dialog, .story-box'); if (d) { d.click(); return 1; } return 0; })()`);
    if (up === 0) break;
    await sleep(350);
  }
  await page.eval(`(() => { const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; return true; })()`);
  await page.waitFor('(() => { const P = window.__painted; return P.sprites.length > 0 && P.sprites.length === P.scene.objects.length && !!P.shine && !(P.shine.waiting > 0); })()', 'the pieces and the shine', 300_000, false);
  await sleep(4000);
  const rend = await page.eval<string>(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'n/a'; })()`);
  if (/swiftshader|llvmpipe|software/i.test(String(rend))) throw new Error('software renderer: ' + rend);
  const frames = async (n: number) => { const f0 = await page.eval<number>(`__game.world.game.loop.frame`); for (let i = 0; i < 400; i++) { await sleep(100); if ((await page.eval<number>(`__game.world.game.loop.frame`)) - f0 >= n) break; } };
  await page.eval(`(() => { const P = __painted; P.setMinuteFirstDay(${Number(env.MINUTE ?? 780)}); P.seekLook(0); return 1; })()`);
  // the camera is held on the middle of the stretch (the view is 10 tiles wide: a camera that followed the player would lose a walker 4 tiles off); the player stands beside it
  const cx = DIR === 'ew' ? AX + LEN / 2 + 0.5 : AX + 0.5, cy = DIR === 'ew' ? AY + 0.5 : AY + LEN / 2 + 1; // the feet stand on the tile's lower edge (+1), so a north-south stretch is centred on its feet's middle
  const aim = async () => { await page.eval(`(() => { const w = __game.world, c = w.cameras.main; c.stopFollow(); c.centerOn(${cx} * 16, ${cy} * 16); return 1; })()`); };
  // PACE (art px a second) replaces the build's own WALK_PACE value for this person, recording only: the clip then shows the pace the table in townwalk.ts holds even when the build is older;
  // the lane's walkmeta.py reads the ground speed back from feet.json and refuses a table that disagrees
  if (env.PACE) await page.eval(`(() => { const w = __game.world.walker; w.pace = { ...w.pace, paceArtPxS: ${Number(env.PACE)} }; return 1; })()`);
  const place = async (tx: number, ty: number) => { await page.eval(moveExpression(tx, ty)); await aim(); };
  if (!(await page.eval<boolean>(`!!__game.world.walker`))) throw new Error('no walker: the sheet is not in the build, or the lever is off');
  await place(DIR === 'ew' ? AX + Math.floor(LEN / 2) : AX + 2, DIR === 'ew' ? AY + 2 : AY + Math.floor(LEN / 2));
  const busy = `(() => { const P = __painted; return P.alphaQueue.length + P.shadeQueue.length + P.laterQ.length + P.bandJobs.size + [P.alphaJob, P.standingJob, P.standingStale, P.windJob, P.coverJob].filter(Boolean).length; })()`;
  for (let k = 0; k < 40; k++) { await frames(10); const b = await page.eval<number>(busy); if (b === 0 && k > 3) break; }
  await frames(30);
  // from here the frame clock is ours: rAF callbacks queue and run once per step, with a virtual time that grows by exactly dt
  await page.eval(`(() => { let q = []; let v = performance.now(); window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
    window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; return 1; })()`);
  for (let i = 0; i < FPS * 3; i++) await page.eval(`window.__step(${dt})`);

  const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
  const rows: unknown[] = [];
  const feet: { frame: number; x: number; y: number }[] = [];
  let n = 0;
  await page.eval(`(() => { const w = __game.world; w.walker.t0 = w.time.now; return 1; })()`);
  const probe = `(() => { const w = __game.world, c = w.cameras.main, k = w.walker.img; return [(k.x - c.worldView.x) * c.zoom, (k.y - c.worldView.y) * c.zoom, k.frame.name, k.flipX, k.texture.key, c.zoom, c.width, c.height]; })()`;
  // The player walks in the same frame, for scale (PLAYER=0 leaves her standing): the game's own walk, keys held on the stepped clock, one tile right, then back and forth over the stretch's tiles
  const PLAYER = env.PLAYER !== '0';
  const plan: { key: string; frames: number }[] = [{ key: 'ArrowRight', frames: 11 }];
  for (let k = 0; plan.reduce((a, b) => a + b.frames, 0) < FPS * SECS + 40; k++) plan.push({ key: k % 2 === 0 ? 'ArrowLeft' : 'ArrowRight', frames: 11 * (LEN - 1) });
  let seg = 0, segLeft = plan[0]!.frames, held: string | undefined;
  const player: { frame: number; x: number; y: number }[] = [];
  const playerProbe = `(() => { const w = __game.world, c = w.cameras.main, k = w.player; return [(k.x - c.worldView.x) * c.zoom, (k.y - c.worldView.y) * c.zoom, c.worldView.width * c.zoom]; })()`;
  for (let i = 0; i < Math.round(FPS * SECS); i++) {
    if (PLAYER) {
      if (held === undefined) { held = plan[seg]!.key; await page.key(held, 'keyDown'); }
      if (segLeft-- === 0) { await page.key(held, 'keyUp'); seg++; segLeft = plan[seg]!.frames - 1; held = plan[seg]!.key; await page.key(held, 'keyDown'); }
    }
    await aim(); await page.eval(`window.__step(${dt})`);
    if (PLAYER) { const [qx, qy, qw] = await page.eval<[number, number, number]>(playerProbe); player.push({ frame: n, x: Math.round((qx * 1920) / qw), y: Math.round((qy * 1920) / qw) }); }
    const [fx, fy, fr, flip, tex, zoom, cw, ch] = await page.eval<[number, number, string, boolean, string, number, number, number]>(probe);
    const px = (fx * 1920) / cw, py = (fy * 1080) / ch;
    feet.push({ frame: n, x: Math.round(px), y: Math.round(py) });
    if (i % 15 === 0) rows.push({ i, t: Math.round(i * dt), x: px, y: py, frame: fr, flip, tex, zoom });
    const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
    writeFileSync(join(out, 'frames', `${String(n++).padStart(5, '0')}.jpg`), Buffer.from(r.data, 'base64'));
  }
  if (PLAYER && held !== undefined) await page.key(held, 'keyUp');
  writeFileSync(join(out, 'take.json'), JSON.stringify({ fps: FPS, dt, renderer: rend, query: PAGE_QUERY, pace_override: env.PACE ? Number(env.PACE) : null, who: WHO, dir: DIR, at: [AX, AY, LEN], frames: n, rows }));
  writeFileSync(join(out, 'feet.json'), JSON.stringify(feet));
  if (PLAYER) writeFileSync(join(out, 'player.json'), JSON.stringify(player));
  const why = filmOf({ dir: join(out, 'frames'), fps: FPS, out: join(out, 'clip.mp4'), crf: 14, keep: env.KEEP_FRAMES === '1' });
  if (why !== undefined) console.log(`no film was put together (${why}); its pictures are kept`);
  console.log('done', n, 'frames', 'errors', JSON.stringify(page.errors.slice(0, 5)));
} finally { await browser.close(); server.close(); }
