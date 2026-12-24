/**
 * Trial only (branch rig/window-takes, never lands): one take of the bag's window opening and closing, for one clip of today, #1871 and #1849's A and B.
 * The town square at noon, one seed and one stepped clock, so the takes show the same world and differ in the window alone. 30 pictures a second, 12 s.
 * The page's timers and its CSS and Web animations are held and moved by the same clock (a picture takes longer than a frame), so the pace in the clip is the game's.
 *
 *   E2E_GPU=1 pnpm exec tsx trial/windows/rec.ts <dist> <outdir> <today|bag|a|b> [pictures, default 360 | card]
 *
 * `card` is the take for the owner's card, 11 s: one opening and one closing at the game's pace (pictures 0 to 89), then both once more at a quarter
 * of it (90 to 329): there the clock moves 1/120 s a picture, so the slowed part is made of pictures of its own and not of repeated ones.
 *
 * Writes clip.mp4, take.json, page.html and four stills; the pictures themselves are removed once the clip is encoded.
 */
process.env.E2E_NO_MAIN = '1';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { teleport } from '../../game/e2e/teleport';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { SKY_QUERY, SQUARE_ANCHOR, sceneOf, settleScene } from '../../tools/src/feel-scenes';
import { BUSY, SEEDED_RANDOM, STEPPED_CLOCK } from '../../tools/src/pixel-compare';

const [distArg, outArg, which = '', count = '360'] = process.argv.slice(2);
if (!distArg || !outArg || !['today', 'bag', 'a', 'b'].includes(which)) {
  console.log('usage: trial/windows/rec.ts <dist> <outdir> <today|bag|a|b> [pictures]');
  process.exit(2);
}
const dist = resolve(distArg), out = resolve(outArg);
const CARD = count === 'card', SLOW_FROM = CARD ? 90 : Infinity;
const FPS = 30, PICTURES = CARD ? 330 : Number(count);
/** picture numbers: open, close, open, close */
const KEYS: Record<number, 'open' | 'close'> = CARD ? { 15: 'open', 60: 'close', 105: 'open', 225: 'close' } : { 15: 'open', 240: 'close', 270: 'open', 330: 'close' };
const STILLS = CARD ? [40, 117, 180, 237] : [18, 120, 242, 300];
const BAG = { 'core/log': 2, 'core/maru-house-key': 1, 'core/frame-pack': 1 };

/** The page's timers and animations on our clock. */
const HELD = `(() => {
  let now = 0, id = 1e9; const timers = new Map(), mine = new Map(), clear = window.clearTimeout.bind(window);
  window.setTimeout = (fn, ms = 0, ...a) => { timers.set(++id, { at: now + Number(ms), fn: () => fn(...a) }); return id; };
  window.clearTimeout = (t) => { if (!timers.delete(t)) clear(t); };
  window.__page = (d) => {
    now += d;
    let n = 0;
    for (const a of document.getAnimations()) {
      if (a.playState === 'finished') continue;
      if (!mine.has(a)) { a.pause(); a.currentTime = 0; mine.set(a, 0); n++; continue; }
      const t = mine.get(a) + d, end = a.effect.getComputedTiming().endTime; mine.set(a, t); n++;
      if (t >= end) a.finish(); else a.currentTime = t;
    }
    for (let k = 0; k < 1000; k++) {
      let next; for (const [key, t] of timers) if (t.at <= now && (!next || t.at < next[1].at)) next = [key, t];
      if (!next) break;
      timers.delete(next[0]); next[1].fn();
    }
    return n;
  };
  return 1;
})()`;

