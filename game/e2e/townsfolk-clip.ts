// The townsfolk clip (public #1523, step 1): Maru (the elder; Pell, the trader, stands inside his shop and is not recorded) in the town on their own sheets, recorded in one go on a stepped frame clock (the
// clip is the same on a loaded laptop). One browser, one take, 1920 x 1080 at the game's zoom, the approved light (noon, clear).
//
//   DIST=<a game build with painted/valley-v1> OUT=<dir> [FPS=30] [MINUTE=780] E2E_GPU=1 tsx game/e2e/townsfolk-clip.ts
//
// The take, per person (elder, then trader): 1. the player far off (8 tiles): the person idles on their sheet; 2. the player stands 3 tiles west, then east, then north of them
// (each held 2.5 s): the turn to the player on that side; 3. spoken to: the player's word is given to the scene the way the "Talk" action gives it (`spokenAt`), and the person's action plays
// once from the front (6 s kept); 4. the player walks off to 8 tiles and the person looks on until 5.5 tiles, then returns to the front. Writes OUT/frames/NNNNN.jpg (gone once the clip holds them all; KEEP_FRAMES=1 leaves them), OUT/clip.mp4 (ffmpeg),
// OUT/take.json (a row a frame: the time, each person's sheet, frame, view, flip, the player's distance) and OUT/meta.json, the render meta `pnpm clip:gate OUT/clip.mp4 --meta OUT/meta.json` reads.
// Needs: the browser slot (one browser at a time, E2E_GPU=1), ffmpeg. Closes its own browser, by the pid it started (OUT/pid).
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { Browser, sleep } from './cdp';
import { SQUASH } from '../src/ring';
import { moveExpression } from './teleport';
import { filmOf } from '../../tools/src/film-pictures';

const env = process.env;
const dist = env.DIST!;
const out = env.OUT!;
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

/** the page the take is recorded on, written into the meta: the see-through as a player has it (clip:gate, `player-defaults`) */
const PAGE_QUERY = '?debug&seed=7&frame=off&painted=valley-v1&base=1&seethrough=1&noblades&hold=clock,wind,water,fog,grass,covers,cloud,grade&sky=clear&cloud=0';

const FPS = Number(env.FPS ?? 30);
const dt = 1000 / FPS;
/** [who, id of the npc in the map] */
const PEOPLE_ALL = [['Maru', 'core/elder'], ['Pell', 'core/trader']] as const;
let PEOPLE: (readonly [string, string])[];

