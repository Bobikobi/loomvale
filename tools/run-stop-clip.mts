/**
 * Films a side run let go of four times, a stepped 60 frames a second: once on each built game given.
 * usage: E2E_GPU=1 tsx tools/run-stop-clip.mts <built game> <out folder> <name>
 * Leaves in the out folder: <name>.mp4 (the middle 960 px of the frame), <name>.json (a row a frame) and the frames of the first stop.
 */
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, copyFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { Browser, sleep, type Page } from '../game/e2e/cdp';
import { DESKTOP_1080 } from '../game/e2e/viewports';
import { TAKE_GROUND, carveIn, seedQuery } from '../game/e2e/wakes';

const DIST = resolve(process.argv[2] ?? ''), OUT = resolve(process.argv[3] ?? ''), name = process.argv[4] ?? 'take';
if (!existsSync(join(DIST, 'index.html'))) throw new Error('no built game at ' + DIST);
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const hour = 13, tx = 35, ty = 26;
const SEGS = '-:500,Left:700,-:700,Right:700,-:700,Left:700,-:700,Right:700,-:700';
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/')).replace(/^(\.\.[/\\])+/, '');
  let file = join(DIST, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(DIST) || !existsSync(file)) return void res.writeHead(404).end('not found');
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
const dialogs = async (page: Page) => { for (let i = 0; i < 20 && (await page.eval<boolean>('!!document.querySelector(".dialog")')); i++) { await page.press('Enter'); await sleep(80); } };

