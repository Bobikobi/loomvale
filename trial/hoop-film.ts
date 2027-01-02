process.env.FROM ??= '1380'; process.env.CALM ??= '1';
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
import { Browser, sleep, type Page } from '../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../game/e2e/frame-probe';
import { PNG } from '../tools/node_modules/pngjs/lib/png.js';
import { DESKTOP_1080 } from '../game/e2e/viewports';
import { CAMERA_DEG } from '../tools/src/clip-gate';
import { SETTLED } from '../tools/src/painted-gate';
import { BUSY, SEEDED_RANDOM } from '../tools/src/pixel-compare';

const words = process.argv.slice(2);
const cut = words.indexOf('--scenes');
const wanted = cut < 0 ? ['hoop', 'ruins'] : words.splice(cut, 2)[1]!.split(',');
const [dist, beside, outdir] = words;
if (!dist || !beside || !outdir) { console.log('usage: tools/rigs/sound-film.ts <dist> <beside dist or -> <outdir> [--scenes axe,night,strike,bag,sneak]'); process.exit(2); }
const OUT = resolve(outdir);
const FPS = 60, dt = 1000 / FPS, RATE = 48_000, WARM = 14, LONGEST = 32;
const faults: string[] = [];

/**
 * Before the game's own code: its timers are kept in a list, and its AudioContext is an offline one that stands still between steps (suspended at the step's end, so its
 * currentTime, its ramps and its `ended` events are real). `__take()` hands timers, frames and clocks to the script; `__go(n)` steps n frames.
 */
