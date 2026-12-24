// Two takes of one felling, the branch's build and develop's, the same steps on a clock stepped by hand (a trial rig for #2013, never merged):
//   E2E_GPU=1 tsx tools/axe-noise-film.mts <the branch's build> <develop's build> <out folder>          REHEARSE=1: no film, the check of the animals alone ('-' for develop's build: the branch alone)
//
// The place: the oak core/oak-trees#1 (19,15). She stands still for a few seconds with the axe, sneaks to the oak (walking, the sparrow is lost), stands there a moment, and fells it in one go. The film
// begins as she stands by the oak and ends 5 s after the trunk is down.
// THE CHECK, before the first blow: a deer, a hare, a sparrow and a crow within earshot of the oak (6 tiles, 8 for the deer and the hare) and calm, all four. On develop a head that is up raises the
// next one and none comes down, so by the old way in (from 17,4 at 10:00) all of them were up before the first blow. The tries below were found with both kernels alone, over 399 ways in: from the
// north-east, after 4 s of standing still, all four stay calm for at least 5.4 s in both, also when she walks a tenth faster or slower. Develop is looked at first, without pictures; the first try that holds in both is filmed
// in both, the same place, way and hour. When none holds on develop the branch is filmed at its own first try, and develop at the same one as it is, into develop-as-it-is/, with the count.
// Each film reads the check once more on its own frame before the first blow (exit 1 when it does not hold there). One browser at a time.
//
// <out>/{branch,develop}/clip.mp4 (1920 x 1080, 60 a second), stills/, take.json (a row a frame: the four animals' tile, state and drawn verb), meta.json for clip:gate;
// <out>/develop-left-branch-right.mp4: the middle 960 px of both, one to one; <out>/check.json: what every try held.
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { Browser, sleep, type Page } from '../game/e2e/cdp';
import { moveExpression } from '../game/e2e/teleport';
import { SQUASH } from '../game/src/ring';
import { boxRoute } from '../game/src/walking';

const [branchDist, developDist, outArg] = process.argv.slice(2);
if (!branchDist || !developDist || !outArg) throw new Error("usage: tsx tools/axe-noise-film.mts <the branch's build> <develop's build> <out folder>");
const OUT = resolve(outArg);
const REHEARSE = process.env.REHEARSE === '1';
const OAK = 'core/oak-trees#1';
const OAK_AT = [19, 15] as const;
const KINDS = ['roe', 'hare', 'sparrow', 'crow'] as const;
/** A try: where she starts and by which tiles she sneaks to the last of them, beside the oak; the seconds she first stands still; the minute of the first morning; the seconds she stands by the oak before the first swing. */
type Plan = { start: [number, number]; way: [number, number][]; still: number; minute: number; wait: number };
const SOUTH: [number, number][] = [[19, 16]];
const TRIES: Plan[] = [
  { start: [24, 12], way: SOUTH, still: 4, minute: 600, wait: 1 }, { start: [24, 13], way: SOUTH, still: 3.5, minute: 600, wait: 1 }, { start: [24, 11], way: SOUTH, still: 4, minute: 600, wait: 1 },
  { start: [24, 12], way: SOUTH, still: 5, minute: 580, wait: 1 }, { start: [24, 13], way: SOUTH, still: 5, minute: 700, wait: 1 }, { start: [24, 13], way: SOUTH, still: 3, minute: 580, wait: 1 },
  { start: [17, 4], way: [[17, 8], [17, 12], [18, 12], [18, 14], [19, 14]], still: 3, minute: 600, wait: 2 },
];
const standOf = (p: Plan): [number, number] => p.way.at(-1)!;
const wayName = (p: Plan): string => `${p.start.join(',')} to ${standOf(p).join(',')}`;
/** as many tries that hold on develop are enough to go to the branch with */
const ENOUGH = 3;
const FPS = 60;
const DT = 1000 / FPS;
const AFTER_S = 5;

