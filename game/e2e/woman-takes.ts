/**
 * Named takes of the human figure for one comparison of two builds: the race cards and the gear window on a phone, two rooms, and the jog, the run, felling and the strike.
 * usage: E2E_GPU=1 pnpm exec tsx game/e2e/woman-takes.ts <game dist> <out folder> <take>
 * The films are stepped: the game's own loop goes on by one frame, then a picture is taken, so the load of the machine does not matter. Writes log.json (a row a frame), a film, and for
 * the rooms and the phone the pictures. The last line reads OK or FAILED, and a failed take exits 1.
 */
import { spawnSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { Browser, sleep, type Page } from './cdp';
import { DESKTOP_1080, PHONE } from './viewports';
import { TAKE_GROUND, carveIn, seedQuery } from './wakes';

type Facing = 'down' | 'up' | 'left';
interface Take {
  /** The tile the figure starts on. */
  at: [number, number];
  /** What happens, in turn: held arrow keys ("Left:1350"), a stand ("-:800"), a room entered ("H"), a strike ("S"), an oak felled ("W"); each with its game ms. */
  segs: string;
  fps: number;
  facing: Facing;
  gait?: 'run';
  house?: string;
  /** Game ms into the film at which the figure's second standing take plays, once: the same moment on both builds. */
  second?: number;
  /** Game ms into the film at which her life falls under a quarter. */
  hurt?: number;
  /** The hour of the take, 13 when absent. */
  hour?: number;
  /** More of the page's hold levers. */
  hold?: string;
  /** Keep the pictures beside the film. */
  keep?: boolean;
}
const LEGS = '-:1000,Left:1350,-:800,Right:1350,-:800,Left:1350,-:800,Right:1350,-:1500';
const ROOM = '-:200,H:3500,-:300,Up:500,-:600,Left:300,-:500';
const BLOWS = '-:500,S:1200,S:1200,S:1200';
const TAKES: Record<string, Take> = {
  'r10-maru': { at: [13, 2], segs: ROOM, fps: 20, facing: 'up', house: 'core/elder', keep: true },
  'r10-pell': { at: [18, 2], segs: ROOM, fps: 20, facing: 'up', house: 'core/trader', keep: true },
  'p-jog': { at: [33, 25], segs: LEGS, fps: 60, facing: 'down' },
  'p-run': { at: [33, 25], segs: LEGS, fps: 60, facing: 'down', gait: 'run' },
  'p-fell': { at: [18, 8], segs: '-:500,W:3600', fps: 60, facing: 'left' },
  'p-strike-side': { at: [16, 2], segs: BLOWS, fps: 60, facing: 'left' },
  'p-stand': { at: [16, 2], segs: '-:10000', fps: 60, facing: 'down', second: 4000 },
  'p-stand-back': { at: [16, 2], segs: '-:10000', fps: 60, facing: 'up', second: 4000 },
  's-jog-front': { at: [33, 25], segs: '-:600,Down:800,-:900', fps: 60, facing: 'down', keep: true },
  's-jog-back': { at: [33, 25], segs: '-:600,Up:800,-:900', fps: 60, facing: 'up', keep: true },
  's-run-front': { at: [33, 25], segs: '-:600,Down:800,-:900', fps: 60, facing: 'down', gait: 'run', keep: true },
  's-room': { at: [13, 2], segs: '-:200,H:3500,-:300,Up:450,-:600,Down:350,-:700', fps: 60, facing: 'up', house: 'core/elder', keep: true },
  // rest, then badly hurt from `hurt` on
  'h-front': { at: [16, 2], segs: '-:14000', fps: 60, facing: 'down', hurt: 6000 },
  'h-back': { at: [16, 2], segs: '-:14000', fps: 60, facing: 'up', hurt: 6000 },
  // a small stone of the map lifted from the side: `P`; she stands so that her hand comes down on it
  'p-pickup': { at: [16, 2], segs: '-:800,P:1500', fps: 60, facing: 'left', keep: true },
  // a fight's word over her as it begins, and a third of the way up: one still each
  'w-word-front': { at: [16, 2], segs: '-:200,F:34', fps: 60, facing: 'down', keep: true },
  'w-word-side': { at: [16, 2], segs: '-:200,F:34', fps: 60, facing: 'left', keep: true },
  // the soft light round her as she stands, lifts a large stone and holds it: one tile, one hour, the mist off
  'g-glow-front': { at: [16, 2], segs: '-:400,L:1600', fps: 60, facing: 'down', hour: 22.5, hold: ',nomist', keep: true },
  'g-glow-side': { at: [16, 2], segs: '-:400,L:1600', fps: 60, facing: 'left', hour: 22.5, hold: ',nomist', keep: true },
  'p-strike-front': { at: [16, 2], segs: BLOWS, fps: 60, facing: 'down' },
};
const HOUR = 13;
/** A held key this long or longer must have moved the body on nearly every frame: a figure that stood against something is no film of a gait. */
const LONG_MS = 1000;
const MOVED = 0.9;

const [distArg, outArg, name] = process.argv.slice(2);
if (!distArg || !outArg || !name || (name !== 'w-phone' && !TAKES[name])) {
  console.error(`FAILED usage: woman-takes.ts <game dist> <out folder> <${['w-phone', ...Object.keys(TAKES)].join('|')}>`);
  process.exit(1);
}
const DIST = resolve(distArg);
const OUT = resolve(outArg);
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/')).replace(/^(\.\.[/\\])+/, '');
  let file = join(DIST, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(DIST) || !existsSync(file)) return void res.writeHead(404).end('not found');
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
const dialogs = async (page: Page): Promise<void> => {
  for (let i = 0; i < 20 && (await page.eval<boolean>('!!document.querySelector(".dialog")')); i++) { await page.press('Enter'); await sleep(80); }
};

/** From the title to the painted valley, awake. On the way the phone's take photographs the race cards. */
async function wake(page: Page, port: number, cards?: () => Promise<void>): Promise<void> {
  await page.goto(`http://127.0.0.1:${port}/?debug${seedQuery('core/west-bank')}&hold=air${TAKES[name!]?.hold ?? ''}`);
  await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 240_000);
  await page.tap('.title-screen button', 'New game');
  const choice = await page.waitFor<string>(`document.querySelector('.card.race') ? 'cards' : [...document.querySelectorAll('.title-screen button')].some((b) => b.textContent.includes('Start a new game')) ? 'ask' : ''`, 'the race cards');
  if (choice === 'ask') await page.tap('.title-screen button', 'Start a new game');
  await page.waitFor("document.querySelectorAll('.card.race > .sprite').length >= 3", 'three cards');
  await cards?.();
  await page.tap('.card.race', process.env.TAKE_CARD ?? 'Human');
  await page.tap('.title-screen button', 'Wake up');
  await page.waitFor('!!window.__game.session && window.__game.session.started', 'the character to wake', 20_000);
  await page.eval(carveIn('Tess'));
  await page.eval(TAKE_GROUND);
  for (let i = 0; i < 12 && (await page.eval<boolean>(`!!document.querySelector('#ui > .layer')`)); i++) {
    await page.tap('.tbtn.a').catch(() => page.press('Space'));
    await sleep(250);
  }
  await page.waitFor('!!window.__painted && window.__painted.litMinute >= 0', 'the painted valley', 240_000);
  const gpu = await page.eval<string>(`(() => { const gl = document.createElement('canvas').getContext('webgl'); const e = gl.getExtension('WEBGL_debug_renderer_info'); return gl.getParameter(e.UNMASKED_RENDERER_WEBGL); })()`);
  console.log('renderer:', gpu);
  if (/swiftshader|llvmpipe/i.test(gpu)) throw new Error('software renderer: set E2E_GPU=1');
  await dialogs(page);
}

