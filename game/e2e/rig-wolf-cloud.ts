// one-off, never lands: the wolf's dark cloud: she stands still at 16,26 at 22:30 while the bank wolf walks its round; the loop is stepped by hand, 30 frames a second, once with the cloud held off and once with it, the same clock and mist.
// usage: E2E_GPU=1 pnpm exec tsx game/e2e/rig-wolf-cloud.ts <dist> <outdir> <today|cloud|more>
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from './cdp';
import { closeBoxes, serve, wake } from './frame-probe';
import { DESKTOP_1080 } from './viewports';
const [dist, outdir, names = 'today,cloud'] = process.argv.slice(2);
const HOLD: Record<string, string> = { today: 'nocloud', cloud: '', more: 'cloudmore', most: 'cloudmost' };
const FPS = 30; const SECONDS = Number(process.env.SECONDS ?? 13); const AT = (process.env.AT ?? '16,26').split(',').map(Number) as [number, number];
const START = Number(process.env.START ?? -2400); // ms of the day's clock from the wolf's turn into sight
mkdirSync(outdir!, { recursive: true });
const { server, url } = await serve(resolve(dist!));
if (names.split(',').some((n) => !(n in HOLD))) throw new Error('the name is today, cloud, more or most');
const browser = await Browser.launch(); let code = 0;
const eyes: Record<string, string> = {};
try {
  for (const name of names.split(',')) {
    const page = await browser.newPage(DESKTOP_1080);
    await wake(page, url, 'core/west-bank', `&sky=clear&cloud=0${HOLD[name] ? `&hold=${HOLD[name]}` : ''}`);
    const gpu = String(await page.eval(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'n/a'; })()`)); console.log('renderer', gpu);
    if (/swiftshader|llvmpipe|software|n\/a/i.test(gpu)) throw new Error('software renderer: set E2E_GPU=1');
    const put = `(() => { const s = window.__game.session; s.pos = [${AT[0]}, ${AT[1]}]; s.report(s.pos, false, 'walk'); window.__game.world.placePlayer(${AT[0]}, ${AT[1]}); s.facing = 'left'; return 1; })()`;
    await page.eval(put); await sleep(800); await closeBoxes(page);
    await page.eval('(window.__painted.setMinute(1350), 1)');
    await page.waitFor('Math.abs(window.__painted.litMinute - 1350) <= 8', 'the light', 60_000);
    await page.waitFor('window.__painted.deferredDone()', 'the land whole', 300_000, false);
    await page.waitFor('!!(window.__painted.mist && window.__painted.mist.done)', 'the mist and its heights', 60_000);
    // the waits may take minutes, and an hour of the game is 50 s: the hour is set again
    await page.eval('(window.__painted.setMinuteFirstDay(1350), 1)'); await page.waitFor('Math.abs(window.__painted.litMinute - 1350) <= 8', 'the light again', 60_000);
    await sleep(4500); await closeBoxes(page); await page.eval(put);
    await page.eval(`(() => { const l = window.__game.world.game.loop; l.sleep(); l.smoothStep = false; window.__t = l.lastTime; window.__painted.fogTime = 400; return 1; })()`);
    const frames = join(outdir!, `frames-${name}`); rmSync(frames, { recursive: true, force: true }); mkdirSync(frames, { recursive: true });
    const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
    const LOOK = `(() => { const g = window.__game, w = g.world, v = w.cameras.main.worldView, k = 1920 / v.width; const h = w.hazards.find((q) => q.rule && q.rule.id === 'core/bank-wolf'); const c = h.cloud; return { tick: g.session.tick, fog: window.__painted.fogTime, eye: !!(h.gaze && h.gaze.visible), at: h.art && h.art.foot ? [(h.art.foot.x - v.x) * k, (h.art.foot.y - v.y) * k] : null, cloud: c ? c.strength : 0, off: (() => { if (!c || !h.gaze || !h.gaze.visible) return null; const [x, y] = window.__painted.scenePoint(h.gaze.x, h.gaze.y); return [(c.x - x) / 64, (c.y - y) / 64]; })(), gaze: h.gaze ? [(h.gaze.x - v.x) * k, (h.gaze.y - v.y) * k] : null, n: window.__painted.mist.cloudCount, chase: !!g.session.state.player.chase, box: !!document.querySelector('.dialog'), pos: g.session.pos }; })()`;
    const step = async () => { await page.eval(`(window.__t += ${1000 / FPS}, window.__game.world.game.loop.step(window.__t), 1)`); return page.eval<any>(LOOK); };
    // stepped without pictures until the wolf goes up the round's left side, seen from behind, START ms before it turns
    let s = await step(); let up = 0;
    const day = 1200000; const turn = Math.round((1350 / 1440) * day) - Math.floor(day / 2) + 3200; // .scratch/wolf-when.ts: the turn right at 11,23, every 12.82 s
    for (let i = 0; i < 900; i++) { const off = ((((s.tick % day) - turn - START) % 12820) + 12820) % 12820; if (off < 40) break; up++; s = await step(); }
    await page.eval('(window.__painted.fogTime = 400, 1)');
    const log: any[] = [];
    for (let i = 0; i < SECONDS * FPS; i++) {
      s = await step(); log.push(s);
      const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'jpeg', quality: 97 });
      writeFileSync(join(frames, `${String(i).padStart(4, '0')}.jpg`), Buffer.from(r.data, 'base64'));
    }
    writeFileSync(join(outdir!, `log-${name}.json`), JSON.stringify(log));
    eyes[name] = log.map((q) => (q.eye ? '1' : '0')).join('');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, '%04d.jpg'), '-vf', 'format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', join(outdir!, `${name}.mp4`)]);
    console.log(name, JSON.stringify({ waited: up, tick0: log[0].tick, ticks: log.at(-1).tick - log[0].tick, eyeFirst: eyes[name]!.indexOf('1'), cloudFirst: log.findIndex((q) => q.cloud > 0), most: Math.max(...log.map((q) => q.cloud)), drawn: Math.max(...log.map((q) => q.n)), chase: log.some((q) => q.chase), box: log.some((q) => q.box), pos: s.pos, errors: page.errors.slice(0, 3) }));
    rmSync(frames, { recursive: true, force: true });
    const offs = log.filter((q) => q.off && q.cloud > 0).map((q) => Math.hypot(q.off[0], q.off[1]));
    if (offs.some((d) => d > 0.3)) throw new Error(`the cloud is ${Math.max(...offs)} tile from the eyes`);
    if (log.some((q) => q.chase || q.box) || page.errors.length > 0) throw new Error('a chase, a box or a page error: see the line above');
    console.log(`good: ${name}, ${log.length} frames, first tick ${log[0].tick}, eye first at ${eyes[name]!.indexOf('1')}`);
  }
} catch (e) { code = 1; console.log('FAILED', (e as Error).message); } finally { await browser.close(); server.close(); }
process.exit(code);
