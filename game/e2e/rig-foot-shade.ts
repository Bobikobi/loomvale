// one-off, never merged: where the shades under a body in grass lie, on a stepped clock at 60 frames a second. usage: tsx game/e2e/rig-foot-shade.ts DIST OUTFOLDER [take,take,...]
// every take: she stands in the grass, walks over its rim, stands half in it, goes out, and comes back. A build without the mend gets the shorter list (the "before").
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from './cdp';
import { closeBoxes, serve, wake } from './frame-probe';
import { teleport } from './teleport';
import { DESKTOP_1080 } from './viewports';

interface Take { name: string; race: string; minute: number; near: 'oak' | 'lamp' | 'camp'; query?: string; lantern?: boolean; fire?: boolean; oak?: boolean; wind?: boolean; rim?: [number, number, number] }
const TAKES: Take[] = [
  { name: 'skeleton-lantern', race: 'Skeleton', minute: 1260, near: 'oak', lantern: true, oak: true, rim: [21, 6, 1] },
  { name: 'human-day', race: 'Human', minute: 720, near: 'oak', oak: true },
  { name: 'human-torch-counts', race: 'Human', minute: 1320, near: 'oak', query: '&held=torch', lantern: true, wind: true },
  { name: 'human-torch-counts-again', race: 'Human', minute: 1320, near: 'oak', query: '&held=torch', lantern: true, wind: true },
  { name: 'human-lantern', race: 'Human', minute: 1260, near: 'oak', lantern: true, oak: true },
  { name: 'elf-lantern', race: 'Elf', minute: 1260, near: 'oak', lantern: true, oak: true },
  { name: 'human-lamp', race: 'Human', minute: 1260, near: 'lamp' },
  { name: 'human-fire', race: 'Human', minute: 1320, near: 'camp', fire: true, rim: [6, 13, -1] },
];
const BEFORE = ['skeleton-lantern', 'human-day', 'human-torch-counts', 'human-torch-counts-again'];

const [dist, folder, only] = process.argv.slice(2) as [string, string, string | undefined];
for (const n of only?.split(',') ?? []) if (!TAKES.some((t) => t.name === n)) throw new Error(`no take ${n}: ${TAKES.map((t) => t.name).join(' ')}`);
const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith('.js') ? [join(d, e.name)] : []));
const mended = files(resolve(dist)).some((f) => readFileSync(f, 'utf8').includes('stepRises'));
const takes = TAKES.filter((t) => (only ? only.split(',').includes(t.name) : mended || BEFORE.includes(t.name)));
console.log('mended', mended, takes.map((t) => t.name).join(' '));
mkdirSync(resolve(folder), { recursive: true });
const FPS = 60, dt = 1000 / FPS;
const local = await serve(resolve(dist));

/** The rows of four tiles near a place, all free to walk, that begin in the grass and end out of it; nearest first. [first tile x, y, step] */
const RIMS = (near: Take['near']): string => `(() => {
  const g = __game, s = g.session, P = __painted, w = g.world, [ox, oy] = P.origin;
  const centres = ${JSON.stringify(near)} === 'lamp' ? w.lamps.map((l) => [l.x / 16, l.y / 16]).filter((c) => Number.isFinite(c[0])) : ${JSON.stringify(near)} === 'camp' ? [[11, 13]] : [[g.bundle.instances['core/oak-trees#7'].x, g.bundle.instances['core/oak-trees#7'].y]];
  const sole = P.drawnSole(w.player)[1] - w.player.y;
  const grass = (x, y) => P.meadowAt((x - ox) * 4, (y - oy) * 4);
  const free = (x, y) => w.canWalk(s, x, y) && !P.inBlock((x + 0.5) * 64, (y + 0.5) * 64);
  const out = [];
  const seen = new Set();
  const far = ${near === 'lamp' ? 3 : 9};
  for (const [cx, cy] of centres) for (let y = Math.floor(cy) - far; y <= cy + far; y++) for (let x = Math.floor(cx) - far; x <= cx + far; x++) for (const d of [1, -1]) {
    const id = x + ',' + y + ',' + d;
    if (seen.has(id)) continue;
    seen.add(id);
    let ok = true;
    for (let k = 0; k < 5 && ok; k++) ok = free(x + d * k, y);
    if (!ok) continue;
    const foot = (y + 1) * 16 + sole;
    // the ground under her way, a tile at a time in eight steps: all grass on the first tile and a half, none on the last tile and a half, one change
    const row = [];
    for (let k = 0; k <= 32; k++) row.push(grass((x + 0.5 + d * k / 8) * 16, foot) ? 1 : 0);
    let turns = 0;
    for (let k = 1; k < row.length; k++) if (row[k] !== row[k - 1]) turns++;
    if (row.slice(0, 9).includes(0) || row.slice(-9).includes(1)) continue;
    out.push({ at: [x, y, d], turns, far: Math.hypot(x - cx, y - cy) });
  }
  return out.sort((a, b) => a.turns - b.turns || a.far - b.far).slice(0, 12);
})()`;

