// Trial only (branch trial/cooking-fire-rig, never lands): the stills and the films of food on the camp's fire (#2023), on develop's build and on the branch's.
// usage: E2E_GPU=1 pnpm exec tsx tools/trial/cook-shoot.ts <dist> <beside dist or -> <outdir> [plan.json] [--only name,name]
// plan (tools/trial/cook-plan.json): [{ name, hour, sky, recipe, lost?, film? }]. She stands beside the burning camp fire, waits REST s, cooks once, and AFTER s follow.
// A scene gives whole-frame stills at named moments (rest, jump, steam, late, puff, after); one with `film` gives clip.mp4 too, with the game's own sound on the same
// stepped clock, its meta for `pnpm clip:gate`, and a pair (develop left, this branch right) when a second build is named.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { type State, campTile, craftChanceBp, drawBasisPoints } from '@game/kernel';
import { Browser, sleep, type Page } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { CAMERA_DEG } from '../src/clip-gate';
import { SETTLED } from '../src/painted-gate';
import { BUSY, SEEDED_RANDOM } from '../src/pixel-compare';
import { loadBundle } from '../test/helpers/world';

interface Scene { name: string; hour: string; sky: 'clear' | 'rain'; recipe: string; lost?: boolean; film?: boolean }
const words = process.argv.slice(2);
const cut = words.indexOf('--only');
const only = cut < 0 ? undefined : words.splice(cut, 2)[1]!.split(',');
const [dist, beside, outdir, planFile = 'tools/trial/cook-plan.json'] = words;
if (!dist || !beside || !outdir) { console.log('usage: tools/trial/cook-shoot.ts <dist> <beside dist or -> <outdir> [plan.json] [--only name,name]'); process.exit(2); }
const plan = (JSON.parse(readFileSync(planFile, 'utf8')) as Scene[]).filter((s) => !only || only.includes(s.name));
const b = loadBundle();
const [fx, fy] = campTile(b, 'fire')!;
// beside the fire, her face to it: the tile under it is no place to stand
const AT = [fx + 1, fy] as const;
const FPS = 60, dt = 1000 / FPS, REST = 2, AFTER = 5;
const OUT = resolve(outdir);
mkdirSync(OUT, { recursive: true });
const report: Record<string, unknown>[] = [];
const save = (): void => writeFileSync(join(OUT, 'cook.json'), `${JSON.stringify(report, null, 1)}\n`);

/** The page's sound on the stepped clock: every call the game makes at its currentTime lands at the virtual one (an offline context behind a proxy). */
const AUDIO = `(() => { const aud = { t: 0, ctx: null }; window.__aud = aud; const Off = window.OfflineAudioContext;
  window.AudioContext = function () { const off = new Off(2, 48000 * 24, 48000); aud.ctx = off;
    return new Proxy(off, { get(t, k) { if (k === 'currentTime') return aud.t; if (k === 'state') return 'running'; if (k === 'resume' || k === 'suspend') return () => Promise.resolve();
      const v = Reflect.get(t, k, t); return typeof v === 'function' ? v.bind(t) : v; } }); };
  window.webkitAudioContext = window.AudioContext; })();`;
/** One frame's own numbers: the clock, whether food is on, the flare, the steam, the smoke's gain and its puffs, the rain, and where her feet are on the screen. */
const ROW = `(() => { const w = __game.world, s = __game.session, c = w.cameras.main, f = w.campFireAir.get('core/campfire'), a = f && f.answer, k = __painted.air && __painted.air.sourced && __painted.air.sourced.get('smoke:core/campfire');
  return [s.tick, w.cook ? 1 : 0, a ? a.flare : null, a ? a.steam : null, a ? a.smokeAmount : null, k ? k.imgs.filter((i) => i && i.visible).length : null, w.rainNow, s.busy ? 1 : 0, (w.player.x - c.worldView.x) * c.zoom, (w.player.y - c.worldView.y) * c.zoom]; })()`;

