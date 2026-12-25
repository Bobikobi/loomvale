/** One-off on a rig branch, never merged: the new sounds of 24.12, scene by scene: the game's picture and its own mix. E2E_GPU=1 pnpm exec tsx game/e2e/sound-take.ts DIST OUT [scene,scene]; `river` alone runs by itself */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Browser, sleep, type Page } from './cdp';
import { closeBoxes, serve, wake } from './frame-probe';
const [dist, out, only] = process.argv.slice(2) as [string, string, string?];
mkdirSync(out, { recursive: true });
const VIEW = { name: 'take', width: 1280, height: 720, mobile: false } as unknown as Parameters<Browser['newPage']>[0];
/** Keeps the node that feeds the speakers, so its samples are read by a worklet: a stream taken from it was digital silence on a machine with no sound device. */
const TAP = `(() => { const c = AudioNode.prototype.connect; AudioNode.prototype.connect = function (to, ...r) { const x = c.call(this, to, ...r);
  if (this.context instanceof AudioContext && to === this.context.destination) window.__out = { ctx: this.context, node: this, c }; return x; }; })()`;
const LISTEN = `(async () => { if (window.__ear) return 1; const { ctx, node, c } = window.__out;
  const src = "registerProcessor('ear', class extends AudioWorkletProcessor { constructor() { super(); this.b = new Float32Array(8192); this.n = 0; } process([i]) { const l = i[0], r = i[1] ?? l; for (let k = 0; k < 128; k++) { this.b[this.n++] = l ? l[k] : 0; this.b[this.n++] = r ? r[k] : 0; } if (this.n === this.b.length) { this.port.postMessage(this.b.slice()); this.n = 0; } return true; } })";
  await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  const ear = window.__ear = new AudioWorkletNode(ctx, 'ear', { outputChannelCount: [2] }); window.__pcm = []; window.__hearing = false;
  ear.port.onmessage = (e) => { if (window.__hearing) window.__pcm.push(e.data); }; c.call(node, ear); c.call(ear, ctx.destination); return 1; })()`;
