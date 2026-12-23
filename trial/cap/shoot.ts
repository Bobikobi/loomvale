// Trial only (branch trial/water-look, never lands): the lake's stills, probes and stepped clips for the water states.
// usage: E2E_GPU=1 pnpm exec tsx trial/cap/shoot.ts <dist> <outdir> <plan.json>
// plan: { minute?, at?, facing?, states?: { name: row }, pages: [ { look, stills?: [...], sweep?: {...}, clips?: [...], probe? } ] }
//   look ''        = today's water (no state in the address)
//   look 'calm'... = a page that draws the water from a state; any row can then be shown on it (window.__waterLook); sky and cloud are the page's weather (clear, 0)
//   a still: { name, t?, state?, row?, raw?, nofade?, hide? } - t the water's own second (held), state a row by name, row numbers laid over it,
//            raw the grade held off, nofade the shadow's share of the water's light off, hide the water layer off
//   a sweep: { name, box: [x, y, w, h], rows: [row, ...] } - one small cut of the frame for each row, graded and raw, to learn the colour through the grade
//   a clip:  { name, seconds?, fps?, state?, row?, t0?, keepFrames? } - a stepped clock, every frame taken, clip.mp4 beside 12 whole frames;
//            the frames are joined by ffmpeg (bt709, tagged) and dropped unless keepFrames; without ffmpeg the 12 whole frames are what comes back
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Browser, sleep, type Page } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { WATER_STATES } from '../../game/src/waterstill';

type Row = Record<string, readonly number[]>;
type Shot = { name: string; t?: number; state?: string; row?: Row; raw?: boolean; nofade?: boolean; hide?: boolean };
type Sweep = { name: string; box: [number, number, number, number]; rows: Row[]; state?: string; t?: number };
type Clip = { name: string; seconds?: number; fps?: number; state?: string; row?: Row; t0?: number; keepFrames?: boolean };
type PageJob = { look: string; sky?: string; cloud?: number; stills?: Shot[]; sweep?: Sweep; clips?: Clip[]; probe?: boolean; dist?: string };
type Plan = { minute?: number; at?: [number, number]; facing?: string; states?: Record<string, Row>; pages: PageJob[] };

