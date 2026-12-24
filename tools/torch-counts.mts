// what a lying torch costs a frame: counts under a stepped clock (a trial rig, never merged). E2E_GPU=1 tsx tools/torch-counts.mts <built game> <out folder> <label> [develop]
import { resolve } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Browser, sleep } from '../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../game/e2e/frame-probe';
import { moveExpression } from '../game/e2e/teleport';
import { DESKTOP_1080 } from '../game/e2e/viewports';
import { RECORDER } from '../tools/src/feel-record';
import { SKY_QUERY, placeTile, sceneOf } from '../tools/src/feel-scenes';
import { BUSY, FROZEN_CLOCK, MOVING_HOLDS, QUIET_ROLLS, SEEDED_RANDOM, STEP_MS } from '../tools/src/stepped-clock';

const dist = resolve(process.argv[2]!);
const folder = resolve(process.argv[3]!);
mkdirSync(folder, { recursive: true });
const label = process.argv[4]!;
const base = process.argv[5] === 'develop';
const scene = sceneOf('woods-torch-night');
process.env.E2E_NO_MAIN = '1';
const inPage = (await import('../game/e2e/opening')).IN_PAGE;
const local = await serve(dist);
const browser = await Browser.launch();
console.log('browser pid', (browser as unknown as { proc: { pid: number } }).proc.pid);
const out: Record<string, unknown> = {};
try {
  const page = await browser.newPage(DESKTOP_1080);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__realNow = performance.now.bind(performance);${SEEDED_RANDOM}` });
  await wake(page, local.url, 'core/west-bank', `${SKY_QUERY}&hold=${MOVING_HOLDS.join(',')}`);
  await page.eval(inPage);
  await closeBoxes(page);
  await page.eval(QUIET_ROLLS);
  for (let k = 0; k < 120; k++) { await sleep(500); if ((await page.eval<number>(BUSY)) === 0 && k > 6) break; }
  await page.eval(FROZEN_CLOCK);
  // each step timed on the real clock: the main thread's whole frame
  await page.eval(`(() => { const s = window.__step; window.__ms = []; window.__step = (d) => { const a = window.__realNow(); const r = s(d); window.__ms.push(window.__realNow() - a); return r; }; return 1; })()`);
  const step = async (n: number) => { for (let i = 0; i < n; i++) { await page.eval(`(window.__step(${STEP_MS}), 1)`); if (i % 8 === 7) await sleep(5); } };
  const place = async (at: [number, number]) => {
    // the game's own order (teleport.ts), so the drawn figure and the camera come along; the clock is stepped here, so the look back is ours
    await page.eval(moveExpression(at[0], at[1], 'left'));
    await step(10);
    const drawn = await page.eval<number[]>(`(() => { const p = window.__game.world.player; return [Math.floor(p.x / 16), Math.floor((p.y - 8) / 16)]; })()`);
    if (drawn[0] !== at[0] || drawn[1] !== at[1]) throw new Error(`she is drawn on ${drawn}, not on ${at}`);
  };
  const HOME = ((await placeTile(page, scene.place)) ?? [14, 10]) as [number, number];
  console.log('home', HOME);
  await place(HOME);
  await page.eval(`(window.__painted.setMinute(${scene.minute}), 1)`);
  for (let i = 0; i < 400; i++) { if (await page.eval<boolean>(`Math.abs(window.__painted.litMinute - ${scene.minute}) <= 6 && window.__game.world.night > 0.15`)) break; await step(1); await sleep(20); }
  await page.eval(`(window.__game.world.lightLantern(), 1)`);
  await step(60);
  const settle = async () => { for (let i = 0; i < 80; i++) { if ((await page.eval<number>(BUSY)) === 0 && i > 5) break; await sleep(200); await step(1); } await step(90); };
  await settle();
  const COUNT = `(() => { const c = window.__game.world.pool.counters; return { fill: c.fill, boxCard: c.boxCard, resize: c.resize, casters: c.casters, steadyFill: c.steadyFill, redraw: c.redraw, contactFill: c.contactFill }; })()`;
  const pct = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))]!;
  const record = async (name: string, run: () => Promise<void>) => {
    await page.eval(`window.__ms = []`);
    await page.eval(RECORDER);
    const a = await page.eval<Record<string, number>>(COUNT);
    await run();
    const b = await page.eval<Record<string, number>>(COUNT);
    const r = await page.eval<{ draws: number[]; counts: { binds: number[]; fbos: number[]; ups: number[]; upb: number[] }; ms: number[]; lights: number; lying: number; at: number[] }>(`(() => { window.__feel.stop = true; const f = window.__feel, w = window.__game.world; return { draws: f.draws, counts: f.counts, ms: window.__ms, lights: w.pool.litCount ?? -1, lying: w.lyingTorches ? w.lyingTorches.poolLights().length : 0, at: [w.body.x, w.body.y] }; })()`);
    const n = r.draws.length;
    const mean = (xs: number[]) => Math.round((xs.reduce((s, x) => s + x, 0) / n) * 100) / 100;
    const row = { frames: n, lying: r.lying, draws_p50: pct(r.draws, 0.5), draws_p90: pct(r.draws, 0.9), draws_mean: mean(r.draws), binds_p50: pct(r.counts.binds, 0.5), fbos: r.counts.fbos.reduce((s, x) => s + x, 0), uploads: r.counts.ups.reduce((s, x) => s + x, 0), upload_kb: Math.round(r.counts.upb.reduce((s, x) => s + x, 0) / 1024),
      pool: Object.fromEntries(Object.keys(a).map((k) => [k, b[k]! - a[k]!])), ms_p50: Math.round(pct(r.ms, 0.5) * 10) / 10, ms_max: Math.round(Math.max(...r.ms) * 10) / 10, worst: r.ms.map((v, i) => [i, Math.round(v)]).sort((x, y) => y[1]! - x[1]!).slice(0, 4), at: r.at };
    out[name] = row;
    console.log(label, name, JSON.stringify(row));
  };
  const shot = async (name: string) => { const r = await (page as unknown as { send<T>(m: string, p?: object): Promise<T> }).send<{ data: string }>('Page.captureScreenshot', { format: 'jpeg', quality: 70 }); writeFileSync(resolve(folder, `${label}-${name}.jpg`), Buffer.from(r.data, 'base64')); };
  const GATES = `(() => { const w = window.__game.world, s = window.__game.session, l = [...document.querySelectorAll('.dialog, .story-box, .panel, .sheet, .title-screen, .modal')].map((e) => e.className + ':' + e.innerText.slice(0, 60)); return { can: w.canControl(s), wake: w.wakeHeld !== undefined, entering: !!w.entering, room: !!w.room, paused: !!s.paused, busy: s.busy, waiting: !!s.waiting, peek: !!w.peek.active, falling: !!w.falling, tick: s.tick, busyUntil: s.state.player.busyUntil, hp: s.state.player.hp, chase: !!s.state.player.chase, open: l }; })()`;
  // she must have her hands and feet: whatever holds them is told, and closed the way a player closes it
  const free = async (why: string) => {
    for (let i = 0; i < 12; i++) {
      const g = await page.eval<{ can: boolean; busy: boolean }>(GATES);
      if (i === 0 || g.can) console.log(label, 'gates', why, i, JSON.stringify(g));
      if (g.can) return;
      if (g.busy) await page.eval(`(() => { const s = window.__game.session; s.state.player.busyUntil = s.tick; return 1; })()`);
      await page.press(i % 3 === 2 ? 'Escape' : 'Enter');
      await sleep(150); await step(20);
    }
    await shot('held');
    throw new Error(`nothing frees her: ${why}`);
  };
  const lay = (tiles: number[][]) => page.eval(`(() => { const s = window.__game.session; s.state.player.torches = ${JSON.stringify(tiles)}.map((at, i) => ({ id: 'torch@' + i, item: 'core/torch', at, lit: s.tick, until: s.tick + 1e9 })); if (!${tiles.length}) delete s.state.player.torches; return 1; })()`);
  await free('before the counts');
  // the way she can walk here
  const pos = () => page.eval<number[]>('[window.__game.world.body.x, window.__game.world.body.y]');
  let way: [string, string] | undefined;
  for (const w of [['ArrowRight', 'ArrowLeft'], ['ArrowLeft', 'ArrowRight'], ['ArrowUp', 'ArrowDown'], ['ArrowDown', 'ArrowUp']] as [string, string][]) {
    const a = await pos();
    await page.key(w[0], 'keyDown'); await step(45); await page.key(w[0], 'keyUp'); await step(10);
    const b = await pos();
    const d = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
    console.log(label, w[0], 'moved', Math.round(d), 'px');
    await place(HOME); await free('after a trial step');
    if (d > 60) { way = w; break; }
  }
  if (!way) { await shot('stuck'); throw new Error('she walks no way from here'); }
  const [cx, cy] = HOME;
  const sets: Record<string, number[][]> = { '0': [], '1': [[cx + 2, cy - 1]], '3': [[cx + 2, cy - 1], [cx - 2, cy + 1], [cx + 1, cy + 2]] };
  // blocks in turn, so what drifts in the scene falls on every side alike; the blocks of a side are added up
  const blocks: Record<string, { draws: number[]; fill: number; frames: number; perTorch?: number }> = {};
  for (const mode of ['standing', 'walking']) {
    for (const n of base ? ['0', '0', '0', '0', '0', '0'] : ['0', '1', '0', '3', '0', '1', '0', '3', '0', '1', '0', '3', '0']) {
      await place(HOME); await lay(sets[n]!); await settle();
      await record(`${mode} ${n}`, async () => {
        if (mode === 'standing') return step(120);
        await page.key(way![0], 'keyDown'); await step(60); await page.key(way![0], 'keyUp');
        await page.key(way![1], 'keyDown'); await step(60); await page.key(way![1], 'keyUp');
      });
      const row = out[`${mode} ${n}`] as { draws_mean: number; pool: { fill: number }; frames: number };
      const d = await page.eval<number[]>('window.__feel.draws');
      const b = (blocks[`${mode} ${n}`] ??= { draws: [], fill: 0, frames: 0 });
      b.draws.push(...d.slice(1)); b.fill += row.pool.fill; b.frames += row.frames;
    }
  }
  for (const [k, b] of Object.entries(blocks)) {
    const r = { frames: b.frames, draws_mean: Math.round((b.draws.reduce((s, x) => s + x, 0) / b.draws.length) * 100) / 100, draws_p50: pct(b.draws, 0.5), draws_p90: pct(b.draws, 0.9), fills_per_100_frames: Math.round((b.fill / b.frames) * 1000) / 10 };
    out[`SUM ${k}`] = r; console.log(label, 'SUM', k, JSON.stringify(r));
  }
  await lay([]);
  // a stone first, on both builds: what a throw costs today; then the torch. From a tile with open ground to the west (at the first place a tree stops every throw)
  const THROW_AT: [number, number] = [33, 27];
  await place(THROW_AT); await settle(); await step(200);
  {
    for (const [k, what] of (base ? ['stone', 'stone', 'stone'] : ['stone', 'stone', 'stone', 'torch', 'torch', 'torch']).entries()) {
      const at = THROW_AT;
      await place(at);
      await page.eval(`(() => { const g = window.__game, p = g.session.state.player; delete p.torches; p.busyUntil = g.session.tick; delete p.worn.hand; delete p.torchLit; delete p.bag['core/torch'];
        if (${what === 'torch'}) { p.bag['core/torch'] = 1; p.worn.hand = 'core/torch'; p.torchLit = 'core/torch'; } else p.bag['core/stone'] = 3;
        g.session.facing = 'left'; g.world.look = 'left'; g.world.faceFrame(); g.world.refresh(); return 1; })()`);
      await settle(); await free(`throw ${k}`);
      if (k === 3) await shot('in-hand');
      const name = `throw ${k} ${what} at ${at}`;
      const marks: Record<string, number> = {};
      await record(name, async () => {
        await step(30);
        marks.press = 30; await page.eval(`(void window.__game.world.throwPress(), 1)`); await step(12);
        marks.release = 42; await page.eval(`(void window.__game.world.throwRelease(), 1)`);
        for (let i = 0; i < 240; i++) {
          await step(1);
          const st = await page.eval<{ n: number; air: number }>(`({ n: (window.__game.session.state.player.torches ?? []).length, air: window.__game.world.stones ? window.__game.world.stones.inAir().length : 0 })`);
          if (st.n && marks.thrown === undefined) marks.thrown = 43 + i;
          if (st.air && marks.air === undefined) marks.air = 43 + i;
          if (marks.air !== undefined && st.air === 0) { marks.landed = 43 + i; break; }
        }
        await step(120);
        if (k === 3) await shot('lying');
        marks.out = 43 + (marks.landed ?? 283) - 43 + 120;
        await page.eval(`(() => { const s = window.__game.session; for (const t of s.state.player.torches ?? []) t.until = s.tick; return 1; })()`);
        await step(90);
      });
      if (marks.air === undefined || (what === 'torch' && marks.thrown === undefined)) { await shot('no-throw'); throw new Error(`${name}: nothing flew`); }
      const ms = await page.eval<number[]>('window.__ms');
      const near = Object.fromEntries(Object.entries(marks).map(([m, f]) => [m, ms.slice(Math.max(0, f - 2), f + 4).map((v) => Math.round(v * 10) / 10)]));
      Object.assign(out[name] as object, { marks, near, toast: await page.eval(`[...document.querySelectorAll('.toast')].map((e) => e.innerText)`) });
      console.log(label, name, JSON.stringify({ marks, near, toast: (out[name] as { toast: unknown }).toast }));
    }
if (!base) out.torchBytes = await page.eval(`(() => { const t = window.__game.world.textures.list; const part = (want) => { let n = 0, bytes = 0; for (const k of Object.keys(t)) { if (!want(k)) continue; for (const s of t[k].source) { n++; bytes += s.width * s.height * 4; } } return { n, bytes }; }; return { sheets: part((k) => k.startsWith('torch:')), others: part((k) => !k.startsWith('torch:') && k.includes('torch:')), names: Object.keys(t).filter((k) => !k.startsWith('torch:') && k.includes('torch')).slice(0, 12) }; })()`);
    if (!base) console.log('torch sheets', JSON.stringify(out.torchBytes));
  }
  const lost = Object.entries(out).filter(([k, v]) => k.startsWith('throw') && (v as { marks: { landed?: number } }).marks.landed === undefined).map(([k]) => k);
  if (lost.length) { process.exitCode = 1; console.log('a throw never landed:', lost.join(', ')); }
  out.errors = page.errors.slice(0, 5);
  console.log(lost.length ? 'NOT WHOLE' : `WHOLE ${label}`, 'errors', JSON.stringify(out.errors));
} finally {
  writeFileSync(resolve(folder, `counts-${label}.json`), JSON.stringify(out, null, 1));
  await browser.close();
  local.server.close();
}
