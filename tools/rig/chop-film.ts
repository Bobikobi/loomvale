/**
 * One-off on a rig branch, never merged: films of the built game whose sound and picture come from ONE clock. Every step is 1/60 s: the page's timers, its frames and its own
 * audio graph go forward by it together, then the picture is taken, so a slow machine changes neither the sound nor where it falls.
 * E2E_GPU=1 pnpm exec tsx tools/rigs/sound-film.ts <dist> <beside dist or -> OUT --scenes axe,night
 * axe: one felling at noon, music off, the proof: the blow must be heard in the finished clip.mp4 within 2 pictures of the frame it lands on.
 * night (#2035): from 8 tiles off to the camp's fire at 22:30 and out again, on both builds. strike, bag, sneak: the three scenes of rig/sound-take, for a build that has them.
 * OUT/<scene>/ours and today: clip.mp4 (1920 x 1080, 60 fps, sound), clip.meta.json, rec.json, sound.wav; axe also blow-*.png. Exit 0 and SOUND-FILM DONE = all bars held.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep, type Page } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { CAMERA_DEG } from '../src/clip-gate';
import { SETTLED } from '../src/painted-gate';
import { BUSY, SEEDED_RANDOM } from '../src/pixel-compare';
import { PNG } from '../node_modules/pngjs/lib/png.js';

const words = process.argv.slice(2);
const cut = words.indexOf('--scenes');
const wanted = cut < 0 ? process.env.LIGHTING ? ['rise', 'late'] : ['rise'] : words.splice(cut, 2)[1]!.split(',');
const [dist, beside, outdir] = words;
if (!dist || !beside || !outdir) { console.log('usage: tools/rigs/sound-film.ts <dist> <beside dist or -> <outdir> [--scenes axe,night,strike,bag,sneak]'); process.exit(2); }
const OUT = resolve(outdir);
const FPS = 60, dt = 1000 / FPS, RATE = 48_000, WARM = 10, LONGEST = 24;
const faults: string[] = [];

/**
 * Before the game's own code: its timers are kept in a list, and its AudioContext is an offline one that stands still between steps (suspended at the step's end, so its
 * currentTime, its ramps and its `ended` events are real). `__take()` hands timers, frames and clocks to the script; `__go(n)` steps n frames.
 */
const CLOCK = `(() => {
  const nSet = window.setTimeout.bind(window), nClr = window.clearTimeout.bind(window), perf0 = performance.now.bind(performance), date0 = Date.now.bind(Date);
  const list = new Map(); let id = 1e6, on = false, v = 0, calls = 0, d0 = 0;
  const now = () => (on ? v : perf0());
  const run = (e) => { if (!list.has(e.id)) return; if (e.every === undefined) list.delete(e.id); else { e.at = Math.max(e.at + e.every, on ? 0 : perf0()); if (!on) arm(e); }
    try { if (typeof e.cb === 'function') e.cb(...e.args); else (0, eval)(e.cb); } catch (x) { console.error(x); } };
  const arm = (e) => { e.native = nSet(() => run(e), Math.max(0, e.at - perf0())); };
  const add = (cb, ms, args, again) => { const wait = Math.max(0, Number(ms) || 0); const e = { id: ++id, cb, args, at: now() + wait, every: again ? Math.max(1, wait) : undefined }; list.set(e.id, e); if (!on) arm(e); return e.id; };
  window.setTimeout = (cb, ms, ...a) => add(cb, ms, a, false); window.setInterval = (cb, ms, ...a) => add(cb, ms, a, true);
  window.clearTimeout = window.clearInterval = (i) => { const e = list.get(i); if (e) { nClr(e.native); list.delete(i); } else nClr(i); };
  const auds = window.__auds = []; const Off = window.OfflineAudioContext;
  window.AudioContext = window.webkitAudioContext = function () {
    const off = new Off(2, ${RATE} * ${WARM + LONGEST + 4}, ${RATE}); const a = { off, t: 0 }; auds.push(a); a.ready = off.suspend(0); a.done = off.startRendering();
    const stub = () => Promise.resolve();
    return new Proxy(off, { get(t, k) { if (k === 'state') return 'running'; if (k === 'resume' || k === 'suspend' || k === 'close') return stub; const x = Reflect.get(t, k, t); return typeof x === 'function' ? x.bind(t) : x; },
      set(t, k, x) { return Reflect.set(t, k, x, t); } }); };
  const hear = async (ms) => { await Promise.all(auds.map(async (a) => { a.t += ms / 1000; const p = a.off.suspend(a.t); void a.off.resume(); await p; })); };
  let q = [];
  window.__take = async () => { await Promise.all(auds.map((a) => a.ready)); v = perf0(); d0 = date0() - v; on = true; for (const e of list.values()) nClr(e.native);
    performance.now = () => v + calls++ * 0.0005; Date.now = () => Math.floor(d0 + v + calls++ * 0.0005);
    window.requestAnimationFrame = (cb) => { q.push({ id: ++id, cb }); return id; }; window.cancelAnimationFrame = (i) => { q = q.filter((f) => f.id !== i); }; return auds.length; };
  window.__queued = () => q.length;
  window.__go = async (n) => { for (let i = 0; i < n; i++) { v += ${dt}; calls = 0;
      for (let k = 0; k < 5000; k++) { let e; for (const x of list.values()) if (x.at <= v && (!e || x.at < e.at)) e = x; if (!e) break; run(e); }
      const cbs = q; q = []; for (const f of cbs) f.cb(v); await hear(${dt}); } return auds.length ? auds[0].t : 0; };
  window.__sound = async (from, secs) => { for (const a of auds) void a.off.resume(); const bufs = await Promise.all(auds.map((a) => a.done)); const at = Math.round(from * ${RATE}), n = Math.round(secs * ${RATE}); const o = new Int16Array(n * 2);
    for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) { let s = 0; for (const b of bufs) s += b.getChannelData(c)[at + i] ?? 0; o[2 * i + c] = Math.max(-32768, Math.min(32767, Math.round(s * 32767))); }
    window.__pcm = new Uint8Array(o.buffer); return __pcm.length; };
})();`;

