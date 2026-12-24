// a lit torch thrown by a race and burning where it fell, one take after another, on its own clock (a trial rig, never merged):
// E2E_GPU=1 tsx tools/torch-clip.mts <built game> <out folder> elf,left,780 skeleton,back,1260 ...   (race, view left|back|front, minute of the day, charge in ms if not the view's own)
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
if (process.argv.length < 5) throw new Error('usage: tsx tools/torch-clip.mts <built game> <out folder> <race,view,minute> ...');
if (takes.length > 1) {
  // each take in a process and a browser of its own; one that fails does not stop the rest
  let bad = 0;
  for (const t of takes) {
    try { execFileSync(process.execPath, [...process.execArgv, process.argv[1]!, dist, resolve(process.argv[3]!), t], { stdio: 'inherit', timeout: 1_500_000 }); } catch (e) { bad++; console.error('take failed', t, String(e).slice(0, 300)); }
  }
  process.exit(bad ? 1 : 0);
}
const [who, VIEW = 'left', minute = '780', charge] = takes[0]!.split(',');
const RACE = `core/${who}`;
const MINUTE = Number(minute);
const out = join(resolve(process.argv[3]!), `${who}-${VIEW}-${minute}${charge ? `-${charge}` : ''}`);
// open ground outside the town (the kernel's own flight says so): the end of the road below the town, thrown west; the south heath, thrown north. `held` is the charge in ms: 3 tiles to the
// side and 2 away from the viewer, so the torch comes to rest inside the frame (a full throw goes 5 tiles, past the edge of a 1920 x 1080 frame)
const { spots, facing, held: usual } = { left: { spots: [[30, 7], [37, 10], [38, 10], [37, 8]], facing: 'left', held: 350 }, back: { spots: [[33, 27], [38, 10], [38, 11], [32, 15]], facing: 'up', held: 100 }, front: { spots: [[37, 10], [37, 8], [38, 10]], facing: 'down', held: 100 } }[VIEW]!;
// a fourth part of the take is its own charge in ms (a short one comes down inside the day mist's clear circle)
const held = Number(charge ?? usual);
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
  await page.goto(`${url}?debug&seed=7&frame=off&painted=valley-v1&base=1&hold=cloud,nofog&sky=clear&cloud=0`);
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
  // the first of these places where the drawn figure stands where she is put (teleport throws where a drawn block moves her off)
  let stood = false;
  for (const at of spots) {
    try { await teleport(page, at[0]!, at[1]!, { facing, tries: 200 }); stood = true; console.log('she stands at', at.join(',')); break; } catch (e) { console.log('spot', at.join(','), String(e).slice(0, 200)); }
  }
  if (!stood) throw new Error('no place where she stays');
  await free('at the place');
  await page.eval(`(() => { const g = __game, p = g.session.state.player; p.bag['core/torch'] = 1; p.worn.hand = 'core/torch'; p.torchLit = 'core/torch'; g.session.facing = '${facing}'; g.world.look = '${facing}'; g.world.faceFrame(); g.world.refresh(); return 1; })()`);
  await free('with the torch');
  // her lantern: the game lights it with the first dark's box, and the placing (world.bind) puts it out again
  if (await page.eval<boolean>(`__game.world.night > 0.15`)) { await page.eval(`(void __game.world.lightLantern(), 1)`); await frames(10); }
  const busy = `(() => { const P = __painted; return P.alphaQueue.length + P.shadeQueue.length + P.laterQ.length + P.bandJobs.size + [P.alphaJob, P.standingJob, P.standingStale, P.windJob, P.coverJob, P.fogNoiseJob].filter(Boolean).length; })()`;
  for (let k = 0; k < 60; k++) { await frames(10); if ((await page.eval<number>(busy)) === 0 && k > 3) break; }
  await frames(30);
  await page.eval(`(() => { let q = []; let v = performance.now(); performance.now = () => v; window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
    window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; return 1; })()`);
  for (let i = 0; i < FPS * 3; i++) await page.eval(`window.__step(${dt})`);
  const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
  const rows: unknown[] = [];
  let n = 0;
  const shot = async (label: string) => {
    await page.eval(`window.__step(${dt})`);
    rows.push({ n, label, ...(await page.eval<object>(`(() => { const W = __game.world, S = __game.session, r = (v) => Math.round(v * 100) / 100, c = W.cameras.main; const px = (x, y) => [Math.round((x - c.worldView.x) * c.zoom / c.width * 1920), Math.round((y - c.worldView.y) * c.zoom / c.height * 1080)];
      return { race: S.state.player.race, sheet: W.player.texture.key, cell: W.player.frame.name, feet: px(W.player.x, W.player.y), flame: !!(W.torchFlame && W.torchFlame.visible), lit: S.state.player.torchLit ?? null,
        air: W.stones ? W.stones.inAir().map((t) => ({ at: px(t.x, t.y), turn: r(t.turn), ground: px(t.x, t.ground)[1], share: r(t.share) })) : [], lying: (S.state.player.torches ?? []).map((t) => ({ at: t.at, px: px((t.at[0] + 0.5) * 16, (t.at[1] + 0.5) * 16), left: t.until - S.tick })),
        burning: W.lyingTorches ? W.lyingTorches.poolLights().length : 0, tick: S.tick, minute: Math.round(__painted.minuteNow()), band: [...document.querySelectorAll('.toast')].map((e) => e.innerText) }; })()`)) });
    const shotOf = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
    writeFileSync(join(out, 'frames', `${String(n++).padStart(5, '0')}.jpg`), Buffer.from(shotOf.data, 'base64'));
  };
  const hold = async (label: string, secs: number) => { for (let i = 0; i < Math.round(FPS * secs); i++) await shot(label); };
  const last = () => rows[rows.length - 1] as { feet: number[]; flame: boolean; air: { at: number[] }[]; lying: { px: number[] }[]; burning: number; band: string[] };
  // the film begins at the throw's first picture (the look, 24.12): the held torch is a view of another size until its own pictures are drawn
  await shot('the torch burns in the hand');
  if (!last().flame) throw new Error('no flame in the hand: ' + JSON.stringify(last()));
  await page.eval(`(void __game.world.throwPress(), 1)`);
  for (let i = 0; i < Math.round((FPS * held) / 1000); i++) await page.eval(`window.__step(${dt})`);
  rmSync(join(out, 'frames'), { recursive: true, force: true });
  mkdirSync(join(out, 'frames'), { recursive: true });
  rows.length = 0;
  n = 0;
  await page.eval(`(void __game.world.throwRelease(), 1)`);
  // to the picture in which nothing is in the hand or in the air any more and the torch lies
  let flew = false;
  for (let i = 0; i < FPS * 6; i++) { await shot('the throw'); if (last().air.length > 0) flew = true; else if (flew) break; }
  if (!flew || last().lying.length !== 1) throw new Error('the torch did not fly or does not lie: ' + JSON.stringify(last()));
  await hold('it burns where it fell', 9.5);
  const end = last();
  const seen = [end.feet, end.lying[0]!.px];
  if (seen.some(([x, y]) => x! < 100 || x! > 1820 || y! < 60 || y! > 1020)) throw new Error('the thrower or the torch is outside the frame: ' + JSON.stringify(seen));
  writeFileSync(join(out, 'take.json'), JSON.stringify({ fps: FPS, renderer: rend, held, frames: n, rows }));
  writeFileSync(join(out, 'meta.json'), JSON.stringify({ body: 'none', fixed_subjects: [{ name: 'the thrower', x: end.feet[0], y: end.feet[1] }, { name: 'the lying torch', x: end.lying[0]!.px[0], y: end.lying[0]!.px[1] }], elev_deg: (Math.asin(SQUASH) * 180) / Math.PI, art_px_scale: 1, compare: 'today: no torch item and no throw of one; the held torch is a dev view only', view: VIEW === 'left' ? 'side' : VIEW }, null, 1));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(out, 'frames', '%05d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14', join(out, 'clip.mp4')]);
  // the pictures stay behind only when the encode is whole: thousands of them do not come back from a rented machine in time
  const got = Number(execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', join(out, 'clip.mp4')], { encoding: 'utf8' }).trim().replace(/,$/, ''));
  if (got === n) rmSync(join(out, 'frames'), { recursive: true, force: true });
  else console.error(`the clip holds ${got} of ${n} pictures: frames/ is kept`);
  // the gate on the clip just written, beside it; its verdict never changes the film's own code
  const gate = spawnSync('pnpm', ['-s', 'clip:gate', join(out, 'clip.mp4'), '--meta', join(out, 'meta.json')], { encoding: 'utf8', timeout: 900_000 });
  writeFileSync(join(out, 'gate.log'), `${gate.stdout ?? ''}${gate.stderr ?? ''}\nexit ${gate.status}\n`);
  console.log('done', n, 'frames', 'errors', JSON.stringify(page.errors.slice(0, 5)));
} finally { await browser.close(); server.close(); }
