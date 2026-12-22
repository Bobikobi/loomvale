/** Trial branch only, never landed: one play-through of Maru's room and its cellar on a stepped clock, drawn without a GPU. Called as `pnpm stills --dist D --out O`. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, type Page } from '../../game/e2e/cdp';
import { serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080, PHONE } from '../../game/e2e/viewports';

const arg = (n: string) => process.argv[process.argv.indexOf(`--${n}`) + 1]!;
const DIST = resolve(arg('dist')), OUT = resolve(arg('out'));
const FPS = 30, DT = 1000 / FPS;
const FACTS = `(() => { const g = window.__game, w = g.world, r = w.room, s = g.session, day = g.bundle.params.day_length_ms; const p = document.querySelector('.prompt');
  const m = Math.floor(((s.tick + Math.floor(day / 2)) % day) * 1440 / day); const on = !!(r && r.ready); const c = on ? r.cameras.main : null;
  return { room: on, cellar: on && r.cellar, leaving: on && r.leaving, entering: !!w.entering, sleeping: on && r.sleeping, feet: on ? [r.body.x / 64, r.body.y / 64] : null, facing: on ? r.facing : s.facing, out: [...s.pos],
    clock: String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'), hp: s.state.player.hp, busy: s.busy, prompt: p && !p.hidden ? p.textContent.trim() : '', dialog: document.querySelector('.dialog')?.textContent?.slice(0, 160) ?? '', banner: !!document.querySelector('.banner'),
    toast: [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | '), hud: document.querySelector('.clock')?.textContent ?? '', zoom: c?.zoom, view: c && [c.worldView.x, c.worldView.y, c.worldView.width, c.worldView.height], player: on && r.player ? [r.player.x, r.player.y, r.player.displayHeight] : null }; })()`;
interface F { room: boolean; cellar: boolean; leaving: boolean; entering: boolean; sleeping: boolean; feet: number[] | null; clock: string; prompt: string; dialog: string; banner: boolean; toast: string; [k: string]: unknown }
const CLOCK = `(() => { let q = [], v = performance.now(), n = 1e6, calls = 0; const timers = new Map(); const st = window.setTimeout.bind(window), ct = window.clearTimeout.bind(window);
  performance.now = () => v + (calls++) * 0.0005;
  window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
  window.setTimeout = (cb, ms = 0, ...a) => { if (typeof cb !== 'function') return st(cb, ms); const id = ++n; timers.set(id, { at: v + ms, run: () => cb(...a) }); return id; };
  window.clearTimeout = (id) => { if (!timers.delete(id)) ct(id); };
  window.__step = (d) => { v += d; calls = 0; for (const [id, t] of [...timers].sort((x, y) => x[1].at - y[1].at)) if (t.at <= v && timers.delete(id)) t.run(); const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; return 1; })()`;
const t0 = Date.now();
const log = (what: string, f?: unknown) => console.log(`[${Math.round((Date.now() - t0) / 1000)} s] ${what}`, f === undefined ? '' : JSON.stringify(f));

async function play(page: Page, tag: string, clip: boolean): Promise<void> {
  const frames = join(OUT, 'frames');
  let recording = false, n = 0;
  const rows: unknown[] = [];
  const facts = () => page.eval<F>(FACTS);
  const step = async (): Promise<F> => {
    await page.eval(`window.__step(${DT})`);
    const f = await facts();
    if (recording) {
      const r = await page.send<{ data: string }>('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
      writeFileSync(join(frames, `${String(n).padStart(5, '0')}.jpg`), Buffer.from(r.data, 'base64'));
      rows.push({ n: n++, ...f });
    }
    return f;
  };
  const wait = async (k: number) => { for (let i = 0; i < k; i++) await step(); };
  const shot = async (name: string) => { await page.screenshot(join(OUT, `${tag}-${name}.png`)); log(`${tag} ${name}`, await facts()); };
  const until = async (key: string | undefined, done: (f: F) => boolean, what: string, most = 240): Promise<F> => {
    if (key) await page.key(key, 'keyDown');
    try { for (let i = 0; i < most; i++) { const f = await step(); if (done(f)) return f; } throw new Error(`never reached: ${what}`); } finally { if (key) await page.key(key, 'keyUp'); }
  };
  const press = async (k: string) => { await page.key(k, 'keyDown'); await step(); await page.key(k, 'keyUp'); await step(); };
  const dismiss = async () => { for (let i = 0; i < 30; i++) { const f = await step(); if (!f.dialog) return; log('dialog', f.dialog); await press('Enter'); await wait(6); } };
  const minute = (m: number) => page.eval(`(() => { const s = window.__game.session, day = window.__game.bundle.params.day_length_ms; const at = (Math.ceil(${m} * day / 1440) + day - Math.floor(day / 2)) % day; s.tick += (at - (s.tick % day) + day) % day; window.__painted?.setMinute?.(${m}); })()`);
  try {
    await page.eval(CLOCK);
    await wait(3);
    // the player comes to the door after dark
    await minute(1260); await dismiss();
    await page.eval(`(() => { const g = window.__game, s = g.session, p = s.state.player, d = g.bundle.npcs['core/elder'].home.door; p.bag['core/maru-house-key'] = 1; if (!p.journal.includes('core/maru-house-key')) p.journal = [...p.journal, 'core/maru-house-key'].sort();
      s.pos = [d[0], d[1] + 1]; s.facing = 'up'; g.world.placePlayer(d[0], d[1] + 1); })()`);
    await wait(12); await dismiss();
    await shot('0-door-night');
    await until(undefined, (f) => f.prompt.includes('Enter '), 'the door prompt at night');
    await press('Space');
    await until(undefined, (f) => f.room && !f.leaving && !f.entering, 'the room');
    await until(undefined, (f) => !f.banner, 'the banner to go', 400);
    await wait(12); await dismiss();
    await shot('1-room-night');
    if (clip) { mkdirSync(frames, { recursive: true }); recording = true; await wait(8); }
    await until('ArrowLeft', (f) => !!f.feet && f.feet[0]! <= 1.55, 'left to the stairs column');
    await until('ArrowUp', (f) => !!f.feet && f.feet[1]! <= 6.55, 'up beside the stairs');
    await until('ArrowLeft', (f) => f.prompt.includes('cellar'), 'the stairs prompt');
    await wait(8); await shot('2-stairs-night');
    await press('Space');
    await until(undefined, (f) => f.room && f.cellar && !f.leaving, 'the cellar');
    await until(undefined, (f) => !!f.dialog, 'the line that says what the cellar is'); await wait(24);
    await shot('3-cellar-line');
    await dismiss();
    await until('ArrowUp', (f) => f.prompt.includes('Sleep') || (!!f.feet && f.feet[1]! <= 4.3), 'the bed');
    await until(undefined, (f) => f.prompt.includes('Sleep'), 'the bed prompt'); await wait(8);
    await shot('4-bed-night');
    await press('Space');
    await until(undefined, (f) => f.sleeping, 'lying down');
    if (await page.eval(`!!document.querySelector('.day-summary, [class*=day-summary]')`)) throw new Error('the day summary opened over the falling dark');
    await until(undefined, (f) => !f.sleeping, 'the dark to pass');
    for (let i = 0; i < 90 && !(await page.eval(`[...document.querySelectorAll('button')].some((b) => b.textContent.includes('On we go'))`)); i++) await step();
    await wait(24); await shot('5-day-summary');
    await page.eval(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('On we go')).click()`);
    await wait(8); await dismiss();
    await shot('5-cellar-dawn');
    await until('ArrowDown', (f) => !f.cellar && f.room && !f.leaving, 'the way back up');
    await wait(20);
    recording = false;
    await shot('6-room-dawn');
    await minute(780); await wait(20); await dismiss(); await shot('7-room-noon');
    await until('ArrowRight', (f) => !!f.feet && f.feet[0]! >= 3.45, 'back to the door column');
    await until('ArrowDown', (f) => !f.room, 'out of the house');
    await wait(20); await shot('8-outside');
    log(`PART ${tag} OK, page errors`, page.errors.slice(0, 5));
  } catch (e) {
    log(`PART ${tag} FAILED ${e instanceof Error ? e.message : String(e)}`, await facts().catch(() => 'no facts'));
    log('page errors', page.errors.slice(0, 5));
    await page.screenshot(join(OUT, `${tag}-failed.png`)).catch(() => undefined);
    throw e;
  } finally {
    if (rows.length > 0) {
      writeFileSync(join(OUT, 'take.json'), JSON.stringify({ fps: FPS, rows }));
      try {
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, '%05d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14', join(OUT, 'clip.mp4')]);
        rmSync(frames, { recursive: true });
      } catch (e) { log(`no ffmpeg here, the frames come back: ${String(e).slice(0, 200)}`); }
      log(`clip ${n} frames, ${(n / FPS).toFixed(2)} s`);
    }
  }
}

async function main(): Promise<number> {
  mkdirSync(OUT, { recursive: true });
  const { server, url } = await serve(DIST);
  const browser = await Browser.launch();
  let failed = 0;
  try {
    for (const [tag, view, clip] of [['desktop', DESKTOP_1080, true], ['phone', PHONE, false]] as const) {
      const page = await browser.newPage(view);
      try { await wake(page, url, 'core/north-meadow'); log(`${tag} awake`); await play(page, tag, clip); } catch (e) { failed++; console.error(e); }
      page.close();
    }
  } finally { await browser.close().catch(() => undefined); server.close(); }
  return failed ? 1 : 0;
}
main().then((c) => process.exit(c), (e: unknown) => { console.error(e); process.exit(1); });