/** The race cards and the gear window on a phone's screen. */
async function phone(page: Page, port: number): Promise<string> {
  await wake(page, port, async () => {
    await sleep(1500);
    await page.screenshot(join(OUT, 'cards.png'));
    await page.eval(`(() => { document.querySelector('.card.race').scrollIntoView({ block: 'start' }); return 1; })()`);
    await sleep(300);
    await page.screenshot(join(OUT, 'cards-top.png'));
    console.log('figures on the cards [x, y, w, h]:', await page.eval<string>(`JSON.stringify([...document.querySelectorAll('.card.race > .sprite')].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10); }))`));
  });
  await page.tap('.tbtn.bag');
  await page.waitFor("!!document.querySelector('.worn-figure .sprite')", 'the gear window', 15_000);
  await sleep(1500);
  await page.screenshot(join(OUT, 'gear.png'));
  return '3 pictures';
}

interface Row { seg: number; pos: [number, number]; tex: string; frame: string; flip: boolean; bx: number; by: number; [more: string]: unknown }

async function film(page: Page, port: number, t: Take): Promise<string> {
  await wake(page, port);
  let [tx, ty] = t.at;
  let oak = '';
  const segs = t.segs.split(',').map((s) => { const [k, ms] = s.split(':'); return { act: k!, keys: ['-', 'H', 'S', 'W', 'P', 'F', 'L'].includes(k!) ? [] : [`Arrow${k!}`], ms: Number(ms) }; });
  if (segs.some((s) => s.act === 'W')) {
    const got = await page.eval<[string, number, number][]>(`(() => { const g = window.__game, b = g.bundle, w = g.world, s = g.session, out = [];
      for (const [id, i] of Object.entries(b.instances)) { if (i.kind !== 'resource' || i.source !== 'core/oak-trees') continue; const x = i.x + 1, y = i.y; if (w.canWalk(s, x, y) && w.canWalk(s, x + 1, y) && w.canWalk(s, x, y + 1)) out.push([id, x, y]); }
      return out.sort((a, c) => Math.abs(a[1] - ${tx}) + Math.abs(a[2] - ${ty}) - Math.abs(c[1] - ${tx}) - Math.abs(c[2] - ${ty})); })()`);
    if (!got.length) throw new Error('no oak with open ground on its right');
    [oak, tx, ty] = got[0]!;
    console.log('oak:', oak, tx, ty);
  }
  const lifts = segs.find((s) => s.act === 'P' || s.act === 'L')?.act;
  const stone = lifts === 'L' ? 'core/large-stone' : 'core/stone';
  if (lifts) {
    const lie = await page.eval<[number, number] | null>(`(() => { const g = window.__game, w = g.world, s = g.session; const c = g.bundle.map.stones.spots.filter((q) => q.kind === '${stone}' && [-1, 0, 1].every((d) => w.canWalk(s, q.x + d, q.y)))
      .sort((p, q) => Math.hypot(p.x - ${tx}, p.y - ${ty}) - Math.hypot(q.x - ${tx}, q.y - ${ty}))[0]; return c ? [c.x, c.y] : null; })()`);
    if (!lie) throw new Error('no such stone with open ground beside it');
    [tx, ty] = lie;
    console.log('stone:', tx, ty);
  }
  const setHour = `const day = g.bundle.params.day_length_ms, q = Math.floor(day / 2); let t = s.tick - ((s.tick + q) % day) + Math.round((${t.hour ?? HOUR} / 24) * day); if (t < s.tick) t += day; s.tick = t;`;
  await page.eval(`(() => { const g = window.__game, s = g.session, p = s.state.player, params = g.bundle.params;
    if (${!!oak}) p.bag['core/axe'] = 1;
    p.quests['core/herbs-for-pell'] = 'done'; p.quests['core/the-night-arch'] = 'done'; p.camp = ['core/campfire'];
    if (!p.restored.includes('core/old-bridge')) p.restored.push('core/old-bridge');
    ${lifts === 'L'} && (p.attrs.might = 5);
    p.hp = 10 * (params.hp_cap + params.per_point.stamina * p.attrs.stamina) * 1000;
    s.pos = [${tx}, ${ty}]; p.at = [${tx}, ${ty}]; g.world.bind(s); ${setHour} g.sound.setMuted(true); return 1; })()`);
  await sleep(500);
  await dialogs(page);
  await page.eval(`(() => { const c = document.createElement('style'); c.textContent = '.toasts, .tracker { display: none !important; }'; document.head.append(c); return 1; })()`);
  await sleep(14_000);
  await dialogs(page);
  await page.waitFor('window.__painted.deferredDone()', 'the land settled', 600_000, false);
  // the settle takes minutes and the day runs through it: the hour is set again after it
  await page.eval(`(() => { const g = window.__game, s = g.session; ${setHour} return 1; })()`);
  await page.waitFor(`Math.abs(window.__painted.litMinute - ${(t.hour ?? HOUR) * 60}) < 15`, 'the light of the hour', 60_000);
  await sleep(3000);
  for (let i = 0; i < 6 && (await page.eval<boolean>(`!!document.querySelector('#ui > .layer')`)); i++) { await page.press('Escape'); await sleep(600); }
  if (await page.eval<boolean>(`!!document.querySelector('#ui > .layer')`)) throw new Error('a panel is still open');
  await sleep(3000);
  await dialogs(page);

  const dt = 1000 / t.fps;
  await page.eval(`(() => { const loop = window.__game.world.game.loop; loop.sleep(); loop.smoothStep = false; window.__t = loop.lastTime; return 1; })()`);
  const step = (): Promise<unknown> => page.eval(`(() => { window.__t += ${dt}; window.__game.world.game.loop.step(window.__t); return 1; })()`);
  for (let i = 0; i < 8; i++) await step();
  if (t.gait === 'run') {
    await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16, nativeVirtualKeyCode: 16 });
    await sleep(200);
  }
  console.log('gait:', await page.eval<string>('window.__game.world.gaitNow'));
  await page.eval(`(() => { const g = window.__game; g.session.facing = '${t.facing}'; g.world.faceFrame(); return 1; })()`);
  if (segs.some((s) => s.act === 'P')) {
    // the hand's lowest place in the 128 cell, by the race's own drawing
    const hand = ({ Human: [52, 118], Elf: [35, 111], Skeleton: [49, 111] } as Record<string, [number, number]>)[process.env.TAKE_CARD ?? 'Human']!;
    const at = await page.eval<number[]>(`(() => { const w = window.__game.world, p = w.player, l = w.stoneLayer(), im = l.shown.get('${tx},${ty}').images[0];
      const hx = p.x + (${hand[0]} / 128 - p.originX) * p.displayWidth, hy = p.y + (${hand[1]} / 128 - p.originY) * p.displayHeight, dx = im.x - hx, dy = im.y - hy;
      const lim = (v) => Math.max(-6, Math.min(6, v)); w.body.x += lim(dx); w.body.y += lim(dy); return [im.x, im.y, hx, hy, lim(dx), lim(dy)]; })()`);
    console.log('stone x y, hand x y, moved by:', at.map((v) => v.toFixed(2)).join(' '));
  }
  for (let i = 0; i < 75; i++) await step(); // the camera finds the figure, not filmed

  if (t.second !== undefined) await page.eval(`(() => { const w = window.__game.world, play = w.playClip.bind(w); w.nextIdleClip = w.time.now + ${t.second};
    w.playClip = (verb, ...more) => { if (verb !== 'idle') return play(verb, ...more); const r = Math.random; Math.random = () => 0.99; try { return play(verb, ...more); } finally { Math.random = r; } }; return 1; })()`);

  const rows: Row[] = [];
  const shoot = async (seg: number, phase: string): Promise<void> => {
    if (t.hurt !== undefined && rows.length === Math.round((t.hurt * t.fps) / 1000)) await page.eval(`(() => { const g = window.__game, p = g.session.state.player; p.hp = Math.floor(p.hp * 0.2); return 1; })()`);
    await step();
    await page.screenshot(join(OUT, `${String(rows.length).padStart(5, '0')}.png`));
    rows.push(await page.eval<Row>(`(() => { const g = window.__game, w = g.world, rm = w.room, r = rm && rm.player && rm.player.active ? { x: rm.player.x, y: rm.player.y, tex: rm.player.texture.key, frame: String(rm.player.frame.name), sc: rm.player.scaleY, oy: rm.player.originY, cx: rm.contact ? rm.contact.x : null, cy: rm.contact ? rm.contact.y : null, zoom: rm.cameras.main.zoom, sx: (rm.player.x - rm.cameras.main.worldView.x) * rm.cameras.main.zoom, sy: (rm.player.y - rm.cameras.main.worldView.y) * rm.cameras.main.zoom } : null, p = w.player, c = w.cameras.main, m = window.__painted, wv = c.worldView;
      return { glow: m.halo ? [m.halo.x, m.halo.y, m.halo.alpha] : null, stones: w.stoneLayer().countAt('${tx},${ty}'), room: r, hp: g.session.state.player.hp, seg: ${seg}, take: ${seg}, phase: '${phase}', pos: g.session.pos.slice(), x: p.x, y: p.y, facing: g.session.facing, tex: p.texture.key, frame: String(p.frame.name), flip: p.flipX,
        sx: (p.x - wv.x) * c.zoom, sy: (p.y - wv.y) * c.zoom, zoom: c.zoom, dw: p.displayWidth, dh: p.displayHeight, ox: p.originX, oy: p.originY, scale: [p.scaleX, p.scaleY], gait: w.gaitNow,
        walked: w.body.walked, drift: w.plantDrift, cx: m.contact ? m.contact.x : null, cy: m.contact ? m.contact.y : null, depth: p.depth, moving: w.body.moving, bx: w.body.x, by: w.body.y, bpx: w.body.x, bpy: w.body.y,
        look: w.look, speed: w.ramp.speed, ramp: w.ramp.dir, lit: m.litMinute }; })()`));
  };
  let held: string[] = [];
  for (const [si, seg] of segs.entries()) {
    if (seg.act === 'H') await page.eval(`(() => { window.__game.world.enter('${t.house}'); return 1; })()`);
    if (seg.act === 'S' && !(await page.eval<boolean>("window.__game.world.playClip('strike')"))) throw new Error('no strike clip');
    if (seg.act === 'L') {
      await page.eval(`(() => { window.__game.world.liftStone('core/large-stone'); return 1; })()`);
      await sleep(300);
      if (!(await page.eval<boolean>('window.__game.session.state.player.stones?.carry === "core/large-stone"'))) throw new Error('the stone was not lifted');
    }
    if (seg.act === 'F') {
      for (const [k, age] of [['begin', 0], ['third', 200]] as const) {
        const at = await page.eval<string>(`(() => { const w = window.__game.world, f = w.fightWords, p = w.player, c = w.cameras.main, now = performance.now(), pt = { x: 0, y: 0 };
          const ev = { e: 'fight', kind: 'attack', number: 7, striker: { side: 'foe', id: 'x' }, struck: { side: 'player', id: '' }, at: window.__game.session.pos.slice() };
          f.clear(); f.play([ev], now - ${age}); f.update(now, false); w.fightWordHead(ev, pt); const el = document.querySelector('.fight-word:not([hidden])'), b = el.getBoundingClientRect();
          return JSON.stringify({ age: ${age}, point: pt, box: [b.left, b.top, b.right, b.bottom], text: el.textContent, tex: p.texture.key, frame: p.frame.name, py: p.y, px: p.x, oy: p.originY, dh: p.displayHeight, view: [c.worldView.x, c.worldView.y], zoom: c.zoom, dpr: devicePixelRatio }); })()`);
        await page.screenshot(join(OUT, `word-${k}.png`));
        writeFileSync(join(OUT, `word-${k}.json`), at);
        console.log('word', k, at);
      }
    }
    if (seg.act === 'P') {
      if (process.env.TAKE_LIFT_MS) await page.eval(`(() => { window.__game.bundle.params.stones.lift_ms = ${Number(process.env.TAKE_LIFT_MS)}; return 1; })()`);
      await page.eval(`(() => { window.__game.world.liftStone('core/stone'); return 1; })()`);
      await sleep(300);
    }
    if (seg.act === 'W') {
      await page.eval(`(() => { void window.__game.world.startWork(${JSON.stringify(oak)}); return 1; })()`);
      await sleep(300);
      if (!(await page.eval<boolean>('!!window.__game.world.auto'))) throw new Error('the game did not take the work');
    }
    for (const k of held) if (!seg.keys.includes(k)) await page.key(k, 'keyUp');
    for (const k of seg.keys) if (!held.includes(k)) await page.key(k, 'keyDown');
    held = seg.keys;
    for (let i = 0; i < Math.round(seg.ms / dt); i++) await shoot(si, seg.keys.join('+') || 'stand');
  }
  for (const k of held) await page.key(k, 'keyUp');
  for (let i = 0; i < 12; i++) await shoot(segs.length, 'stand');
  writeFileSync(join(OUT, 'log.json'), JSON.stringify({ rows }));

  const blocked: string[] = [];
  for (const [si, seg] of segs.entries()) {
    if (!seg.keys.length || seg.ms < LONG_MS) continue;
    const at = rows.flatMap((r, i) => (r.seg === si && i > 0 ? [i] : []));
    const moved = at.filter((i) => Math.hypot(rows[i]!.bx - rows[i - 1]!.bx, rows[i]!.by - rows[i - 1]!.by) > 0.01).length / at.length;
    console.log(`segment ${si} ${seg.keys.join('+')}: moved ${(moved * 100).toFixed(0)} % of ${at.length} frames, sheets ${[...new Set(at.map((i) => rows[i]!.tex))].join(' ')}`);
    if (moved < MOVED) blocked.push(`segment ${si} moved on ${(moved * 100).toFixed(0)} %`);
  }
  if (blocked.length) throw new Error(`the walk was blocked: ${blocked.join('; ')}`);

  const mp4 = join(OUT, `${name}.mp4`);
  const enc = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(t.fps), '-i', join(OUT, '%05d.png'), '-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p', mp4], { stdio: 'inherit' });
  if (enc.status !== 0 || !existsSync(mp4)) throw new Error('ffmpeg made no film');
  if (!t.keep) for (const f of readdirSync(OUT)) if (/^\d{5}\.png$/.test(f)) rmSync(join(OUT, f));
  return `${rows.length} frames, ${name}.mp4 ${(statSync(mp4).size / 1e6).toFixed(1)} MB`;
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const { port } = server.address() as { port: number };
  const browser = await Browser.launch();
  try {
    const page = await browser.newPage(name === 'w-phone' ? PHONE : DESKTOP_1080);
    const made = name === 'w-phone' ? await phone(page, port) : await film(page, port, TAKES[name!]!);
    // told, not a failure: a console error does not spoil a picture
    if (page.errors.length) console.log(`page errors: ${page.errors.slice(0, 3).join(' | ')}`);
    console.log(`OK ${name}: ${made}`);
  } finally {
    await browser.close();
    server.close();
  }
}
main().catch((e: unknown) => {
  console.error(`FAILED ${name}: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
