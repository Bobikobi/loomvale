// one oak felled by a race, one take after another, on its own clock (a trial rig, never merged):
// E2E_GPU=1 tsx tools/axe-clip.mts <built game> <out folder> elf,left,780 skeleton,front,1260 ...   (race, view left|right|front|back, minute of the day)
import { execFileSync, spawnSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { Browser, sleep } from '../game/e2e/cdp';
import { teleport } from '../game/e2e/teleport';
import { SQUASH } from '../game/src/ring';

const env = process.env;
const dist = resolve(process.argv[2] ?? '');
const takes = process.argv.slice(4);
if (process.argv.length < 5) throw new Error('usage: tsx tools/axe-clip.mts <built game> <out folder> <race,view,minute> ...');
if (takes.length > 1) {
  // each take in a process and a browser of its own; one that fails does not stop the rest
  let bad = 0;
  for (const t of takes) {
    try { execFileSync(process.execPath, [...process.execArgv, process.argv[1]!, dist, resolve(process.argv[3]!), t], { stdio: 'inherit', timeout: 1_500_000 }); } catch (e) { bad++; console.error('take failed', t, String(e).slice(0, 300)); }
  }
  process.exit(bad ? 1 : 0);
}
// a fourth part `far` sets her in the corner of her tile furthest from the tree (the longest walk to it); without it she starts in the tile's middle
const [who, VIEW = 'left', minute = '780', start] = takes[0]!.split(',');
const RACE = `core/${who}`;
const MINUTE = Number(minute);
const out = join(resolve(process.argv[3]!), `${who}-${VIEW}-${minute}${start ? `-${start}` : ''}`);
// where she stands beside the tree: facing left she is east of it, facing right west of it, facing the viewer north of it, facing away south of it
const SIDE = { left: [1, 0], right: [-1, 0], front: [0, -1], back: [0, 1] }[VIEW]!;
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

// the drawings kept raw beside the film, in the second round alone (a full picture is megabytes): two before the blow lands, its own two (tools/test/fell-reach.test.ts) and the one after
const RAW = { elf: [18, 22], skeleton: [27, 31] }[who!];
mkdirSync(join(out, 'raw'), { recursive: true });
let round = 0;
let lastCell = 99;
const FPS = Number(env.FPS ?? 30);
const dt = 1000 / FPS;
try {
  const page = await browser.newPage({ width: 1920, height: 1080, mobile: false, scale: 1 });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { let s = 123456789; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })()` });
  await page.goto(`${url}?debug&seed=7&frame=off&painted=valley-v1&base=1&zoom=auto&seethrough=1&hold=cloud,nofog&sky=clear&cloud=0`);
  await page.waitFor(`!!document.querySelector('.title-screen button') || !!window.__fail`, 'the title screen', 60_000);
  await page.tap('.title-screen button', 'New game');
  await page.waitFor(`!!document.querySelector('.card.race')`, 'the race cards', 20_000);
  await page.eval(`(document.querySelector('.card.race[data-race="${RACE}"]').click(), 1)`);
  await sleep(500);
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
  await page.eval(`(() => { const P = __painted; P.setMinute(${MINUTE}); P.seekLook(0); return 1; })()`);

  // the oaks by their distance from the open path below the town stair; the first one beside which she stays where she is put is felled (the painted land moves her off a drawn block)
  const ART_PX = 2 * (await page.eval<number>(`(__game.world.body.place([0, 0]), __game.world.body.x)`)); // the body's own unit: the middle of tile 0 is half a tile
  const oaks = await page.eval<{ id: string; tree: [number, number]; spot: [number, number] }[]>(`(() => { const g = __game, s = g.session, all = [];
    for (const [id, i] of Object.entries(g.bundle.instances)) if (i.source === 'core/oak-trees' && g.world.canWalk(s, i.x + (${SIDE[0]}), i.y + (${SIDE[1]})) && !__painted.inBlock((i.x + (${SIDE[0]}) + 0.5) * ${ART_PX}, (i.y + (${SIDE[1]}) + 0.5) * ${ART_PX})) all.push({ id, tree: [i.x, i.y], spot: [i.x + (${SIDE[0]}), i.y + (${SIDE[1]})], d: Math.abs(i.x - 18) + Math.abs(i.y - 7) + 6 * __painted.sprites.filter((p) => p.visible && Math.abs(p.x / 16 - i.x - 0.5) < 1.3 && Math.abs(p.y / 16 - i.y - 0.5) < 1.6).length });
    return all.sort((a, b) => a.d - b.d); })()`);
  // first the oaks with nothing standing before the trunk, or before the feller and the axe: the share of both boxes that pieces drawn over them take; a fault here leaves the order by distance
  const cover = await page.eval<Record<string, number>>(`(() => { try { const W = __game.world, all = [...__painted.sprites, ...W.nodes.values()].filter((p) => p.visible && p.active), out = {};
    for (const o of ${JSON.stringify(oaks)}) { const m = W.nodes.get(o.id); if (!m) continue; const tx = (o.tree[0] + 0.5) * 16, ty = (o.tree[1] + 1) * 16, sx = (o.spot[0] + 0.5) * 16, sy = (o.spot[1] + 1) * 16;
      let sum = 0; for (const [x0, y0, x1, y1, foot] of [[tx - 11, ty - 22, tx + 11, ty + 1, ty], [sx - 14, sy - 30, sx + 14, sy + 1, sy]]) for (const p of all) { if (p === m) continue; const b = p.getBounds(); if (b.bottom <= foot + 1 || p.depth <= m.depth) continue;
        sum += Math.max(0, Math.min(x1, b.right) - Math.max(x0, b.left)) * Math.max(0, Math.min(y1, b.bottom) - Math.max(y0, b.top)) / ((x1 - x0) * (y1 - y0)); }
      out[o.id] = Math.round(sum * 100) / 100; } return out; } catch (e) { return { fault: String(e) }; } })()`);
  console.log('covered', JSON.stringify(cover));
  const score = (o: (typeof oaks)[number] & { d?: number }) => (typeof cover[o.id] === 'number' ? cover[o.id]! * 20 : 0) + (o.d ?? 0) / 4;
  oaks.sort((a, b) => score(a) - score(b));
  let pick: (typeof oaks)[number] | undefined;
  for (const o of oaks) {
    // the game's own way of putting her somewhere: it throws when the drawn figure does not stand there (a drawn block moves her off)
    try { await teleport(page, o.spot[0], o.spot[1], { facing: { left: 'left', right: 'right', front: 'down', back: 'up' }[VIEW]!, tries: 200 }); } catch (e) { console.log('oak', o.id, String(e).slice(0, 200)); continue; }
    console.log('oak', JSON.stringify(o));
    pick = o;
    break;
  }
  if (!pick) throw new Error('no oak beside which she stays');
  const { id } = pick;
  // what opens at an hour (the first dark says its line in a box) holds her until it is closed, as a player closes it
  const free = async (why: string) => {
    await sleep(1500);
    let clear = 0;
    for (let i = 0; i < 40 && clear < 3; i++) {
      if (await page.eval<boolean>(`__game.world.canControl(__game.session)`)) clear++;
      else { clear = 0; await page.press('Enter'); }
      await sleep(300);
    }
    if (clear < 3) throw new Error(`she is held (${why}): ` + (await page.eval<string>(`JSON.stringify({ box: [...document.querySelectorAll('.dialog')].map((e) => e.innerText), busy: __game.session.busy, blocking: true })`)));
  };
  if (start === 'far') {
    const at = await page.eval<number[]>(`(() => { const w = __game.world, b = w.body; b.x += ${28 * SIDE[0]!}; b.y += 28; w.drawBody(); w.faceFrame(); return [b.x, b.y, ...b.tile()]; })()`);
    if (at[2] !== pick.spot[0] || at[3] !== pick.spot[1]) throw new Error('the far corner is another tile: ' + JSON.stringify(at));
    console.log('far start', JSON.stringify(at));
  }
  await page.eval(`(__game.session.state.player.bag['core/axe'] = 1, 1)`);
  await free('beside the oak');
  // her lantern: the game lights it with the first dark's box, and the placing (world.bind) puts it out again
  if (await page.eval<boolean>(`__game.world.night > 0.15`)) { await page.eval(`(void __game.world.lightLantern(), 1)`); await frames(10); }
  const busy = `(() => { const P = __painted; return P.alphaQueue.length + P.shadeQueue.length + P.laterQ.length + P.bandJobs.size + [P.alphaJob, P.standingJob, P.standingStale, P.windJob, P.coverJob, P.fogNoiseJob].filter(Boolean).length; })()`;
  for (let k = 0; k < 60; k++) { await frames(10); if ((await page.eval<number>(busy)) === 0 && k > 3) break; }
  await frames(30);
  if (env.AXE_LOOK === '1') {
    // only a look at the place: one picture, no take
    const r = await (page as unknown as { send<T>(m: string, p?: object): Promise<T> }).send<{ data: string }>('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
    writeFileSync(join(out, 'look.jpg'), Buffer.from(r.data, 'base64'));
    console.log('look', id);
    await browser.close();
    process.exit(0);
  }
  await page.eval(`(() => { let q = []; let v = performance.now(); performance.now = () => v; window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
    window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; return 1; })()`);
  for (let i = 0; i < FPS * 3; i++) await page.eval(`window.__step(${dt})`);
  const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
  const rows: unknown[] = [];
  let n = 0;
  const shot = async (label: string) => {
    await page.eval(`window.__step(${dt})`);
    rows.push({ n, label, ...(await page.eval<object>(`(() => { const n = __game.session.state.nodes['${id}']; const W = __game.world, T = W.workTool && W.workTool.shown; return { see: Math.round(__painted.seeAmount * 100) / 100, hidden: __painted.hidden.now, body: [W.body.x, W.body.y].map((v) => Math.round(v * 100) / 100), drawn: [W.player.x * 4, W.player.y * 4].map((v) => Math.round(v * 100) / 100), shift: W.nearer.at.map((v) => Math.round(v * 400) / 100), gait: W.gaitNow, race: __game.session.state.player.race, sheet: W.player.texture.key, cell: W.player.frame.name, tool: T ? [T.texture.key, Math.round(T.x * 10) / 10, Math.round(T.y * 10) / 10, Math.round(T.angle)] : null, tick: __game.session.tick, readyAt: n ? n.readyAt : 0, taken: n ? n.taken : 0, float: [...document.querySelectorAll('.gain-float')].filter((e) => !e.hidden).map((e) => e.textContent + ' ' + e.style.transform + ' ' + (+e.style.opacity).toFixed(2)), band: [...document.querySelectorAll('.toast')].map((e) => e.innerText) }; })()`)) });
    const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
    writeFileSync(join(out, 'frames', `${String(n++).padStart(5, '0')}.jpg`), Buffer.from(r.data, 'base64'));
    // the same instant again without loss: the clock is stepped by hand, so nothing has moved
    const { sheet, cell } = rows[rows.length - 1] as { sheet: string; cell: string | number };
    if (sheet.includes('_fell_')) { if (Number(cell) < lastCell) round++; lastCell = Number(cell); }
    if (RAW && round === 2 && VIEW !== 'front' && VIEW !== 'back' && sheet.includes('_fell_') && Number(cell) >= RAW[0]! && Number(cell) <= RAW[1]!) {
      const p = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(out, 'raw', `${String(n - 1).padStart(5, '0')}-cell${cell}.png`), Buffer.from(p.data, 'base64'));
    }
  };
  const hold = async (label: string, secs: number) => { for (let i = 0; i < Math.round(FPS * secs); i++) await shot(label); };
  await hold('the tree stands', env.AXE_SECS ? 0.2 : 3);
  await page.eval(`(void __game.world.startWork('${id}'), 1)`);
  // AXE_SECS: a short look at the chop alone, without the fall
  for (let i = 0; i < FPS * (Number(env.AXE_SECS) || 14); i++) { await shot('the axe'); if (await page.eval<boolean>(`!__game.world.working && (__game.session.state.nodes['${id}']?.taken ?? 0) === 0 && (__game.session.state.nodes['${id}']?.readyAt ?? 0) > __game.session.tick`)) break;
    if (i === 45 && !(await page.eval<boolean>(`__game.world.working`))) throw new Error('the work did not start: ' + (await page.eval<string>(`JSON.stringify([...document.querySelectorAll('.toast')].map((e) => e.innerText)) + JSON.stringify(__game.session.pos) + ' chase ' + JSON.stringify(__game.session.state.player.chase ?? null)`)));
  }
  if (!env.AXE_SECS) await hold('the last log and the fall', 4.5);
  const feet = await page.eval<number[]>(`(() => { const w = __game.world, c = w.cameras.main, m = w.nodes.get('${id}'), f = [m.x, m.y]; return [(f[0] - c.worldView.x) * c.zoom / c.width * 1920, (f[1] - c.worldView.y) * c.zoom / c.height * 1080].map(Math.round); })()`);
  writeFileSync(join(out, 'take.json'), JSON.stringify({ fps: FPS, renderer: rend, tree: id, frames: n, rows }));
  writeFileSync(join(out, 'meta.json'), JSON.stringify({ body: 'none', fixed_subjects: [{ name: 'the oak', x: feet[0], y: feet[1] }], elev_deg: (Math.asin(SQUASH) * 180) / Math.PI, art_px_scale: 1, compare: "today: the same tree felled with empty hands", view: VIEW === 'left' || VIEW === 'right' ? 'side' : VIEW }, null, 1));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(out, 'frames', '%05d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14', join(out, 'clip.mp4')]);
  // the pictures stay behind only when the encode is whole: thousands of them do not come back from a rented machine in time
  const got = Number(execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', join(out, 'clip.mp4')], { encoding: 'utf8' }).trim().replace(/,$/, ''));
  if (got === n) rmSync(join(out, 'frames'), { recursive: true, force: true });
  else console.error(`the clip holds ${got} of ${n} pictures: frames/ is kept`);
  // where the feet were in every picture, from the start of the work to the first blow, in art px: a step over 1 px while she does not walk is a slide
  const r2 = rows as { label: string; drawn: number[]; gait: string; sheet: string; cell: string }[];
  const slides = r2.flatMap((r, i) => { const b = r2[i - 1]; const d = b ? Math.hypot(r.drawn[0]! - b.drawn[0]!, r.drawn[1]! - b.drawn[1]!) : 0; return d > 0 ? [`${i} ${r.label} ${r.gait} ${r.sheet.split('/').pop()}:${r.cell} ${d.toFixed(2)}`] : []; });
  writeFileSync(join(out, 'feet.log'), slides.join('\n') + '\n');
  // the gate on the clip just written, beside it; its verdict never changes the film's own code
  const gate = spawnSync('pnpm', ['-s', 'clip:gate', join(out, 'clip.mp4'), '--meta', join(out, 'meta.json')], { encoding: 'utf8', timeout: 900_000 });
  writeFileSync(join(out, 'gate.log'), `${gate.stdout ?? ''}${gate.stderr ?? ''}\nexit ${gate.status}\n`);
  console.log('done', n, 'frames', 'errors', JSON.stringify(page.errors.slice(0, 5)));
} finally { await browser.close(); server.close(); }
