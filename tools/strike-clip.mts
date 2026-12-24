/** A rig, not for landing: one build's clip of two lightning strikes at 22:30 in the rain, on a stepped clock. `E2E_GPU=1 pnpm exec tsx tools/strike-clip.mts <painted build> <out folder>`. The strokes are the game's own (lightning.ts); only their moment is set here. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from '../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../game/e2e/frame-probe';
import { flashAt, lightningStrokes } from '../game/src/lightning';
import { SETTLED } from './src/painted-gate';
import { BUSY, SEEDED_RANDOM, STEPPED_CLOCK } from './src/pixel-compare';
import { stillSceneWrite } from './src/still-scene';

const [dist, to] = process.argv.slice(2);
if (!dist || !to) throw new Error('strike-clip <painted build> <out folder>');
const out = resolve(to);
const FPS = 60;
const SECONDS = 5;
mkdirSync(join(out, 'frames'), { recursive: true });
const near = { atMs: 1200, soundAtMs: 1e9, seed: 11, distanceMetres: 500, pan: 0 };
const far = { ...near, atMs: 3300, seed: 5, distanceMetres: 1200 };
const flash = Array.from({ length: FPS * SECONDS }, (_, i) => Math.max(...[near, far].map((s) => flashAt(s, (i * 1000) / FPS, false, false, lightningStrokes(s)))));
console.log('strokes', JSON.stringify([near, far].map((s) => lightningStrokes(s).map((q) => [q.offsetMs, Math.round(q.durationMs), +q.lift.toFixed(2)]))), 'peak', Math.max(...flash).toFixed(3));
const local = await serve(resolve(dist));
const browser = await Browser.launch();
try {
  const page = await browser.newPage({ width: 1920, height: 1080, mobile: false, scale: 1 });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEEDED_RANDOM });
  await wake(page, local.url, 'core/west-bank', '&sky=rain&cloud=0&hold=nomist,nofog', 'Human');
  await page.eval(`(() => { document.getElementById('ui').style.visibility = 'hidden'; const g = window.__game, s = g.session, w = g.world;
    s.pos = [11, 5]; s.report(s.pos, false, 'walk'); s.facing = 'down'; ${stillSceneWrite({ minute: 1350 })}; w.refresh(); w.lanternFor = undefined; return 1; })()`);
  for (let k = 0, calm = 0; k < 600 && calm < 4; k++) {
    await sleep(500);
    await closeBoxes(page);
    await page.eval('(window.__game.world.lanternFor = undefined, 1)');
    calm = (await page.eval<boolean>(SETTLED)) && (await page.eval<number>(BUSY)) === 0 ? calm + 1 : 0;
  }
  // the valley's mist is held off (`hold=nomist,nofog`), or the clip shows a cloud round her and nothing of the land
  if (await page.eval<boolean>('!!window.__painted.mist')) throw new Error("the valley's mist is still drawn");
  // the night ran on while the land settled: back to 22:30, and from here the clock is ours (the day's own clock runs on, as in play)
  await page.eval(stillSceneWrite({ minute: 1350 }));
  await page.eval(STEPPED_CLOCK);
  // the game's own strikes are kept out, and the two of this clip are handed to the same call
  await page.eval(`(() => { const g = window.__game.world.grade; if (!g || typeof g.setFlash !== 'function') throw new Error('no grade'); const own = g.setFlash.bind(g); window.__f = 0; g.setFlash = () => own(window.__f); return 1; })()`);
  for (let i = 0; i < 180; i++) await page.eval(`window.__step(${1000 / FPS})`);
  const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
  for (const [i, f] of flash.entries()) {
    await page.eval(`(window.__f = ${f}, window.__step(${1000 / FPS}))`);
    const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, 'frames', `${String(i).padStart(4, '0')}.png`), Buffer.from(r.data, 'base64'));
  }
  const zoom = await page.eval<number>('window.__game.world.cameras.main.zoom');
  writeFileSync(join(out, 'take.json'), JSON.stringify({ fps: FPS, zoom, flash, errors: page.errors.slice(0, 5) }));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(out, 'frames', '%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14', join(out, 'clip.mp4')]);
  console.log('done', flash.length, 'frames, zoom', zoom, 'errors', page.errors.length);
} finally {
  await browser.close();
  local.server.close();
}