try {
  const page = await browser.newPage({ width: 1920, height: 1080, mobile: false, scale: 1 });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { let s = 123456789; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })()` });
  await page.goto(`${url}${PAGE_QUERY}`);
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
  await page.eval(`(() => { const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; return true; })()`);
  await page.waitFor('(() => { const P = window.__painted; return P.sprites.length > 0 && P.sprites.length === P.scene.objects.length && !!P.shine && !(P.shine.waiting > 0); })()', 'the pieces and the shine', 300_000, false);
  await sleep(4000);
  const rend = await page.eval<string>(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'n/a'; })()`);
  if (/swiftshader|llvmpipe|software/i.test(String(rend))) throw new Error('software renderer: ' + rend);
  const frames = async (n: number) => { const f0 = await page.eval<number>(`__game.world.game.loop.frame`); for (let i = 0; i < 400; i++) { await sleep(100); if ((await page.eval<number>(`__game.world.game.loop.frame`)) - f0 >= n) break; } };
  await page.eval(`(() => { const P = __painted; P.setMinuteFirstDay(${Number(env.MINUTE ?? 780)}); P.seekLook(0); return 1; })()`);
  // the two people stand on their tiles: read them from the scene (tile = world px over T = 16)
  const stands = await page.eval<Record<string, [number, number]>>(`(() => { const w = __game.world, o = {}; for (const a of w.alive) o[a.mind.id] = [Math.floor(a.x / 16), Math.floor((a.y - 8) / 16)]; return o; })()`);
  // a keeper with a shop to walk into stands inside it and is not an alive person of the scene (world.ts buildNpcs): say so, record who stands
  for (const [who, id] of PEOPLE_ALL) if (!stands[id]) console.log(`NOT STANDING: ${who} (${id}) is not an alive person of this scene`);
  PEOPLE = PEOPLE_ALL.filter(([, id]) => stands[id]);
  if (PEOPLE.length === 0) throw new Error(`nobody stands: ${JSON.stringify(stands)}`);
  // the camera is held on the person, not the player: the view is 10 tiles wide at the game's zoom, so a player 7 tiles off would leave the frame
  // and a camera that follows her would put him out of it. He stays at one fixed point (the gate's fixed_subjects); she walks in from the side.
  let lockId = '';
  const lock = `(() => { const w = __game.world, c = w.cameras.main, a = w.alive.find((q) => q.mind.id === '${'$'}{LOCKID}'); if (!a) return 0; c.stopFollow(); c.centerOn(a.x, a.y - 8); return 1; })()`;
  const aim = async () => { await page.eval(lock.replace('${LOCKID}', lockId)); };
  const place = async (tx: number, ty: number) => { await page.eval(moveExpression(tx, ty)); await aim(); };
  lockId = PEOPLE[0]![1];
  await place(stands[PEOPLE[0]![1]]![0] + 8, stands[PEOPLE[0]![1]]![1] + 8);
  const busy = `(() => { const P = __painted; return P.alphaQueue.length + P.shadeQueue.length + P.laterQ.length + P.bandJobs.size + [P.alphaJob, P.standingJob, P.standingStale, P.windJob, P.coverJob].filter(Boolean).length; })()`;
  for (let k = 0; k < 40; k++) { await frames(10); const b = await page.eval<number>(busy); if (b === 0 && k > 3) break; }
  await frames(30);
  // from here the frame clock is ours: rAF callbacks queue and run once per step, with a virtual time that grows by exactly dt
  await page.eval(`(() => { let q = []; let v = performance.now(); window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
    window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; return 1; })()`);
  for (let i = 0; i < FPS * 3; i++) await page.eval(`window.__step(${dt})`);

  const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
  const rows: unknown[] = [];
  /** Maru's feet point in clip pixels (1920 x 1080), read from the camera by the frame check: the gate's fixed_subjects */
  let feet: number[] = [];
  let n = 0;
  const state = `(() => { const w = __game.world, p = w.player, o = {}; for (const a of w.alive) o[a.mind.id] = { move: a.mind.move, view: a.mind.view, flip: a.mind.flip, frame: a.mind.frame, tiles: Math.hypot((p.x - a.x) / 16, (p.y - (a.y - 8)) / 16) }; return { clock: w.clockMs, o }; })()`;
  /** Hold for `secs` seconds of game time, one screenshot a step. */
  const hold = async (label: string, secs: number) => {
    for (let i = 0; i < Math.round(FPS * secs); i++) {
      await aim(); await page.eval(`window.__step(${dt})`);
      if (i % 15 === 0) { const f = await page.eval<number[]>(`(() => { const w = __game.world, c = w.cameras.main, a = w.alive.find((q) => q.mind.id === '${PEOPLE[0]![1]}'); return [(a.x - c.worldView.x) * c.zoom / c.width, (a.y - c.worldView.y) * c.zoom / c.height]; })()`); feet = [Math.round(f[0]! * 1920), Math.round(f[1]! * 1080)]; if (!(f[0]! > 0.2 && f[0]! < 0.8 && f[1]! > 0.2 && f[1]! < 0.8)) throw new Error(`${label}: the person is outside the middle 60% of the frame (${f.map((v) => v.toFixed(2)).join(', ')}): the camera is not on them; view ${JSON.stringify(await page.eval(`(() => { const w = __game.world, c = w.cameras.main, p = w.player; return { view: [c.worldView.x, c.worldView.y, c.worldView.width, c.worldView.height], zoom: c.zoom, player: [p.x, p.y], pos: __game.session.pos }; })()`))}, stands ${JSON.stringify(stands)}`); }
      rows.push({ label, ...(await page.eval<object>(state)) as object });
      const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
      writeFileSync(join(out, 'frames', `${String(n++).padStart(5, '0')}.jpg`), Buffer.from(r.data, 'base64'));
    }
  };
  const settle = async (secs: number) => { for (let i = 0; i < Math.round(FPS * secs); i++) { await aim(); await page.eval(`window.__step(${dt})`); } };

  for (const [who, id] of PEOPLE) {
    const [px, py] = stands[id]!;
    if (env.TAKE === 'turn') {
      // the stretch with the turn: far (idle), the player walks in from the west at 2.4 tiles a second, stops 2.5 tiles off, the person turns after TURN.delay and looks on, the player walks away
      let at = NaN; /* the saved place is whole tiles (canonical data): the figure glides between them at the game's own pace */
      const walk = async (from: number, to: number, label: string) => { const n = Math.round(Math.abs(to - from) / 0.08); for (let i = 1; i <= n; i++) { const t = Math.round(from + (to - from) * i / n); if (t !== at) { at = t; await place(px + t, py); } await hold(label, 1 / FPS); } };
      await place(px - 7, py); await settle(1); await hold(`${who}: the player far (7 tiles west), idle`, 1);
      await walk(-7, -3, `${who}: the player walks in`);
      await hold(`${who}: the player stands still 3 tiles west`, 3.5);
      await walk(-3, -7, `${who}: the player walks away`);
      await hold(`${who}: back to idle`, 2.5);
      break;
    }
    await place(px + 8, py + 8); await settle(1); await hold(`${who}: alone, idle (8 tiles)`, 4);
    for (const [side, dx, dy] of [['west', -3, 0], ['east', 3, 0], ['north', 0, -3]] as const) {
      await place(px + dx, py + dy); await hold(`${who}: the player ${side}, 3 tiles`, 2.5);
    }
    await place(px, py + 3); await hold(`${who}: the player south, 3 tiles`, 1.5);
    // a word, as the Talk action gives it to the scene
    await page.eval(`(() => { const w = __game.world; w.spokenAt.set(${JSON.stringify(id)}, w.clockMs); return 1; })()`);
    await hold(`${who}: spoken to, the action`, 6);
    for (const [d, label] of [[5, 'looks on at 5 tiles'], [8, 'back to idle at 8 tiles']] as const) { await place(px, py + d); await hold(`${who}: ${label}`, 2.5); }
  }
  writeFileSync(join(out, 'take.json'), JSON.stringify({ fps: FPS, dt, renderer: rend, stands, frames: n, rows }));
  // the render meta for clip:gate: no body walks in this take; the camera and the scale are the game's own numbers (ring.ts SQUASH, object-sizes.ts townPersonFactor), not typed
  writeFileSync(join(out, 'meta.json'), JSON.stringify({ body: 'none', sky: 'clear', query: PAGE_QUERY, fixed_subjects: PEOPLE.slice(0, 1).map(([who]) => ({ name: who.toLowerCase(), x: feet[0], y: feet[1] })), elev_deg: (Math.asin(SQUASH) * 180) / Math.PI, art_px_scale: 1 /* the kit's native sheets (KIT_ART_PX); a person's factor is a fit on top */, compare: 'today: the elder as a still with a breath and a blink', view: 'front' }, null, 1));
  const why = filmOf({ dir: join(out, 'frames'), fps: FPS, out: join(out, 'clip.mp4'), crf: 14, keep: env.KEEP_FRAMES === '1' });
  if (why !== undefined) console.log(`no film was put together (${why}); its pictures are kept`);
  console.log('done', n, 'frames', 'errors', JSON.stringify(page.errors.slice(0, 5)));
} finally { await browser.close(); server.close(); }