const js = (page: Page, body: string) => page.eval(`(() => { const g = __game, s = g.session, p = s.state.player, w = g.world; ${body}; return 1; })()`);
/** the clock to an hour of today or tomorrow, always forward */
const hour = (h: number) => `{ const d = g.bundle.params.day_length_ms, q = Math.floor(d / 2); let t = s.tick - ((s.tick + q) % d) + Math.round(${h} / 24 * d); if (t < s.tick) t += d; s.tick = t; }`;
const put = (x: number, y: number) => `s.pos = [${x}, ${y}]; p.at = [${x}, ${y}]; w.placePlayer(${x}, ${y})`;
const DONE_QUESTS = `p.quests = Object.fromEntries(Object.keys(g.bundle.quests).map((id) => [id, 'done']))`;

interface Row { x: number; y: number; prowl: number; chase: boolean; song: string; hits: number; asked: string; rain: number; thunders: number; maru: string; fx: number; fy: number; fire?: { stage: string; loop: boolean; loopH: number; loopW: number; tongue: boolean; tongueH: number; tongueW: number; disc: number; pool: number }; beds: Record<string, number> }
const LOOK = `(() => { const g = __game, s = g.session, a = g.sound.state(), w = g.world, c = w.cameras.main; return { x: s.pos[0], y: s.pos[1], prowl: a.beds.prowl, chase: s.state.player.chase != null, song: a.playing ? a.playing.state : '', hits: w.auto ? w.auto.hits : -1, asked: JSON.stringify(a.asked), rain: a.beds.rain, thunders: g.sound.thunders ?? 0, maru: String(((w.alive ?? []).find((m) => m.mind.id === 'core/elder') ?? {}).shown?.ref ?? ''),
  beds: a.beds, fire: (() => { const f = w.fires.get('own'); if (!f || !s.state.player.own) return undefined; return { stage: f.stage, loop: !!f.pvOn && !!f.pv?.visible, loopH: f.pv?.scaleY ?? 0, loopW: f.pv?.scaleX ?? 0, tongue: f.flame.visible, tongueH: f.flame.scaleY, tongueW: f.flame.scaleX, disc: f.nightLight.alpha, pool: f.light ? f.light.strength : f.glow ? f.glow.strength : -1 }; })(), fx: Math.round((w.player.x - c.worldView.x) * c.zoom), fy: Math.round((w.player.y - c.worldView.y) * c.zoom) }; })()`;
interface Take { page: Page; i: number; rows: Row[]; step: (n: number, until?: (r: Row) => boolean) => Promise<boolean>; hold: (key: string, n: number, until?: (r: Row) => boolean) => Promise<boolean> }
interface Scene { what: string; both?: boolean; before: string; warm?: number; hold?: string; act: (t: Take) => Promise<void>; judge?: (name: string, build: string, rows: Row[], dir: string) => string[] }