type Leg = { x: number; y: number; dir: [number, number] };
type Beast = { spot: number; kind: string; at: [number, number]; state: string };
type Try = { build: string; way: string; still: number; minute: number; wait: number; tick: number; stands: [number, number]; calm: Beast[]; near: Beast[]; held: string[]; steps: number };

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.woff2': 'font/woff2' };
const serve = async (dist: string) => {
  if (!existsSync(join(dist, 'index.html'))) throw new Error(`no index.html in ${dist}`);
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/')).replace(/^(\.\.[/\\])+/, '');
    let file = join(dist, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!file.startsWith(dist) || !existsSync(file)) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', () => ok()));
  return { server, url: `http://127.0.0.1:${(server.address() as { port: number }).port}/` };
};

/** In the page: the legs of the way walked with the arrow keys, and what a frame holds. The keys are pressed and let go between two steps, so a take repeats to the frame. */
const IN_PAGE = `window.__film = (() => {
  const g = window.__game, KEYS = { '0,1': ['ArrowDown'], '0,-1': ['ArrowUp'], '1,0': ['ArrowRight'], '-1,0': ['ArrowLeft'], '1,1': ['ArrowRight', 'ArrowDown'], '1,-1': ['ArrowRight', 'ArrowUp'], '-1,1': ['ArrowLeft', 'ArrowDown'], '-1,-1': ['ArrowLeft', 'ArrowUp'] };
  let legs = [], i = 0, down = [];
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  const hold = (codes) => { for (const c of down) if (!codes.includes(c)) key('keyup', c); for (const c of codes) if (!down.includes(c)) key('keydown', c); down = codes; };
  const kinds = g.bundle.map.creatures.spots;
  const beast = (a) => ({ spot: a.spot, kind: a.kind.replace('core/', ''), at: [a.c.at[0], a.c.at[1]], state: a.c.state });
  return {
    go(way) { legs = way; i = 0; },
    let() { hold([]); },
    /** Steers for one frame. True once the last leg is walked. */
    steer() {
      const b = g.world.body;
      while (i < legs.length) {
        const l = legs[i], [dx, dy] = l.dir;
        if (((l.x - b.x) * dx + (l.y - b.y) * dy) / (dx && dy ? 2 : 1) > 2.5) { hold(KEYS[dx + ',' + dy]); return false; }
        i++;
      }
      hold([]);
      return true;
    },
    /** The animals in earshot of the oak's blows (6 tiles, and 2 more for a deer or a hare). */
    near() {
      return g.world.wild.state.animals.filter((a) => a.stepped && !a.c.under).map(beast).filter((a) => { const r = a.kind === 'roe' || a.kind === 'hare' ? 8 : 6; return (a.at[0] - ${OAK_AT[0]}) ** 2 + (a.at[1] - ${OAK_AT[1]}) ** 2 <= r * r; });
    },
    row(spots) {
      const w = g.world, s = g.session, d = w.wild.drawn;
      return { tick: s.tick, her: [Math.round(w.body.x), Math.round(w.body.y)], hits: w.auto ? w.auto.unit + ':' + w.auto.hits : null, working: w.working, blocking: g.ui.blocking,
        beasts: w.wild.state.animals.filter((a) => spots.includes(a.spot)).map((a) => { const p = d.get(a.spot); return { ...beast(a), under: !!a.c.under, verb: p && p.verb, dir: p && p.dir, x: p && Math.round(p.spr.x * 4), y: p && Math.round(p.spr.y * 4), seen: !!(p && p.spr.visible) }; }) };
    },
  };
})(); 1`;

interface Stage { page: Page; name: string; legs: Map<string, Leg[]>; renderer: string; close: () => Promise<void> }

