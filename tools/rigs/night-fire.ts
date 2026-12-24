/**
 * One-off on a rig branch, never merged: the night by the camp's fire (#2035) for the owner's ear, one walk with the game's own sound, in real time.
 * E2E_GPU=1 pnpm exec tsx tools/rigs/night-fire.ts <dist> <beside dist or -> OUT
 * She stands 8 tiles from the burning camp fire at 22:30 with the camp's wolf at its post, walks in to the fire, stands, and walks out again.
 * OUT/ours and OUT/today: clip.mp4 (1920 x 1080, 30 fps, sound), clip.meta.json for clip:gate, rec.json (tile, prowl, chase, loudness a quarter second). Exit 0 and NIGHT-FIRE DONE = all bars held.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep, type Page } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { CAMERA_DEG } from '../src/clip-gate';

const [dist, beside, outdir] = process.argv.slice(2);
if (!dist || !beside || !outdir) { console.log('usage: tools/rigs/night-fire.ts <dist> <beside dist or -> <outdir>'); process.exit(2); }
const OUT = resolve(outdir);
/** the row of the fire (14,14), open ground to the east: 8 tiles off, and the tile beside the fire */
const FAR = 22, NEAR = 15, ROW = 14;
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
const js = (page: Page, body: string) => page.eval(`(() => { const g = __game, s = g.session, p = s.state.player, w = g.world; ${body}; return 1; })()`);
/** the clock to an hour of today or tomorrow, always forward */
const hour = (h: number) => `const d = g.bundle.params.day_length_ms, q = Math.floor(d / 2); let t = s.tick - ((s.tick + q) % d) + Math.round(${h} / 24 * d); if (t < s.tick) t += d; s.tick = t`;
async function fetchBytes(page: Page, n: number): Promise<Buffer> {
  const got: Buffer[] = [];
  for (let i = 0; i < n; i += 600_000) got.push(Buffer.from(await page.eval<string>(`(() => { let t = ''; const a = __bytes.subarray(${i}, ${i + 600_000}); for (let k = 0; k < a.length; k += 8192) t += String.fromCharCode(...a.subarray(k, k + 8192)); return btoa(t); })()`), 'base64'));
  return Buffer.concat(got);
}

interface Look { t: number; x: number; y: number; prowl: number; chase: boolean; song: string; sfx: number; feet: [number, number] }