const sec = (s: number) => Math.round(s * FPS);
const TREE = 'core/oak-trees#6';
const FAR = 22, NEAR = 15, ROW = 14;
/** Where the loudest rise of a 48 kHz stereo sound lies in a span: each 4 ms window against the 60 ms before it. */
function onset(pcm: Buffer, from: number, to: number): { at: number; rise: number } {
  const W = Math.round(0.004 * RATE);
  const level = (a: number, n: number) => { let sum = 0; for (let i = Math.max(0, a); i < a + n; i++) sum += (pcm.readInt16LE(i * 4) / 32768) ** 2 + (pcm.readInt16LE(i * 4 + 2) / 32768) ** 2; return 10 * Math.log10(sum / n / 2 + 1e-10); };
  let best = { at: NaN, rise: -Infinity };
  // the FIRST window that stands 9 dB over what was before it; with none, the largest rise
  for (let a = Math.round(from * RATE); a + W < Math.min(to * RATE, pcm.length / 4); a += W) { const rise = level(a, W) - level(a - 15 * W, 15 * W); if (rise > best.rise) best = { at: a / RATE, rise }; if (rise >= 9) return { at: a / RATE, rise }; }
  return best;
}
const heardIn = (dir: string): Buffer => execFileSync('ffmpeg', ['-loglevel', 'error', '-i', join(dir, 'clip.mp4'), '-vn', '-f', 's16le', '-ar', String(RATE), '-ac', '2', '-'], { maxBuffer: 1 << 28 });