/** A build opened, a woken human with an axe, the page's boxes shut, the drawing settled and the clock in this file's hands. */
async function open(dist: string, name: string): Promise<Stage> {
  const { server, url } = await serve(resolve(dist));
  const browser = await Browser.launch();
  const close = async () => { await browser.close(); server.close(); };
  try {
    const page = await browser.newPage({ width: 1920, height: 1080, mobile: false, scale: 1 });
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { let s = 123456789; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })()` });
    await page.goto(`${url}?debug&seed=7&frame=off&painted=valley-v1&base=1&hold=cloud&sky=clear&cloud=0`);
    await page.waitFor(`!!document.querySelector('.title-screen button') || !!window.__fail`, 'the title screen', 60_000);
    await page.tap('.title-screen button', 'New game');
    await page.waitFor(`!!document.querySelector('.card.race')`, 'the race cards', 20_000);
    await page.eval(`(document.querySelector('.card.race[data-race="core/human"]').click(), 1)`);
    await sleep(500);
    await page.tap('.title-screen button', 'Wake up');
    await page.waitFor(`!!window.__game?.session && !!window.__painted`, 'the session and the painted mount', 60_000);
    for (let k = 0; k < 40; k++) {
      const up = await page.eval<number>(`(() => { const o = document.querySelector('.dialog-options button'); if (o) { o.click(); return 1; } const d = document.querySelector('.dialog, .story-box'); if (d) { d.click(); return 1; } return 0; })()`);
      if (up === 0) break;
      await sleep(350);
    }
    await page.waitFor('(() => { const P = window.__painted; return P.sprites.length > 0 && P.sprites.length === P.scene.objects.length && !!P.shine; })()', 'the pieces and the shine', 300_000, false);
    await sleep(3000);
    const renderer = await page.eval<string>(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'n/a'; })()`);
    if (!REHEARSE && /swiftshader|llvmpipe|software/i.test(renderer)) throw new Error('software renderer: ' + renderer);
    const frames = async (n: number) => { const f0 = await page.eval<number>(`__game.world.game.loop.frame`); for (let i = 0; i < 600; i++) { await sleep(100); if ((await page.eval<number>(`__game.world.game.loop.frame`)) - f0 >= n) break; } };
    // every place she stands or starts from once, so the ground round it is drawn; one beside another is drawn with it
    await page.eval(`(__game.session.state.player.bag['core/axe'] = 1, __painted.setMinuteFirstDay(${TRIES[0]!.minute}), 1)`);
    const places = [...new Map(TRIES.flatMap((t) => [standOf(t), t.start]).map((at) => [at.join(','), at])).values()].filter((at, i, all) => !all.slice(0, i).some((o) => Math.hypot(o[0] - at[0], o[1] - at[1]) < 2.5));
    for (const [x, y] of places) {
      await page.eval(moveExpression(x, y, 'down'));
      let clear = 0;
      for (let i = 0; i < 60 && clear < 3; i++) {
        await sleep(300);
        if (await page.eval<boolean>(`__game.world.canControl(__game.session)`)) clear++;
        else { clear = 0; await page.press('Enter'); }
      }
      if (clear < 3) throw new Error(`${name}: she is held at ${x},${y}: ${await page.eval<string>(`JSON.stringify([...document.querySelectorAll('.dialog, .layer')].map((e) => e.className + ' ' + e.innerText.slice(0, 120)))`)}`);
      const busy = `(() => { const P = __painted; return P.alphaQueue.length + P.shadeQueue.length + P.laterQ.length + P.bandJobs.size + [P.alphaJob, P.standingJob, P.standingStale, P.windJob, P.coverJob, P.fogNoiseJob, P.grassArriving?.()].filter(Boolean).length; })()`;
      for (let k = 0; k < 60; k++) { await frames(10); if ((await page.eval<number>(busy)) === 0 && k > 3) break; }
      await frames(30);
    }
    // the way over the ground's own round feet and shut tiles, by the game's route, a leg after the other
    const ground = await page.eval<{ discs: { x: number; y: number; r: number }[]; open: Record<string, boolean> }>(`(() => { const w = __game.world, s = __game.session, open = {};
      for (let y = 2; y <= 19; y++) for (let x = 13; x <= 29; x++) open[x + ',' + y] = !!w.canWalk(s, x, y);
      return { open, discs: (w.kitFeet(s, __game.painted && __game.painted.trunkDiscs) || []).map((q) => ({ x: q.x, y: q.y, r: q.r })) }; })()`);
    const legs = new Map<string, Leg[]>();
    for (const plan of TRIES) {
      if (legs.has(wayName(plan))) continue;
      const found: Leg[] = [];
      let from: [number, number] = [(plan.start[0] + 0.5) * 64, (plan.start[1] + 0.5) * 64];
      let whole = true;
      for (const to of plan.way) {
        const mid = [(to[0] + 0.5) * 64, (to[1] + 0.5) * 64];
        const part = boxRoute(from, { tile: to }, (x, y) => ground.open[`${x},${y}`] ?? false, ground.discs.filter((q) => Math.hypot(q.x - mid[0]!, q.y - mid[1]!) < 700), 4);
        if (!part) { whole = false; break; }
        for (const l of part) found.push({ x: l.x, y: l.y, dir: [l.dir[0], l.dir[1]] });
        if (part.length) from = [part.at(-1)!.x, part.at(-1)!.y];
      }
      // a way that does not go through takes its tries out, not the run
      if (!whole) { console.log(name, 'NO WAY', wayName(plan)); continue; }
      legs.set(wayName(plan), found);
      console.log(name, 'way', wayName(plan), ':', found.map((l) => `${l.dir.join(',')} to ${(l.x / 64).toFixed(1)},${(l.y / 64).toFixed(1)}`).join(' | '));
    }
    if (!legs.size) throw new Error(`${name}: no way to the oak at all`);
    await page.eval(`(() => { const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; return 1; })()`);
    await page.eval(IN_PAGE);
    await page.eval(`(() => { let q = []; let v = performance.now(); performance.now = () => v; window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
      window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; return 1; })()`);
    for (let i = 0; i < FPS; i++) await page.eval(`window.__step(${DT})`);
    return { page, name, legs, renderer, close };
  } catch (e) { await close(); throw e; }
}

