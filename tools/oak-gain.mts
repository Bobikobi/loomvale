// one oak felled, each log rising from it: DIST OUT [MINUTE] E2E_GPU=1 tsx .scratch/gainclip.mts
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { Browser, sleep } from '../game/e2e/cdp';
import { PNG } from 'pngjs';
import { SQUASH } from '../game/src/ring';

const env = process.env;
const [distArg, outArg, treeArg] = process.argv.slice(2);
const dist = distArg ?? env.DIST!;
const out = outArg ?? env.OUT!;
if (!dist || !out) throw new Error('DIST and OUT are needed');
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
try {
  const page = await browser.newPage({ width: 1920, height: 1080, mobile: false, scale: 1 });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { let s = 123456789; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })()` });
  await page.goto(`${url}?debug&seed=7&frame=off&painted=valley-v1&base=1&hold=cloud&sky=clear&cloud=0`);
  await page.waitFor(`!!document.querySelector('.title-screen button') || !!window.__fail`, 'the title screen', 60_000);
  await page.tap('.title-screen button', 'New game');
  await page.waitFor(`!!document.querySelector('.card.race')`, 'the race cards', 20_000);
  await page.tap('.title-screen button', 'Wake up');
  await page.waitFor(`!!window.__game?.session && !!window.__painted`, 'the session and the painted mount', 30_000);
  for (let k = 0; k < 40; k++) {
    const up = await page.eval<number>(`(() => { const o = document.querySelector('.dialog-options button'); if (o) { o.click(); return 1; } const d = document.querySelector('.dialog, .story-box'); if (d) { d.click(); return 1; } return 0; })()`);
    if (up === 0) break;
    await sleep(350);
  }
  await page.waitFor('(() => { const P = window.__painted; return P.sprites.length > 0 && P.sprites.length === P.scene.objects.length && !!P.shine; })()', 'the pieces and the shine', 300_000, false);
  await sleep(4000);
  const rend = await page.eval<string>(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'n/a'; })()`);
  if (/swiftshader|llvmpipe|software/i.test(String(rend))) throw new Error('software renderer: ' + rend);
  const frames = async (n: number) => { const f0 = await page.eval<number>(`__game.world.game.loop.frame`); for (let i = 0; i < 400; i++) { await sleep(100); if ((await page.eval<number>(`__game.world.game.loop.frame`)) - f0 >= n) break; } };
  await page.eval(`(() => { const P = __painted; P.setMinute(${Number(env.MINUTE ?? 780)}); P.seekLook(0); return 1; })()`);

  // the oak on the open path below the town stair: no painted crown stands before her there
  const pick = await page.eval<{ id: string; tree: [number, number]; spot: [number, number] }>(`(() => { const g = __game, s = g.session, at = s.pos, all = [];
    for (const [id, i] of Object.entries(g.bundle.instances)) if (i.source === 'core/oak-trees') if (${(treeArg ?? env.TREE) ? `id === '${(treeArg ?? env.TREE)}'` : 'i.x === 18 && i.y === 7'}) for (const dx of [-1, 1]) if (g.world.canWalk(s, i.x + dx, i.y)) all.push({ id, tree: [i.x, i.y], spot: [i.x + dx, i.y], d: Math.abs(i.x - at[0]) + Math.abs(i.y - at[1]) });
    return all.sort((a, b) => a.d - b.d)[0]; })()`);
  const { id, tree: TREE, spot } = pick;
  console.log('oak', JSON.stringify(pick));
  await page.eval(`(() => { const g = __game; g.session.pos = ${JSON.stringify(spot)}; g.session.state.player.at = ${JSON.stringify(spot)}; g.world.placePlayer(${spot[0]}, ${spot[1]}); g.session.state.player.bag['core/axe'] = 1; g.session.state.player.xp['core/woodcutting'] = 4000; return 1; })()`);
  const busy = `(() => { const P = __painted; return P.alphaQueue.length + P.shadeQueue.length + P.laterQ.length + P.bandJobs.size + [P.alphaJob, P.standingJob, P.standingStale, P.windJob, P.coverJob, P.fogNoiseJob].filter(Boolean).length; })()`;
  for (let k = 0; k < 60; k++) { await frames(10); if ((await page.eval<number>(busy)) === 0 && k > 3) break; }
  await frames(30);
  await page.eval(`(() => { let q = []; let v = performance.now(); performance.now = () => v; window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
    window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; return 1; })()`);
  for (let i = 0; i < FPS * 3; i++) await page.eval(`window.__step(${dt})`);
  const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
  const rows: unknown[] = [];
  let n = 0;
  // how much of her is seen: the same moment (a step of 0 ms) with her sprite and without it, the pixels of her box that change over her drawing's own ink
  const seen: { frame: number; share: number }[] = [];
  // the browser hands out the picture it showed last: three empty steps and a moment put the new one on the screen before it is grabbed
  const shown = async () => { for (let i = 0; i < 3; i++) { await page.eval('window.__step(0.001)'); await sleep(40); } };
  const measure = async () => {
    const box = await page.eval<{ x: number; y: number; width: number; height: number; ink: number }>(`(() => { const p = __game.world.player, c = __game.world.cameras.main, b = p.getBounds(), f = p.frame, k = document.createElement('canvas'); k.width = f.cutWidth; k.height = f.cutHeight;
      const g = k.getContext('2d', { willReadFrequently: true }); g.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight); const d = g.getImageData(0, 0, k.width, k.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 127) n++;
      return { x: Math.floor((b.x - c.worldView.x) * c.zoom), y: Math.floor((b.y - c.worldView.y) * c.zoom), width: Math.ceil(b.width * c.zoom), height: Math.ceil(b.height * c.zoom), ink: n * p.scaleX * p.scaleY * c.zoom * c.zoom }; })()`);
    const grab = async () => PNG.sync.read(Buffer.from((await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, box.x), y: Math.max(0, box.y), width: box.width, height: box.height, scale: 1 } })).data, 'base64'));
    await shown(); const a = await grab();
    await page.eval(`(() => { const p = __game.world.player; p.willRender = () => false; return 1; })()`); await shown(); const b = await grab();
    await page.eval(`(() => { const p = __game.world.player; delete p.willRender; return 1; })()`); await shown();
    const back = await grab(); let left = 0; for (let i = 0; i < a.data.length; i += 4) if (Math.max(Math.abs(a.data[i]! - back.data[i]!), Math.abs(a.data[i + 1]! - back.data[i + 1]!), Math.abs(a.data[i + 2]! - back.data[i + 2]!)) > 8) left++;
    if (left > 0.05 * box.ink) throw new Error(`the measure did not put her back: ${left} px differ`);
    let moved = 0; for (let i = 0; i < a.data.length; i += 4) if (Math.max(Math.abs(a.data[i]! - b.data[i]!), Math.abs(a.data[i + 1]! - b.data[i + 1]!), Math.abs(a.data[i + 2]! - b.data[i + 2]!)) > 8) moved++;
    seen.push({ frame: Math.max(0, n - 1), share: Number((moved / box.ink).toFixed(3)) });
    console.log('seen', JSON.stringify(seen.at(-1)), 'ink', Math.round(box.ink), 'moved', moved, JSON.stringify(box));
  };
  const shot = async (label: string) => {
    await page.eval(`window.__step(${dt})`);
    rows.push({ n, label, ...(await page.eval<object>(`(() => { const n = __game.session.state.nodes['${id}']; return { tick: __game.session.tick, readyAt: n ? n.readyAt : 0, taken: n ? n.taken : 0, float: [...document.querySelectorAll('.gain-float')].filter((e) => !e.hidden).map((e) => e.textContent + ' ' + e.style.transform + ' ' + (+e.style.opacity).toFixed(2)), band: [...document.querySelectorAll('.toast')].map((e) => e.innerText) }; })()`)) });
    const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
    writeFileSync(join(out, 'frames', `${String(n++).padStart(5, '0')}.jpg`), Buffer.from(r.data, 'base64'));
    if (n % FPS === 1) await measure();
  };
  const hold = async (label: string, secs: number) => { for (let i = 0; i < Math.round(FPS * secs); i++) await shot(label); };
  await hold('the tree stands', 3);
  await page.eval(`(void __game.world.startWork('${id}'), 1)`);
  for (let i = 0; i < FPS * 14; i++) { await shot('the axe'); if (await page.eval<boolean>(`!__game.world.working && (__game.session.state.nodes['${id}']?.taken ?? 0) === 0 && __game.session.state.nodes['${id}'].readyAt > __game.session.tick`)) break; }
  await hold('the last log and the fall', 4.5);
  const feet = await page.eval<number[]>(`(() => { const w = __game.world, c = w.cameras.main, m = w.nodes.get('${id}'), f = [m.x, m.y]; return [(f[0] - c.worldView.x) * c.zoom / c.width * 1920, (f[1] - c.worldView.y) * c.zoom / c.height * 1080].map(Math.round); })()`);
  writeFileSync(join(out, 'take.json'), JSON.stringify({ fps: FPS, renderer: rend, tree: id, frames: n, rows }));
  writeFileSync(join(out, 'meta.json'), JSON.stringify({ body: 'none', figure_seen: seen, fixed_subjects: [{ name: 'the oak', x: feet[0], y: feet[1] }], elev_deg: (Math.asin(SQUASH) * 180) / Math.PI, art_px_scale: 1, compare: "today: a gain is a line in the toast band alone", view: 'front' }, null, 1));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(out, 'frames', '%05d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14', join(out, 'clip.mp4')]);
  console.log('done', n, 'frames', 'errors', JSON.stringify(page.errors.slice(0, 5)));
} finally { await browser.close(); server.close(); }
