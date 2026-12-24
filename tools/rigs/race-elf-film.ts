// The elf's halo, today (0) and three versions (a, b, c), in the dark grass and near a lamp: she stands, runs and stops, one clip of 15 pictures a second each, at the same places and clock steps. Needs ffmpeg.
// usage: E2E_GPU=1 E2E_LEDGER=0 tsx tools/rigs/race-elf-film.ts <dist> <outdir> [0,a,b,c]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
const [dist, outdir, vs = '0,a,b,c'] = process.argv.slice(2);
const dir = resolve(outdir!); mkdirSync(dir, { recursive: true });
const { server, url } = await serve(resolve(dist!));
const browser = await Browser.launch();
const SPOTS: [string, number, number][] = [['grass', 4, 5], ['lamp', 20, 4]];
const notes: unknown[] = [];
try {
  const page = await browser.newPage({ width: 1920, height: 1080, mobile: false, scale: 1 });
  await wake(page, url, 'core/west-bank', '&sky=clear&cloud=0&hold=clock');
  await page.eval(`(() => { __painted.setMinuteFirstDay(1350); return 1; })()`);
  await page.waitFor('window.__painted.deferredDone()', 'deferred', 600_000, false);
  const put = (x: number, y: number, fx: string) => `(() => { const g = __game, w = g.world, s = g.session; s.state.player.race = 'core/elf'; s.pos = [${x}, ${y}]; s.state.player.at = [${x}, ${y}]; s.facing = 'down'; w.bind(s); w.placePlayer?.(${x}, ${y}); w.raceSmoke?.destroy(); w.raceSmoke = undefined; w.raceFx = ${fx === '0' ? 0 : JSON.stringify(fx)}; return 1; })()`;
  const go = (n: number) => page.eval(`(() => { for (let i = 0; i < ${n}; i++) { window.__t += 1000 / 30; __game.world.game.loop.step(window.__t); } return 1; })()`);
  for (const [spot, cx, cy] of SPOTS) {
    // the nearest tile to the spot from which she runs right (else left) for 1.4 s at full speed
    const at = await page.eval<{ x: number; y: number; d: string } | null>(`(() => { const w = __game.world, s = __game.session, keep = s.pos, T = 1000 / 30, full = 64 * T / 364, discs = w.kitFeet?.(s, window.__painted.trunkDiscs) ?? [], body = new w.body.constructor(), out = [];
      const open = (x, y, from) => w.canWalk(s, x, y, from);
      try { for (let y = ${cy} - 4; y <= ${cy} + 4; y++) for (let x = ${cx} - 5; x <= ${cx} + 5; x++) { if (x < 0 || y < 0) continue; s.pos = [x, y]; if (!open(x, y)) continue;
        for (const [d, v] of [['ArrowRight', [1, 0]], ['ArrowLeft', [-1, 0]]]) { body.place([x, y]); let ok = true; for (let t = 0; t < 1400 && ok; t += T) { const px = body.x; body.frame(v, T, 364, open, discs); if (Math.abs(body.x - px - v[0] * full) > 0.02) ok = false; } if (ok) out.push({ x, y, d, far: Math.hypot(x - ${cx}, y - ${cy}) + (d === 'ArrowLeft' ? 0.4 : 0) }); } } } finally { s.pos = keep; }
      return out.sort((a, b) => a.far - b.far)[0] ?? null; })()`);
    if (!at) throw new Error(`no open run by ${spot}`);
    console.log(spot, JSON.stringify(at));
    for (const fx of vs.split(',')) {
      await page.eval(put(at.x, at.y, fx)); await sleep(3500); await closeBoxes(page); await sleep(300);
      await page.eval(put(at.x, at.y, fx));
      await page.eval(`(() => { const l = __game.world.game.loop; l.sleep(); l.smoothStep = false; window.__t = l.lastTime; return 1; })()`);
      const frames = join(dir, `frames-${spot}-${fx}`);
      mkdirSync(frames, { recursive: true });
      let n = 0;
      // `count` pictures, two steps of the clock each
      const film = async (what: string, count: number) => {
        for (let k = 0; k < count; k++, n++) {
          await go(2);
          notes.push(await page.eval(`(() => { const w = __game.world, p = w.player, c = w.cameras.main; return { spot: '${spot}', fx: '${fx}', n: ${n}, what: '${what}', sx: (p.x - c.worldView.x) * c.zoom, sy: (p.y - c.worldView.y) * c.zoom, tex: p.texture.key, frame: String(p.frame.name), night: w.night }; })()`));
          await page.screenshot(join(frames, `${String(n).padStart(4, '0')}.png`));
        }
      };
      // the halo is let grow to its whole life before the first picture
      await go(90); await film('stand', 18);
      await page.key(at.d, 'keyDown'); await film('run', 21); await page.key(at.d, 'keyUp'); await film('stop', 24);
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '15', '-i', join(frames, '%04d.png'), '-vf', 'format=yuv420p', '-c:v', 'libx264', '-crf', '14', join(dir, `elf-${spot}-${fx}.mp4`)]);
      await page.eval(`(() => { __game.world.game.loop.wake(); return 1; })()`);
    }
  }
  writeFileSync(join(dir, 'notes.json'), JSON.stringify(notes, null, 0));
  console.log('ELF-DONE', JSON.stringify((page as unknown as { errors: unknown }).errors));
} catch (e) { console.log('FAILED', String(e)); process.exitCode = 1; } finally { await browser.close(); server.close(); }
process.exit(process.exitCode ?? 0);
