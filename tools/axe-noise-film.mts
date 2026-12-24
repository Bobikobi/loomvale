// Two takes of one felling, the branch's build and develop's, the same steps on a clock stepped by hand (a trial rig for #2013, never merged):
//   E2E_GPU=1 tsx tools/axe-noise-film.mts <the branch's build> <develop's build> <out folder>          REHEARSE=1: no film, the check of the animals alone ('-' for develop's build: the branch alone)
//
// What went wrong before: the first two films (24.12) were true pairs in which no animal could be seen: three stood in the opening's mist, one behind the stone totem, and both birds came down outside the picture.
// So now: the mist is off (`hold=nomist`, a lever both builds have: the valley as it will stand when its quests end), and an animal counts only when it is SEEN: the frame is taken once with it and once without
// (its sprite at alpha 0, the clock not moved), and at least half of its own pixels must differ. That is read before the first blow, and every half second through the film.
// The places below were found with both kernels alone (no browser): she stands at the tree, and a calm deer or hare and a calm bird stand in the open in both builds; with the branch's kernel the bird comes down inside the picture.
//
// Develop is looked at first, without pictures; the branch is filmed at the tries that hold there, one after the other, until a film passes; then develop is filmed at the same tree, hour and wait. When none holds on
// develop, the branch is filmed at its own and develop at the same one as it is, into develop-as-it-is/, with the count. A film of the branch passes when a ground animal and a bird lift their heads in sight after the
// first blow, run or fly in sight after the fall, and the bird is seen standing again. A film that does not pass is kept in branch-try-N/ with its reasons. One browser at a time.
//
// <out>/{branch,develop}/clip.mp4 (1920 x 1080, 60 a second, 10.5 s or more), stills/, take.json (a row a frame: the animals' tile, state, drawn verb, place in the picture; `seen`: the share of its own pixels that shows), meta.json for clip:gate;
// <out>/develop-left-branch-right.mp4: 960 px of both round the animals, one to one; <out>/check.json: what every try held.
import { execFileSync } from 'node:child_process';
import { copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { PNG } from 'pngjs';
import { Browser, sleep, type Page } from '../game/e2e/cdp';
import { moveExpression } from '../game/e2e/teleport';
import { SQUASH } from '../game/src/ring';

const [branchDist, developDist, outArg] = process.argv.slice(2);
if (!branchDist || !developDist || !outArg) throw new Error("usage: tsx tools/axe-noise-film.mts <the branch's build> <develop's build> <out folder>");
const OUT = resolve(outArg);
const REHEARSE = process.env.REHEARSE === '1';
const GROUND = ['roe', 'hare'];
const BIRDS = ['sparrow', 'crow'];
/** A try: the tree, where she stands beside it, the minute of the first morning, and the seconds she has stood there when the axe first swings (the last `LEAD_S` of them are filmed). */
type Plan = { tree: string; at: [number, number]; stand: [number, number]; minute: number; wait: number };
const LEAD_S = 1;
const TRIES: Plan[] = [
  { tree: 'core/oak-trees#6', at: [27, 6], stand: [27, 7], minute: 720, wait: 2 }, { tree: 'core/oak-trees#6', at: [27, 6], stand: [28, 6], minute: 720, wait: 2 }, { tree: 'core/oak-trees#6', at: [27, 6], stand: [27, 7], minute: 660, wait: 2 },
  { tree: 'core/oak-trees#8', at: [29, 6], stand: [29, 5], minute: 700, wait: 2 }, { tree: 'core/oak-trees#8', at: [29, 6], stand: [28, 6], minute: 740, wait: 2 }, { tree: 'core/oak-trees#10', at: [29, 4], stand: [29, 5], minute: 680, wait: 2 },
];
/** The deer's own take, of the branch alone: the deer near a tree stand at the land's west edge, where the camera cannot bring the tree to the middle, so it is for the look of its head and its run and is no clip for the gate. */
const DEER: Plan[] = [{ tree: 'core/oak-trees#2', at: [3, 20], stand: [3, 21], minute: 700, wait: 4 }, { tree: 'core/oak-trees#2', at: [3, 20], stand: [3, 21], minute: 640, wait: 4 }, { tree: 'core/oak-trees#3', at: [1, 13], stand: [1, 12], minute: 700, wait: 2 }];
const placeName = (p: Plan): string => `${p.tree.replace('core/', '')} from ${p.stand.join(',')}`;
/** as many tries that hold on develop are enough to go to the branch with */
const ENOUGH = 3;
const FPS = 60;
const DT = 1000 / FPS;
/** at least this long after the trunk is down, and the film at least this long in all (the clip gate asks for 10 s) */
const AFTER_S = 5.6;
const LONG_S = 10.6;
/** An animal is seen when this share of its own pixels shows. */
const SEEN = 0.5;

type Beast = { spot: number; kind: string; at: [number, number]; state: string; verb?: string; seen?: number };
type Try = { build: string; place: string; minute: number; wait: number; tick: number; stands: [number, number]; calm: Beast[]; near: Beast[]; held: boolean };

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

/** In the page: what a frame holds, and an animal taken out of the picture for one look. */
const IN_PAGE = `window.__film = (() => {
  const g = window.__game;
  const beast = (a) => ({ spot: a.spot, kind: a.kind.replace('core/', ''), at: [a.c.at[0], a.c.at[1]], state: a.c.state });
  const box = (spr) => { const c = g.world.cameras.main, b = spr.getBounds(), z = c.zoom, x = (b.x - c.worldView.x) * z, y = (b.y - c.worldView.y) * z; return [x, y, b.width * z, b.height * z].map(Math.round); };
  // the opaque pixels of the drawn cell, on the screen
  const own = (spr) => { const f = spr.frame, cv = document.createElement('canvas'); cv.width = f.cutWidth; cv.height = f.cutHeight; const x = cv.getContext('2d');
    try { x.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight); } catch { return 0; }
    const d = x.getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 127) n++;
    const z = g.world.cameras.main.zoom; return Math.round(n * Math.abs(spr.scaleX * spr.scaleY) * z * z); };
  return {
    /** The animals in earshot of the tree's blows (6 tiles, and 2 more for a deer or a hare). */
    near(tx, ty) {
      return g.world.wild.state.animals.filter((a) => a.stepped && !a.c.under).map(beast).filter((a) => { const r = a.kind === 'roe' || a.kind === 'hare' ? 8 : 6; return (a.at[0] - tx) ** 2 + (a.at[1] - ty) ** 2 <= r * r; });
    },
    row(spots) {
      const w = g.world, s = g.session, d = w.wild.drawn;
      return { tick: s.tick, her: [Math.round(w.body.x), Math.round(w.body.y)], hits: w.auto ? w.auto.unit + ':' + w.auto.hits : null, working: w.working, blocking: g.ui.blocking,
        beasts: w.wild.state.animals.filter((a) => spots.includes(a.spot)).map((a) => { const p = d.get(a.spot); return { ...beast(a), under: !!a.c.under, verb: p && p.verb, dir: p && p.dir, drawn: !!(p && p.spr.visible), box: p && box(p.spr) }; }) };
    },
    hide(spots, off) { const d = g.world.wild.drawn; for (const n of spots) { const p = d.get(n); if (p) p.spr.setAlpha(off ? 0 : 1); } },
    own(spots) { const d = g.world.wild.drawn; return spots.map((n) => { const p = d.get(n); if (!p || !p.spr.visible) return { spot: n, box: null, own: 0 }; const q = box(p.spr); return { spot: n, box: q, own: own(p.spr) || Math.round(q[2] * q[3] * 0.35) }; }); },
  };
})(); 1`;

interface Stage { page: Page; name: string; renderer: string; close: () => Promise<void> }

/** A build opened, a woken human with an axe, the page's boxes shut, the drawing settled and the clock in this file's hands. */
async function open(dist: string, name: string): Promise<Stage> {
  const { server, url } = await serve(resolve(dist));
  const browser = await Browser.launch();
  const close = async () => { await browser.close(); server.close(); };
  try {
    const page = await browser.newPage({ width: 1920, height: 1080, mobile: false, scale: 1 });
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { let s = 123456789; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })()` });
    await page.goto(`${url}?debug&seed=7&frame=off&painted=valley-v1&base=1&hold=cloud,nomist&sky=clear&cloud=0`);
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
    const places = [...new Map((name === 'branch-deer' ? DEER : TRIES).map((t) => t.stand).map((at) => [at.join(','), at])).values()].filter((at, i, all) => !all.slice(0, i).some((o) => Math.hypot(o[0] - at[0], o[1] - at[1]) < 2.5));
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
    await page.eval(`(() => { const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; return 1; })()`);
    await page.eval(IN_PAGE);
    await page.eval(`(() => { let q = []; let v = performance.now(); performance.now = () => v; window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
      window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; return 1; })()`);
    for (let i = 0; i < FPS; i++) await page.eval(`window.__step(${DT})`);
    return { page, name, renderer, close };
  } catch (e) { await close(); throw e; }
}

const clock = (minute: number): string => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

const step = (page: Page) => page.eval(`window.__step(${DT})`);
/** The same moment drawn once more. The engine evens a step's length out over the last ten: off for this one, or a step of 0 would move the world a little and slow the frames after it. */
const redraw = (page: Page) => page.eval(`(() => { const l = __game.world.game.loop, was = l.smoothStep; l.smoothStep = false; window.__step(0); l.smoothStep = was; return 1; })()`);
const raw = (page: Page) => page as unknown as { send<T>(m: string, p?: object): Promise<T> };

/** The share of each animal's own pixels that shows in the frame that stands: the frame with the animals and without them, the clock not moved; a pixel that moves by itself between two such frames is left out. */
async function seen(page: Page, spots: number[]): Promise<Map<number, number>> {
  const shot = async () => PNG.sync.read(Buffer.from((await raw(page).send<{ data: string }>('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const own = await page.eval<{ spot: number; box: number[] | null; own: number }[]>(`__film.own(${JSON.stringify(spots)})`);
  await redraw(page); const a = await shot();
  await redraw(page); const again = await shot();
  await page.eval(`(__film.hide(${JSON.stringify(spots)}, true), 1)`);
  await redraw(page); const without = await shot();
  await page.eval(`(__film.hide(${JSON.stringify(spots)}, false), 1)`);
  await redraw(page);
  const far = (p: PNG, q: PNG, i: number) => Math.max(Math.abs(p.data[i]! - q.data[i]!), Math.abs(p.data[i + 1]! - q.data[i + 1]!), Math.abs(p.data[i + 2]! - q.data[i + 2]!));
  return new Map(own.map(({ spot, box, own: all }) => {
    let n = 0;
    if (box) for (let y = Math.max(0, box[1]!); y < Math.min(a.height, box[1]! + box[3]!); y++) for (let x = Math.max(0, box[0]!); x < Math.min(a.width, box[0]! + box[2]!); x++) {
      const i = (y * a.width + x) * 4;
      if (far(a, without, i) > 16 && far(a, again, i) < 8) n++;
    }
    return [spot, all ? Math.min(1, Math.round((n / all) * 100) / 100) : 0];
  }));
}

const quiet = (a: Beast): boolean => !['ALERT', 'FLEE', 'SLEEP'].includes(a.state);
const both = (list: Beast[]): boolean => list.some((a) => GROUND.includes(a.kind)) && list.some((a) => BIRDS.includes(a.kind));

/** She is put beside the tree at the minute and stands there; then what the animals in earshot do and whether they show. */
async function approach(st: Stage, plan: Plan, wait = plan.wait): Promise<Try> {
  const { page } = st;
  await page.eval(`(__game.world.dropWork(), __painted.setMinuteFirstDay(${plan.minute}), 1)`);
  await page.eval(moveExpression(plan.stand[0], plan.stand[1], plan.at[1] < plan.stand[1] ? 'up' : plan.at[1] > plan.stand[1] ? 'down' : plan.at[0] < plan.stand[0] ? 'left' : 'right'));   // binds the session again: the animals begin at their places
  for (let i = 0; i < Math.round(FPS * wait); i++) await step(page);
  const { near, tick, stands } = await page.eval<{ near: Beast[]; tick: number; stands: [number, number] }>(`({ near: __film.near(${plan.at.join(', ')}), tick: __game.session.tick, stands: [...__game.session.pos] })`);
  const shows = await seen(page, near.map((a) => a.spot));
  for (const a of near) a.seen = shows.get(a.spot) ?? 0;
  const calm = near.filter((a) => quiet(a) && a.seen! >= SEEN);
  const t: Try = { build: st.name, place: placeName(plan), minute: plan.minute, wait, tick, stands, calm, near, held: st.name === 'branch-deer' ? calm.some((a) => a.kind === 'roe') : both(calm) };
  console.log('CHECK', st.name, `${clock(plan.minute)} ${placeName(plan)}, ${wait} s there, stands at ${stands.join(',')}:`, near.map((a) => `${a.kind}#${a.spot} ${a.at.join(',')} ${a.state} seen ${a.seen}`).join(' ; ') || 'nobody', t.held ? 'HOLDS' : 'does not hold');
  return t;
}

/** The film: the last second before the first swing, the felling, and on until the film is long enough. The time before it is stepped again from the start, so both builds are filmed over the very same steps. What it lacks, in words; empty when it passes. */
async function take(st: Stage, plan: Plan, t: Try, asItIs: boolean): Promise<string[]> {
  const { page } = st;
  const out = join(OUT, st.name);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'frames'), { recursive: true });
  mkdirSync(join(out, 'stills'), { recursive: true });
  const again = await approach(st, plan, plan.wait - LEAD_S);
  const spots = t.near.map((a) => a.spot);
  const rows: ({ n: number; label: string; hits: string | null; beasts: Beast[] } & Record<string, unknown>)[] = [];
  let n = 0;
  const shot = async (label: string) => {
    await step(page);
    const row = await page.eval<{ hits: string | null; beasts: Beast[] }>(`__film.row(${JSON.stringify(spots)})`);
    rows.push({ n, label, ...row });
    const r = await raw(page).send<{ data: string }>('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
    writeFileSync(join(out, 'frames', `${String(n++).padStart(5, '0')}.jpg`), Buffer.from(r.data, 'base64'));
    if (n % (FPS / 2) === 0) { const shows = await seen(page, spots); for (const b of row.beasts) b.seen = shows.get(b.spot) ?? 0; }
  };
  for (let i = 0; i < Math.round(FPS * LEAD_S); i++) await shot('she stands by the tree');
  await page.eval(`(void __game.world.startWork('${plan.tree}'), 1)`);
  let down = -1;
  const gone = (why: string[]): string[] => { rmSync(join(out, 'frames'), { recursive: true, force: true }); console.log('TAKE', st.name, 'LACKS:', why.join('; ')); return why; };
  for (let i = 0; i < FPS * 16; i++) {
    await shot('the axe');
    const s = await page.eval<{ working: boolean; out: boolean }>(`(() => { const n = __game.session.state.nodes['${plan.tree}']; return { working: __game.world.working, out: (n?.taken ?? 0) === 0 && (n?.readyAt ?? 0) > __game.session.tick }; })()`);
    if (!s.working && s.out) { down = n; break; }
    if (i > 30 && !s.working) return gone([`the work stopped: ${await page.eval<string>(`JSON.stringify([__game.session.pos, __game.ui.blocking, [...document.querySelectorAll('.toast, .dialog, .layer')].map((e) => e.innerText.slice(0, 120))])`)}`]);
  }
  if (down < 0) return gone(['the tree still stands']);
  const end = Math.max(down + Math.round(FPS * AFTER_S), Math.round(FPS * LONG_S));
  while (n < end) await shot('the fall and after');   // the trunk lands about half a second after it starts to go
  const first = rows.findIndex((r) => typeof r.hits === 'string' && !r.hits.endsWith(':0'));
  const at = (f: number) => Math.max(0, Math.min(n - 1, Math.round(f)));
  // what a viewer sees of it: each animal at the half seconds it was looked at
  const looks = rows.filter((r) => r.beasts.some((b) => b.seen !== undefined));
  const inSight = (from: number, to: number, is: (b: Beast) => boolean): Beast[] => { const got = new Map<number, Beast>(); for (const r of looks) if (r.n >= from && r.n < to) for (const b of r.beasts) if ((b.seen ?? 0) >= SEEN && is(b)) got.set(b.spot, b); return [...got.values()]; };
  const names = (l: Beast[]) => l.map((b) => `${b.kind}#${b.spot}`).join(', ') || 'nobody';
  const before = (rows[Math.max(0, first - 1)]?.beasts ?? []).filter(quiet);
  const heads = inSight(first, down, (b) => b.state === 'ALERT'), off = inSight(down, n, (b) => b.state === 'FLEE' || b.verb === 'run'), ran = new Set(off.map((b) => b.spot));
  const landed = inSight(down + FPS, n, (b) => BIRDS.includes(b.kind) && ran.has(b.spot) && b.state !== 'FLEE' && b.verb !== 'run');
  console.log('IN SIGHT', st.name, '| calm before the first blow:', names(before.filter((b) => t.calm.some((c) => c.spot === b.spot))), '| heads up:', names(heads), '| run or fly:', names(off), '| a bird down again:', names(landed));
  const lacks: string[] = [];
  if (st.name === 'branch-deer') { for (const [l, w] of [[before, 'calm before the first blow'], [heads, 'with the head up in sight'], [off, 'running in sight']] as [Beast[], string][]) if (!l.some((b) => b.kind === 'roe')) lacks.push(`a deer ${w}`); }
  else if (!both(before.filter((b) => t.calm.some((c) => c.spot === b.spot)))) lacks.push('a ground animal and a bird calm on the frame before the first blow');
  if (st.name === 'branch') { if (!both(heads)) lacks.push('a ground animal and a bird with the head up in sight'); if (!both(off)) lacks.push('a ground animal and a bird running or flying in sight'); if (!landed.length) lacks.push('a bird seen standing again after its flight'); }
  const stills: Record<string, number> = { '01-before-the-first-blow': at(first - 1), '02-blow-plus-0.2s': at(first + 12), '03-blow-plus-0.5s': at(first + 30), '04-blow-plus-1.0s': at(first + 60), '05-blow-plus-2.0s': at(first + 120), '06-the-trunk-goes': at(down), '07-goes-plus-0.6s': at(down + 36), '08-goes-plus-1.0s': at(down + 60), '09-goes-plus-1.4s': at(down + 84), '10-goes-plus-1.8s': at(down + 108), '11-goes-plus-2.5s': at(down + 150), '12-goes-plus-4.0s': at(down + 240) };
  // a bird's landing: from a third of a second before its wings close to a third of a second after
  for (const b of landed) { const f = rows.findIndex((r, i) => i > down && rows[i - 1]!.beasts.some((q) => q.spot === b.spot && q.verb === 'run') && r.beasts.some((q) => q.spot === b.spot && q.verb !== 'run')); if (f > 0) for (const d of [-20, -10, -4, 0, 4, 10, 20]) stills[`20-${b.kind}${b.spot}-lands-${d < 0 ? 'm' : 'p'}${String(Math.abs(d)).padStart(2, '0')}`] = at(f + d); }
  for (const [k, f] of Object.entries(stills)) copyFileSync(join(out, 'frames', `${String(f).padStart(5, '0')}.jpg`), join(out, 'stills', `${k}.jpg`));
  const feet = await page.eval<number[]>(`(() => { const c = __game.world.cameras.main; return [((${plan.at[0]} + 0.5) * 16 - c.worldView.x) * c.zoom, ((${plan.at[1]} + 0.8) * 16 - c.worldView.y) * c.zoom].map(Math.round); })()`);
  writeFileSync(join(out, 'take.json'), JSON.stringify({ build: st.name, fps: FPS, renderer: st.renderer, minute: t.minute, wait: t.wait, mist: 'off by hold=nomist', check: t, stands: again.stands, tree: plan.tree, frames: n, first_blow_frame: first, trunk_goes_frame: down, lacks, stills, rows }));
  writeFileSync(join(out, 'meta.json'), JSON.stringify({ body: 'none', fixed_subjects: [{ name: 'the tree', x: feet[0], y: feet[1] }], elev_deg: (Math.asin(SQUASH) * 180) / Math.PI, art_px_scale: 1, compare: "develop's build, the same felling at the same minute" }, null, 1));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(out, 'frames', '%05d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14', '-movflags', '+faststart', join(out, 'clip.mp4')]);
  const got = Number(execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', join(out, 'clip.mp4')], { encoding: 'utf8' }).trim().replace(/,$/, ''));
  if (got === n) rmSync(join(out, 'frames'), { recursive: true, force: true });
  else console.error(`${st.name}: the clip holds ${got} of ${n} pictures: frames/ is kept`);
  console.log('TAKE', st.name, n, 'frames, first blow at', first, ', the trunk goes at', down, ', page errors', JSON.stringify(page.errors.slice(0, 5)), lacks.length ? (asItIs ? 'AS IT IS, lacks: ' : 'LACKS: ') + lacks.join('; ') : 'PASSES');
  return lacks;
}

