// A new level as the game plays it, three times in 11 s, the figure standing still. One mp4 a scene with the meta clip:gate reads.
// usage: E2E_GPU=1 E2E_LEDGER=0 tsx tools/rigs/level-clip.ts <dist> <outdir> [label]. Needs ffmpeg. Its clock is its own (30 steps a second), so the machine's speed does not matter
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
const [dist, outdir, label = 'clip'] = process.argv.slice(2);
const dir = resolve(outdir!); mkdirSync(dir, { recursive: true });
const FPS = 30, FRAMES = 330, AT = [45, 135, 225];
// `over`: the plain sparks laid over the light, the look for it taken off (the first step of the mend, alone)
const SCENES = [{ name: 'noon', minute: 720, lantern: false, over: false }, { name: 'noon-over', minute: 720, lantern: false, over: true }];
const [x, y] = [20, 15];
const { server, url } = await serve(resolve(dist!));
const browser = await Browser.launch();
try {
  const page = await browser.newPage({ width: 1920, height: 1080, mobile: false, scale: 1 });
  await wake(page, url, 'core/west-bank', '&sky=clear&cloud=0&hold=clock');
  await page.waitFor('window.__painted.deferredDone()', 'deferred', 600_000, false);
  for (const s of SCENES) {
    await page.eval(`(() => { __painted.setMinuteFirstDay(${s.minute}); const g = __game, w = g.world, q = g.session; q.pos = [${x}, ${y}]; q.state.player.at = [${x}, ${y}]; q.facing = 'down'; w.bind(q); w.placePlayer?.(${x}, ${y}); ${s.lantern ? 'w.lightLantern();' : ''} const fx = w.effects, was = (window.__thrower ??= fx.thrower); fx.thrower = ${s.over} ? (t, st, ...r) => was(t, st === 'rise-lit' ? 'rise' : st, ...r) : was; return 1; })()`);
    await sleep(6000); await closeBoxes(page); await sleep(1500);
    const frames = join(dir, `frames-${label}-${s.name}`); rmSync(frames, { recursive: true, force: true }); mkdirSync(frames, { recursive: true });
    await page.eval(`(() => { const l = __game.world.game.loop; l.sleep(); l.smoothStep = false; window.__t = l.lastTime; return 1; })()`);
    const log: unknown[] = [];
    for (let n = 0; n < FRAMES; n++) {
      log.push(await page.eval(`(() => { const w = __game.world; ${AT.includes(n) ? "w.playMoment({ id: 'level', at: { on: 'player' } });" : ''} window.__t += 1000 / ${FPS}; w.game.loop.step(window.__t); const p = w.player, c = w.cameras.main, k = c.scaleManager.canvas.getBoundingClientRect(), v = c.worldView, b = w.pool?.boxes ?? [];
        return { t: window.__t, night: w.night, sx: k.left + ((p.x - v.x) / v.width) * k.width, sy: k.top + ((p.y - v.y) / v.height) * k.height, laid: w.effects.played.at(-1)?.parts, sparks: w.children.list.filter((o) => o.visible && /^fx-air-(spark|lift|lit-)/.test(o.texture?.key ?? '')).map((o) => [k.left + ((o.x - v.x) / v.width) * k.width, k.top + ((o.y - v.y) / v.height) * k.height, o.texture.key, o.alpha, o.depth]), fills: w.pool?.counters.fill, onCard: w.pool?.counters.boxCard, off: w.pool?.boxGlOff, boxes: b.length, lit: w.pool?.boxesLaid }; })()`));
      await page.screenshot(join(frames, `${String(n).padStart(4, '0')}.png`));
    }
    await page.eval(`(() => { __game.world.game.loop.wake(); return 1; })()`);
    const out = join(dir, `level-${s.name}-${label}.mp4`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, '%04d.png'), '-vf', 'format=yuv420p', '-c:v', 'libx264', '-crf', '16', out]);
    // the clip is encoded (ffmpeg threw otherwise): of its frames only the first level's stay
    for (let n = 0; n < FRAMES; n++) if (n < 40 || n > 85) rmSync(join(frames, `${String(n).padStart(4, '0')}.png`));
    writeFileSync(`${out}.log.json`, JSON.stringify(log));
    const feet = (log as { sx: number; sy: number }[]).map((e, frame) => ({ frame, x: Math.round(e.sx), y: Math.round(e.sy) })).filter((_, k) => k % 10 === 0);
    writeFileSync(`${out}.meta.json`, JSON.stringify({ body: 'none', elev_deg: 30, art_px_scale: 1, facings: 4, subject_feet_px: feet, compare: `today's game at the same place and hour: level-${s.name}-today.mp4` }, null, 1));
    console.log('clip', s.name, label, 'frames', FRAMES, JSON.stringify(log[60]), JSON.stringify(log[329]));
  }
  console.log('LEVEL-DONE', label, JSON.stringify((page as unknown as { errors: unknown }).errors));
} catch (e) { console.log('FAILED', String(e)); process.exitCode = 1; } finally { await browser.close(); server.close(); }
process.exit(process.exitCode ?? 0);