const scene = sceneOf('town-noon');
mkdirSync(join(out, 'frames'), { recursive: true });
const local = await serve(dist);
const browser = await Browser.launch();
try {
  const page = await browser.newPage(DESKTOP_1080);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEEDED_RANDOM });
  await wake(page, local.url, 'core/west-bank', `${SKY_QUERY}${which === 'a' || which === 'b' ? `&winmotion=${which}` : ''}`);
  const renderer = await page.eval<string>(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'n/a'; })()`);
  console.log('renderer', renderer);
  await closeBoxes(page);
  const drained = async (least: number) => {
    for (let k = 0; k < 120; k++) { await sleep(500); if (k >= least && (await page.eval<number>(BUSY)) === 0) return; }
    throw new Error('the land was still being built after 60 s');
  };
  await page.waitFor('!!window.__painted && !!window.__painted.setMinute', 'the painted land', 60_000);
  await drained(5);
  await teleport(page, SQUARE_ANCHOR[0], SQUARE_ANCHOR[1]);
  await page.eval(`(window.__painted.setMinute(${scene.minute}), 1)`);
  await page.waitFor(`Math.abs(window.__painted.litMinute - ${scene.minute}) <= 6`, 'the light at noon', 60_000);
  await settleScene(page, scene);
  await closeBoxes(page);
  await drained(7);
  const missing = await page.eval<string[]>(`(() => { const g = window.__game, p = g.session.state.player, bag = ${JSON.stringify(BAG)}; const no = Object.keys(bag).filter((k) => !g.bundle.items[k]);
    if (no.length) return no; Object.assign(p.bag, bag); p.worn = { ...p.worn, back: 'core/frame-pack' }; return []; })()`);
  if (missing.length) throw new Error(`the build has no ${missing.join(', ')}`);
  await page.waitFor(`document.querySelectorAll('.toasts > *').length === 0`, 'the toasts to leave', 60_000);
  // the quest line goes away by itself after 6 s; a take that starts before that holds it for as long as the window is open
  await page.waitFor(`document.querySelector('#hud-tracker')?.hidden === false`, 'the quest line to come', 5_000).catch(() => console.log('the quest line did not come'));
  await page.waitFor(`document.querySelector('#hud-tracker')?.hidden !== false`, 'the quest line to leave', 20_000).catch(() => console.log('the quest line stayed'));
  await page.eval(STEPPED_CLOCK);
  await page.eval(HELD);
  const log: { i: number; key?: string; moving: number; windows: number }[] = [];
  for (let i = 0; i < PICTURES; i++) {
    const key = KEYS[i], slow = i >= SLOW_FROM;
    if (key) await page.eval(`(() => { const u = window.__game.ui; ${key === 'open' ? `u.handle('bag')` : `u.closeAll()`}; return 1; })()`);
    const moving = await page.eval<number>(`(() => { for (let k = 0; k < ${slow ? i % 2 : 2}; k++) window.__step(1000 / 60); return window.__page(${key ? 0 : 1000 / (slow ? 4 * FPS : FPS)}); })()`);
    const shot = await (page as unknown as { send<T>(m: string, p?: object): Promise<T> }).send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
    const name = `${String(i).padStart(4, '0')}.png`;
    writeFileSync(join(out, 'frames', name), Buffer.from(shot.data, 'base64'));
    if (STILLS.includes(i)) copyFileSync(join(out, 'frames', name), join(out, `still-${name}`));
    if (key || i % 30 === 0 || STILLS.includes(i)) log.push({ i, key, moving, windows: await page.eval(`document.querySelectorAll('.panel.bagwin').length`) });
  }
  // the bag has to be open where it was asked for and gone after each closing, or the take shows nothing
  const seen = (from: number, to: number): number[] => log.filter((l) => l.i >= from && l.i < to).map((l) => l.windows);
  const open = CARD ? [...seen(15, 60), ...seen(105, 225)] : [...seen(15, 240), ...seen(270, 330)];
  const gone = CARD ? [...seen(0, 15), ...seen(75, 105), ...seen(300, PICTURES)] : [...seen(0, 15), ...seen(255, 270), ...seen(345, PICTURES)];
  const wrong = open.some((n) => n < 1) || gone.some((n) => n !== 0);
  copyFileSync(join(dist, 'index.html'), join(out, 'page.html'));
  writeFileSync(join(out, 'take.json'), JSON.stringify({ which, renderer, fps: FPS, pictures: PICTURES, slowed: CARD ? { from: SLOW_FROM, times: 4 } : null, keys: KEYS, place: SQUARE_ANCHOR, minute: scene.minute, log, wrong, errors: page.errors.slice(0, 5) }, null, 1));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(out, 'frames', '%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '12', join(out, 'clip.mp4')]);
  rmSync(join(out, 'frames'), { recursive: true, force: true });
  console.log(which, PICTURES, 'pictures', wrong ? 'WRONG: the bag was not open or not gone where it should be' : 'ok', 'errors', JSON.stringify(page.errors.slice(0, 5)));
  if (wrong) process.exitCode = 1;
} finally {
  await browser.close();
  local.server.close();
}
process.exit(process.exitCode ?? 0);
