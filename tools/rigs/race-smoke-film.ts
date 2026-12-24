// The skeleton's smoke on a walk, one clip a strength, with the meta clip:gate reads and the smoke's own numbers. Its clock is its own (30 steps a second), so the machine's speed does not matter. Needs ffmpeg.
// usage: E2E_GPU=1 E2E_LEDGER=0 tsx tools/rigs/race-smoke-film.ts <dist> <outdir> 2 16,26 fixed ArrowRight ArrowUp 1700
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { FEET, walkMeta } from './race-walk-meta';
const [dist, outdir, fxs = '1,2', at = '12,7', fixed] = process.argv.slice(2); const given = fixed === 'fixed';
const dir = resolve(outdir!);
mkdirSync(dir, { recursive: true });
let [ax, ay] = at.split(',').map(Number) as [number, number];
const { server, url } = await serve(resolve(dist!));
const browser = await Browser.launch();
// the look lead's route (22.12): walk right, stop, walk up, stop. `-` is a stop
let LEGS: [string, number][] = [['ArrowRight', 2600], ['-', 2700], ['ArrowUp', 1700], ['-', 3300]];
const FPS = 30;
type S = { t: number; key: string; frame: string; x: number; y: number; f: string; cx: number; cy: number; bx: number; by: number; out: number; n: number; sx: number; sy: number; nf: number };
try {
  const page = await browser.newPage({ width: 1920, height: 1080, mobile: false, scale: 1 });
  await wake(page, url, 'core/west-bank', '&sky=clear&cloud=0&hold=clock');
  await page.eval(`(() => { __painted.setMinuteFirstDay(1350); return 1; })()`);
  await page.waitFor('window.__painted.deferredDone()', 'deferred', 600_000, false);
  // every tile of the map is tried as a start with the game's own walking body, without a picture: the first leg and the second at full speed all the way. The look lead's route (right, then up) comes
  // first, then its mirror and the ways down; a second leg of 1300 ms only where none of 1700 is open
  type Route = { x: number; y: number; a: string; b: string; ms: number };
  const routes: Route[] = given ? [{ x: ax, y: ay, a: process.argv[7] ?? 'ArrowRight', b: process.argv[8] ?? 'ArrowUp', ms: Number(process.argv[9] ?? 1700) }] : await page.eval<Route[]>(`(() => { const w = __game.world, s = __game.session, m = w.b.map, out = [], D = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const H = m.ground.length, W = Math.max(...m.ground.map((r) => r.length)), keep = s.pos, T = 1000 / 30, stepMs = 364, full = 64 * T / stepMs;
    const open = (x, y, from) => w.canWalk(s, x, y, from), body = new w.body.constructor(), discs = w.kitFeet?.(s, window.__painted.trunkDiscs) ?? [];
    const leg = (d, ms) => { for (let t = 0; t < ms; t += T) { const x = body.x, y = body.y; body.frame(d, T, stepMs, open, discs); if (Math.hypot(body.x - x - d[0] * full, body.y - y - d[1] * full) > 0.02) return false; } return true; };
    try { for (const ms of [1700, 1300]) { for (const a of ['ArrowRight', 'ArrowLeft']) for (const b of ['ArrowUp', 'ArrowDown']) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { s.pos = [x, y]; if (!open(x, y)) continue; body.place([x, y]); if (leg(D[a], 2700) && leg(D[b], ms + 100)) out.push({ x, y, a, b, ms }); } if (out.length > 12) break; } } finally { s.pos = keep; } return out; })()`);
  console.log('routes', routes.length, JSON.stringify(routes.slice(0, 60).map((r) => [r.x, r.y, r.a[5] + r.b[5], r.ms])));
  const put = (x: number, y: number) => `(() => { const g = __game, w = g.world, s = g.session; s.state.player.race = 'core/skeleton'; s.pos = [${x}, ${y}]; s.state.player.at = [${x}, ${y}]; s.facing = 'down'; w.bind(s); w.placePlayer?.(${x}, ${y}); return 1; })()`;
  // pictures of the scene over the drawn body: solid, deeper than it, no weather
  const OVER = `(() => { const w = __game.world, p = w.player, b = p.getBounds(), B = { l: p.x - 6, r: p.x + 6, t: p.y - 32, b: p.y - 2 }; return w.children.list.filter((o) => o !== p && o.visible && o.alpha >= 0.5 && /kit/.test(o.texture?.key ?? '') && o.getBounds && (o.type === 'Image' || o.type === 'Sprite') && o.depth > p.depth + 0.5 && o.depth < p.depth + 160 && (() => { const q = o.getBounds(); return q.width < 400 && q.right > B.l && q.x < B.r && q.bottom > B.t && q.y < B.b; })()).map((o) => o.texture.key + '#' + o.frame.name).concat(window.__painted.hidden?.now ? ['hidden by a piece'] : []); })()`;
  let start: number[] | undefined;
  await page.eval(put(routes[0]?.x ?? ax, routes[0]?.y ?? ay)); await sleep(5000); await closeBoxes(page); await sleep(500);
  // the route is walked once without a picture: the body must keep its speed on both legs (a wall's foot slows it) and stand clear of everything on the way
  const probe = async (x: number, y: number): Promise<string> => {
    await page.eval(put(x, y)); await sleep(1500); await page.eval(put(x, y)); await sleep(300);
    await page.eval(`(() => { const l = __game.world.game.loop; l.sleep(); l.smoothStep = false; window.__t = l.lastTime; return 1; })()`);
    const go = async (count: number) => page.eval<number[]>(`(() => { const w = __game.world, o = []; for (let i = 0; i < ${count}; i++) { const x = w.body.x, y = w.body.y; window.__t += 1000 / 30; w.game.loop.step(window.__t); o.push(Math.hypot(w.body.x - x, w.body.y - y)); } return o; })()`);
    let why = ''; await go(9);
    for (const [code, ms] of LEGS) {
      if (code === '-') { await go(20); continue; }
      await page.key(code, 'keyDown'); const all = Math.round((ms * 30) / 1000); const v: number[] = [];
      for (let k = 0; k < all; k += 13) { v.push(...await go(Math.min(13, all - k))); const over = await page.eval<string[]>(OVER); if (over.length) why ||= `${code} ${k}: ${over[0]}`; }
      await page.key(code, 'keyUp');
      const slow = v.slice(8).findIndex((d) => d < 0.97 * (175.82 / 30)); if (slow >= 0) why ||= `${code} slows at ${slow + 8} (${v[slow + 8]!.toFixed(2)})`;
    }
    await page.eval(`(() => { __game.world.game.loop.wake(); return 1; })()`);
    return why;
  };
  let first = 'ArrowRight';
  for (const r of routes.slice(0, 60)) { LEGS = [[r.a, 2600], ['-', 1200], [r.b, r.ms], ['-', 1000], [r.b === 'ArrowUp' ? 'ArrowDown' : 'ArrowUp', r.ms], ['-', 1800]]; const why = await probe(r.x, r.y); console.log('probe', r.x, r.y, r.a, r.b, r.ms, why || 'clean'); if (!why || given) { start = [r.x, r.y]; first = r.a; console.log('route', `${r.x},${r.y}`, 'fixed', r.a, r.b, r.ms); break; } }
  if (!start) throw new Error('no open route');
  [ax, ay] = start as [number, number]; console.log('start', ax, ay);
  for (const fx of fxs.split(',').map(Number)) {
    await page.eval(`(() => { const g = __game, w = g.world, s = g.session; s.state.player.race = 'core/skeleton'; s.pos = [${ax}, ${ay}]; s.state.player.at = [${ax}, ${ay}]; s.facing = 'down'; w.bind(s); w.placePlayer?.(${ax}, ${ay}); w.raceSmoke?.destroy(); w.raceSmoke = undefined; w.raceFx = ${fx}; w.lightLantern(); return 1; })()`);
    await sleep(6000); await closeBoxes(page); await sleep(1000);
    const frames = join(dir, `frames-${fx}`);
    rmSync(frames, { recursive: true, force: true });
    mkdirSync(frames, { recursive: true });
    await page.eval(`(() => { const l = __game.world.game.loop; l.sleep(); l.smoothStep = false; window.__t = l.lastTime; return 1; })()`);
    const walk: S[] = [];
    let n = 0;
    const step = async (count: number) => {
      for (let k = 0; k < count; k++, n++) {
        // the smoke as drawn: its middle (each puff by its darkness) against the middle of where the same puffs were born on the body; how many births lie off the body's pixels
        walk.push(await page.eval<S>(`(() => { window.__t += 1000 / ${FPS}; const w = __game.world; w.game.loop.step(window.__t); const p = w.player, f = w.raceSmoke?.flightOf(p) ?? { puffs: 0 }, a = w.frameAlpha?.of(p.frame) ?? { w: 128 };
          let q = 0, cx = 0, cy = 0, bx = 0, by = 0, out = 0; const W = a.w, ox = p.flipX ? W - p.originX * W : p.originX * W, sx = p.flipX ? -p.scaleX : p.scaleX;
          for (let i = 0; i < f.puffs; i++) { const g = f.age[i], d = g < 0.2 ? g / 0.2 : (1 - g) / 0.8; q += d; cx += d * f.x[i]; cy += d * f.y[i]; bx += d * f.bornX[i]; by += d * f.bornY[i];
            if (g * (f.air?.life ?? 600) < 1000 / ${FPS} - 0.01) { const px = Math.floor(f.bornX[i] / sx + ox), py = Math.floor(f.bornY[i] / p.scaleY + p.originY * a.h); if (!(a.alpha[py * W + px] >= 128)) out++; } }
          return { t: window.__t, key: p.texture.key, frame: String(p.frame.name), x: p.x, y: p.y, f: __game.session.facing, cx: cx / q, cy: cy / q, bx: bx / q, by: by / q, out, n: f.puffs, ${FEET} }; })()`));
        await page.screenshot(join(frames, `${String(n).padStart(4, '0')}.png`));
      }
    };
    await step(9);
    for (const [code, ms] of LEGS) { if (code !== '-') await page.key(code, 'keyDown'); await step(Math.round((ms * FPS) / 1000)); if (code !== '-') await page.key(code, 'keyUp'); }
    await step(12);
    await page.eval(put(ax, ay)); await page.key(first, 'keyDown');
    const rows = await page.eval<{ bpx: number; bpy: number; speed: number; moving: boolean }[]>(`(() => { const w = __game.world, p = w.player, o = []; let px = w.body.x, py = w.body.y; for (let i = 0; i < 156; i++) { window.__t += 1000 / 60; w.game.loop.step(window.__t); const d = Math.hypot(w.body.x - px, w.body.y - py); px = w.body.x; py = w.body.y;
      o.push({ take: 0, tex: p.texture.key, frame: String(p.frame.name), flip: p.flipX, x: p.x, dw: p.displayWidth, ox: p.originX, bpx: px, bpy: py, speed: d * 60, moving: d > 0.01 }); } return o; })()`);
    await page.key(first, 'keyUp'); writeFileSync(join(dir, `steps-${fx}.json`), JSON.stringify({ build: createHash('sha256').update(readFileSync(join(resolve(dist!), 'index.html'))).digest('hex'), rows }));
    await page.eval(`(() => { __game.world.game.loop.wake(); return 1; })()`);
    writeFileSync(join(dir, `walk-${fx}.json`), JSON.stringify(walk));
    const out = join(dir, `skeleton-walk-${fx}.mp4`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, '%04d.png'), '-vf', 'format=yuv420p', '-c:v', 'libx264', '-crf', '18', out]);
    // the trail in screen frames (60 a second), sideways legs in their steady part: how far the smoke's middle stands behind, over the body's move a frame
    const lag = walk.map((s, k) => ({ s, was: walk[k - 12], v: k ? s.x - walk[k - 1]!.x : 0 })).filter((e) => e.was && Math.abs(e.v) > 0.5 && Math.abs(e.s.x - e.was.x - 12 * e.v) < 0.5).map((e) => (-(e.s.cx - e.s.bx) / (e.v / 2)));
    lag.sort((a, b) => a - b);
    // the walk is the shipped one, not this lane's: what the gate asks of its feet and is not measured here is left out, and the gate says so
    const meta = walkMeta(walk, FPS, `walk-${fx}.json`);
    writeFileSync(`${out}.meta.json`, JSON.stringify(meta, null, 1));
    console.log('fx', fx, 'frames', n, 'seconds', (n / FPS).toFixed(2), 'pace', meta.pace_ms_per_tile, 'births off the body', walk.reduce((a, s) => a + s.out, 0), 'trail frames p10/p50/p90', [0.1, 0.5, 0.9].map((q) => lag[Math.floor(q * lag.length)]?.toFixed(2)).join('/'), 'of', lag.length, meta.measured_from.sheets.join(' '));
  }
  console.log('CLIP-DONE', JSON.stringify((page as unknown as { errors: unknown }).errors));
} catch (e) { console.log('FAILED', String(e)); process.exitCode = 1; } finally { await browser.close(); server.close(); }
process.exit(process.exitCode ?? 0);