const CLOCK = `(() => {
  window.__errs = []; window.addEventListener('error', (e) => { if (__errs.length < 5) __errs.push(String(e.error && e.error.stack || e.message)); }); { const ce = console.error.bind(console); console.error = (...a) => { if (__errs.length < 5) __errs.push(a.map((x) => String(x && x.stack || x)).join(' ')); ce(...a); }; }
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

interface Row { cracks: { kind: string; gain: number; sparks: number }[]; wood: number; wind: number; rainNow: number; minute: number; x: number; y: number; prowl: number; chase: boolean; song: string; hits: number; asked: string; rain: number; thunders: number; maru: string; fx: number; fy: number; fire: { x: number; y: number } }
const LOOK = `(() => { const g = __game, s = g.session, a = g.sound.state(), w = g.world, c = w.cameras.main; return { x: s.pos[0], y: s.pos[1], cracks: (window.__cracks ?? []).splice(0), wood: Math.max(0, ((s.state.player.own?.until ?? s.tick) - s.tick) / g.bundle.params.fire.log_ms), wind: w.air.now.wind.strength, rainNow: w.air.now.rain, minute: __painted.minuteNow(), prowl: a.beds.prowl, chase: s.state.player.chase != null, song: a.playing ? a.playing.state : '', hits: w.auto ? w.auto.hits : -1, asked: JSON.stringify(a.asked), rain: a.beds.rain, thunders: g.sound.thunders ?? 0, maru: String(((w.alive ?? []).find((m) => m.mind.id === 'core/elder') ?? {}).shown?.ref ?? ''),
  fire: (() => { const o = [...w.fires.values()].find((f) => f.stage !== 'out' && f.wild) ?? { spr: w.player }; return { x: Math.round((o.spr.x - c.worldView.x) * c.zoom), y: Math.round((o.spr.y - c.worldView.y) * c.zoom) }; })(), fx: Math.round((w.player.x - c.worldView.x) * c.zoom), fy: Math.round((w.player.y - c.worldView.y) * c.zoom) }; })()`;
interface Take { page: Page; i: number; rows: Row[]; step: (n: number, until?: (r: Row) => boolean) => Promise<boolean>; hold: (key: string, n: number, until?: (r: Row) => boolean) => Promise<boolean> }
interface Scene { what: string; both?: boolean; before: string; warm?: number; hold?: string; act: (t: Take) => Promise<void>; judge?: (name: string, build: string, rows: Row[], dir: string) => string[] }

const sec = (s: number) => Math.round(s * FPS);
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

const [PX, PY] = (process.env.AT ?? '17,14').split(',').map(Number) as [number, number];
const PHONE = process.env.SHAPE === 'phone';
const SECS = Number(process.env.SECS ?? 26), FEED = Number(process.env.FEED ?? 13);
/** she stands at AT, the land's mist is open, no words are drawn, the music is off, wood is in the bag */
const PLACE = `document.getElementById('ui').style.visibility = 'hidden'; ${DONE_QUESTS}; p.own = null; p.hp = 100000; ${put(PX, PY)}; s.report(s.pos, false, 'walk'); s.facing = '${process.env.FACE ?? 'up'}';
  { const pk = g.bundle.pockets[p.pocket]; pk.pocket = pk.pocket_grown = 60; const ms = w.mistShown ?? Object.values(w).find((o) => o && o.mistShown instanceof Map).mistShown; for (const k of [...ms.keys()]) ms.set(k, 60); }
  for (const c of g.bundle.camps['core/campfire'].inputs) p.bag[c.item] = c.qty + 2; p.bag['core/log'] = 6; w.nextWhisper = 1e15; w.bind(s); g.sound.musicLevel(0); g.sound.musicLevel = () => {}`;
/** The evening (or the one of DAY) whose own air blows the most without rain, read from the game's own sky: 18:35 to 19:05. */
const EVENING = `(() => { const g = __game, s = g.session, a = g.world.air, D = g.bundle.params.day_length_ms, all = window.__fronts = []; const at = (d, m) => { const tick = Math.round(d * D + ((m - 720) / 1440) * D);
    a.read({ tick, pos: s.pos, sky: () => s.skyOn ? s.skyOn(d, s.pos) : s.sky(), state: s.state }); const n = a.now; return [n.wind.strength, n.rain, n.cloud, n.wind.gustiness, n.wet, n.gloom].map((v) => +v.toFixed(2)); };
  for (let d = 1; d < 400; d++) { const r = [${Number(process.env.FROM ?? 1115)}, ${Number(process.env.FROM ?? 1115) + 15}, ${Number(process.env.FROM ?? 1115) + 30}].map((m) => at(d, m)); if (${process.env.RAIN ? 'r.some((v) => v[1] < 0.35)' : 'r.some((v) => v[1] > 0.02)'}) continue; all.push({ day: d, r, wind: r[1][0], side: a.now.wind.direction, tick: Math.round(d * D + ((${Number(process.env.FROM ?? 1115)} - 720) / 1440) * D) }); }
  all.sort((x, y) => ${process.env.CALM ? 'x.wind - y.wind' : 'y.wind - x.wind'}); return all.find((x) => x.day === ${Number(process.env.DAY ?? -1)}) ?? all[0] ?? null; })()`;

const TOP = Number(process.env.TOP ?? 9), STEP = Number(process.env.STEP ?? 11);
const OWN = `; p.bag['core/torch'] = 1; p.worn.hand = 'core/torch'; p.torchLit = 'core/torch'; delete p.bag['core/log']; w.refresh()`, BRANCH = `; p.worn.hand = 'core/burning-branch'; p.torchLit = 'core/burning-branch'; p.branchUntil = 1e15; w.refresh()`;
const HOOP = (before: string, low = PY): Scene => ({ what: 'she hangs her torch on the town wall on the way in and takes a burning branch from it on the way out', before,
    act: async (t) => {
      const ACT = `(() => { const g = __game, s = g.session, w = g.world, u = g.ui; return JSON.stringify({ at: s.pos, kat: s.state.player.at, body: [w.body?.x, w.body?.y], hand: s.state.player.worn.hand, lit: s.state.player.torchLit, hoops: [...(w.torchHoops?.shown ?? [])].map(([k, h]) => [k.slice(-5), h.cell.visible, h.cell.frame.name]), blocking: u.blocking, layers: [...u.layers].map((l) => ((l.el?.className ?? '') + ' ' + (l.el?.textContent ?? '')).slice(0, 160)), busy: s.busy, hop: !!w.hop, falling: !!w.falling, held: !!w.wakeHeld, chase: !!s.state.player.chase, toast: [...document.querySelectorAll('.toast')].map((e) => e.textContent).join('|').slice(0, 200) }); })()`;
      const say = async (w: string) => { console.log('hoop', w, t.i, await t.page.eval<string>(ACT)); writeFileSync(join(OUT, `${w.replace(/ /g, '-')}.png`), Buffer.from((await t.page.send<{ data: string }>('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
      await t.page.eval('(__game.ui.morning = undefined, 1)'); await t.step(sec(1)); await say('start');
      await t.hold('ArrowUp', sec(1)); await say('one second up'); await t.hold('ArrowUp', sec(5), (r) => r.y <= TOP); await t.step(sec(1.6)); await say('in town');
      const open = `__game.ui.layers.length`; for (let k = 0; k < 12 && await t.page.eval<number>(open); k++) { await t.hold('Enter', 3); await t.step(12); } console.log('layers left', await t.page.eval<number>(open)); await t.step(sec(0.5));
      await t.hold('ArrowDown', sec(1), (r) => r.y >= STEP); await say('one second down'); await t.hold('ArrowDown', sec(3), (r) => r.y >= STEP); await t.step(sec(0.7)); await say('on the stair');
      await t.hold('Space', 6); await t.step(sec(1.6)); await say('after the press');
      await t.hold('ArrowDown', sec(4), (r) => r.y >= low); await t.step(sec(1.8)); await say('out');
    } });
/** every drawn thing whose box meets the ground below and right of her feet: what shows there for two frames and is gone */
const BY_FEET = `(() => { const w = __game.world, q = w.player, f = [q.x, q.y], out = []; const walk = (list, by) => { for (const o of list) { if (!o.visible) continue; if (o.list && o.type === 'Container') { walk(o.list, by + '/' + (o.name || 'box')); continue; }
  let b; try { b = o.getBounds?.(); } catch { b = undefined; } const id = [by, o.type, o.name || '', o.texture?.key ?? '', o.frame?.name ?? ''].join(' ');
  if (!b) { out.push([id, 'no box']); continue; } if (b.right < f[0] - 12 || b.x > f[0] + 50 || b.bottom < f[1] + 6 || b.y > f[1] + 34) continue;
  out.push([id, +(b.x - f[0]).toFixed(1), +(b.y - f[1]).toFixed(1), +b.width.toFixed(1), +b.height.toFixed(1), +(o.rotation ?? 0).toFixed(2), +(o.alpha ?? 1).toFixed(2), +(o.depth ?? 0).toFixed(2)]); } }; walk(w.children.list, 'w'); return [q.texture.key, q.frame.name, q.x, q.y, out]; })()`;
const SCENES: Record<string, Scene> = {
  hoop: HOOP(PLACE + BRANCH),
  ruins: HOOP(`${PLACE}; ${put(23, 12)}; s.report(s.pos, false, 'walk')` + OWN, 13),
  crowns: { what: 'bushes and small oaks by day in the wind, nobody walks', both: true, hold: ',nofog', before: PLACE,
    act: async (t) => {
      const C = `(() => { const p = __painted, m = [...(p.meshes?.values() ?? [])].filter((b) => b.drawn); const q = m.reduce((a, b) => a + b.geometry.vertices.length / (b.geometry.edges ? 16 : 8), 0); return JSON.stringify({ all: p.meshes?.size, drawn: m.length, quads: q, sheets: __game.world.textures.getTextureKeys().filter((k) => k.includes('clumpmesh')).map((k) => { const i = __game.world.textures.get(k).source[0]; return [i.width, i.height]; }) }); })()`;
      console.log('counts', await t.page.eval<string>(C)); await t.step(sec(SECS)); console.log('counts', await t.page.eval<string>(C)); } },
  mask: { what: 'she walks behind a small oak that leans in the wind: the window opens over it and closes again', both: true, hold: ',nofog', before: PLACE,
    act: async (t) => {
      const S = `(() => { const p = __painted; return JSON.stringify({ at: __game.session.pos, l: p.leaners.filter((l) => p.seeMasks.has(l.spr)).map((l) => [l.o.i, l.o.kind, l.shown, !!l.mesh]) }); })()`;
      let last = '';
      const see = async () => { const v = await t.page.eval<string>(S); if (v !== last) console.log('mask', t.i, last = v); };
      const key = process.env.KEY ?? 'ArrowRight', back = process.env.BACK ?? 'ArrowLeft';
      await t.step(sec(0.5));
      for (let k = 0; k < 24; k++) { const got = await t.hold(key, 5, (r) => r.x >= Number(process.env.FAR ?? 35)); await see(); if (got) break; }
      for (let k = 0; k < 15; k++) { await t.step(6); await see(); }
      for (let k = 0; k < 24; k++) { const got = await t.hold(back, 5, (r) => r.x <= Number(process.env.NEAR ?? 33)); await see(); if (got) break; }
      await t.step(sec(0.5));
    } },
  fire: {
    what: 'evening going to dark by her own fire: a log is fed about the middle and a wind rises', both: true, hold: ',nofog', before: PLACE,
    act: async (t) => {
      await t.step(sec(FEED));
      await js(t.page, `void g.ui.feed('own')`);
      await t.step(sec(SECS - FEED));
    },
    judge: (_n, _b, rows, dir) => {
      const bad: string[] = [], pcm = heardIn(dir), off: number[] = [];
      rows.forEach((r, i) => { if (!r.cracks.some((c) => c.sparks > 0)) return; const o = onset(pcm, i / FPS - 0.05, i / FPS + 0.09); if (o.rise >= 9) off.push((o.at - i / FPS) * FPS); });
      const all = rows.reduce((n, r) => n + r.cracks.filter((c) => c.sparks > 0).length, 0), most = Math.max(0, ...off.map(Math.abs));
      const line = `cracks with sparks ${all}, heard apart ${off.length}, at most ${most.toFixed(2)} pictures from their sparks; wood ${rows[0]!.wood.toFixed(2)} logs at first, ${rows.at(-1)!.wood.toFixed(2)} at last; wind ${rows.filter((_, i) => i % 120 === 0).map((r) => r.wind.toFixed(2)).join(' ')}; rain at most ${Math.max(...rows.map((r) => r.rainNow)).toFixed(2)}; clock ${Math.round(rows[0]!.minute)} to ${Math.round(rows.at(-1)!.minute)}`;
      console.log(line); writeFileSync(join(dir, 'proof.txt'), `${line}\n`);
      if (!off.length) bad.push('no crack is heard apart'); else if (most > 2) bad.push(`a crack is ${most.toFixed(2)} pictures from its sparks`);
      if (rows.some((r) => r.song !== '')) bad.push('music plays');
      if (rows.some((r) => r.chase)) bad.push('something hunts her');
      if (!(rows.at(-1)!.wood > rows[0]!.wood)) bad.push('no log was fed');
      return bad;
    },
  },
};

async function seenShare(page: any): Promise<number> {
  const shot = async (vis: boolean): Promise<PNG> => {
    await page.eval(`(() => { const g = __game.world.game, q = __game.world.player; q.visible = ${vis}; g.renderer.preRender(); g.scene.render(g.renderer); g.renderer.postRender(); return 1; })()`);
    return PNG.sync.read(Buffer.from((await page.send<{ data: string }>('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  };
  const box = await page.eval(`(() => { const w = __game.world, c = w.cameras.main, v = c.worldView, q = w.player, z = c.zoom, f = q.frame, k = document.createElement('canvas'); k.width = f.cutWidth; k.height = f.cutHeight; const x = k.getContext('2d'); x.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight); const d = x.getImageData(0, 0, k.width, k.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 128) n++;
    const W = q.displayWidth * z, H = q.displayHeight * z; return { l: (q.x - v.x) * z - W * q.originX, t: (q.y - v.y) * z - H * q.originY, w: W, h: H, ink: n * (W / k.width) * (H / k.height) }; })()`);
  const [off, on] = [await shot(false), await shot(true)];
  let n = 0;
  for (let y = Math.max(0, Math.floor(box.t)); y < Math.min(on.height, box.t + box.h); y++) for (let q = Math.max(0, Math.floor(box.l)); q < Math.min(on.width, box.l + box.w); q++) {
    const j = (y * on.width + q) * 4;
    if (Math.abs(on.data[j]! - off.data[j]!) + Math.abs(on.data[j + 1]! - off.data[j + 1]!) + Math.abs(on.data[j + 2]! - off.data[j + 2]!) > 12) n++;
  }
  return Number((n / box.ink).toFixed(3));
}

async function bytes(page: Page, n: number): Promise<Buffer> {
  const got: Buffer[] = [];
  for (let i = 0; i < n; i += 600_000) got.push(Buffer.from(await page.eval<string>(`(() => { let t = ''; const a = __pcm.subarray(${i}, ${i + 600_000}); for (let k = 0; k < a.length; k += 8192) t += String.fromCharCode(...a.subarray(k, k + 8192)); return btoa(t); })()`), 'base64'));
  return Buffer.concat(got);
}

async function film(browser: Browser, url: string, name: string, build: 'ours' | 'today'): Promise<void> {
  const scene = SCENES[name]!, t0 = Date.now(), dir = join(OUT, name, build);
  mkdirSync(dir, { recursive: true });
  const page = await browser.newPage(PHONE ? { width: 1080, height: 1920, mobile: false } : DESKTOP_1080);
  const frames = mkdtempSync(join(import.meta.dirname, 'frames-'));
  try {
    for (const source of [SEEDED_RANDOM, CLOCK]) await page.send('Page.addScriptToEvaluateOnNewDocument', { source });
    await wake(page, url, 'core/west-bank', `&cloud=own${scene.hold ? `&hold=${scene.hold.replace(/^,/, '')}` : ''}`);
    const renderer = await page.eval<string>(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'no webgl'; })()`);
    if (/swiftshader|llvmpipe|no webgl/i.test(renderer)) throw new Error(`no graphics card draws here: ${renderer}`);
    await page.waitFor('window.__painted.deferredDone()', 'the land', 600_000, false);
    await closeBoxes(page);
    // the clock is held while the land comes in, at the scene's own hour
    const asked = await page.eval<string>('location.search'); console.log('page', asked); await js(page, `__painted.hold.add('clock')`);
    await js(page, `${scene.before}; __painted.frozenTick = s.tick; __painted.litMinute = -1`);
    // the place's own land comes in with the clock still the machine's
    const end = Date.now() + 240_000;
    for (let calm = 0; calm < 4; ) {
      if (Date.now() > end) throw new Error('the land did not settle in four minutes');
      await sleep(500);
      calm = (await page.eval<boolean>(SETTLED)) && (await page.eval<number>(BUSY)) === 0 ? calm + 1 : 0;
    }
    await closeBoxes(page);
    const front = await page.eval<{ day: number; tick: number } | null>(EVENING);
    if (process.env.LIST) { console.log('fronts', JSON.stringify(await page.eval('__fronts.slice(0, 25)'))); throw new Error('listed'); }
    if (!front) throw new Error('no front comes in the evening');
    console.log('front', JSON.stringify(front));
    const start = Math.round(front.tick - 1000 * Number(process.env.LEAD ?? 0));
    if (process.env.PLACES) {
      console.log('places', await page.eval<string>(`(async () => { const g = __game, s = g.session, p = s.state.player, b = g.bundle; const inst = Object.values(b.instances).map((i) => [i.x, i.y]); const props = b.map.props.map((q) => [q.x + q.w / 2 - 0.5, q.y + q.h / 2 - 0.5, q.id ?? q.kind ?? q.sprite]);
        const out = []; const keep = JSON.stringify(p.bag); for (let y = 2; y < b.map.height - 2; y++) for (let x = 2; x < b.map.width - 2; x++) { const near = Math.min(...inst.map(([a, c]) => Math.hypot(a - x, c - y)), ...props.map(([a, c]) => Math.hypot(a - x, c - y)));
          if (near < 1.6) continue; { const p = s.state.player; p.own = null; p.chase = null; p.bag = JSON.parse(keep); p.at = [x - 1, y]; } s.pos = [x - 1, y]; const r = await s.act({ t: 'kindle', fire: [x, y], at: [x - 1, y] }); if (r.ok) out.push([x, y, +near.toFixed(1), inst.filter(([a, c]) => Math.abs(a - x) < 5 && Math.abs(c - y) < 3.2).length]); }
        out.sort((q, r) => r[2] - q[2]); return b.map.width + 'x' + b.map.height + ' ' + out.length + ' ' + JSON.stringify(out.slice(0, 60)); })()`));
      return;
    }
    // the land is laid at the film's own hour, with the wood as it stands when the film begins
    const wood = Number(process.env.WOOD ?? 0.75);
    await js(page, `s.tick = ${start - 1000 * (scene.warm ?? WARM)}; void ${wood}; __painted.frozenTick = s.tick; __painted.litMinute = -1; w.refresh(); window.__cracks = []; { const f0 = g.sound.fireCrack; g.sound.fireCrack = (where, e) => { __cracks.push({ kind: e.kind, gain: e.gain, sparks: e.sparks }); return f0(where, e); }; }`);
    for (let calm = 0; calm < 4; ) { await sleep(500); calm = (await page.eval<boolean>(SETTLED)) && (await page.eval<number>(BUSY)) === 0 ? calm + 1 : 0; if (Date.now() > end + 240_000) throw new Error('the evening did not settle'); }
    const shut = await page.eval<string>("(() => { const u = __game.ui, out = []; for (const l of [...u.layers].reverse()) { out.push(((l.el?.className ?? '') + ' ' + (l.el?.textContent ?? '')).slice(0, 160)); u.pop(l); } return out.join(' | '); })()");
    if (shut) console.log('closed', JSON.stringify(shut));
    if (!(await page.eval<number>('__auds.length'))) throw new Error('the game made no sound graph');
    await page.eval('__take()');
    await page.waitFor('__queued() > 0', "the game's frame to come into the script's hands", 20_000).catch(async (e) => { console.log('PAGE ERRORS', JSON.stringify(await page.eval('__errs'))); throw e; });
    await js(page, `__painted.hold.delete('clock')`);
    for (let i = 0; i < sec(scene.warm ?? WARM); i += 20) await page.eval('__go(20)');
    await page.eval("(() => { const u = __game.ui; for (const l of [...u.layers].reverse()) u.pop(l); __cracks.length = 0; })()");
    if (process.env.PROBE) {
      const READ = `(() => { const g = __game, s = g.session, r = [...g.world.fires.values()].find((f) => f.wild && f.stage !== 'out'); return { wood: +((s.state.player.own.until - s.tick) / 1e5).toFixed(2), stage: r.stage, strength: +r.wild.air.strength.toFixed(3), tall: r.wild.outline?.seenTall ?? null, burn: r.life.burn, keys: window.__k ? 0 : (window.__k = Object.keys(r.wild).join(',')) }; })()`;
      for (const logs of [1, 2, 3]) {
        await js(page, `p.own = null; w.refresh()`); await page.eval('__go(40)');
        await js(page, `p.own = { at: ${JSON.stringify(process.env.FIREAT ? process.env.FIREAT.split(',').map(Number) : null)} ?? window.__own, lit: s.tick - 1000, until: s.tick + ${logs} * 100000, log: 100000 }; w.refresh()`);
        let gone = 0; const tall: number[] = [];
        for (const at of [0.2, 0.5, 1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20]) { while (gone < at * FPS) { await page.eval('__go(3)'); gone += 3; if (gone > 8 * FPS) tall.push(await page.eval<number>(`[...__game.world.fires.values()].find((f) => f.wild && f.stage !== 'out')?.pv?.live?.seenTall ?? -1`)); }
          console.log('probe', logs, 'at', at, JSON.stringify(await page.eval(READ)));
          if (at === 0.5 || at === 6 || at === 12) writeFileSync(join(dir, `probe-${logs}-${at}.png`), Buffer.from((await page.send<{ data: string }>('Page.captureScreenshot', { format: 'png' })).data, 'base64')); }
        console.log('tall', logs, tall.length, tall.reduce((a, b) => a + b, 0) / tall.length);
      }
      return;
    }
    if (process.env.INPUTS) {
      const rows: unknown[] = [];
      for (let m = 0; m < 720; m++) {
        await page.eval('__go(1)');
        rows.push(JSON.parse(await page.eval<string>(`(() => { const o = __game.world.children.list.find((o) => o.smoke && o.smoke.nodes), s = o.smoke, r = {}; for (const k of ['last','x','y','seenTall','seenWide','heat','flare','flame','sink','sinceFeed','rain','coolAge','lean','hearthX','hearthY','tipRise','phase','pace','pigment','camp']) r[k] = s[k]; if (!Number.isFinite(r.sinceFeed)) r.sinceFeed = 1e9; r.aloft = s.windAtHeight ? s.windAtHeight(s.hearthX, s.hearthY, s.seenTall * 4 + 38) : null; r.dark = o.darkness; r.crown = [s.nodes[s.nodeCount - 1].x, s.nodes[s.nodeCount - 1].y]; return JSON.stringify(r); })()`)));
      }
      writeFileSync(join(dir, 'inputs.json'), JSON.stringify(rows));
      console.log('inputs', rows.length);
      return;
    }
    if (process.env.NODES) {
      for (let m = 0; m < 6; m++) {
        for (let i = 0; i < 90; i += 15) await page.eval('__go(15)');
        writeFileSync(join(dir, `nodes-${m}.png`), Buffer.from((await page.send<{ data: string }>('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
        console.log('nodes', m, await page.eval<string>(`JSON.stringify(__game.world.children.list.filter((o) => o.smoke && o.smoke.nodes).map((o) => { const c = o.scene.cameras.main; return { vis: o.visible, depth: o.depth, n: o.smoke.nodeCount, dark: +o.darkness.toFixed(2), wet: o.smoke.wet, cool: o.smoke.cooling, nodes: o.smoke.nodes.slice(0, o.smoke.nodeCount).map((q) => [(q.x - c.worldView.x) * c.zoom, (q.y - c.worldView.y) * c.zoom, q.width * c.zoom, q.age, q.ink, q.cover].map((v) => +v.toFixed(2))) }; }))`));
      }
      return;
    }
    if (process.env.LOOK) {
      for (const [k, secs] of [[0, 0], [1, 9], [2, 9], [3, 8]] as const) {
        for (let i = 0; i < sec(secs); i += 20) await page.eval('__go(20)');
        writeFileSync(join(dir, `look-${process.env.LOOK}-${k}.png`), Buffer.from((await page.send<{ data: string }>('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
        console.log('look', k, JSON.stringify(await page.eval(LOOK)));
      }
      return;
    }
    const from = await page.eval<number>('__auds[0].t');
    const rows: Row[] = [], shares: { frame: number; share: number }[] = [];
    const near: unknown[] = [];
    const t: Take = {
      page, i: 0, rows,
      step: async (n, until) => {
        for (let k = 0; k < n; k++) {
          if (t.i >= sec(LONGEST)) throw new Error('the scene is longer than its sound');
          await page.eval('__go(1)');
          const { data } = await page.send<{ data: string }>('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
          writeFileSync(join(frames, `${String(t.i++).padStart(4, '0')}.png`), Buffer.from(data, 'base64'));
          const r = await page.eval<Row>(LOOK);
          rows.push(r);
          if (name === 'ruins' && t.i > 236 && t.i < 275) near.push({ i: t.i, all: await page.eval(BY_FEET) });
          if (t.i % 120 === 60) shares.push({ frame: t.i - 1, share: await seenShare(page) });
          if (until?.(r)) return true;
        }
        return false;
      },
      hold: async (key, n, until) => { await page.key(key, 'keyDown'); const got = await t.step(n, until); await page.key(key, 'keyUp'); return got; },
    };
    await scene.act(t);
    if (near.length) writeFileSync(join(dir, 'near.json'), JSON.stringify(near));
    const n = t.i, pcm = await bytes(page, await page.eval<number>(`__sound(${from}, ${n / FPS})`));
    const raw = join(frames, 'sound.raw');
    writeFileSync(raw, pcm);
    const pcmIn = ['-f', 's16le', '-ar', String(RATE), '-ac', '2', '-i', raw];
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...pcmIn, join(dir, 'sound.wav')]);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, '%04d.png'), ...pcmIn, '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv420p', '-c:v', 'libx264', '-crf', '12',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart', join(dir, 'clip.mp4')]);
    const loud: number[] = [];
    for (let at = 0; at + RATE <= pcm.length; at += RATE) { let sum = 0; for (let i = at; i < at + RATE; i += 2) sum += (pcm.readInt16LE(i) / 32768) ** 2; loud.push(Math.round(100 * Math.log10(sum / (RATE / 2) + 1e-12)) / 10); }
    
    const blow = name === 'axe' ? rows.findIndex((r) => r.hits >= 1) : -1;
    if (blow >= 0) for (let d = -3; d <= 3; d++) execFileSync('cp', [join(frames, `${String(blow + d).padStart(4, '0')}.png`), join(dir, `blow${d < 0 ? d : `+${d}`}.png`)]);
    writeFileSync(join(dir, 'clip.meta.json'), JSON.stringify({ query: await page.eval<string>('location.search'), body: 'none', elev_deg: CAMERA_DEG, art_px_scale: 1, fps: FPS, compare: `${build === 'today' ? 'develop before the change' : 'the change'}: ${scene.what}; picture and sound on one stepped clock, true size`, sky: 'as the evening gives it: a front comes over, dry wind rising', figure_seen: shares, fixed_subjects: [{ name: 'the hoop', ...rows[0]!.fire }], subject_feet_px: [0, n >> 1, n - 1].map((frame) => ({ frame, x: rows[frame]!.fx, y: rows[frame]!.fy })) }));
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
