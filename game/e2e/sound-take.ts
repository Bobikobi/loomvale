/** One-off on a rig branch, never merged: the new sounds of 24.12, scene by scene: the game's picture and its own mix. E2E_GPU=1 pnpm exec tsx game/e2e/sound-take.ts DIST OUT [scene,scene] */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Browser, sleep, type Page } from './cdp';
import { closeBoxes, serve, wake } from './frame-probe';
const [dist, out, only] = process.argv.slice(2) as [string, string, string?];
mkdirSync(out, { recursive: true });
const VIEW = { name: 'take', width: 1280, height: 720, mobile: false } as unknown as Parameters<Browser['newPage']>[0];
const TAP = `(() => { const c = AudioNode.prototype.connect; AudioNode.prototype.connect = function (to, ...r) { const x = c.call(this, to, ...r);
  if (to === this.context.destination && this.context.createMediaStreamDestination) { const d = window.__tap ??= this.context.createMediaStreamDestination(); if (d.context === this.context) c.call(this, d); } return x; }; })()`;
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
  await closeBoxes(page);
  await page.eval(`(() => { const v = document.querySelector('canvas').captureStream(30); const m = new MediaRecorder(new MediaStream([...v.getVideoTracks(), ...__tap.stream.getAudioTracks()]), { mimeType: 'video/webm;codecs=vp8,opus', videoBitsPerSecond: 5e6, audioBitsPerSecond: 192e3 });
    window.__parts = []; m.ondataavailable = (e) => __parts.push(e.data); window.__rec = m; m.start(1000); return 1; })()`);
  await say(page, `${name} start`);
  try { await act(); } finally {
    await say(page, `${name} end`);
    const n = await page.eval<number>(`(async () => { await new Promise((r) => { __rec.onstop = r; __rec.stop(); }); const a = new Uint8Array(await new Blob(__parts).arrayBuffer()); window.__bytes = a; return a.length; })()`);
    const got: Buffer[] = [];
    for (let i = 0; i < n; i += 600_000) got.push(Buffer.from(await page.eval<string>(`(() => { let t = ''; const a = __bytes.subarray(${i}, ${i + 600_000}); for (let k = 0; k < a.length; k += 8192) t += String.fromCharCode(...a.subarray(k, k + 8192)); return btoa(t); })()`), 'base64'));
    writeFileSync(`${out}/${name}.webm`, Buffer.concat(got));
  }
}
const hold = async (page: Page, key: string, ms: number) => { await page.key(key, 'keyDown'); await sleep(ms); await page.key(key, 'keyUp'); };
const enter = async (page: Page) => { await js(page, `void w.enter('core/elder')`); await page.waitFor('!!__game.world.room && __game.world.room.ready', 'the room', 60_000); };
const leave = async (page: Page) => { if (await page.eval<boolean>('!!__game.world.room')) { await js(page, 'w.room.body.place([w.room.grid.door, w.room.grid.rows - 1])'); await hold(page, 'ArrowDown', 700); await page.waitFor('!__game.world.room', 'the street', 20_000); await sleep(1200); } };
const cell = (page: Page, x: number, y: number) => js(page, `w.room.body.place([${x}, ${y}])`);
try {
  const page = await browser.newPage(VIEW);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: TAP });
  await wake(page, local.url, 'core/west-bank', '&sky=clear&cloud=0');
  await page.waitFor('window.__painted.deferredDone()', 'the land', 600_000, false); await closeBoxes(page);
  await js(page, `p.quests['core/first-fire'] = 'done'; p.bag['core/maru-house-key'] = 1; s.met.add('core/elder'); p.hp = 100000; ${put(12, 5)}; w.bind(s)`);
  await page.waitFor('!!window.__tap', 'the sound', 20_000); await sleep(1500);
  await js(page, `${hour(22)}; w.skyForce = 'rain'; ${put(12, 5)}`); await sleep(6000);
  await rec(page, '1-rain', async () => { await sleep(6000); await enter(page); await sleep(8000); });
  if (!(await page.eval<boolean>('!!__game.world.room'))) await enter(page);
  await js(page, `w.skyForce = 'clear'`); await sleep(5000);
  await cell(page, 1, 7); await sleep(600);
  await rec(page, '2-hearth', async () => { await sleep(3000); await hold(page, 'ArrowRight', 1200); await cell(page, 6, 4); await sleep(5000); await cell(page, 1, 7); await sleep(3000); });
  await cell(page, 1, 5); await sleep(600);
  await rec(page, '3-steps', async () => { await hold(page, 'ArrowRight', 2600); await sleep(300); await hold(page, 'ArrowLeft', 2600); await sleep(300); await hold(page, 'ArrowRight', 2600); });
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
  await js(page, `for (const id of Object.keys(p.bag)) if (id !== 'core/maru-house-key') delete p.bag[id]; delete p.ground; w.skyForce = 'rain'; const d = g.bundle.params.day_length_ms; const first = 309924 - 8000; window.__strike = first; s.tick = s.tick < first ? first : 1470965 - 8000; ${put(14, 5)}`);
  await rec(page, '5-strike', async () => { await sleep(13_500); });
  await js(page, `w.skyForce = 'clear'; ${hour(22)}; ${put(12, 9)}`); await sleep(6000);
  await rec(page, '6-frogs', async () => { await sleep(8000); await hold(page, 'ArrowUp', 1500); await hold(page, 'ArrowDown', 1500); await sleep(7000); });
  await js(page, put(12, 8)); await sleep(6000);
  await rec(page, '7-wolf', async () => { await sleep(5000); await hold(page, 'ArrowDown', 1500); await sleep(3500); await hold(page, 'ArrowUp', 1800); await sleep(7500); });
  await js(page, `p.camp = [...new Set([...p.camp, 'core/campfire'])]; p.hp = 100000; ${put(14, 14)}; w.bind(s)`); await sleep(8000);
  await rec(page, '8-fire', async () => { await sleep(8000); await hold(page, 'ArrowDown', 900); await sleep(3500); await hold(page, 'ArrowUp', 1100); await sleep(7000); });
  await js(page, `p.hp = 100000; ${put(20, 5)}; ${hour(23.99)}; const day = g.bundle.params.day_length_ms; s.tick -= Math.max(0, 5000 - 0.01 / 24 * day)`); await sleep(100);
  await rec(page, '9-bell', async () => { await sleep(14_000); });
  console.log('errors', JSON.stringify(page.errors.slice(0, 5)));
} finally { writeFileSync(`${out}/log.txt`, log.join('\n')); await browser.close(); local.server.close(); }
