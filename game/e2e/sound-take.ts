/** One-off on a rig branch, never merged: the built camp fire at night, dry and then in heavy rain: the game's picture and its own mix. E2E_GPU=1 pnpm exec tsx game/e2e/sound-take.ts DIST OUT */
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
try {
  const page = await browser.newPage(VIEW);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: TAP });
  // no `painted=` here: a query that names it loses the game's own defaults (trial.ts); only the sky is held, for the dry start
  await wake(page, local.url, 'core/west-bank', '&sky=clear');
  await page.waitFor('window.__painted.deferredDone()', 'the land', 600_000, false); await closeBoxes(page);
  await js(page, `p.quests['core/first-fire'] = 'done'; p.camp = [...new Set([...p.camp, 'core/campfire'])]; p.hp = 100000; ${put(14, 14)}; w.bind(s)`);
  await page.waitFor('!!window.__out', 'the sound', 20_000);
  const NAME = '11-camp-fire-rain';
  const ear = async (what: string) => { const v = JSON.parse(await page.eval<string>('JSON.stringify((() => { const a = __game.sound.state(); return { fire: a.beds.fire, rain: a.beds.rain, hiss: a.hiss, thunders: __game.sound.thunders, view: location.search }; })())')) as { fire: number; rain: number; hiss: number; thunders: number }; log.push(`${what} ${JSON.stringify(v)}`); console.log(log.at(-1)); return v; };
  // a storm's thunder would cover the hiss: a take with one is made again, at most three times
  for (let i = 0; i < 3; i++) {
    faults.length = 0;
    await js(page, `p.hp = 100000; w.skyForce = 'clear'; ${hour(22)}; ${put(14, 14)}`);
    await page.waitFor('__game.sound.state().beds.rain === 0 && __game.sound.state().beds.fire > 0.9', 'a dry night by the fire', 30_000); await sleep(5000);
    let thunder = false;
    await rec(page, NAME, async () => {
      const dry = await ear('dry'); await sleep(5500);
      const t = Date.now(); await js(page, `w.skyForce = 'rain'`);
      await page.waitFor('__game.sound.state().beds.rain >= 0.99', 'the heavy rain', 15_000);
      log.push(`the rain came ${((Date.now() - t) / 1000).toFixed(1)} s after it was asked for`); console.log(log.at(-1));
      await sleep(5500); const wet = await ear('heavy rain');
      if (!(dry.fire > 0.9 && dry.rain === 0 && dry.hiss === 0)) faults.push('the start is not a dry burning fire');
      if (!(wet.fire > 0.9 && wet.hiss > 0.2)) faults.push(`the fire does not hiss: ${JSON.stringify(wet)}`);
      thunder = wet.thunders > dry.thunders;
    });
    await page.screenshot(`${out}/${NAME}-end.png`);
    if (!thunder) break;
    faults.push('thunder in the take'); console.log('thunder in the take: again');
  }
  console.log('errors', JSON.stringify(page.errors.slice(0, 5)));
} finally { log.push(...faults); if (faults.length) { console.log(`FAULTS ${faults.join('; ')}`); process.exitCode = 1; } writeFileSync(`${out}/log.txt`, log.join('\n')); await browser.close(); local.server.close(); }
