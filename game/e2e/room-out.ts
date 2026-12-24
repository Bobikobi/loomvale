/**
 * Temporary, never lands: the way out of a room.
 *   compare OUT A B [ROOMS] [CASES]   the frames after `leave()` under the frozen clock, B against A step by step, with A against itself as the control
 *   times OUT ROUNDS CASES LABEL=DIST...   real time: the frames from `leave()` to a second outside, and how long the dark was held
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import type { Page } from './cdp';

// opening.ts plays by itself when it is imported without this: set before anything that may import it
process.env.E2E_NO_MAIN = '1';
const { FREEZE_HOLDS, FROZEN_CLOCK, SEEDED_RANDOM, SEED_QUERY, TWEEN_PIN, WILD_PIN, BUSY, diffPixels, rgba } = await import('../../tools/src/pixel-compare');
const { stillSceneWrite } = await import('../../tools/src/still-scene');
const { Browser, sleep } = await import('./cdp');
const { closeBoxes, serve, wake } = await import('./frame-probe');
const { DESKTOP_1080 } = await import('./viewports');

const DOOR = { pell: `(() => { const b = window.__game.bundle, n = b.npcs['core/trader'], q = b.map.slots.find((x) => x.id === n.place.slot); return [q.x, q.y]; })()`, maru: `window.__game.bundle.npcs['core/elder'].home.door` } as const;
const NPC = { pell: 'core/trader', maru: 'core/elder' } as const;
type Room = keyof typeof DOOR;
const HIDE = `(() => { const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; return 1; })()`;
const STAND = (d: readonly [number, number]): string => `(() => { const g = window.__game, s = g.session; s.pos = [${d[0]}, ${d[1] + 1}]; s.facing = 'up'; g.world.placePlayer(${d[0]}, ${d[1] + 1}); s.report(s.pos, false, 'walk'); return 1; })()`;
const INSIDE = `(() => { const r = window.__game.world.room; return !!(r && r.ready && !r.leaving) && !window.__game.world.entering; })()`;
const DT = 1000 / 60;
const FROM = 14, TO = 90, EVERY = 2;

async function open(dist: string, holds: readonly string[], frozen: boolean): Promise<{ page: Page; close: () => Promise<void> }> {
  const local = await serve(resolve(dist));
  const browser = await Browser.launch();
  console.log('BROWSER PID', (browser as unknown as { proc?: { pid?: number } }).proc?.pid ?? 'unknown');
  const close = async (): Promise<void> => { await browser.close(); await new Promise<void>((ok) => local.server.close(() => ok())); };
  try {
    const page = await browser.newPage(process.env.ROOM_VIEW ? { width: 480, height: 270, mobile: false } : DESKTOP_1080);
    if (frozen) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEEDED_RANDOM });
    await wake(page, local.url, 'core/west-bank', (frozen ? SEED_QUERY : '&sky=clear&cloud=2') + (holds.length ? `&hold=${holds.join(',')}` : ''));
    await closeBoxes(page);
    return { page, close };
  } catch (e) {
    await close();
    throw e;
  }
}
const drained = async (page: Page): Promise<void> => {
  for (let k = 0; k < 120; k++) { await sleep(500); if (k > 6 && (await page.eval<number>(BUSY)) === 0) return; }
  console.log('QUEUES not empty');
};

const CASES: Record<string, { in: number; out: number }> = { noon: { in: 780, out: 780 }, night: { in: 1320, out: 1320 }, hour: { in: 780, out: 840 }, dusk: { in: 990, out: 1085 } };

async function visit(dist: string, room: Room, c: { in: number; out: number }): Promise<{ gone: number; shots: Map<number, Buffer>; lit: number }> {
  const { page, close } = await open(dist, FREEZE_HOLDS, true);
  try {
    const door = await page.eval<[number, number]>(DOOR[room]);
    await page.eval(STAND(door));
    await page.eval(stillSceneWrite({ minute: c.in }));
    await page.waitFor(`Math.abs(window.__painted.litMinute - ${c.in}) <= 6`, 'the light', 120_000);
    await closeBoxes(page);
    await page.eval(HIDE);
    await page.eval(`(() => { const w = window.__game.world; window.__clock = 5000; for (const k of ['nextIdleClip', 'nextBlink', 'nextBird', 'nextEyes', 'nextWhisper']) w[k] = 1e15; let n = 0; for (const l of w.light ? w.light.lights : []) l.phase = 0.37 * ++n; for (const f of w.fires.values()) f.phase = 0.9 + 0.5 * ++n; for (const g of w.glows) g.phase = 0.21 * ++n; return 1; })()`);
    await drained(page);
    await page.eval(FROZEN_CLOCK);
    const step = async (n: number, rest = 0): Promise<void> => { for (let i = 0; i < n; i++) { await page.eval(`window.__step(${DT})`); if (rest) await sleep(rest); } };
    await step(60);
    await page.eval(WILD_PIN);
    await page.eval(TWEEN_PIN);
    await step(540);
    // the same count of steps on every run; the rests let the loader and the workers answer in real time
    await page.eval(`(() => { window.__game.world.enter('${NPC[room]}'); return 1; })()`);
    await step(240, 25);
    if (!(await page.eval<boolean>(INSIDE))) throw new Error('not inside after 240 steps');
    await page.eval(stillSceneWrite({ minute: c.out }));
    await step(300, 5);
    const lit = await page.eval<number>('window.__painted.litMinute');
    if (Math.abs(lit - c.out) > 6) throw new Error(`the light stands at ${lit}, not ${c.out}`);
    await page.eval(`(() => { window.__game.world.room.leave(); return 1; })()`);
    const shots = new Map<number, Buffer>();
    let gone = 0;
    // how far the grass is behind, a row when it changes: [step, passes, slots still to tint, told, the shadows' drawing, units held behind it]
    let said = '';
    const trace: string[] = [];
    for (let k = 1; k <= TO; k++) {
      await step(1, 10);
      const row = await page.eval<string>(`(() => { const p = window.__painted, t = p.blades && p.blades.threads; if (!t) return 'no grass'; let behind = 0; for (const c of p.bladeShade.of.values()) if (c.drawn !== p.waterShadeAt) behind++; return JSON.stringify([t.passes, t.stale.length, p.shadeArrived, p.waterShadeAt, behind]); })()`);
      if (row !== said) trace.push(`${k}:${row}`);
      said = row;
      if (!gone && (await page.eval<boolean>(`!window.__game.world.room`))) gone = k;
      if (k >= FROM && (k - FROM) % EVERY === 0) {
        const r = await (page as unknown as { send<T>(m: string, p?: object): Promise<T> }).send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
        shots.set(k, Buffer.from(r.data, 'base64'));
      }
    }
    console.log('TRACE', room, c.out, trace.join(' '));
    if (!gone) throw new Error('still inside');
    return { gone, shots, lit };
  } finally { await close(); }
}

async function compare(out: string, a: string, b: string, inRooms = 'pell,maru', inCases = 'noon,night,hour,dusk'): Promise<void> {
  mkdirSync(out, { recursive: true });
  const rooms = inRooms.split(',') as Room[];
  for (const room of rooms) for (const name of inCases.split(',')) {
    const c = CASES[name]!;
    const A = await visit(a, room, c), B = await visit(b, room, c), A2 = await visit(a, room, c), B2 = await visit(b, room, c), A3 = await visit(a, room, c);
    const rows: Record<string, number[]> = {};
    for (const [k, png] of A.shots) {
      const x = rgba(png).data;
      const [x2, x3, y, y2] = [A2, A3, B, B2].map((v) => rgba(v.shots.get(k)!).data) as [typeof x, typeof x, typeof x, typeof x];
      // the grass's blades come in on the loader's own time and may stand a step apart from one visit to the next: a pixel counts against B only where the three of A agree and both of B differ from them
      let own = 0;
      for (let i = 0; i < x.length; i += 4) {
        const same = (p: typeof x, q: typeof x): boolean => p[i] === q[i] && p[i + 1] === q[i + 1] && p[i + 2] === q[i + 2];
        if (same(x, x2) && same(x, x3) && !same(x, y) && !same(x, y2)) own++;
      }
      rows[k] = [diffPixels(x, x2), diffPixels(x, x3), diffPixels(x, y), diffPixels(x, y2), own];
    }
    console.log('FRAMES', room, name, `gone A ${A.gone} A2 ${A2.gone} B ${B.gone}`, 'step: [A2 A3 B B2 against the first A, pixels of B alone]', JSON.stringify(rows));
    // the first whole frame outside: the fade in is 260 ms, 16 steps
    const first = [...A.shots.keys()].find((k) => k >= Math.max(A.gone, B.gone) + 17)!;
    for (const [side, s] of [['A', A], ['B', B]] as const) for (const k of [first, TO]) if (s.shots.has(k)) writeFileSync(join(out, `${room}-${name}-${k}-${side}.png`), s.shots.get(k)!);
    console.log('FIRST', room, name, first, JSON.stringify(rows[first]));
  }
  console.log('ALL DONE');
}

const REC = `new Promise((ok) => { const w = window.__game.world, L = w.game.loop, own = L.callback, r = w.room, rows = [], t0 = performance.now(); let main = 0, last = t0, dark = 0, gone = 0;
  L.callback = function (...a) { const b = performance.now(); own.apply(this, a); main += performance.now() - b; };
  r.leave(); r.cameras.main.once('camerafadeoutcomplete', () => { dark = performance.now(); });
  const f = () => { const n = performance.now(); rows.push([Math.round((n - t0) * 10) / 10, Math.round((n - last) * 10) / 10, Math.round(main * 10) / 10]); last = n; main = 0; if (!gone && !w.room) gone = n;
    if (n - t0 < 6000 && (!gone || n - gone < 1000)) return requestAnimationFrame(f); L.callback = own; ok({ held: gone && dark ? Math.round(gone - dark) : -1, gone: Math.round(gone - t0), worstGap: Math.max(...rows.slice(1).map((x) => x[1])), worstMain: Math.max(...rows.slice(1).map((x) => x[2])), over50: rows.slice(1).filter((x) => x[1] > 50 || x[2] > 50), frames: rows.length, rows }); };
  requestAnimationFrame(f); })`;
const REAL: Record<string, { in: number; out: number }> = { noon: { in: 735, out: 797 }, dusk: { in: 990, out: 1085 }, night: { in: 1320, out: 1382 } };

async function times(out: string, rounds: number, cases: string[], builds: [string, string][]): Promise<void> {
  mkdirSync(out, { recursive: true });
  for (let k = 0; k < rounds; k++) for (const [label, dist] of k % 2 ? [...builds].reverse() : builds) {
    const { page, close } = await open(dist, [], false);
    try {
      for (const name of cases) for (const room of ['pell', 'maru'] as Room[]) {
        const c = REAL[name]!;
        const door = await page.eval<[number, number]>(DOOR[room]);
        await page.eval(STAND(door));
        await page.eval(stillSceneWrite({ minute: c.in }));
        await page.waitFor(`Math.abs(window.__painted.litMinute - ${c.in}) <= 8`, 'the light', 120_000);
        await sleep(1500);
        await closeBoxes(page);
        await page.eval(STAND(door));
        await drained(page);
        await closeBoxes(page);
        await page.eval(`(() => { window.__game.world.enter('${NPC[room]}'); return 1; })()`);
        await page.waitFor(INSIDE, 'room', 120_000);
        // the hours pass inside on the game's own clock (50 s a game hour)
        await page.waitFor(`Math.abs(window.__painted.litMinute - ${c.out}) <= 3 && !window.__game.session.paused`, 'the hours inside', 240_000);
        const load = loadavg()[0]!.toFixed(1);
        const r = await page.eval<{ rows: number[][] }>(REC);
        const { rows, ...head } = r;
        writeFileSync(join(out, `${label}-${k}-${name}-${room}.json`), JSON.stringify({ load, ...r }));
        console.log('OUT', label, k, name, room, 'load', load, JSON.stringify(head));
        await sleep(500);
      }
    } catch (e) {
      process.exitCode = 1;
      console.error('FAILED', label, k, e instanceof Error ? e.message : e);
    } finally { await close(); }
  }
  console.log(process.exitCode ? 'NOT DONE' : 'ALL DONE');
}

const [mode, out, ...rest] = process.argv.slice(2);
(mode === 'compare' ? compare(resolve(out!), rest[0]!, rest[1]!, rest[2], rest[3]) : times(resolve(out!), Number(rest[0]), rest[1]!.split(','), rest.slice(2).map((x) => x.split('=') as [string, string]))).catch((e: unknown) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