const AT = [33, 16] as const, BY = [34, 16] as const;
/** her fire's wood held at a share of a log (a real log always takes a fire to full): the stage it stands in */
const wood = (share: number) => `{ const o = s.state.player.own; if (o) o.until = s.tick + Math.round(${share} * o.log); }`;
const SCENES: Record<string, Scene> = {
  rise: {
    what: process.env.LIGHTING ? 'her own fire lit by night, at 22:00 (#2191)' : 'her own fire lit low, fed to steady, then to full, at 22:00 (#2191)', both: true,
    before: `document.getElementById('ui').style.visibility = 'hidden'; ${DONE_QUESTS}; p.own = null; p.hp = 100000; p.bag['core/log'] = 8; w.skyForce = 'clear'; ${hour(22)}; ${put(BY[0], BY[1])}; s.facing = 'left'; w.bind(s); w.nextWhisper = 1e15; g.sound.musicLevel(0); g.sound.musicLevel = () => {}; setInterval(() => { p.chase = null; p.hp = 100000; }, 40)`,
    act: async (t) => {
      await t.step(sec(1));
      await js(t.page, `window.__r = 'asked'; Promise.resolve(s.act({ t: 'kindle', fire: [${AT[0]}, ${AT[1]}], at: s.pos })).then((q) => { window.__r = q.ok ? 'lit' : q.error; })`);
      // the fire shows once her hands are done: its wood is held low until then
      let lit = -1;
      for (let k = 0; k < sec(6) && lit < 0; k++) {
        await js(t.page, wood(0.46));
        await t.step(1);
        if (t.rows.at(-1)!.fire?.stage && t.rows.at(-1)!.fire!.stage !== 'out') lit = t.i;
      }
      if (lit < 0) throw new Error(`no fire stands: ${await t.page.eval<string>('String(window.__r)')}`);
      console.log(`rise: lit at picture ${lit} (${(lit / FPS).toFixed(2)} s), ${await t.page.eval<string>('String(window.__r)')}`);
      if (process.env.LIGHTING) { await t.step(sec(7)); return; }
      await t.step(sec(3));
      await js(t.page, `${wood(0.72)}; const f = w.fires.get('own'); f.fedAt = s.tick`);
      await t.step(sec(3.5));
      await js(t.page, `window.__r = 'asked'; Promise.resolve(s.act({ t: 'feed', fire: 'own', item: 'core/log', at: s.pos })).then((q) => { window.__r = q.ok ? 'fed' : q.error; })`);
      await t.step(sec(4));
      console.log('rise: the last log', await t.page.eval<string>('String(window.__r)'));
    },
    judge: (_n, build, rows) => {
      const at: string[] = [];
      rows.forEach((r, i) => { const [a, b] = [rows[i - 1]?.fire?.stage, r.fire?.stage]; if (i && a !== b) at.push(`${i} ${a ?? 'none'}>${b}`); });
      console.log(`rise/${build}: stages ${at.join(', ')}`);
      const seen = rows.map((r) => r.fire?.stage);
      return (process.env.LIGHTING ? ['low'] : ['low', 'steady', 'full']).filter((q) => !seen.includes(q)).map((q) => `never ${q}`);
    },
  },
  // the fire stands in the state a moment after the quarter-second look at the fires, with no event: her lantern is out before the fire is noticed
  late: {
    what: 'her own fire by night, noticed only at the next look at the fires', both: true,
    before: '',
    act: async (t) => {
      await t.step(sec(1));
      for (let k = 0; k < 40 && (await t.page.eval<number>('__game.world.refreshIn')) < 220; k++) await t.step(1);
      console.log(`late: own set at picture ${t.i}, next look in ${await t.page.eval<number>('__game.world.refreshIn')} ms`);
      await js(t.page, `const log = window.__game.world.b.params.fire.log_ms; s.state.player.own = { at: [${AT[0]}, ${AT[1]}], lit: s.tick, until: s.tick + Math.round(0.46 * log), log }`);
      await t.step(sec(3));
    },
    judge: (_n, build, rows) => { const i = rows.findIndex((r) => r.fire?.stage && r.fire.stage !== 'out'); console.log(`late/${build}: noticed at picture ${i}`); return i < 0 ? ['no fire'] : []; },
  },
};
SCENES.late!.before = SCENES.rise!.before;
SCENES.chop = {
  what: 'a felling with the see-through window open from before the first blow', both: true, warm: 3,
  before: `document.getElementById('ui').style.visibility = 'hidden'; p.hp = 100000; p.bag['core/axe'] = 1; w.skyForce = 'clear'; s.pos = [12, 23]; p.at = [12, 23]; s.facing = 'left'; w.dropWork(); w.placePlayer(${784 / 64 - 0.5}, ${1532 / 64 - 0.5}); w.faceFrame(); __painted.setMinute(720); setInterval(() => { p.chase = null; p.hp = 100000; }, 40)`,
  act: async (t) => {
    const see = (): Promise<string> => t.page.eval<string>(`(() => { const P = __painted, w = __game.world, u = w.nodes.get('core/oak-trees#11'); return JSON.stringify({ hid: P.hidden.now, open: [...P.seeMasks].map(([q, m]) => [([...w.nodes].find(([, z]) => z === q) ?? ['piece'])[0], +m.k.toFixed(2)]), tree: u ? [u.visible, +u.angle.toFixed(1), u.texture.key.split('/').pop()] : null }); })()`);
    const unread = `(() => { const P = __painted, p = __game.world.player; let n = 0; P.sprites.forEach((q, i) => { const o = P.spriteObj[i]; if (o && q.visible && Math.abs(q.x - p.x) < 60 && Math.abs(q.y - p.y) < 80 && !P.pieceAlpha.get(o.i)) n++; }); return n; })()`;
    for (let i = 0; i < 400 && (await t.page.eval<number>(unread)) > 0; i++) { await sleep(500); await t.page.eval('__go(1)'); }
    await t.page.eval('__go(60)');
    console.log('CHOP before', await see(), 'unread', await t.page.eval<number>(unread));
    await js(t.page, `w.startWork('core/oak-trees#11')`);
    let last = '', from = 0;
    for (let k = 0; k < 300; k++) {
      await t.step(1);
      const now = `${await t.page.eval<string>(`__game.world.player.texture.key.split('/').pop()`)} ${await see()}`;
      if (now !== last) { if (last) console.log(`CHOP ${from}-${k - 1} ${last}`); last = now; from = k; }
      if (k % 6 === 0) console.log('POSE', k, await t.page.eval<string>(`String(__game.world.player.frame.name)`));
    }
    console.log(`CHOP ${from}-299 ${last}`);
  },
};

async function bytes(page: Page, n: number): Promise<Buffer> {
  const got: Buffer[] = [];
  for (let i = 0; i < n; i += 600_000) got.push(Buffer.from(await page.eval<string>(`(() => { let t = ''; const a = __pcm.subarray(${i}, ${i + 600_000}); for (let k = 0; k < a.length; k += 8192) t += String.fromCharCode(...a.subarray(k, k + 8192)); return btoa(t); })()`), 'base64'));
  return Buffer.concat(got);
}