async function take(browser: Browser, url: string, name: 'ours' | 'today'): Promise<void> {
  const dir = join(OUT, name);
  mkdirSync(dir, { recursive: true });
  const page = await browser.newPage(DESKTOP_1080);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: TAP });
  await wake(page, url, 'core/west-bank', '&sky=clear&cloud=0');
  const renderer = await page.eval<string>(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'no webgl'; })()`);
  if (/swiftshader|llvmpipe|no webgl/i.test(renderer)) throw new Error(`no graphics card draws here: ${renderer}`);
  await page.waitFor('window.__painted.deferredDone()', 'the land', 600_000, false);
  await closeBoxes(page);
  // no quest speaks and no whisper falls by chance: the fire alone is heard to change the night
  await js(page, `document.getElementById('ui').style.visibility = 'hidden'; p.quests = Object.fromEntries(Object.keys(g.bundle.quests).map((id) => [id, 'done'])); p.camp = ['core/campfire']; p.own = null; w.skyForce = 'clear'; ${hour(22.5)}; s.pos = [${FAR}, ${ROW}]; p.at = [${FAR}, ${ROW}]; w.placePlayer(${FAR}, ${ROW}); s.facing = 'left'; w.bind(s); w.nextWhisper = 1e15`);
  await page.waitFor('!!window.__out', 'the sound', 20_000);
  await closeBoxes(page);
  await sleep(12_000); // the land at the camp, the night's piece and the crickets come in
  await closeBoxes(page);
  await page.eval(LISTEN);
  const look = () => page.eval<Look>(`(() => { const g = __game, s = g.session, a = g.sound.state(), w = g.world, c = w.cameras.main; return { t: 0, x: s.pos[0], y: s.pos[1], prowl: a.beds.prowl, chase: s.state.player.chase != null, song: String(a.playing.state), sfx: a.sfxCount, feet: [Math.round((w.player.x - c.worldView.x) * c.zoom), Math.round((w.player.y - c.worldView.y) * c.zoom)] }; })()`);
  const before = await look();
  if (before.x !== FAR || before.song !== 'night') throw new Error(`${name}: not at the start: ${JSON.stringify(before)}`);
  const looks: Look[] = [];
  await page.eval(`(() => { const v = document.querySelector('canvas').captureStream(30); const m = new MediaRecorder(v, { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 16e6 });
    window.__parts = []; m.ondataavailable = (e) => __parts.push(e.data); window.__rec = m; m.start(1000); __pcm.length = 0; __hearing = true; return 1; })()`);
  const t0 = Date.now();
  const watch = async (ms: number, until?: (l: Look) => boolean): Promise<void> => {
    const end = Date.now() + ms;
    for (;;) {
      const l = { ...(await look()), t: (Date.now() - t0) / 1000 };
      looks.push(l);
      if (until?.(l)) return;
      if (Date.now() >= end) { if (until) faults.push(`${name}: she did not get there, she stands on ${l.x},${l.y}`); return; }
      await sleep(100);
    }
  };
  const walk = async (key: string, x: number): Promise<void> => {
    await page.key(key, 'keyDown');
    await watch(6_000, (l) => l.x === x);
    await page.key(key, 'keyUp');
  };
  await watch(2_500);
  await walk('ArrowLeft', NEAR);
  await watch(4_000);
  await walk('ArrowRight', FAR);
  await watch(2_500);
  const secs = (Date.now() - t0) / 1000;
  const n = await page.eval<number>(`(async () => { __hearing = false; await new Promise((r) => { __rec.onstop = r; __rec.stop(); }); window.__bytes = new Uint8Array(await new Blob(__parts).arrayBuffer()); return __bytes.length; })()`);
  writeFileSync(join(dir, 'raw.webm'), await fetchBytes(page, n));
  const m = await page.eval<number>(`(async () => { window.__bytes = new Uint8Array(await new Blob(__pcm).arrayBuffer()); return __bytes.length; })()`);
  const raw = await fetchBytes(page, m);
  const pcm = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  const rate = await page.eval<number>('__out.ctx.sampleRate');
  writeFileSync(join(dir, 'sound.wav'), wav(pcm, rate));
  const loud: number[] = [];
  const q = Math.floor(rate / 4) * 2;
  for (let at = 0; at + q <= pcm.length; at += q) { let sum = 0; for (let i = at; i < at + q; i++) sum += pcm[i]! ** 2; loud.push(Math.round(100 * Math.log10(sum / q || 1e-12)) / 10); }
  const by = looks.filter((l) => l.x === NEAR).slice(8);
  const prowl = by.length ? by.reduce((a, l) => a + l.prowl, 0) / by.length : NaN;
  if (looks.some((l) => l.chase)) faults.push(`${name}: the wolf hunted her`);
  if (name === 'ours' ? prowl !== 0 : !(prowl > 0)) faults.push(`${name}: the prowl by the fire reads ${prowl}`);
  if (Math.max(...loud) < -70) faults.push(`${name}: silent`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(dir, 'raw.webm'), '-i', join(dir, 'sound.wav'), '-map', '0:v', '-map', '1:a', '-vf', 'fps=30,scale=1920:1080:flags=neighbor:out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-crf', '16', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', join(dir, 'clip.mp4')]);
  const drawn = Number(execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', join(dir, 'raw.webm')]).toString().trim().replace(',', ''));
  if (drawn / secs < 25) faults.push(`${name}: only ${(drawn / secs).toFixed(1)} pictures a second`);
  const frames = Math.floor(secs * 30);
  const feet = [0, frames >> 1, frames - 2].map((f) => { const l = looks.reduce((a, c) => (Math.abs(c.t - f / 30) < Math.abs(a.t - f / 30) ? c : a)); return { frame: f, x: l.feet[0], y: l.feet[1] }; });
  writeFileSync(join(dir, 'clip.meta.json'), JSON.stringify({ body: 'none', elev_deg: CAMERA_DEG, art_px_scale: 1, fps: 30, compare: `${name === 'today' ? 'develop before #2035' : 'the night by the fire (#2035)'}: the same walk from ${FAR} to ${NEAR} and back on row ${ROW}, real time, true size; the clip is about the sound`, subject_feet_px: feet }));
  writeFileSync(join(dir, 'rec.json'), JSON.stringify({ renderer, secs, drawn, prowl_by_fire: prowl, effects: looks.at(-1)!.sfx - before.sfx, loud_dbfs_quarter_s: loud, looks, errors: page.errors.slice(0, 6) }));
  console.log(`${name}: ${secs.toFixed(1)} s, ${(drawn / secs).toFixed(1)} pictures a second, prowl by the fire ${prowl.toFixed(3)}, loudest ${Math.max(...loud)} dB, ${renderer}`);
  page.close();
}

mkdirSync(OUT, { recursive: true });
const browser = await Browser.launch();
try {
  for (const [name, d] of [['ours', dist], ['today', beside]] as const) {
    if (d === '-') continue;
    const local = await serve(resolve(d));
    try { await take(browser, local.url, name); } catch (e) { faults.push(`${name}: ${String(e)}`); } finally { local.server.close(); }
  }
} finally {
  await browser.close();
}
for (const f of faults) console.log('WRONG', f);
console.log(faults.length ? 'NIGHT-FIRE FAILED' : 'NIGHT-FIRE DONE');
process.exit(faults.length ? 1 : 0);
