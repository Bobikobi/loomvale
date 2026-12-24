// Two takes of the animals in the rain, the branch's build and develop's, the same steps on a clock stepped by hand (a trial rig for #2028, never merged):
//   E2E_GPU=1 tsx tools/rain-shelter-film.mts <the branch's build> <develop's build> <out folder>          CHECK_ONLY=1: the stands alone, no browser
//
// On the painted valley by day, the opening's mist held off (`hold=nomist`; DECISIONS 2026-12-21: it stays until the valley's quests end), the picture is set on the animals and she stands still outside it: within the picture's 10 x 5.6 tiles of her they notice her and go to no tree.
// The stands are in tools/src/rain-film-stands.ts: the kernel is asked first, with no browser, that every animal of them stays calm to the end without the rain and goes to its tree with it, and nothing opens until it holds.
// `rain`: two dry seconds and a minute from the first drop on; `dry`: two more seconds of the same rain and a minute from its last drop on. Both at the game's own pace: 60 steps a second, every second one a picture, so the film runs at 30 a second.
//
// <out>/<stand>/{branch,develop}/{rain,dry}/clip.mp4 (1920 x 1080), rows.json (a row a step: tile, state, drawn verb, box, tree of every animal in the picture), meta.json for clip:gate; gate.mp4: the 14 s in which the animals of the stand go or come;
// <out>/<stand>/branch/strips/: a crow and a sparrow over the last ten pictures into the crown and the first ten out of it, a deer and a hare at their tree in every pose they take there, all at the screen's own size;
// <out>/<stand>/{rain,dry}-develop-left-branch-right.mp4: the same px of both, one to one; <out>/<stand>/facts.json: who set off when, and whether any two did in one picture.
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { PNG } from 'pngjs';
import { Browser, sleep, type Page } from '../game/e2e/cdp';
import { moveExpression } from '../game/e2e/teleport';
import { SQUASH } from '../game/src/ring';
import { crownTiles, shutTiles } from '../game/src/painted-wild';
import { newState, step as act } from '@game/kernel';
import { notToFilm } from './src/calm-without';
import { runCheck } from './src/check';
import { IN_PAGE, seen } from './src/felling-look';
import { openPaintedScene } from './src/painted-store';
import { type RainStand, STANDS, rainFall, standOf } from './src/rain-film-stands';
import { SHELTER } from './src/shelter-trees';

const [branchDist, developDist, outArg] = process.argv.slice(2);
if (!branchDist || !developDist || !outArg) throw new Error("usage: tsx tools/rain-shelter-film.mts <the branch's build> <develop's build> <out folder>");
const ROOT = resolve(outArg);
/** The stand that is filmed now, its folder and its animals. */
let PLAN: RainStand = STANDS[0]!;
let OUT = ROOT;
let CAST: number[] = [];
/** The picture leaves her and is set on `look` (the land's own px, 64 a tile); every binding of the session gives it back to her. */
const look = () => `(() => { const P = window.__painted; P.lookAt((${PLAN.look[0]} - P.x0) * 64, (${PLAN.look[1]} - P.y0) * 64); return 1; })()`;
const FPS = 60;
const DT = 1000 / FPS;
const LEAD_S = 2;
const LONG_S = 60;
/** How many pictures a bird's strip holds, in rows of five, and the size of one, px of the screen (192 a tile): the trunk, the whole crown and the air a bird comes through. */
const STRIP = 10;
const ROW_OF = 5;
const CELL = { w: 384, h: 480 };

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

interface Stage { page: Page; name: string; renderer: string; close: () => Promise<void> }