/** The share of her drawing seen at this stopped moment: drawn with her and without her (clip-gate-seen.ts). */
async function seenShare(page: Page): Promise<number> {
  const shot = async (vis: boolean): Promise<PNG> => {
    await page.eval(`(() => { const g = __game.world.game, q = __game.world.player; q.visible = ${vis}; g.renderer.preRender(); g.scene.render(g.renderer); g.renderer.postRender(); return 1; })()`);
    return PNG.sync.read(Buffer.from((await page.send<{ data: string }>('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  };
  const box = await page.eval<{ l: number; t: number; w: number; h: number; ink: number }>(`(() => { const w = __game.world, c = w.cameras.main, v = c.worldView, q = w.player, z = c.zoom, f = q.frame, k = document.createElement('canvas'); k.width = f.cutWidth; k.height = f.cutHeight; const x = k.getContext('2d'); x.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight); const d = x.getImageData(0, 0, k.width, k.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 128) n++;
    const W = q.displayWidth * z, H = q.displayHeight * z; return { l: (q.x - v.x) * z - W * q.originX, t: (q.y - v.y) * z - H * q.originY, w: W, h: H, ink: n * (W / k.width) * (H / k.height) }; })()`);
  const [off, on] = [await shot(false), await shot(true)];
  let n = 0;
  for (let y = Math.max(0, Math.floor(box.t)); y < Math.min(on.height, box.t + box.h); y++) for (let q = Math.max(0, Math.floor(box.l)); q < Math.min(on.width, box.l + box.w); q++) {
    const j = (y * on.width + q) * 4;
    if (Math.abs(on.data[j]! - off.data[j]!) + Math.abs(on.data[j + 1]! - off.data[j + 1]!) + Math.abs(on.data[j + 2]! - off.data[j + 2]!) > 12) n++;
  }
  return Number((n / box.ink).toFixed(3));
}

async function film(browser: Browser, url: string, name: string, build: 'ours' | 'today'): Promise<void> {
  const scene = SCENES[name]!, t0 = Date.now(), dir = join(OUT, name, build);
  mkdirSync(dir, { recursive: true });
  const page = await browser.newPage(DESKTOP_1080);
  const frames = mkdtempSync(join(import.meta.dirname, 'frames-'));
  try {
    for (const source of [SEEDED_RANDOM, CLOCK]) await page.send('Page.addScriptToEvaluateOnNewDocument', { source });
    await wake(page, url, 'core/west-bank', `&sky=clear&cloud=0&hold=clock${scene.hold ?? ''}`);
    const renderer = await page.eval<string>(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'no webgl'; })()`);
    if (!process.env.SOFT && /swiftshader|llvmpipe|no webgl/i.test(renderer)) throw new Error(`no graphics card draws here: ${renderer}`);
    await page.waitFor('window.__painted.deferredDone()', 'the land', 600_000, false);
    await closeBoxes(page);
    // the clock is held while the land comes in, at the scene's own hour
    await js(page, `${scene.before}; __painted.frozenTick = s.tick; __painted.litMinute = -1`);
    // the place's own land comes in with the clock still the machine's
    const end = Date.now() + 900_000;
    for (let calm = 0; calm < 4; ) {
      if (Date.now() > end) throw new Error('the land did not settle in four minutes');
      await sleep(500);
      calm = (await page.eval<boolean>(SETTLED)) && (await page.eval<number>(BUSY)) === 0 ? calm + 1 : 0;
    }
    await closeBoxes(page);
    if (!(await page.eval<number>('__auds.length'))) throw new Error('the game made no sound graph');
    await page.eval('__take()');
    await page.waitFor('__queued() > 0', "the game's frame to come into the script's hands", 60_000);
    await js(page, `__painted.hold.delete('clock')`);
    for (let i = 0; i < sec(scene.warm ?? WARM); i += 20) await page.eval('__go(20)');
    const from = await page.eval<number>('__auds[0].t');
    const rows: Row[] = [];
    const t: Take = {
      page, i: 0, rows,
      step: async (n, until) => {
        for (let k = 0; k < n; k++) {
          if (t.i >= sec(LONGEST)) throw new Error('the scene is longer than its sound');
          await page.eval('__go(1)');
          if (process.env.SOFT && t.i % 8) { t.i++; rows.push(await page.eval<Row>(LOOK)); continue; }
          const { data } = await page.send<{ data: string }>('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
          writeFileSync(join(frames, `${String(t.i++).padStart(4, '0')}.png`), Buffer.from(data, 'base64'));
          const r = await page.eval<Row>(LOOK);
          rows.push(r);
          if (until?.(r)) return true;
        }
        return false;
      },
      hold: async (key, n, until) => { await page.key(key, 'keyDown'); const got = await t.step(n, until); await page.key(key, 'keyUp'); return got; },
    };
    const seen: { frame: number; share: number }[] = [];
    const measure = async (): Promise<void> => { seen.push({ frame: Math.max(0, t.i - 1), share: await seenShare(page) }); };
    const plain = t.step;
    const marks = (process.env.LIGHTING ? [0.5, 5, 9] : [0.5, 6, 11]).map(sec);
    t.step = async (n2, until) => { for (let k = 0; k < n2; k++) { const got = await plain(1, until); if (marks.includes(t.i)) await measure(); if (got) return true; } return false; };
    if (process.env.SOFT) { t.step = plain; await scene.act(t); execFileSync('cp', ['-r', `${frames}/.`, dir]); return; }
    await scene.act(t);
    const n = t.i, pcm = await bytes(page, await page.eval<number>(`__sound(${from}, ${n / FPS})`));
    const raw = join(frames, 'sound.raw');
    writeFileSync(raw, pcm);
    const pcmIn = ['-f', 's16le', '-ar', String(RATE), '-ac', '2', '-i', raw];
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...pcmIn, join(dir, 'sound.wav')]);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, '%04d.png'), ...pcmIn, '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv420p', '-c:v', 'libx264', '-crf', '16',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', join(dir, 'clip.mp4')]);
    const loud: number[] = [];
    for (let at = 0; at + RATE <= pcm.length; at += RATE) { let sum = 0; for (let i = at; i < at + RATE; i += 2) sum += (pcm.readInt16LE(i) / 32768) ** 2; loud.push(Math.round(100 * Math.log10(sum / (RATE / 2) + 1e-12)) / 10); }
    if (Math.max(...loud) < -60) faults.push(`${name}/${build}: silent`);
    const blow = name === 'axe' ? rows.findIndex((r) => r.hits >= 1) : -1;
    if (blow >= 0) for (let d = -3; d <= 3; d++) execFileSync('cp', [join(frames, `${String(blow + d).padStart(4, '0')}.png`), join(dir, `blow${d < 0 ? d : `+${d}`}.png`)]);
    writeFileSync(join(dir, 'clip.meta.json'), JSON.stringify({ body: 'none', sky: 'clear', elev_deg: CAMERA_DEG, art_px_scale: 1, fps: FPS, compare: `${build === 'today' ? 'develop before the change' : 'the change'}: ${scene.what}; picture and sound on one stepped clock, true size; the clip is about the fire`, figure_seen: seen, subject_feet_px: [0, n >> 1, n - 1].map((frame) => ({ frame, x: rows[frame]!.fx, y: rows[frame]!.fy })) }));
    writeFileSync(join(dir, 'rec.json'), JSON.stringify({ renderer, fps: FPS, frames: n, loud_dbfs_quarter_s: loud, rows, errors: page.errors.slice(0, 6) }));
    faults.push(...(scene.judge?.(name, build, rows, dir) ?? []).map((f) => `${name}/${build}: ${f}`));
    console.log(`${name}/${build}: ${(n / FPS).toFixed(1)} s of film, loudest ${Math.max(...loud)} dB, took ${Math.round((Date.now() - t0) / 1000)} s, page errors ${page.errors.length}, ${renderer}`);
  } finally {
    rmSync(frames, { recursive: true, force: true });
    page.close();
  }
}

for (const s of wanted) if (!SCENES[s]) { console.log(`no scene '${s}'`); process.exit(2); }
mkdirSync(OUT, { recursive: true });
const browser = await Browser.launch();
try {
  for (const [build, d] of [['ours', dist], ['today', beside]] as const) {
    if (d === '-') continue;
    const local = await serve(resolve(d));
    // one scene that breaks does not take the others with it
    for (const name of wanted) if (build === 'ours' || SCENES[name]!.both) try { await film(browser, local.url, name, build); } catch (e) { faults.push(`${name}/${build}: ${String(e)}`); console.log(`MISSED ${name}/${build}: ${String(e)}`); }
    local.server.close();
  }
} finally {
  await browser.close();
}
for (const f of faults) console.log('WRONG', f);
console.log(faults.length ? 'SOUND-FILM FAILED' : 'SOUND-FILM DONE');
process.exit(faults.length ? 1 : 0);