async function open(browser: Browser, url: string, scene: Scene): Promise<Page> {
  const page = await browser.newPage(DESKTOP_1080);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEEDED_RANDOM });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: AUDIO });
  await wake(page, url, 'core/west-bank', '&sky=clear&cloud=0&hold=clock');
  const minute = Number(scene.hour.slice(0, 2)) * 60 + Number(scene.hour.slice(3));
  await page.eval(`(() => { document.getElementById('ui').style.visibility = 'hidden'; const g = __game, s = g.session, w = g.world, p = s.state.player;
    w.skyForce = '${scene.sky}'; p.camp = ['core/campfire']; p.own = null;
    for (const r of ['core/berry-mash', 'core/herb-stew']) if (!p.recipes.includes(r)) p.recipes.push(r);
    p.bag = { 'core/berry': 12, 'core/herb': 12, 'core/mushroom': 12 };
    s.pos = [${AT.join(', ')}]; p.at = [${AT.join(', ')}]; s.report(s.pos, false, 'walk'); s.facing = 'left';
    // no quest ends and no level comes with the dish: nothing else than the fire answers it. A lost dish needs a cook of the first level, whose level is taken out below
    p.quests = Object.fromEntries(Object.keys(g.bundle.quests).map((id) => [id, 'done'])); p.journal = Object.keys(g.bundle.items).sort(); p.xp['core/cooking'] = ${scene.lost ? 0 : 10_000}; w.bind(s);
    __painted.setMinuteFirstDay(${minute}); w.refresh(); w.lanternFor = undefined; return 1; })()`);
  await sleep(1500);
  await closeBoxes(page);
  const end = Date.now() + 300_000;
  for (let calm = 0; calm < 4; ) {
    if (Date.now() > end) throw new Error(`${scene.name}: the land did not settle in five minutes`);
    await sleep(500);
    calm = (await page.eval<boolean>(SETTLED)) && (await page.eval<number>(BUSY)) === 0 ? calm + 1 : 0;
  }
  await closeBoxes(page);
  return page;
}

/** The try whose draw the rules lose, from her own seed: her tries of the dish are set just before it. */
async function loseNext(page: Page, recipe: string): Promise<number> {
  const state = JSON.parse(await page.eval<string>('JSON.stringify(__game.session.state)')) as State;
  const chance = craftChanceBp(b, state, recipe);
  if (chance >= 10_000) throw new Error(`${recipe}: she never loses it`);
  let n = 0;
  while (drawBasisPoints(state.seed, `craft:${recipe}`, n) < chance) n++;
  await page.eval(`(__game.session.state.player.tries['${recipe}'] = ${n}, 1)`);
  return n;
}

