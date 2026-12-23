// Trial only (branch rig/bob-clip, never lands): films one mend of the game. It steps its own clock: every frame is taken, none is timed.
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { moveExpression } from '../../game/e2e/teleport';
import { wake } from '../../game/e2e/frame-probe';

const [given, folder, word] = process.argv.slice(2) as [string, string, string?];
const dist = given && resolve(given);
if (!dist || !folder) { console.log('usage: trial/clip/bob.ts <dist> <out> [Human|Elf|Skeleton]'); process.exit(2); }
const WORDS = ['Human', 'Elf', 'Skeleton'];
if (!word) {
  // each take is a page and a browser of its own
  let red = 0;
  for (const w of WORDS) { try { execFileSync(process.execPath, [...process.execArgv, process.argv[1]!, dist, folder, w], { stdio: 'inherit' }); } catch { red = 1; } }
  process.exit(red);
}
const out = join(folder, word);
const env: Record<string, string | undefined> = { RACE: word };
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

const FPS = Number(env.FPS ?? 60);
const dt = 1000 / FPS;

const RACE = env.RACE ?? 'Human';
const AT = JSON.parse(env.AT ?? '[17,24]') as [number, number];
try {
  const page = await browser.newPage({ width: 1920, height: 1080, mobile: false, scale: 1 });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { let s = 123456789; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })()` });
  await wake(page, url.replace(/\/$/, '/'), 'core/west-bank', '&sky=clear&cloud=0', RACE);
  await page.waitFor(`!!window.__painted`, 'the painted mount', 30_000);
  await page.eval(`(() => { const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; return true; })()`);
  await page.waitFor('(() => { const P = window.__painted; return P.sprites.length > 0 && P.sprites.length === P.scene.objects.length && !!P.shine; })()', 'the pieces and the shine', 300_000, false);
  await sleep(4000);
  const frames = async (n: number) => { const f0 = await page.eval<number>(`__game.world.game.loop.frame`); for (let i = 0; i < 400; i++) { await sleep(100); if ((await page.eval<number>(`__game.world.game.loop.frame`)) - f0 >= n) break; } };
  await page.eval(`(() => { const s = __game.session, b = __game.bundle, day = b.params.day_length_ms, q = Math.floor(day / 2); let t = s.tick - ((s.tick + q) % day) + Math.round((${env.HOUR ?? 12} / 24) * day); if (t < s.tick) t += day; s.tick = t; if (!s.state.player.restored.includes('core/old-bridge')) s.state.player.restored.push('core/old-bridge'); s.state.player.hp = 9000000; return 1; })()`);
  const place = async (x: number, y: number, f: string) => { await page.eval(moveExpression(x, y, f)); const at = await page.eval<string>(`JSON.stringify([window.__game.session.pos, window.__game.world.body.tile(), window.__game.session.paused])`); if (at !== `[[${x},${y}],[${x},${y}],false]`) { const r = await (page as unknown as { send<T>(m: string, p?: object): Promise<T> }).send<{ data: string }>('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(out, 'fail.png'), Buffer.from(r.data, 'base64')); console.log('PLACE', x, y, 'got', at); } };
  await place(AT[0], AT[1], 'down');
  const busy = `(() => { const P = __painted; return P.alphaQueue.length + P.shadeQueue.length + P.laterQ.length + P.bandJobs.size + [P.alphaJob, P.standingJob, P.standingStale, P.windJob, P.coverJob, P.fogNoiseJob].filter(Boolean).length; })()`;
  for (let k = 0; k < 40; k++) { await frames(10); const b = await page.eval<number>(busy); if (b === 0 && k > 3) break; }
  await frames(30);
  // from here the frame clock is ours: rAF callbacks queue and run once per step, with a virtual time that grows by exactly dt
  await page.eval(`(() => { let q = []; let v = performance.now(); window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
    window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; return 1; })()`);
  for (let i = 0; i < FPS * 3; i++) await page.eval(`window.__step(${dt})`);


  const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
  const KEYS: Record<string, [string, number, number, number]> = { left: ['ArrowLeft', 37, -1, 0], right: ['ArrowRight', 39, 1, 0], up: ['ArrowUp', 38, 0, -1], down: ['ArrowDown', 40, 0, 1] };
  const press = (type: string, k: string) => raw.send('Input.dispatchKeyEvent', { type, key: KEYS[k]![0], code: KEYS[k]![0], windowsVirtualKeyCode: KEYS[k]![1] });
  const state = `(() => { const w = __game.world, p = w.player; return { moving: w.body.moving, gait: w.gaitNow, lift: w.bobEnds.now.shown, by: w.body.y, x: w.body.x, key: p.texture.key, frame: p.frame.name, top: p.y - p.originY * p.displayHeight - w.body.y * p.scaleY * 0, py: p.y }; })()`;
  type S = { moving: boolean; gait: string; lift: number; by: number; x: number; key: string; frame: string | number; top: number; py: number };
  const step = async () => { await page.eval(`window.__step(${dt})`); return page.eval<S>(state); };
  // `today`: the lift is cut in the frame the sheet changes, as develop does
  const mode = (today: boolean) => page.eval(`(() => { const b = __game.world.bobEnds; if (${today}) { b.at = function (f, j, want) { this.now = { shown: want, left: 0, jog: j }; return want; }; } else delete b.at; return 1; })()`);
  const take = async (k: string, hold: number, shots?: string) => {
    await press('keyUp', k);
    const [, , ux, uy] = KEYS[k]!;
    await place(AT[0] - ux * 2, AT[1] - uy * 2, k);
    for (let i = 0; i < 12; i++) await step();
    const log: S[] = [await step()];
    await press('keyDown', k);
    for (let i = 0; i < hold; i++) log.push(await step());
    await press('keyUp', k);
    let after = 0;
    const pics: { at: number; data: string }[] = [];
    for (let i = 0; i < 60 && after < 8; i++) {
      const st = await step();
      log.push(st);
      if (!st.moving) after++;
      if (shots) { const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png', clip: { x: 660, y: 340, width: 600, height: 400, scale: 1 } }); pics.push({ at: log.length - 1, data: r.data }); }
    }
    if (shots) for (const p of pics) writeFileSync(join(out, 'frames', `${shots}-${String(p.at).padStart(3, '0')}.png`), Buffer.from(p.data, 'base64'));
    return log;
  };
  /** the lift's largest change in one frame, at the start and at the stop */
  const jumps = (log: S[]) => { const stop = log.findIndex((s, i) => i > 10 && !s.moving); const d = log.map((s, i) => (i ? Math.abs(s.lift - log[i - 1]!.lift) : 0)); return { stop, atStop: Math.max(...d.slice(stop)), atStart: Math.max(...d.slice(0, 6)), run: Math.max(...d.slice(6, stop)), before: log[stop - 1]!.lift, x: [log[stop]!.x, log.at(-1)!.x], y: [log[stop]!.by, log.at(-1)!.by] }; };
  const rows: object[] = [];
  let best: { k: string; hold: number; drop: number } | undefined;
  for (const k of ['left', 'right', 'up', 'down']) for (let hold = 30; hold < 42; hold += 1) {
    await mode(false);
    const r = jumps(await take(k, hold));
    rows.push({ race: RACE, k, hold, ...r });
    if (k === 'left' && (!best || -r.before > best.drop)) best = { k, hold, drop: -r.before };
  }
  writeFileSync(join(out, 'rows.json'), JSON.stringify(rows));
  const all = rows as (ReturnType<typeof jumps> & { k: string })[];
  for (const k of ['left', 'right', 'up', 'down']) { const q = all.filter((r) => r.k === k); console.log(RACE, k, 'lift in the last jog frame', Math.min(...q.map((r) => r.before)), 'most a frame: stop', Math.max(...q.map((r) => r.atStop)), 'start', Math.max(...q.map((r) => r.atStart)), 'run', Math.max(...q.map((r) => r.run))); }
  if (best && best.drop >= 2) for (const today of [true, false]) { await mode(today); const log = await take(best.k, best.hold, today ? 'today' : 'new'); writeFileSync(join(out, `log-${today ? 'today' : 'new'}.json`), JSON.stringify(log)); const r = jumps(log); console.log(today ? 'today' : 'new', JSON.stringify(best), JSON.stringify(r)); }
  console.log('errors', JSON.stringify(page.errors.slice(0, 5)));
} finally { await browser.close(); server.close(); }