mkdirSync(OUT, { recursive: true });
const tries: Try[] = [];
let failed = 0;
const save = () => writeFileSync(join(OUT, 'check.json'), JSON.stringify(tries, null, 1));
/** One build, one browser at a time. 'look': which tries hold, no film. 'film': the first try that holds, filmed (a felled tree stays down, so the next film is another page). 'as it is': the first try given, filmed whether it holds or not. */
async function film(dist: string, name: string, order: Plan[], how: 'look' | 'film' | 'as it is'): Promise<Plan[]> {
  const st = await open(dist, name);
  const good: Plan[] = [];
  try {
    for (const plan of order) {
      const t = await approach(st, plan);
      tries.push(t); save();
      if (!t.held && how !== 'as it is') continue;
      if (how === 'look') { good.push(plan); if (good.length >= ENOUGH) break; continue; }
      if (REHEARSE) { good.push(plan); break; }
      const lacks = await take(st, plan, t, how === 'as it is');
      if (!lacks.length || how === 'as it is') good.push(plan);
      else renameSync(join(OUT, name), join(OUT, `${name}-try-${++failed}`));
      break;
    }
    return good;
  } finally { await st.close(); }
}
/** 960 px of both, one to one: as far to the side as holds the most of the animals seen in the branch's film, the tree and her always in it. */
const pair = (left: string) => {
  if (REHEARSE) return;
  const { rows } = JSON.parse(readFileSync(join(OUT, 'branch', 'take.json'), 'utf8')) as { rows: { beasts: (Beast & { box?: number[] })[] }[] };
  const xs = rows.flatMap((r) => r.beasts.filter((b) => (b.seen ?? 0) >= SEEN && b.box).map((b) => b.box![0]! + b.box![2]! / 2));
  let x = 480, most = -1;
  const tree = (JSON.parse(readFileSync(join(OUT, 'branch', 'meta.json'), 'utf8')) as { fixed_subjects: { x: number }[] }).fixed_subjects[0]!.x;
  for (let c = 0; c <= 960; c += 20) { if (tree < c + 150 || tree > c + 810) continue; const m = xs.filter((v) => v >= c + 30 && v < c + 930).length; if (m > most || (m === most && Math.abs(c - 480) < Math.abs(x - 480))) { most = m; x = c; } }
  console.log(`THE PAIR shows x ${x} to ${x + 960}: ${most} of ${xs.length} sightings`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(OUT, left, 'clip.mp4'), '-i', join(OUT, 'branch', 'clip.mp4'), '-filter_complex', `[0:v]crop=960:1080:${x}:0[a];[1:v]crop=960:1080:${x}:0[b];[a][b]hstack=shortest=1`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14', '-movflags', '+faststart', join(OUT, `${left}-left-branch-right.mp4`)]);
};
/** The branch's film: a page a try, until one passes. */
const branchFilm = async (order: Plan[], name = 'branch'): Promise<Plan | undefined> => { for (const plan of order) if ((await film(branchDist, name, [plan], 'film')).length) return plan; return undefined; };
const NONE = 'no try held a ground animal and a bird, calm and in sight, through the film';
try {
  if (developDist === '-') {
    if (!(await branchFilm(TRIES))) throw new Error(`branch: ${NONE}`);
  } else {
    // develop first: it is the harder one. The same tree, stand and hour in both, or it is no pair
    const calm = await film(developDist, 'develop', TRIES, 'look');
    const looked = tries.length;
    const ours = await branchFilm(calm);
    if (ours) {
      if (!(await film(developDist, 'develop', [ours], 'film')).length) throw new Error(`develop, at the try that held there before: ${NONE}`);
      pair('develop');
    } else {
      console.log(`NOT CALM ON DEVELOP: of ${looked} tries ${calm.length} held there and none gave a film in both; develop is filmed as it is`);
      const own = await branchFilm(TRIES);
      if (!own) throw new Error(`branch: ${NONE}`);
      await film(developDist, 'develop-as-it-is', [own], 'as it is');
      pair('develop-as-it-is');
    }
  }
  if (!(await branchFilm(DEER, 'branch-deer'))) console.log('NO DEER: its own take did not pass; the pair stands without it');
  console.log('FILM-DONE');
} catch (e) { console.error('FAILED', String(e)); process.exitCode = 1; } finally { save(); }
process.exit(process.exitCode ?? 0);