async function shoot(browser: Browser, url: string, scene: Scene, build: string): Promise<string | undefined> {
  const dir = join(OUT, build, scene.name);
  mkdirSync(dir, { recursive: true });
  const page = await open(browser, url, scene);
  const renderer = await page.eval<string>(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'no webgl'; })()`);
  if (/swiftshader|llvmpipe|no webgl/i.test(renderer)) throw new Error(`no graphics card draws here: ${renderer}`);
  const tries = scene.lost ? await loseNext(page, scene.recipe) : undefined;
  // from here the frame clock is ours, and the game's clock runs on it
  await page.eval(`(() => { let q = []; let v = performance.now(); window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
    window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; __painted.hold.delete('clock'); return 1; })()`);
  for (let i = 0; i < FPS * 4 || (scene.sky === 'rain' && i < FPS * 30 && (await page.eval<number>('__game.world.rainNow')) < 0.95); i++) await page.eval(`window.__step(${dt})`);
  const ms = b.recipes[scene.recipe]!.active_ms, start = REST * FPS, over = start + Math.round((ms / 1000) * FPS), n = over + AFTER * FPS;
  const marks = new Map<number, string>([[start - 1, 'rest'], [start + Math.round(0.4 * FPS), 'jump'], [start + 2 * FPS, 'steam'], [over - 6, 'late'], [over + Math.round(0.9 * FPS), 'puff'], [n - 1, 'after']]);
  const frames = scene.film ? mkdtempSync(join(tmpdir(), 'cook-')) : undefined;
  const rows: unknown[][] = [];
  let said: string | undefined;
  for (let i = 0; i < n; i++) {
    if (i === start) said = await page.eval<string>(`(() => { const s = __game.session, r = s.act({ t: 'craft', recipe: '${scene.recipe}', at: s.pos }); s.deferred = s.deferred.filter((e) => e.e !== 'level'); return JSON.stringify(r.ok ? r.events.map((e) => e.e) : r.error); })()`);
    await page.eval(`(window.__aud.t += ${dt / 1000}, window.__step(${dt}))`);
    rows.push([i / FPS, ...(await page.eval<unknown[]>(ROW))]);
    const mark = marks.get(i);
    if (!frames && !mark) continue;
    const { data } = await page.send<{ data: string }>('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
    if (frames) writeFileSync(join(frames, `${String(i).padStart(4, '0')}.png`), Buffer.from(data, 'base64'));
    if (mark) writeFileSync(join(dir, `${scene.name}-${mark}.png`), Buffer.from(data, 'base64'));
  }
  const lostNow = said?.includes('"miss"') ?? false;
  if (!said?.includes('"busy"') || lostNow !== (scene.lost === true)) throw new Error(`${scene.name}: the rules said ${said}`);
  // the sound the game scheduled on that clock
  const b64 = await page.eval<string>(`(async () => { const buf = await window.__aud.ctx.startRendering(); const n = Math.round(${n / FPS} * buf.sampleRate), l = buf.getChannelData(0), r = buf.getChannelData(1);
    const o = new Int16Array(n * 2); for (let i = 0; i < n; i++) { o[2 * i] = Math.max(-32768, Math.min(32767, Math.round(l[i] * 32767))); o[2 * i + 1] = Math.max(-32768, Math.min(32767, Math.round(r[i] * 32767))); }
    let s = ''; const u = new Uint8Array(o.buffer); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); })()`);
  const pcm = Buffer.from(b64, 'base64');
  // loudness a quarter second, dBFS, of both sides together
  const loud: number[] = [];
  for (let at = 0; at + 48_000 <= pcm.length; at += 48_000) {
    let sum = 0;
    for (let i = at; i < at + 48_000; i += 2) sum += (pcm.readInt16LE(i) / 32768) ** 2;
    loud.push(Math.round(200 * Math.log10(Math.sqrt(sum / 24_000) || 1e-6)) / 10);
  }
  writeFileSync(join(dir, 'rec.json'), JSON.stringify({ fps: FPS, columns: ['t_s', 'tick', 'cooking', 'flare', 'steam', 'smoke_gain', 'puffs', 'rain', 'busy', 'feet_x', 'feet_y'], rows, loud_dbfs_quarter_s: loud }));
  report.push({ build, scene, renderer, tries, said, errors: page.errors.slice(0, 6) });
  save();
  page.close();
  if (!frames) return undefined;
  const raw = join(dir, 'audio.raw');
  writeFileSync(raw, pcm);
  const clip = join(dir, 'clip.mp4');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, '%04d.png'), '-f', 's16le', '-ar', '48000', '-ac', '2', '-i', raw, '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv420p',
    '-c:v', 'libx264', '-crf', '14', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', clip]);
  rmSync(frames, { recursive: true, force: true });
  rmSync(raw);
  const feet = (shift: number): object[] => [0, n >> 1, n - 1].map((i) => ({ frame: i, x: Math.round((rows[i]![9] as number) - shift), y: Math.round(rows[i]![10] as number) }));
  writeFileSync(join(dir, 'clip.meta.json'), JSON.stringify({ body: 'none', elev_deg: CAMERA_DEG, art_px_scale: 1, fps: FPS, compare: `${build === 'today' ? 'develop' : 'food on the camp fire (#2023)'}: ${scene.name}, she stands and cooks ${scene.recipe} once; stepped clock, true size`, subject_feet_px: feet(0) }));
  writeFileSync(join(dir, 'pair-feet.json'), JSON.stringify(feet(480)));
  return clip;
}

const browser = await Browser.launch();
// the branch first: a machine cut off by the time brings back what has no other source
const builds = [{ id: 'food', dist }, ...(beside === '-' ? [] : [{ id: 'today', dist: beside }])];
const missed: string[] = [];
const clips = new Map<string, string>();
try {
  for (const build of builds) {
    const local = await serve(resolve(build.dist));
    try {
      for (const scene of plan) {
        const t0 = Date.now();
        try {
          const clip = await shoot(browser, local.url, scene, build.id);
          if (clip) clips.set(`${build.id}/${scene.name}`, clip);
          console.log(`${build.id}/${scene.name} ${Math.round((Date.now() - t0) / 1000)} s`);
        } catch (e) {
          // one scene that breaks does not take the others with it
          missed.push(`${build.id}/${scene.name}`);
          console.log(`MISSED ${build.id}/${scene.name}: ${String(e)}`);
        }
      }
    } finally {
      local.server.close();
    }
  }
  for (const { name } of plan) {
    const a = clips.get(`today/${name}`), z = clips.get(`food/${name}`);
    if (!a || !z) continue;
    const dir = join(OUT, 'pair');
    mkdirSync(dir, { recursive: true });
    // the middle half of each at true size, develop on the left; heard is this branch
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', a, '-i', z, '-filter_complex', '[0:v]crop=960:1080:480:0[l];[1:v]crop=960:1080:480:0[r];[l][r]hstack=inputs=2[v]', '-map', '[v]', '-map', '1:a', '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:a', 'copy', '-movflags', '+faststart', join(dir, `${name}.mp4`)]);
    const left = JSON.parse(readFileSync(join(OUT, 'today', name, 'pair-feet.json'), 'utf8')) as { frame: number; x: number; y: number }[];
    const right = (JSON.parse(readFileSync(join(OUT, 'food', name, 'pair-feet.json'), 'utf8')) as typeof left).map((f) => ({ ...f, x: f.x + 960 }));
    writeFileSync(join(dir, `${name}.meta.json`), JSON.stringify({ body: 'none', elev_deg: CAMERA_DEG, art_px_scale: 1, fps: FPS, compare: `develop on the left, food on the camp fire (#2023) on the right: ${name}; stepped clock, true size`, subject_feet_px: [...left, ...right] }));
  }
  console.log(missed.length > 0 ? `COOK-DONE without ${missed.join(', ')}` : 'COOK-DONE');
  if (missed.length > 0) process.exitCode = 1;
} catch (e) {
  console.log('FAILED', String(e));
  process.exitCode = 1;
} finally {
  save();
  await browser.close();
}
process.exit(process.exitCode ?? 0);