async function main(): Promise<void> {
  const out = join(OUT, 'frames-' + name);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const { port } = server.address() as { port: number };
  const browser = await Browser.launch();
  try {
    const page = await browser.newPage(DESKTOP_1080);
    await page.goto(`http://127.0.0.1:${port}/?debug${seedQuery('core/west-bank')}&hold=air`);
    await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 240_000);
    await page.tap('.title-screen button', 'New game');
    const choice = await page.waitFor<string>(`document.querySelector('.card.race') ? 'cards' : [...document.querySelectorAll('.title-screen button')].some((b) => b.textContent.includes('Start a new game')) ? 'ask' : ''`, 'the race cards');
    if (choice === 'ask') await page.tap('.title-screen button', 'Start a new game');
    await page.tap('.card.race', 'Human');
    await page.tap('.title-screen button', 'Wake up');
    await page.waitFor('!!window.__game.session && window.__game.session.started', 'the character to wake', 20_000);
    await page.eval(carveIn('Tess'));
    await page.eval(TAKE_GROUND);
    for (let i = 0; i < 12; i++) {
      if (!(await page.eval<boolean>(`!!document.querySelector('#ui > .layer')`))) break;
      await page.tap('.tbtn.a').catch(() => page.press('Space'));
      await sleep(250);
    }
    await page.waitFor('!!window.__painted && window.__painted.litMinute >= 0', 'the painted valley', 120_000);
    const gpu = await page.eval<string>(`(() => { const gl = document.createElement('canvas').getContext('webgl'); const e = gl.getExtension('WEBGL_debug_renderer_info'); return gl.getParameter(e.UNMASKED_RENDERER_WEBGL); })()`);
    console.log('renderer:', gpu);
    if (/swiftshader|llvmpipe/i.test(gpu)) throw new Error('software renderer: set E2E_GPU=1');
    await dialogs(page);
    await page.eval(`(() => { const g = window.__game, s = g.session, p = s.state.player, params = g.bundle.params;
      p.quests['core/herbs-for-pell'] = 'done'; p.quests['core/the-night-arch'] = 'done'; p.camp = ['core/campfire'];
      if (!p.restored.includes('core/old-bridge')) p.restored.push('core/old-bridge');
      p.hp = 10 * (params.hp_cap + params.per_point.stamina * p.attrs.stamina) * 1000;
      s.pos = [${tx}, ${ty}]; p.at = [${tx}, ${ty}]; g.world.bind(s);
      const day = params.day_length_ms, q = Math.floor(day / 2);
      let t = s.tick - ((s.tick + q) % day) + Math.round((${hour} / 24) * day);
      if (t < s.tick) t += day;
      s.tick = t; g.sound.setMuted(true); })()`);
    await sleep(500);
    await dialogs(page);
    await page.eval(`(() => { const c = document.createElement('style'); c.textContent = '.toasts, .tracker { display: none !important; }'; document.head.append(c); })()`);
    await sleep(14_000);
    await dialogs(page);
    // stepped loop: the game's own loop, one screenshot a frame; the clip is game time however slow the shot is
    const FPS = 60, dt = 1000 / FPS;
    await page.waitFor('window.__painted.deferredDone()', 'the land settled', 600_000, false);
    // the settle takes minutes and the day runs through it: the hour is set here, after it
    await page.eval(`(() => { const g = window.__game, s = g.session, day = g.bundle.params.day_length_ms, q = Math.floor(day / 2);
      let t = s.tick - ((s.tick + q) % day) + Math.round((${hour} / 24) * day); if (t < s.tick) t += day; s.tick = t; return 1; })()`);
    await page.waitFor(`Math.abs(window.__painted.litMinute - ${hour * 60}) < 15`, 'the light of the hour', 60_000);
    // the next day opens with its summary panel, which holds the walk: closed before the take
    await sleep(3000);
    for (let i = 0; i < 6 && (await page.eval<boolean>(`!!document.querySelector('#ui > .layer')`)); i++) { await page.press('Escape'); await sleep(600); }
    if (await page.eval<boolean>(`!!document.querySelector('#ui > .layer')`)) throw new Error('a panel is still open');
    await sleep(3000);
    await dialogs(page);
    await page.eval(`(() => { const loop = window.__game.world.game.loop; loop.sleep(); loop.smoothStep = false; window.__t = loop.lastTime; return 1; })()`);
    const step = () => page.eval(`(() => { window.__t += ${dt}; window.__game.world.game.loop.step(window.__t); return 1; })()`);
    for (let i = 0; i < 8; i++) await step();
    const rows: unknown[] = [];
    let n = 0;
    const row = (take: number, phase: string) => page.eval(`(() => { const g = window.__game, p = g.world.player, c = g.world.cameras.main, m = window.__painted, wv = c.worldView;
      return { take: ${take}, phase: '${phase}', pos: g.session.pos.slice(), x: p.x, y: p.y, facing: g.session.facing, tex: p.texture.key, frame: String(p.frame.name), flip: p.flipX,
        sx: (p.x - wv.x) * c.zoom, sy: (p.y - wv.y) * c.zoom, zoom: c.zoom, dw: p.displayWidth, dh: p.displayHeight, ox: p.originX, oy: p.originY, scale: [p.scaleX, p.scaleY], gait: g.world.gaitNow, walked: g.world.body.walked, drift: g.world.plantDrift, cx: m.contact ? m.contact.x : null, cy: m.contact ? m.contact.y : null, ringY: m.circle ? m.circle.y : null, bob: g.world.bobNow ?? null, poolHer: g.world.pool ? g.world.pool.herShadow : null, castY: (() => { try { for (const [k, o] of g.world.cast.owns) if (k.image === p) return o.contact.y; } catch (e) {} return null; })(), depth: p.depth, moving: g.world.body.moving, bpx: g.world.body.x, bpy: g.world.body.y, look: g.world.look, bx: g.world.body.x, by: g.world.body.y, moving: g.world.body.moving, speed: g.world.ramp.speed, ramp: g.world.ramp.dir, stopV0: g.world.stopV0, lit: m.litMinute, gstones: [...(g.world.stones && g.world.stones.shown ? g.world.stones.shown.entries() : [])].reduce((n, [k, v]) => { const [kx, ky] = k.split(',').map(Number), q = g.session.pos; return Math.abs(kx - q[0]) <= 1 && Math.abs(ky - q[1]) <= 1 ? n + v.images.filter((i) => i.active && i.visible).length : n; }, 0) }; })()`);
    const shoot = async (take: number, phase: string) => { await step(); await page.screenshot(join(out, `${String(n).padStart(5, '0')}.png`)); rows.push(await row(take, phase)); n++; };
    const segs = SEGS.split(',').map((x) => { const [k, ms] = x.split(':'); return { keys: k === '-' ? [] : ['Arrow' + k!], ms: Number(ms) }; });
    { await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16, nativeVirtualKeyCode: 16 }); await sleep(200); console.log('gait:', await page.eval<string>('window.__game.world.gaitNow')); }
    for (let i = 0; i < 75; i++) await step(); // settle: the camera finds her, unrecorded
    let held: string[] = [];
    for (const [si, seg] of segs.entries()) {
      for (const k of held) if (!seg.keys.includes(k)) await page.key(k, 'keyUp');
      for (const k of seg.keys) if (!held.includes(k)) await page.key(k, 'keyDown');
      held = seg.keys;
      for (let i = 0; i < Math.round(seg.ms / dt); i++) await shoot(si, seg.keys.length ? seg.keys.join('+') : 'stand');
    }
    for (const k of held) await page.key(k, 'keyUp');
    for (let i = 0; i < 12; i++) await shoot(segs.length, 'stand');
    const all = rows as { phase: string; speed: number }[];
    writeFileSync(join(OUT, `${name}.json`), JSON.stringify({ rows }));
    const file = (i: number) => join(out, `${String(i).padStart(5, '0')}.png`);
    const rel = all.map((_, i) => i).filter((i) => i > 0 && all[i - 1]!.phase.startsWith('Arrow') && all[i]!.phase === 'stand');
    for (const i of rel) console.log(name, 'let go at', i, 'speed', Math.round(all[i - 1]!.speed), 'frames to rest', all.findIndex((q, k) => k >= i && q.speed === 0) - i + 1);
    if (rel.length !== 4 || rel.some((i) => all[i - 1]!.speed < 340)) throw new Error('the run was blocked or never reached its pace');
    for (let i = rel[0]! - 1; i < rel[0]! + 10; i++) copyFileSync(file(i), join(OUT, `${name}-${String(i).padStart(5, '0')}.png`));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '60', '-i', join(out, '%05d.png'), '-vf', 'crop=960:1080:480:0', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14', join(OUT, `${name}.mp4`)]);
    rmSync(out, { recursive: true, force: true });
    console.log(`good: ${name}, ${n} frames`);
    if (page.errors.length) console.log('page errors:', page.errors.slice(0, 3));
    await page.close?.();
  } finally {
    await browser.close();
    server.close();
  }
}
main().catch((e) => { console.error('FAILED', e); process.exit(1); });