const clock = (minute: number): string => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

/** Everything up to the first swing: the start, the standing still, the sneak, the wait by the oak. Then what the animals in earshot do. */
async function approach(st: Stage, plan: Plan, wait = plan.wait): Promise<Try> {
  const { page } = st;
  const { start, minute } = plan;
  const stand = standOf(plan);
  await page.eval(`(__film.let(), __game.world.dropWork(), __game.controls.setSneak(false), 1)`);
  await page.eval(`(__painted.setMinuteFirstDay(${minute}), 1)`);
  await page.eval(moveExpression(start[0], start[1], 'down'));   // binds the session again: the animals begin at their places
  const step = () => page.eval(`window.__step(${DT})`);
  for (let i = 0; i < Math.round(FPS * plan.still); i++) await step();
  await page.eval(`(__game.controls.setSneak(true), __film.go(${JSON.stringify(st.legs.get(wayName(plan)))}), 1)`);
  let steps = 0;
  for (; ; steps++) {
    // one that does not get there is a try that fails, not the end of the run
    if (steps > FPS * 30) { console.log(st.name, 'STUCK on the way', wayName(plan), await page.eval<string>(`JSON.stringify([__game.world.body.x / 64, __game.world.body.y / 64, __game.session.pos, __game.ui.blocking])`)); break; }
    if (await page.eval<boolean>(`(() => { const done = __film.steer(); window.__step(${DT}); return done; })()`)) break;
  }
  await page.eval(`(__game.controls.setSneak(false), 1)`);
  for (let i = 0; i < Math.round(FPS * wait); i++) await step();
  const { near, tick, stands } = await page.eval<{ near: Beast[]; tick: number; stands: [number, number] }>(`({ near: __film.near(), tick: __game.session.tick, stands: [...__game.session.pos] })`);
  const calm = near.filter((a) => !['ALERT', 'FLEE', 'SLEEP'].includes(a.state));
  const held = KINDS.filter((k) => calm.some((a) => a.kind === k));
  const t: Try = { build: st.name, way: wayName(plan), still: plan.still, minute, wait, tick, stands, calm, near, held: stands[0] === stand[0] && stands[1] === stand[1] ? held : [], steps };
  console.log('CHECK', st.name, `${clock(minute)} from ${start.join(',')} after ${plan.still} s still, stands ${wait} s at ${stands.join(',')}, sneaked ${(steps / FPS).toFixed(1)} s:`, near.map((a) => `${a.kind}#${a.spot} ${a.at.join(',')} ${a.state}`).join(' ; '), t.held.length === 4 ? 'HOLDS' : `lacks ${KINDS.filter((k) => !held.includes(k)).join(', ')}`);
  return t;
}