const [dist, outdir, planFile] = process.argv.slice(2);
if (!dist || !outdir || !planFile) { console.log('usage: trial/cap/shoot.ts <dist> <outdir> <plan.json>'); process.exit(2); }
const OUT = resolve(outdir);
mkdirSync(OUT, { recursive: true });
const plan = JSON.parse(readFileSync(planFile, 'utf8')) as Plan;
const MINUTE = plan.minute ?? 780, AT = plan.at ?? [12, 17], FACING = plan.facing ?? 'left';
const STATES: Record<string, Row> = { ...(WATER_STATES as unknown as Record<string, Row>), ...(plan.states ?? {}) };
const rowOf = (page: PageJob, state?: string, row?: Row): Row | null => {
  if (!page.look) return null;
  const base = STATES[state ?? page.look];
  if (!base) throw new Error(`no state ${state ?? page.look}`);
  return { ...base, ...(row ?? {}) };
};
const nearest = (x: number, y: number): string => `(() => { const g = window.__game, s = g.session, w = g.world; for (let r = 0; r <= 5; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; const tx = ${x} + dx, ty = ${y} + dy; try { if (w.canWalk(s, tx, ty, [tx, ty])) return [tx, ty]; } catch (e) {} } return null; })()`;
const move = (x: number, y: number, f: string): string => `(() => { const g = window.__game, s = g.session; s.pos = [${x}, ${y}]; s.state.player.at = [${x}, ${y}]; s.facing = '${f}'; g.world.bind(s); return 1; })()`;
const setRow = (row: Row | null): string => `(window.__waterLook = ${row ? JSON.stringify(row) : 'undefined'}, 1)`;
const local = await serve(resolve(dist));
const others = new Map<string, Awaited<ReturnType<typeof serve>>>();   // a page may name a dist of its own (the same build with one tile changed)
const browser = await Browser.launch();
const meta: Record<string, unknown> = { dist: resolve(dist), minute: MINUTE, at: AT, facing: FACING, shots: [] as unknown[] };
const save = (): void => writeFileSync(join(OUT, 'meta.json'), JSON.stringify(meta, null, 1));
try {
  for (const job of plan.pages) {
    if (job.dist && !others.has(job.dist)) others.set(job.dist, await serve(resolve(job.dist)));
    const from = job.dist ? others.get(job.dist)! : local;
    const page: Page = await browser.newPage(DESKTOP_1080);
    const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
    await wake(page, from.url, 'core/west-bank', `&sky=${job.sky ?? 'clear'}&cloud=${job.cloud ?? 0}&hold=clock${job.look ? `&waterlook=${job.look}` : ''}`);
    await sleep(4000); await closeBoxes(page);
    await page.eval(`(window.__painted.setMinuteFirstDay(${MINUTE}), 1)`);
    const t = (await page.eval<[number, number] | null>(nearest(AT[0], AT[1]))) ?? AT;
    await page.eval(move(t[0], t[1], FACING));
    await page.waitFor(`Math.abs(window.__painted.litMinute - ${MINUTE}) <= 6`, `minute ${MINUTE}`, 60_000);
    await closeBoxes(page);
    await sleep(4500);
    for (let q = 0; q < 4; q++) { const shut = await page.eval<boolean>(`(() => { const b = [...document.querySelectorAll('button')].find((b) => b.offsetParent && /On we go/i.test(b.textContent)); if (b) b.click(); return !!b; })()`); if (!shut) break; await sleep(700); }
    const state = await page.eval(`(() => { const P = window.__painted, w = window.__game.world, v = w.cameras.main.worldView, s = P.still; return { lit: P.litMinute, view: [v.x, v.y, v.width, v.height], zoom: w.cameras.main.zoom, fig: [(w.player.x - v.x) / v.width, (w.player.y - v.y) / v.height], light: s && s.light, fade: s && s.fade, fadeOfWater: P.fadeOfWater, sunWeather: P.sunWeather, wind: P.wind, hold: [...P.hold], waterTime: P.waterTime, errors: 0 }; })()`);
    console.log('page', job.look || 'today', JSON.stringify(state));
    (meta.shots as unknown[]).push({ page: job.look || 'today', dist: job.dist ?? dist, tile: t, state });
    save();
    const fade0 = await page.eval<number>(`window.__painted.still ? window.__painted.still.fade : 0`);
    for (const shot of job.stills ?? []) {
      await page.eval(setRow(rowOf(job, shot.state, shot.row)));
      await page.eval(`(() => { const P = window.__painted; P.hold.add('water'); P.seekLook(${shot.t ?? 20}); P.hold.${shot.raw ? 'add' : 'delete'}('grade'); P.hold.${shot.hide ? 'add' : 'delete'}('nowater'); if (P.still) P.still.fade = ${shot.nofade ? 0 : fade0}; return 1; })()`);
      await sleep(450);
      await page.screenshot(join(OUT, `${shot.name}.png`));
      console.log('still', shot.name);
    }
    if (job.sweep) {
      const sw = job.sweep, [x, y, w, h] = sw.box, dir = join(OUT, sw.name);
      mkdirSync(dir, { recursive: true });
      await page.eval(`(() => { const P = window.__painted; P.hold.add('water'); P.seekLook(${sw.t ?? 20}); P.hold.delete('nowater'); if (P.still) P.still.fade = ${fade0}; return 1; })()`);
      for (let i = 0; i < sw.rows.length; i++) {
        await page.eval(setRow(rowOf(job, sw.state, sw.rows[i])));
        for (const mode of ['grade', 'raw']) {
          await page.eval(`(window.__painted.hold.${mode === 'raw' ? 'add' : 'delete'}('grade'), 1)`);
          await sleep(220);
          const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png', clip: { x, y, width: w, height: h, scale: 1 } });
          writeFileSync(join(dir, `${String(i).padStart(3, '0')}-${mode}.png`), Buffer.from(r.data, 'base64'));
        }
      }
      await page.eval(`(window.__painted.hold.delete('grade'), 1)`);
      writeFileSync(join(dir, 'rows.json'), JSON.stringify(sw.rows));
      console.log('sweep', sw.name, sw.rows.length);
    }
    for (const clip of job.clips ?? []) {
      const FPS = clip.fps ?? 60, SECONDS = clip.seconds ?? 14, dt = 1000 / FPS, dir = join(OUT, clip.name);
      mkdirSync(dir, { recursive: true });
      // frames that are not kept stay out of the result folder: a run cut off in the middle then brings back small files only
      const frames = clip.keepFrames ? join(dir, 'frames') : mkdtempSync(join(tmpdir(), 'shoot-'));
      mkdirSync(frames, { recursive: true });
      await page.eval(setRow(rowOf(job, clip.state, clip.row)));
      await page.eval(`(() => { const P = window.__painted; P.hold.delete('water'); P.hold.delete('grade'); P.hold.delete('nowater'); if (P.still) P.still.fade = ${fade0}; P.seekLook(${clip.t0 ?? 20}); return 1; })()`);
      // from here the frame clock is ours: the callbacks queue and run once a step, with a time that grows by exactly dt
      await page.eval(`(() => { if (window.__step) return 1; let q = []; let v = performance.now(); window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
        window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; return 1; })()`);
      for (let i = 0; i < FPS * 2; i++) await page.eval(`window.__step(${dt})`);
      await page.eval(`(window.__painted.seekLook(${clip.t0 ?? 20}), 1)`);
      const n = Math.round(FPS * SECONDS), keep = new Set(Array.from({ length: 12 }, (_, k) => Math.round((k * (n - 1)) / 11)));
      const t0 = Date.now(), rows: unknown[] = [];
      for (let i = 0; i < n; i++) {
        await page.eval(`window.__step(${dt})`);
        rows.push(await page.eval(`(() => { const w = window.__game.world, c = w.cameras.main, p = w.player; return [w.game.loop.delta, p.x * c.zoom, p.y * c.zoom, c.scrollX * c.zoom, c.scrollY * c.zoom, window.__painted.waterTime]; })()`));
        const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });   // lossless: a JPEG frame lifted blue by 0.7 of a level before the join
        writeFileSync(join(frames, `${String(i).padStart(4, '0')}.png`), Buffer.from(r.data, 'base64'));
        if (keep.has(i)) await page.screenshot(join(dir, `f${String(i).padStart(4, '0')}.png`));
        if (i % 120 === 0) console.log('clip', clip.name, 'frame', i, `${((Date.now() - t0) / 1000).toFixed(0)} s`);
      }
      writeFileSync(join(dir, 'rec.json'), JSON.stringify({ fps: FPS, dt, seconds: SECONDS, columns: ['loop_delta_ms', 'her_x_device', 'her_y_device', 'scroll_x_device', 'scroll_y_device', 'water_s'], rows }));
      let joined = true;
      try {
        // the colour's matrix is written into the file, so a player and the gate read back the colours that were drawn
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, '%04d.png'), '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv420p',
          '-c:v', 'libx264', '-crf', '14', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', join(dir, 'clip.mp4')]);
      } catch (e) { joined = false; console.log('clip', clip.name, 'NOT JOINED:', String(e).slice(0, 300)); }
      if (!clip.keepFrames) rmSync(frames, { recursive: true, force: true });
      console.log('clip', clip.name, joined ? 'done' : 'frames only', n, 'frames', `${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
    console.log("errors", JSON.stringify(page.errors.slice(0, 6)));
    page.close();
    (meta.shots as unknown[]).push({ page: job.look || 'today', errors: page.errors.slice(0, 6) });
    save();
  }
  console.log('SHOOT-DONE');
} catch (e) { console.log('FAILED', String(e)); process.exitCode = 1; } finally { await browser.close(); local.server.close(); for (const o of others.values()) o.server.close(); }
process.exit(process.exitCode ?? 0);