async function film(t: Take): Promise<void> {
  const browser = await Browser.launch();
  console.log(t.name, 'browser pid', (browser as unknown as { proc: { pid: number } }).proc.pid);
  try {
    const page = await browser.newPage(DESKTOP_1080);
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { let s = 123456789; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();` });
    await wake(page, local.url, 'core/west-bank', `&sky=clear&cloud=0${t.query ?? ''}`, t.race);
    const rend = String(await page.eval(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'n/a'; })()`));
    if (/swiftshader|llvmpipe|software/i.test(rend)) throw new Error('software renderer');
    await page.eval(`(() => { __painted.setMinuteFirstDay(${t.minute}); const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; return 1; })()`);
    await sleep(3000);
    await page.waitFor('window.__painted.deferredDone()', 'the land and its grass', 600_000, false);
    await closeBoxes(page);
    const rims = await page.eval<{ at: [number, number, number]; turns: number; far: number }[]>(RIMS(t.near));
    console.log(t.name, 'rims', JSON.stringify(rims));
    let rim: [number, number, number] | undefined;
    const face = (d: number): 'right' | 'left' => (d > 0 ? 'right' : 'left');
    for (const r of t.rim ? [{ at: t.rim }] : rims) {
      try { await teleport(page, r.at[0], r.at[1], { facing: face(r.at[2]), tries: 120 }); } catch (e) { console.log('rim', r.at.join(), String(e).slice(0, 160)); continue; }
      rim = r.at;
      break;
    }
    if (!rim) throw new Error('no rim beside which she stays');
    await sleep(1500);
    await closeBoxes(page);
    if (t.fire) {
      const lit = await page.eval<string | boolean>(`(() => { const g = __game, s = g.session, camp = g.bundle.camps['core/campfire'];
        for (const i of camp.inputs) s.state.player.bag[i.item] = (s.state.player.bag[i.item] ?? 0) + i.qty;
        const [x, y] = s.pos, no = [];
        for (const [a, b] of [[${-rim[2]}, 0], [${-rim[2]}, 1], [0, 1]]) { const r = s.act({ t: 'kindle', fire: [x + a, y + b], at: [x, y] }); if (r && r.ok === true) return true; no.push(String(r && r.error)); }
        return no.join(' | '); })()`);
      console.log(t.name, 'fire', lit);
      if (lit !== true) throw new Error('no fire: ' + lit);
      // the kindling itself holds her for some seconds; the film begins when it burns and she is free
      await sleep(2000);
      await page.waitFor('!__game.session.busy && __game.world.canControl(__game.session)', 'the fire to be kindled', 60_000);
      await sleep(2000);
      await closeBoxes(page);
    }
    if (t.lantern) { await page.eval(`(void __game.world.lightLantern(), 1)`); await sleep(1000); await closeBoxes(page); }
    // a box or a step of her own that is not over would hold her on the stepped clock
    let clear = 0;
    for (let i = 0; i < 60 && clear < 3; i++) { if (await page.eval<boolean>(`!!__game.world.canControl(__game.session)`)) clear++; else { clear = 0; await page.press('Enter'); } await sleep(300); }
    if (clear < 3) throw new Error('she is held');
    await sleep(3000);
    await page.eval(`(() => { let q = []; let v = performance.now(); performance.now = () => v; window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
      window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; return 1; })()`);
    const step = async (n: number): Promise<void> => { for (let i = 0; i < n; i++) await page.eval(`window.__step(${dt})`); };
    await step(FPS * 2);
    await page.eval(`(window.__painted.setMinuteFirstDay(${t.minute}), 1)`);
    await step(20);
    await page.eval(`(() => { const p = __game.painted, was = p.grassCut; window.__cut = null;
      p.grassCut = function (draw) { window.__cut = null; return was.call(this, draw && ((ctx, w, h) => { const rows = new Array(w).fill(h); const fill = ctx.fillRect;
        ctx.fillRect = function (x, y, a, b) { for (let c = x; c < x + a; c++) if (c >= 0 && c < w) rows[c] = Math.min(rows[c], y); return fill.call(this, x, y, a, b); };
        try { draw(ctx, w, h); } finally { delete ctx.fillRect; } window.__cut = rows; })); }; return 1; })()`);
    const raw = page as unknown as { send<R>(m: string, p?: object): Promise<R> };
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'medium', '-crf', '12', resolve(folder, `${t.name}.mp4`)], { stdio: ['pipe', 'inherit', 'inherit'] });
    ff.stdin.on('error', () => undefined);
    const ended = new Promise<number | null>((ok) => { ff.on('close', ok); ff.on('error', () => ok(-1)); });
    const rows: object[] = [];
    let n = 0;
    const READ = `(() => { const w = __game.world, P = __painted, c = w.cameras.main, p = w.player, [ox, oy] = P.origin, sole = P.drawnSole(p), k = w.pool ? w.pool.counters : {}, half = 6;
      const g = (d) => P.meadowAt((sole[0] - ox) * 4 + d, (sole[1] - oy) * 4) ? 1 : 0;
      return { x: p.x, y: p.y, sx: (sole[0] - c.worldView.x) * c.zoom, sy: (sole[1] - c.worldView.y) * c.zoom, zoom: c.zoom, sheet: p.texture.key, cell: p.frame.name, rise: P.riseOn ? P.riseOn(p) : null, grass: [g(-half), g(0), g(half)],
        cut: window.__cut ? window.__cut.join(' ') : '', wind: P.wind, held: w.canControl(__game.session) ? 0 : 1,
        n: { bodies: k.casters, kept: k.casterKept, shades: k.herFill, cast: k.herCast, castHer: k.herCastHer, reuse: k.herReuse, contacts: k.contactFill, boxes: k.fill, redraw: k.redraw, outlines: k.rasterLaid } }; })()`;
    interface Row { grass: [number, number, number]; x: number }
    const shoot = async (label: string): Promise<Row> => {
      await page.eval(`window.__step(${dt})`);
      const r = await page.eval<Row>(READ);
      rows.push({ f: n, label, ...r });
      const png = Buffer.from((await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })).data, 'base64');
      if (n % 60 === 0) writeFileSync(resolve(folder, `${t.name}.${String(n).padStart(4, '0')}.png`), png);
      if (!ff.stdin.write(png)) await new Promise((ok) => ff.stdin.once('drain', ok));
      n++;
      return r;
    };
    const stand = async (label: string, secs: number): Promise<void> => { for (let i = 0; i < Math.round(secs * FPS); i++) await shoot(label); };
    /** Walks until `done` says so (at most `most` seconds); returns whether it did. */
    const walk = async (label: string, d: number, most: number, done: (r: Row) => boolean): Promise<boolean> => {
      const key = d > 0 ? 'ArrowRight' : 'ArrowLeft';
      await page.key(key, 'keyDown');
      try { for (let i = 0; i < most * FPS; i++) if (done(await shoot(label))) return true; } finally { await page.key(key, 'keyUp'); }
      return false;
    };
    const [x0, y0, d] = rim;
    await stand('stands in the grass', t.wind ? 3 : 1);
    const start = ((await page.eval<Row>(READ)).x);
    const half = await walk('walks to the rim', d, 4, (r) => r.grass[0] !== r.grass[2]);
    await stand(half ? 'stands half in the grass' : 'stands (no rim met)', 1);
    await walk('walks out', d, 2.5, (r) => Math.abs(r.x - start) > 3.6 * 16);
    await stand('stands in the open', 0.6);
    await walk('walks back in', -d, 5, (r) => (r.x - start) * d <= 1);
    await stand('stands in the grass again', 1);
    if (t.oak) {
      // the place of the first film: beside the oak, facing it
      const oak = await page.eval<[number, number]>(`(() => { const o = __game.bundle.instances['core/oak-trees#7']; return [o.x + 1, o.y]; })()`);
      await page.eval(`(() => { const g = __game, s = g.session; s.pos = ${JSON.stringify(oak)}; s.state.player.at = ${JSON.stringify(oak)}; s.facing = 'left'; g.world.bind(s); return 1; })()`);
      await step(FPS);
      if (t.lantern) { await page.eval(`(void __game.world.lightLantern(), 1)`); await step(FPS); }
      await stand('stands by the oak', 1.5);
    }
    ff.stdin.end();
    console.log(t.name, 'frames', n, 'half', half, 'ffmpeg', await ended, 'from', x0, y0, d, 'errors', JSON.stringify(page.errors.slice(0, 5)));
    writeFileSync(resolve(folder, `${t.name}.json`), JSON.stringify({ take: t, rim, renderer: rend, mended, fps: FPS, rows }));
  } finally { await browser.close(); }
}

let bad = 0;
for (const t of takes) {
  try { await film(t); } catch (e) { bad++; console.error(t.name, 'FAILED', String(e).slice(0, 600)); }
}
local.server.close();
console.log('done', takes.length - bad, 'of', takes.length);
process.exit(bad ? 1 : 0);