/** The film, from the wait by the oak to 5 s after the fall. The first of it is stepped again from the start, so both builds are filmed over the very same steps. */
async function take(st: Stage, plan: Plan, t: Try, asItIs: boolean): Promise<void> {
  const { page } = st;
  const out = join(OUT, st.name);
  mkdirSync(join(out, 'frames'), { recursive: true });
  mkdirSync(join(out, 'stills'), { recursive: true });
  const again = await approach(st, plan, 0);
  const spots = (asItIs ? t.near : t.calm).map((a) => a.spot);
  const rows: Record<string, unknown>[] = [];
  const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
  let n = 0;
  const shot = async (label: string) => {
    await page.eval(`window.__step(${DT})`);
    rows.push({ n, label, ...(await page.eval<object>(`__film.row(${JSON.stringify(spots)})`)) });
    const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
    writeFileSync(join(out, 'frames', `${String(n++).padStart(5, '0')}.jpg`), Buffer.from(r.data, 'base64'));
  };
  for (let i = 0; i < Math.round(FPS * t.wait); i++) await shot('she stands by the oak');
  await page.eval(`(void __game.world.startWork('${OAK}'), 1)`);
  let down = -1;
  for (let i = 0; i < FPS * 16; i++) {
    await shot('the axe');
    const s = await page.eval<{ working: boolean; out: boolean }>(`(() => { const n = __game.session.state.nodes['${OAK}']; return { working: __game.world.working, out: (n?.taken ?? 0) === 0 && (n?.readyAt ?? 0) > __game.session.tick }; })()`);
    if (!s.working && s.out) { down = n; break; }
    if (i > 30 && !s.working) throw new Error(`${st.name}: the work stopped: ${await page.eval<string>(`JSON.stringify([__game.session.pos, __game.ui.blocking, [...document.querySelectorAll('.toast, .dialog, .layer')].map((e) => e.innerText.slice(0, 120))])`)}`);
  }
  if (down < 0) throw new Error(`${st.name}: the oak still stands`);
  for (let i = 0; i < Math.round(FPS * (AFTER_S + 0.6)); i++) await shot('the fall and after');   // the trunk lands about half a second after it starts to go
  const first = rows.findIndex((r) => typeof r.hits === 'string' && !(r.hits as string).endsWith(':0'));
  const at = (f: number) => Math.max(0, Math.min(n - 1, Math.round(f)));
  const before = ((rows[Math.max(0, first - 1)]?.beasts ?? []) as Beast[]).filter((b) => !['ALERT', 'FLEE', 'SLEEP'].includes(b.state)).map((b) => b.kind);
  if (KINDS.every((k) => before.includes(k))) console.log('CHECK IN THE FILM', st.name, 'HOLDS: the frame before the first blow has all four calm');
  else if (asItIs) console.log('IN THE FILM', st.name, 'calm on the frame before the first blow:', before.join(', ') || 'none', '(filmed as it is)');
  else { console.error('CHECK IN THE FILM', st.name, 'FAILED: calm on the frame before the first blow:', before.join(', ') || 'none'); process.exitCode = 1; }
  const stills: Record<string, number> = { '01-before-the-first-blow': at(first - 1), '02-blow-plus-0.5s': at(first + 30), '03-blow-plus-1.0s': at(first + 60), '04-blow-plus-2.0s': at(first + 120), '05-blow-plus-4.5s': at(first + 270), '06-the-trunk-goes': at(down), '07-goes-plus-0.6s': at(down + 36), '08-goes-plus-1.0s': at(down + 60), '09-goes-plus-1.4s': at(down + 84), '10-goes-plus-1.8s': at(down + 108), '11-goes-plus-2.5s': at(down + 150), '12-goes-plus-4.0s': at(down + 240) };
  for (const [k, f] of Object.entries(stills)) writeFileSync(join(out, 'stills', `${k}.jpg`), execFileSync('cat', [join(out, 'frames', `${String(f).padStart(5, '0')}.jpg`)], { maxBuffer: 1 << 26 }));
  const feet = await page.eval<number[]>(`(() => { const w = __game.world, c = w.cameras.main, m = w.nodes.get('${OAK}'); return [(m.x - c.worldView.x) * c.zoom / c.width * 1920, (m.y - c.worldView.y) * c.zoom / c.height * 1080].map(Math.round); })()`);
  writeFileSync(join(out, 'take.json'), JSON.stringify({ build: st.name, fps: FPS, renderer: st.renderer, minute: t.minute, wait: t.wait, check: t, stands: again.stands, oak: OAK, frames: n, first_blow_frame: first, trunk_goes_frame: down, stills, rows }));
  writeFileSync(join(out, 'meta.json'), JSON.stringify({ body: 'none', fixed_subjects: [{ name: 'the oak', x: feet[0], y: feet[1] }], elev_deg: (Math.asin(SQUASH) * 180) / Math.PI, art_px_scale: 1, compare: "develop's build, the same felling at the same minute" }, null, 1));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(out, 'frames', '%05d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14', '-movflags', '+faststart', join(out, 'clip.mp4')]);
  const got = Number(execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', join(out, 'clip.mp4')], { encoding: 'utf8' }).trim().replace(/,$/, ''));
  if (got === n) rmSync(join(out, 'frames'), { recursive: true, force: true });
  else console.error(`${st.name}: the clip holds ${got} of ${n} pictures: frames/ is kept`);
  console.log('TAKE', st.name, n, 'frames, first blow at', first, ', the trunk goes at', down, ', page errors', JSON.stringify(page.errors.slice(0, 5)));
}

