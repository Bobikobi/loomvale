// Trial only (branch rig/bite-clip, never lands): films one mend of the game. It steps its own clock: every frame is taken, none is timed.
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { SQUASH } from '../../game/src/ring';
import { moveExpression } from '../../game/e2e/teleport';
import { closeBoxes, wake } from '../../game/e2e/frame-probe';

const [given, folder, word] = process.argv.slice(2) as [string, string, string?];
const dist = given && resolve(given);
if (!dist || !folder) { console.log('usage: trial/clip/bite.ts <dist> <out> [left|up]'); process.exit(2); }
const WORDS = ['left', 'up'];
if (!word) {
  // each take is a page and a browser of its own
  let red = 0;
  for (const w of WORDS) { try { execFileSync(process.execPath, [...process.execArgv, process.argv[1]!, dist, folder, w], { stdio: 'inherit' }); } catch { red = 1; } }
  process.exit(red);
}
const out = join(folder, word);
const env: Record<string, string | undefined> = { FACE: word, BITES: '1' };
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

const RACE = env.RACE ?? 'Human';
const AT = JSON.parse(env.AT ?? '[15,24]') as [number, number];
try {
  const page = await browser.newPage({ width: 1920, height: 1080, mobile: false, scale: 1 });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { let s = 123456789; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })()` });
  await wake(page, url.replace(/\/$/, '/'), 'core/west-bank', '&sky=clear&cloud=0', RACE);
  await page.waitFor(`!!window.__painted`, 'the painted mount', 30_000);
  await page.eval(`(() => { const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; return true; })()`);
  await page.waitFor('(() => { const P = window.__painted; return P.sprites.length > 0 && P.sprites.length === P.scene.objects.length && !!P.shine; })()', 'the pieces and the shine', 300_000, false);
  await sleep(4000);
  const frames = async (n: number) => { const f0 = await page.eval<number>(`__game.world.game.loop.frame`); for (let i = 0; i < 400; i++) { await sleep(100); if ((await page.eval<number>(`__game.world.game.loop.frame`)) - f0 >= n) break; } };
  await page.eval(`(() => { const s = __game.session, b = __game.bundle, day = b.params.day_length_ms, q = Math.floor(day / 2); let t = s.tick - ((s.tick + q) % day) + Math.round((${env.HOUR ?? 22} / 24) * day); if (t < s.tick) t += day; s.tick = t; if (!s.state.player.restored.includes('core/old-bridge')) s.state.player.restored.push('core/old-bridge'); s.state.player.hp = 9000000; return 1; })()`);
  const place = async (x: number, y: number, f: string) => { await page.eval(moveExpression(x, y, f)); const at = await page.eval<string>(`JSON.stringify([window.__game.session.pos, window.__game.world.body.tile(), window.__game.session.paused])`); if (at !== `[[${x},${y}],[${x},${y}],false]`) { const r = await (page as unknown as { send<T>(m: string, p?: object): Promise<T> }).send<{ data: string }>('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(out, 'fail.png'), Buffer.from(r.data, 'base64')); console.log('PLACE', x, y, 'got', at); } };
  // the first dark of a night opens one box ("Dark. Your lantern is lit") and the game waits behind it: let it come, and close it
  await page.eval(moveExpression(AT[0] + 8, AT[1], 'down'));
  for (let i = 0; i < 20 && !(await page.eval<boolean>('window.__game.session.paused')); i++) await sleep(200);
  await closeBoxes(page);
  if (await page.eval<boolean>('window.__game.session.paused')) throw new Error('a box still holds the game');
  await place(AT[0] + 8, AT[1], 'down');
  const busy = `(() => { const P = __painted; return P.alphaQueue.length + P.shadeQueue.length + P.laterQ.length + P.bandJobs.size + [P.alphaJob, P.standingJob, P.standingStale, P.windJob, P.coverJob, P.fogNoiseJob].filter(Boolean).length; })()`;
  for (let k = 0; k < 40; k++) { await frames(10); const b = await page.eval<number>(busy); if (b === 0 && k > 3) break; }
  await frames(30);
  // from here the frame clock is ours: rAF callbacks queue and run once per step, with a virtual time that grows by exactly dt
  await page.eval(`(() => { let q = []; let v = performance.now(); window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
    window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; return 1; })()`);
  for (let i = 0; i < FPS * 3; i++) await page.eval(`window.__step(${dt})`);


  const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
  const rows: { label: string; [k: string]: unknown }[] = [];
  let n = 0; let feet = [960, 540];
  const state = `(() => { const w = __game.world, s = __game.session, p = w.player, c = w.cameras.main, ch = s.state.player.chase; return { tick: s.tick, hp: s.state.player.hp, bites: ch ? ch.bites : null, clip: w.figure.current ? w.figure.current.key : null, sheet: p.texture.key, frame: String(p.frame.name), flip: p.flipX, moving: w.body.moving, pos: [...s.pos], x: p.x, y: p.y, feet: [(p.x - c.worldView.x) * c.zoom, (p.y - c.worldView.y) * c.zoom], wolf: w.hazards.filter((h) => h.rule && h.rule.id === 'core/bank-wolf').map((h) => [h.spr.x, h.spr.y, h.spr.texture.key, String(h.spr.frame.name)])[0] }; })()`;
  type S = { bites: number | null; hp: number; moving: boolean; feet: number[]; clip: string | null };
  const one = async (label: string, shoot: boolean): Promise<S> => {
    await page.eval(`window.__step(${dt})`);
    const st = await page.eval<S>(state);
    if (shoot) {
      if (n === 0) feet = st.feet.map(Math.round);
      rows.push({ label, frame_no: n, ...(st as object) });
      const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
      writeFileSync(join(out, 'frames', `${String(n++).padStart(5, '0')}.jpg`), Buffer.from(r.data, 'base64'));
    }
    return st;
  };
  const face = env.FACE ?? 'left';
  await place(AT[0], AT[1], face);
  // the wolf's round is the clock's: step until it hunts, then until just before its first bite
  let st = await one('', false);
  const why = `(() => { const w = __game.world, s = __game.session; return JSON.stringify({ tick: s.tick, own: s.state.tick, pos: s.pos, moving: w.body.moving, falling: w.falling, paused: s.paused, waiting: s.waiting, started: s.started, clip: !!w.figure.current, chase: s.state.player.chase, hp: s.state.player.hp, dialog: [...document.querySelectorAll('.dialog, .story-box, .title-screen, .menu, .overlay')].map((e) => e.className), wolf: w.hazards.filter((h) => h.rule && h.rule.id === 'core/bank-wolf').map((h) => [h.spr.x, h.spr.y, h.spr.visible])[0] }); })()`;
  console.log('start', await page.eval<string>(why));
  for (let i = 0; i < FPS * 20 && st.bites === null; i++) { st = await one('', false); if (i % 6 === 0) await page.eval(`(() => { const s = __game.session; s.report(s.pos, true); return 1; })()`); }
  console.log('hunt', await page.eval<string>(why));
  if (st.bites === null) throw new Error('no hunt began');
  const bitesSeen: number[] = [];
  let hp = st.hp, after = 0;
  const want = Number(env.BITES ?? 2);
  for (let i = 0; i < FPS * 14; i++) {
    st = await one(`${RACE} faces ${face}`, true);
    if (st.hp < hp) { bitesSeen.push(n - 1); hp = st.hp; console.log('bite at frame', n - 1, 'clip', st.clip); }
    if (bitesSeen.length >= want && ++after > FPS * 1.2) break;
    if (env.RUN && bitesSeen.length === 1 && n - 1 === bitesSeen[0]! + Math.round(FPS * 0.3)) await raw.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
  }
  if (env.RUN) await raw.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
  writeFileSync(join(out, 'take.json'), JSON.stringify({ fps: FPS, dt, bites: bitesSeen, rows }));
  writeFileSync(join(out, 'meta.json'), JSON.stringify({ body: 'none', fixed_subjects: [{ name: 'player', x: feet[0], y: feet[1] }], elev_deg: (Math.asin(SQUASH) * 180) / Math.PI, art_px_scale: 1, compare: "today's game: a bite shows the edge tint and the shake, the body stands still" }, null, 1));
  // without ffmpeg the whole frames are what comes back
  try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(out, 'frames', '%05d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14', join(out, 'clip.mp4')]); } catch (e) { console.log('no clip.mp4 here:', (e as Error).message.slice(0, 80)); }
  console.log('done', n, 'frames', JSON.stringify(bitesSeen), 'errors', JSON.stringify(page.errors.slice(0, 5)));
} finally { await browser.close(); server.close(); }
