// Trial only (branch rig/bite-look, never lands): films one mend of the game. It steps its own clock: every frame is taken, none is timed.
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
if (!dist || !folder) { console.log('usage: trial/clip/bitelook.ts <dist> <out> [Human|Elf|Skeleton]'); process.exit(2); }
const WORDS = ['Human', 'Elf', 'Skeleton'];
if (!word) {
  // each take is a page and a browser of its own
  let red = 0;
  for (const w of WORDS) { try { execFileSync(process.execPath, [...process.execArgv, process.argv[1]!, dist, folder, w], { stdio: 'inherit' }); } catch { red = 1; } }
  process.exit(red);
}
const out = join(folder, word);
const env: Record<string, string | undefined> = { RACE: word, HOUR: '12' };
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
  await place(AT[0], AT[1], 'left');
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
  const bite = async (): Promise<void> => {
    // the drawing's own door for a bite the kernel tells: the flinch, the meter and the clip, with no wolf in the picture
    await page.eval(`(() => { const w = __game.world, h = w.hazards.find((x) => x.kind === 'predator' && x.rule); w.biteDrawn([{ e: 'hurt', by: 'predator', id: h.rule.id, amount: 1 }]); return 1; })()`);
    marks.push(n);
  };
  const marks: number[] = [];
  const film = async (label: string, k: number): Promise<void> => { for (let i = 0; i < k; i++) await one(`${RACE} ${label}`, true); };
  const settle = async (k: number): Promise<void> => { for (let i = 0; i < k; i++) await one('', false); };
  // standing
  await place(AT[0], AT[1], 'left'); await settle(FPS);
  await film('standing', 5); await bite(); await film('standing', FPS);
  // the man from the front and from the back as well
  if (RACE === 'Human') for (const f of ['down', 'up']) {
    await place(AT[0], AT[1], f); await settle(FPS);
    await film(`standing-${f}`, 5); await bite(); await film(`standing-${f}`, FPS);
  }
  // walking
  const key = (type: string) => raw.send('Input.dispatchKeyEvent', { type, key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
  await place(AT[0] + 4, AT[1], 'left'); await settle(FPS);
  await key('keyDown'); await settle(12);
  await film('walking', 5); await bite(); await film('walking', FPS);
  await key('keyUp'); await settle(FPS);
  // picking: the first herb of the valley that takes a hand from the side. A herb asks for a basket; the basket on the bank is not picked up here, so it is handed over
  let working = false;
  await page.eval(`(() => { const s = __game.session, act = s.act.bind(s); s.state.player.bag['core/basket'] = 1; window.__said = []; s.act = async (a) => { const r = await act(a); if (!r.ok) window.__said.push(a.t + ': ' + r.error); return r; }; return 1; })()`);
  const spots = await page.eval<[string, number, number][]>(`['core/bank-herbs#0', 'core/wild-herbs#0', 'core/wild-herbs#1', 'core/wild-herbs#2'].map((id) => [id, __game.bundle.instances[id]]).filter((r) => r[1]).map(([id, i]) => [id, i.x, i.y])`);
  for (const [node, x, y, f] of spots.flatMap(([id, x, y]) => [[id, x + 1, y, 'left'], [id, x - 1, y, 'right']] as [string, number, number, string][])) {
    try { await place(x, y, f); } catch { continue; }
    await settle(FPS);
    await page.eval(`(() => { void __game.world.startWork(${JSON.stringify(node)}); return 1; })()`);
    await sleep(300); await settle(3);
    working = await page.eval<boolean>('!!__game.world.auto');
    console.log('pick', node, x, y, working, await page.eval<string>('window.__said.splice(0).join(" | ")'));
    if (working) break;
  }
  if (!working) throw new Error('no picking began');
  await settle(8);
  await film('picking', 5); await bite(); await film('picking', FPS + 15);
  console.log('clips', JSON.stringify(marks.map((m) => rows.slice(m - 1, m + 32).map((q) => q.clip))));
  writeFileSync(join(out, 'take.json'), JSON.stringify({ fps: FPS, dt, bites: marks, rows }));
  // without ffmpeg the whole frames are what comes back
  try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(out, 'frames', '%05d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14', join(out, 'clip.mp4')]); } catch (e) { console.log('no clip.mp4 here:', (e as Error).message.slice(0, 80)); }
  console.log('done', n, 'frames', JSON.stringify(marks), 'errors', JSON.stringify(page.errors.slice(0, 5)));
} finally { await browser.close(); server.close(); }