mkdirSync(OUT, { recursive: true });
const tries: Try[] = [];
const save = () => writeFileSync(join(OUT, 'check.json'), JSON.stringify(tries, null, 1));
/** One build, one browser at a time. 'look': which tries hold, no film. 'film': the first that holds, filmed. 'as it is': the one try given, filmed whether it holds or not. */
async function film(dist: string, name: string, order: Plan[], how: 'look' | 'film' | 'as it is'): Promise<Plan[]> {
  const st = await open(dist, name);
  const good: Plan[] = [];
  try {
    for (const plan of order.filter((p) => st.legs.has(wayName(p)))) {
      const t = await approach(st, plan);
      tries.push(t); save();
      if (t.held.length < KINDS.length && how !== 'as it is') continue;
      good.push(plan);
      if (t.held.length === KINDS.length) console.log('THE CHECK HOLDS', name, `${clock(plan.minute)}, ${wayName(plan)}, ${plan.wait} s by the oak`);
      if (how === 'look' && good.length < ENOUGH) continue;
      if (how !== 'look' && !REHEARSE) await take(st, plan, t, how === 'as it is');
      break;
    }
    return good;
  } finally { await st.close(); }
}
const pair = (left: string) => { if (!REHEARSE) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(OUT, left, 'clip.mp4'), '-i', join(OUT, 'branch', 'clip.mp4'), '-filter_complex', '[0:v]crop=960:1080:480:0[a];[1:v]crop=960:1080:480:0[b];[a][b]hstack=shortest=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14', '-movflags', '+faststart', join(OUT, `${left}-left-branch-right.mp4`)]); };
const NONE = 'in no try are a deer, a hare, a sparrow and a crow calm in earshot: it was not filmed';
try {
  if (developDist === '-') {
    if (!(await film(branchDist, 'branch', TRIES, 'film')).length) throw new Error(`THE CHECK FAILED in branch: ${NONE}`);
  } else {
    // develop first: it is the harder one. The same place, way and hour in both, or it is no pair
    const calm = await film(developDist, 'develop', TRIES, 'look');
    const looked = tries.length;
    const [both] = calm.length ? await film(branchDist, 'branch', calm, 'film') : [];
    if (both) {
      if (!(await film(developDist, 'develop', [both], 'film')).length) throw new Error(`THE CHECK FAILED in develop at the try that held there before: ${NONE}`);
      pair('develop');
    } else {
      console.log(`NOT CALM ON DEVELOP: of ${looked} tries ${calm.length} held there and none in both; develop is filmed as it is`);
      const [own] = await film(branchDist, 'branch', TRIES, 'film');
      if (!own) throw new Error(`THE CHECK FAILED in branch: ${NONE}`);
      await film(developDist, 'develop-as-it-is', [own], 'as it is');
      pair('develop-as-it-is');
    }
  }
  console.log(process.exitCode ? 'FILM-DONE, WITH A CHECK THAT FAILED (above)' : 'FILM-DONE');
} catch (e) { console.error('FAILED', String(e)); process.exitCode = 1; } finally { save(); }
process.exit(process.exitCode ?? 0);