/** A build opened, a woken human, the page's boxes shut, the drawing settled and the clock in this file's hands. */
async function open(dist: string, name: string): Promise<Stage> {
  const { server, url } = await serve(resolve(dist));
  const browser = await Browser.launch();
  const close = async () => { await browser.close(); server.close(); };
  try {
    const page = await browser.newPage({ width: 1920, height: 1080, mobile: false, scale: 1 });
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { let s = 123456789; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })()` });
    await page.goto(`${url}?debug&seed=6&frame=off&hold=cloud,nomist&sky=clear&cloud=0`);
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
    if (/swiftshader|llvmpipe|software/i.test(renderer)) throw new Error('software renderer: ' + renderer);
    const frames = async (n: number) => { const f0 = await page.eval<number>(`__game.world.game.loop.frame`); for (let i = 0; i < 600; i++) { await sleep(100); if ((await page.eval<number>(`__game.world.game.loop.frame`)) - f0 >= n) break; } };
    await page.eval(`(__painted.setMinuteFirstDay(${PLAN.minute}), 1)`);
    for (const [x, y] of [PLAN.stand]) {
      await page.eval(moveExpression(x, y, 'down'));
      let clear = 0;
      for (let i = 0; i < 60 && clear < 3; i++) {
        await sleep(300);
        if (await page.eval<boolean>(`__game.world.canControl(__game.session)`)) clear++;
        else { clear = 0; await page.press('Enter'); }
      }
      await page.eval(look());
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

const raw = (page: Page) => page as unknown as { send<T>(m: string, p?: object): Promise<T> };
type Animal = { spot: number; kind: string; at: [number, number]; state: string; verb?: string; cover?: [number, number]; drawn: boolean; box?: number[] };
type Row = { n: number; tick: number; rain: number; animals: Animal[] };

/** Every animal whose drawn box touches the picture, and the cast always. */
const rowNow = () => `(() => { const g = window.__game, w = g.world, d = w.wild.drawn, c = w.cameras.main;
  return { tick: g.session.tick, rain: w.rainNow, animals: w.wild.state.animals.filter((a) => a.stepped).map((a) => { const p = d.get(a.spot), on = !!(p && p.spr.visible), b = on && p.spr.getBounds();
    return { spot: a.spot, kind: a.kind.replace('core/', ''), at: [...a.c.at], state: a.c.state, verb: p && p.verb, cover: a.c.cover && [...a.c.cover], drawn: on, box: b ? [(b.x - c.worldView.x) * c.zoom, (b.y - c.worldView.y) * c.zoom, b.width * c.zoom, b.height * c.zoom].map(Math.round) : undefined }; })
    .filter((a) => ${JSON.stringify(CAST)}.includes(a.spot) || (a.box && a.box[0] < 1920 && a.box[1] < 1080 && a.box[0] + a.box[2] > 0 && a.box[1] + a.box[3] > 0)) }; })()`;
/** A tile's foot on the screen. */
const foot = (page: Page, [x, y]: readonly [number, number]) => page.eval<[number, number]>(`(() => { const c = __game.world.cameras.main; return [((${x} + 0.5) * 16 - c.worldView.x) * c.zoom, ((${y} + 1) * 16 - c.worldView.y) * c.zoom].map(Math.round); })()`);
const crop = async (page: Page, [x, y]: readonly [number, number]): Promise<PNG> => {
  const clip = { x: Math.max(0, Math.min(1920 - CELL.w, x - CELL.w / 2)), y: Math.max(0, Math.min(1080 - CELL.h, y - CELL.h + 24)), width: CELL.w, height: CELL.h, scale: 1 };
  return PNG.sync.read(Buffer.from((await raw(page).send<{ data: string }>('Page.captureScreenshot', { format: 'png', clip })).data, 'base64'));
};
/** Pictures side by side in rows of five, a white line between two. */
const row = (cells: PNG[]): Buffer => {
  const wide = Math.min(cells.length, ROW_OF), high = Math.ceil(cells.length / ROW_OF);
  const out = new PNG({ width: wide * (CELL.w + 2) - 2, height: high * (CELL.h + 2) - 2 });
  out.data.fill(255);
  cells.forEach((c, i) => PNG.bitblt(c, out, 0, 0, CELL.w, CELL.h, (i % ROW_OF) * (CELL.w + 2), Math.floor(i / ROW_OF) * (CELL.h + 2)));
  return PNG.sync.write(out);
};

/** One film: `LEAD_S` seconds before the sky turns, and a minute after it. */
async function take(st: Stage, name: 'rain' | 'dry'): Promise<{ rows: Row[]; turned: number }> {
  const { page } = st;
  const dir = join(OUT, st.name, name), strips = join(OUT, st.name, 'strips');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'frames'), { recursive: true });
  mkdirSync(strips, { recursive: true });
  const rows: Row[] = [];
  const turned = FPS * LEAD_S;
  const ring = new Map<number, PNG[]>(), poses = new Set<string>(), since = new Map<number, { verb: string; n: number }>();
  const birds = [PLAN.cast.crow, PLAN.cast.sparrow].filter((v) => v !== undefined), ground = [PLAN.cast.roe, PLAN.cast.hare].filter((v) => v !== undefined);
  let pic = 0;
  for (let n = 0; n < FPS * (LEAD_S + LONG_S); n++) {
    if (n === turned) await page.eval(`(window.__game.world.skyForce = ${JSON.stringify(name === 'rain' ? 'rain' : 'clear')}, 1)`);
    await page.eval(`window.__step(${DT})`);
    const now: Row = { n, ...(await page.eval<Omit<Row, 'n'>>(rowNow())) };
    const last = rows.at(-1);
    rows.push(now);
    if (n % 2) continue;
    const { data } = await raw(page).send<{ data: string }>('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
    writeFileSync(join(dir, 'frames', `${String(pic++).padStart(5, '0')}.jpg`), Buffer.from(data, 'base64'));
    if (st.name !== 'branch') continue;
    for (const spot of birds) {
      const a = now.animals.find((q) => q.spot === spot)!, was = last?.animals.find((q) => q.spot === spot);
      const kind = a.kind;
      const cells = ring.get(spot) ?? [];
      if (name === 'rain' && a.state === 'ROOST' && a.cover && !poses.has(`${kind}-in`)) {
        if (a.drawn) { cells.push(await crop(page, await foot(page, a.cover))); if (cells.length > STRIP) cells.shift(); ring.set(spot, cells); }
        // one picture without it closes the strip
        else if (cells.length) { poses.add(`${kind}-in`); writeFileSync(join(strips, `${kind}-into-the-crown.png`), row([...cells, await crop(page, await foot(page, a.cover))])); ring.delete(spot); }
      }
      if (name === 'dry' && !poses.has(`${kind}-out`)) {
        const tree = trees.get(spot);
        if (tree && a.drawn && (cells.length || !was?.drawn)) { cells.push(await crop(page, await foot(page, tree))); ring.set(spot, cells); if (cells.length === STRIP) { poses.add(`${kind}-out`); writeFileSync(join(strips, `${kind}-out-of-the-crown.png`), row(cells)); ring.delete(spot); } }
      }
      if (a.cover) trees.set(spot, a.cover);
    }
    for (const spot of ground) {
      const a = now.animals.find((q) => q.spot === spot)!;
      const under = a.cover && a.at[0] === a.cover[0] && a.at[1] === a.cover[1];
      if (!under || !a.drawn) { since.delete(spot); continue; }
      if (since.get(spot)?.verb !== a.verb) since.set(spot, { verb: a.verb ?? '-', n });
      const key = `${a.kind}-at-its-tree-${a.verb}`;
      if (n - since.get(spot)!.n >= 40 && !poses.has(key)) { poses.add(key); writeFileSync(join(strips, `${key}.png`), PNG.sync.write(await crop(page, await foot(page, a.cover!)))); }
    }
  }
  // the middle of the picture stands still through the film: the gate measures the camera from it
  const at = await foot(page, [Math.floor(PLAN.look[0]), Math.floor(PLAN.look[1])]);
  writeFileSync(join(dir, 'rows.json'), JSON.stringify({ build: st.name, renderer: st.renderer, plan: PLAN, turned, errors: page.errors.slice(0, 5), rows }));
  writeFileSync(join(dir, 'meta.json'), JSON.stringify({ body: 'none', no_figure: 'the picture is set on the animals; she stands still outside it, or they would mind her', fixed_subjects: [{ name: 'the ground in the middle of the picture', x: at[0], y: at[1] }], elev_deg: (Math.asin(SQUASH) * 180) / Math.PI, art_px_scale: 1, compare: "develop's build, the same place, minute and rain" }, null, 1));
  const clip = join(dir, 'clip.mp4');
  const film = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14', '-movflags', '+faststart'];
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS / 2), '-i', join(dir, 'frames', '%05d.jpg'), ...film, clip]);
  const got = Number(execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', clip], { encoding: 'utf8' }).trim().replace(/,$/, ''));
  if (got === pic) rmSync(join(dir, 'frames'), { recursive: true, force: true });
  else console.error(`${st.name}/${name}: the clip holds ${got} of ${pic} pictures: frames/ is kept`);
  console.log('TAKE', st.name, name, pic, 'pictures, page errors', JSON.stringify(page.errors.slice(0, 5)), 'strips', [...poses].join(', ') || 'none');
  return { rows, turned };
}
/** The tree each bird of the cast sits in, read on the way in and used on the way out. */
const trees = new Map<number, [number, number]>();

/** When each animal in the picture set off after the sky turned: to its tree, or away from it. */
function setOff({ rows, turned }: { rows: Row[]; turned: number }, name: 'rain' | 'dry'): { spot: number; kind: string; s: number; n: number }[] {
  const out = new Map<number, { spot: number; kind: string; s: number; n: number }>();
  for (const [i, r] of rows.entries()) {
    if (i <= turned) continue;
    for (const a of r.animals) {
      const was = rows[i - 1]!.animals.find((q) => q.spot === a.spot);
      const goes = name === 'rain' ? a.cover && was && !was.cover : (was?.cover && !a.cover) || (a.drawn && was && !was.drawn && a.verb === 'run');
      if (goes && !out.has(a.spot)) out.set(a.spot, { spot: a.spot, kind: a.kind, n: r.n, s: Math.round(((r.n - turned) / FPS) * 10) / 10 });
    }
  }
  return [...out.values()].sort((a, b) => a.n - b.n);
}

/** Every stand asked of the kernel alone, before a browser opens. */
async function calmFirst(): Promise<void> {
  const b = runCheck().assembled.bundle;
  if (!b) throw new Error('the content does not assemble: run "pnpm check"');
  const scene = JSON.parse(Buffer.from(await openPaintedScene('valley-v1')('scene.json')).toString());
  const begun = act(b, newState(b, 6), { t: 'start', race: 'core/human', name: 'Eye' }, 0);
  if (!begun.ok) throw new Error(begun.error);
  const land = { shut: shutTiles(scene, 1, 1, b.map.width, b.map.height), crowns: [...crownTiles(JSON.parse(readFileSync(new URL(`../${SHELTER}`, import.meta.url), 'utf8')), 'valley-v1', scene.cell, 1, 1, b.map.width).keys()] };
  const why = STANDS.flatMap((p) => notToFilm(b, land, begun.state, standOf(b, p), rainFall).map((w) => `${p.name}: ${w}`));
  if (why.length) throw new Error(`not a stand to film: ${why.join('; ')}`);
  console.log('CALM', STANDS.map((p) => p.name).join(', '), 'without the rain to the end, and to their trees with it');
}

/** Both films of the stand that is set, in both builds, and their pairs. */
async function film(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const facts: Record<string, unknown> = {};
  for (const [name, dist] of [['branch', branchDist], ['develop', developDist]] as const) {
    const st = await open(dist!, name);
    try {
      trees.clear();
      await st.page.eval(`(__painted.setMinuteFirstDay(${PLAN.minute}), 1)`);
      await st.page.eval(moveExpression(PLAN.stand[0], PLAN.stand[1], 'left'));   // binds the session again: the animals begin at their places
      await st.page.eval(look());
      for (let i = 0; i < FPS * (PLAN.wait - LEAD_S); i++) await st.page.eval(`window.__step(${DT})`);
      const shows = await seen(st.page, CAST);
      console.log('BEFORE', PLAN.name, name, Object.entries(PLAN.cast).map(([k, spot]) => `${k}#${spot} seen ${shows.get(spot)}`).join(' ; '));
      for (const part of ['rain', 'dry'] as const) {
        const got = await take(st, part);
        const went = setOff(got, part);
        const together = went.filter((a, i) => went.some((b, k) => k !== i && Math.floor(b.n / 2) === Math.floor(a.n / 2)));
        facts[`${name}-${part}`] = { seenBefore: Object.fromEntries(shows), went, together };
        console.log('SET OFF', PLAN.name, name, part, went.map((a) => `${a.kind}#${a.spot} ${a.s} s`).join(', ') || 'nobody', '| in one picture:', together.map((a) => `${a.kind}#${a.spot}`).join(', ') || 'none');
        writeFileSync(join(OUT, 'facts.json'), JSON.stringify(facts, null, 1));
      }
    } finally { await st.close(); }
  }
  for (const name of ['rain', 'dry']) {
    const file = (b: string) => join(OUT, b, name, 'clip.mp4');
    const enc = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14', '-movflags', '+faststart'];
    // the same px of both pictures, chosen so that the animals and their trees stand in them
    const crop = `crop=${PLAN.crop.w}:1080:${PLAN.crop.x}:0`;
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', file('develop'), '-i', file('branch'), '-filter_complex', `[0:v]${crop}[a];[1:v]${crop}[b];[a][b]hstack=shortest=1`, ...enc, join(OUT, `${name}-develop-left-branch-right.mp4`)]);
    // the clip gate takes 10 to 16 s: the part in which the most of the cast set off
    const went = (facts[`branch-${name}`] as { went: { spot: number; n: number }[] }).went.filter((a) => CAST.includes(a.spot)).map((a) => a.n / FPS);
    let from = 0, most = -1;
    for (let s = 0; s <= LEAD_S + LONG_S - 14; s += 0.5) { const m = went.filter((v) => v >= s + 1 && v <= s + 11).length; if (m > most) { most = m; from = s; } }
    for (const b of ['branch', 'develop']) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(from), '-i', file(b), '-t', '14', ...enc, join(OUT, b, name, 'gate.mp4')]);
    console.log('GATE PART', PLAN.name, name, `${from} s to ${from + 14} s, ${most} of the cast set off in it`);
  }
}

try {
  await calmFirst();
  if (process.env.CHECK_ONLY !== '1') {
    for (const p of STANDS) { PLAN = p; CAST = Object.values(p.cast); OUT = join(ROOT, p.name); await film(); }
    console.log('FILM-DONE');
  }
} catch (e) { console.error('FAILED', String(e)); process.exitCode = 1; }
process.exit(process.exitCode ?? 0);