/** A stereo 16 bit WAV. */
const wav = (a: Float32Array, rate: number): Buffer => {
  const b = Buffer.alloc(44 + a.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + a.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(a.length * 2, 40);
  a.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  return b;
};
const faults: string[] = [];
const local = await serve(resolve(dist)); const browser = await Browser.launch();
const js = (page: Page, body: string) => page.eval(`(() => { const g = __game, s = g.session, p = s.state.player, w = g.world; ${body}; return 1; })()`);
/** the clock to an hour of today or tomorrow, always forward */
const hour = (h: number) => `const d = g.bundle.params.day_length_ms, q = Math.floor(d / 2); let t = s.tick - ((s.tick + q) % d) + Math.round(${h} / 24 * d); if (t < s.tick) t += d; s.tick = t`;
const put = (x: number, y: number) => `s.pos = [${x}, ${y}]; p.at = [${x}, ${y}]; w.placePlayer(${x}, ${y})`;
const STATE = `JSON.stringify((() => { const s = __game.session, d = __game.bundle.params.day_length_ms, a = __game.sound.state(); return { hour: +((((s.tick + d / 2) % d) * 24) / d).toFixed(2), pos: s.pos, room: !!__game.world.room, hp: s.state.player.hp, bag: document.querySelector('.hud .load-count')?.textContent, full: !!document.querySelector('.hud [data-full]'), sound: a }; })())`;
const log: string[] = [];
const say = async (page: Page, what: string) => { const l = `${what} ${await page.eval<string>(STATE)}`; log.push(l); console.log(l.slice(0, 900)); };
async function rec(page: Page, name: string, act: () => Promise<void>): Promise<void> {
  if (only && !only.split(',').includes(name)) return;
  for (let i = 0; i < 5; i++) {
    await closeBoxes(page);
    const open = await page.eval<string>(`(() => { const g = __game; if (!g.session.paused && !g.ui.blocking) return ''; const t = 'paused ' + g.session.paused + ' ' + [...document.querySelectorAll('.dialog, .ui-window, .story')].map((e) => e.textContent.slice(0, 120)).join(' | '); g.ui.closeAll(); return t; })()`);
    if (!open) break;
    log.push(`${name} closed: ${open}`); console.log(log.at(-1)); await sleep(700);
  }
  await page.eval(LISTEN);
  await page.eval(`(() => { const v = document.querySelector('canvas').captureStream(30); const m = new MediaRecorder(v, { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 5e6 });
    window.__parts = []; m.ondataavailable = (e) => __parts.push(e.data); window.__rec = m; window.__level = 0; window.__meter = setInterval(() => { window.__level = Math.max(window.__level, __game.sound.level()); }, 200); m.start(1000); __pcm.length = 0; __hearing = true; return 1; })()`);
  await say(page, `${name} start`);
  const from = await page.eval<number>('__game.session.tick');
  try { await act(); } finally {
    await say(page, `${name} end`);
    if (!((await page.eval<number>('__game.session.tick')) > from)) faults.push(`${name}: the game's clock stood still`);
    const n = await page.eval<number>(`(async () => { __hearing = false; clearInterval(__meter); await new Promise((r) => { __rec.onstop = r; __rec.stop(); }); window.__bytes = new Uint8Array(await new Blob(__parts).arrayBuffer()); return __bytes.length; })()`);
    writeFileSync(`${out}/${name}.webm`, await fetchBytes(page, n));
    const m = await page.eval<number>(`(async () => { window.__bytes = new Uint8Array(await new Blob(__pcm).arrayBuffer()); return __bytes.length; })()`);
    const raw = await fetchBytes(page, m); const pcm = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
    writeFileSync(`${out}/${name}.wav`, wav(pcm, await page.eval<number>('__out.ctx.sampleRate')));
    let sum = 0; for (const v of pcm) sum += v * v;
    const db = 10 * Math.log10(sum / Math.max(1, pcm.length) || 1e-12);
    log.push(`${name} sound ${db.toFixed(1)} dB mean, ${pcm.length} samples, the game's own meter at most ${await page.eval<number>('__level')}`); console.log(log.at(-1));
    if (!(db > -70)) faults.push(`${name}: silent`);
  }
}
async function fetchBytes(page: Page, n: number): Promise<Buffer> {
  const got: Buffer[] = [];
  for (let i = 0; i < n; i += 600_000) got.push(Buffer.from(await page.eval<string>(`(() => { let t = ''; const a = __bytes.subarray(${i}, ${i + 600_000}); for (let k = 0; k < a.length; k += 8192) t += String.fromCharCode(...a.subarray(k, k + 8192)); return btoa(t); })()`), 'base64'));
  return Buffer.concat(got);
}
const hold = async (page: Page, key: string, ms: number) => { await page.key(key, 'keyDown'); await sleep(ms); await page.key(key, 'keyUp'); };
const where = async (page: Page, what: string) => { log.push(`${what} ${await page.eval<string>(`JSON.stringify({ cell: __game.world.room?.body.tile(), hearth: __game.sound.state().hearth })`)}`); console.log(log.at(-1)); };
const enter = async (page: Page, who = 'core/elder') => { await js(page, `void w.enter('${who}')`); await page.waitFor('!!__game.world.room && __game.world.room.ready', 'the room', 60_000); };
const leave = async (page: Page) => { if (await page.eval<boolean>('!!__game.world.room')) { await js(page, 'w.room.body.place([w.room.grid.door, w.room.grid.rows - 1])'); await hold(page, 'ArrowDown', 700); await page.waitFor('!__game.world.room', 'the street', 20_000); await sleep(1200); } };
const cell = (page: Page, x: number, y: number) => js(page, `w.room.body.place([${x}, ${y}])`);
try {
  const page = await browser.newPage(VIEW);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: TAP });
  await wake(page, local.url, 'core/west-bank', '&sky=clear&cloud=0&hold=nofog,nomist');
  await page.waitFor('window.__painted.deferredDone()', 'the land', 600_000, false); await closeBoxes(page);
  await js(page, `p.quests['core/first-fire'] = 'done'; p.bag['core/maru-house-key'] = 1; s.met.add('core/elder'); p.hp = 100000; ${put(12, 5)}; w.bind(s)`);
  await page.waitFor('!!window.__out', 'the sound', 20_000); await sleep(1500);
  // row 11 is open ground from the river's edge (x 11, 1 tile from water) to x 19 (8 tiles): full, then silent, then full again
  if (only === 'river') {
    const river = async (what: string) => { const l = `${what} ${await page.eval<string>(`JSON.stringify({ x: __game.session.pos[0], y: __game.session.pos[1], beds: __game.sound.state().beds })`)}`; log.push(l); console.log(l); };
    const go = async (key: string, there: string) => { await page.key(key, 'keyDown'); try { await page.waitFor(there, 'the walk', 12_000); } finally { await page.key(key, 'keyUp'); } };
    await js(page, `${hour(10)}; w.skyForce = 'clear'; s.facing = 'left'; ${put(19, 11)}`); await sleep(8000);
    await rec(page, 'river', async () => {
      const t0 = Date.now(); const at = (w: string) => river(`${((Date.now() - t0) / 1000).toFixed(1)} s ${w}`);
      await sleep(3000); await at('far'); await go('ArrowLeft', '__game.session.pos[0] <= 11'); await at('reached the water'); await sleep(5000); await at('leaves'); await go('ArrowRight', '__game.session.pos[0] >= 19'); await at('far again'); await sleep(3000);
    });
  } else {
  await js(page, `${hour(22)}; w.skyForce = 'rain'; ${put(12, 5)}`); await sleep(6000);
  await rec(page, '1-rain', async () => { await sleep(6000); await enter(page); await sleep(8000); });
  if (!(await page.eval<boolean>('!!__game.world.room'))) await enter(page);
  await js(page, `w.skyForce = 'clear'`); await sleep(5000);
  // (3, 7) is the first free cell from the bed, and row 7 leads through the kitchen's opening to the hearth
  await cell(page, 4, 7); await sleep(600);
  await rec(page, '2-hearth', async () => { await sleep(4000); await hold(page, 'ArrowRight', 2600); await sleep(300); await where(page, 'near'); await sleep(5000); await hold(page, 'ArrowLeft', 2600); await where(page, 'far'); await sleep(3500); });
  await leave(page);
  // the shop's floor has a runner up from the door, and boards on both sides of it
  await enter(page, 'core/trader'); await sleep(1500);
  await rec(page, '3-steps', async () => { await hold(page, 'ArrowUp', 1300); await where(page, 'runner'); await sleep(400); for (const k of ['ArrowRight', 'ArrowLeft', 'ArrowRight'] as const) { await hold(page, k, 2300); await where(page, k); await sleep(400); } });
  await leave(page);
  await js(page, `${hour(10)}; ${put(17, 7)}`); await sleep(5000);
  await rec(page, '3b-sneak', async () => { await hold(page, 'ArrowDown', 1800); await js(page, 'g.controls.setSneak(true)'); await hold(page, 'ArrowUp', 3500); await js(page, 'g.controls.setSneak(false)'); await sleep(300); });
  // the bag up to its last place, then the thing that fills it
  await js(page, `const ids = Object.keys(g.bundle.items); const n = () => { g.ui.renderHud(); return document.querySelector('.hud .load-count').textContent.split('/').map(Number); };
    window.__n = n; let last; for (const id of ids) { const [u, c] = n(); if (u >= c - 1) break; const had = p.bag[id]; if (had) continue; p.bag[id] = 1; const [v] = n(); if (v >= c) { delete p.bag[id]; last = id; } } window.__last = last; n()`);
  console.log('bag', await page.eval('JSON.stringify([__n(), __last])')); await sleep(4500);
  await rec(page, '4-bag', async () => {
    await sleep(1500); await js(page, `p.bag[__last ?? 'core/log'] = 1; g.ui.renderHud()`); await sleep(500); await page.screenshot(`${out}/4-bag-full.png`); await say(page, 'filled'); await sleep(3500);
    await js(page, `p.ground = { ...(p.ground ?? {}), [s.pos.join(',')]: { 'core/log': 1 } }; void g.ui.pickUp('core/log')`); await sleep(400); await say(page, 'refused'); await page.screenshot(`${out}/4-bag-refused.png`); await sleep(2500);
  });
  await js(page, `for (const id of Object.keys(p.bag)) if (id !== 'core/maru-house-key') delete p.bag[id]; delete p.ground; w.skyForce = 'rain'; s.facing = 'left'; ${put(15, 2)}; const strike = [1237173, 1407257, 1739072].find((t) => t - 30000 > s.tick); window.__strike = strike; s.tick = strike - 30000`);
  // the storm asks for whole rain, so the clock goes to the strike only once it falls whole; that jump is the last one
  await sleep(1000); await closeBoxes(page); await js(page, `if (s.paused || g.ui.blocking) g.ui.closeAll()`);
  await page.waitFor('__game.sound.state().beds.rain >= 1', 'the whole rain', 25_000);
  console.log('Maru', await page.eval(`JSON.stringify(__game.world.alive.map((a) => [a.mind.id, a.x / 16, a.y / 16, a.img.visible]))`), await page.eval('__strike - __game.session.tick'));
  await rec(page, '5-strike', async () => {
    const before = await page.eval<number>('__game.sound.thunders'); await js(page, 's.tick = __strike - 5000');
    for (let i = 0; i < 28; i++) { await sleep(500); if (i > 11 && i < 20) { const l = `maru ${i} ${await page.eval<string>(`JSON.stringify([__game.session.tick - __strike, __game.sound.thunders, __game.world.alive.filter((a) => a.mind.id === 'core/elder').map((a) => [a.shown.ref, a.shown.frame])])`)}`; log.push(l); console.log(l); } }
    if (!((await page.eval<number>('__game.sound.thunders')) > before)) faults.push('5-strike: no thunder came');
  });
  await js(page, `w.skyForce = 'clear'; ${hour(22)}; ${put(12, 9)}`); await sleep(6000);
  await rec(page, '6-frogs', async () => { await sleep(8000); await hold(page, 'ArrowUp', 1500); await hold(page, 'ArrowDown', 1500); await sleep(7000); });
  await js(page, put(12, 8)); await sleep(6000);
  await rec(page, '7-wolf', async () => { await sleep(5000); await hold(page, 'ArrowDown', 1500); await sleep(3500); await hold(page, 'ArrowUp', 1800); await sleep(7500); });
  await js(page, `p.camp = [...new Set([...p.camp, 'core/campfire'])]; p.hp = 100000; ${put(14, 14)}`); await sleep(8000);
  await rec(page, '8-fire', async () => { await sleep(8000); await hold(page, 'ArrowDown', 900); await sleep(3500); await hold(page, 'ArrowUp', 1100); await sleep(7000); });
  await js(page, `p.hp = 100000; ${put(20, 5)}; ${hour(23.99)}; const day = g.bundle.params.day_length_ms; s.tick -= Math.max(0, 5000 - 0.01 / 24 * day)`); await sleep(100);
  await rec(page, '9-bell', async () => { await sleep(14_000); });
  }
  console.log('errors', JSON.stringify(page.errors.slice(0, 5)));
} finally { log.push(...faults); if (faults.length) { console.log(`FAULTS ${faults.join('; ')}`); process.exitCode = 1; } writeFileSync(`${out}/log.txt`, log.join('\n')); await browser.close(); local.server.close(); }
