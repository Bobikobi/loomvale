// Rig, never merged: which body makes the night pool lay its light again while nobody moves at the hoops. tsx trial/hoop-why.ts <dist> <beside> OUT
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser } from '../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../game/e2e/viewports';
const [dist, beside, out] = process.argv.slice(2) as [string, string, string];
mkdirSync(resolve(out), { recursive: true });
const code = readFileSync(join(import.meta.dirname, 'torch-hoop-counts.js'), 'utf8');
const WATCH = `(() => { const pool = window.__game.world.pool; if (!pool) return 0; pool.why = true; window.__moved = {}; window.__laid = 0; window.__steps = [];
  if (!pool.__watch) { pool.__watch = 1; let held = pool.drawnParts;
    Object.defineProperty(pool, 'drawnParts', { configurable: true, get: () => held, set: (now) => { const was = held; held = now; window.__laid++;
      const names = ['casters', 'her', 'origin', 'lightAt', 'lightGain', 'grade', 'suns', 'rest'];
      const note = (who, a, b) => { const m = (window.__moved[who] ??= { times: 0, from: String(a).slice(0, 260), to: String(b).slice(0, 260) }); m.times++; };
      const a = (was[0] ?? '').split('|'), b = now[0].split('|'), A = new Set(a), B = new Set(b);
      const gone = a.filter((x) => !B.has(x)), come = b.filter((x) => !A.has(x));
      for (const x of come) { const who = x.split('#')[0]; const g = gone.find((g) => g.split('#')[0] === who); if (!g) note('body ' + who, 'not there', x); else { const P = g.split('+'), Q = x.split('+'); if (P[0] !== Q[0]) note('own picture of ' + who, P[0], Q[0]); const out = P.slice(1).filter((y) => !Q.includes(y)), into = Q.slice(1).filter((y) => !P.includes(y)); for (const y of into) { const k = y.split('#')[0]; note('on ' + who + ': ' + k, out.find((o) => o.split('#')[0] === k) ?? 'not there', y); } for (const y of out) { const k = y.split('#')[0]; if (!into.some((i) => i.split('#')[0] === k)) note('off ' + who + ': ' + k, y, 'not there'); } if (!out.length && !into.length) note('order on ' + who, P.length, Q.length); (window.__steps ??= []).push([window.__laid, out.length, into.length]); } }
      for (const x of gone) { const who = x.split('#')[0]; if (!come.some((c) => c.split('#')[0] === who)) note('left ' + who, x, 'not there'); }
      if (!gone.length && !come.length && was[0] !== now[0]) note('order of the bodies', '', '');
      for (let i = 2; i < now.length; i++) if (was[i] !== now[i]) note(names[i], was[i], now[i]); } }); }
  return 1; })()`;
const browser = await Browser.launch();
const rows: unknown[] = [];
try {
  for (const [build, d] of [['hoop', dist], ['develop', beside]] as const) {
    const local = await serve(resolve(d));
    const page = await browser.newPage(DESKTOP_1080);
    await wake(page, local.url, 'core/west-bank', '&sky=clear&cloud=0');
    await page.waitFor('window.__painted.deferredDone()', 'the land', 600_000, false);
    await closeBoxes(page);
    await page.eval(`(() => { ${code}\n; return 1; })()`);
    for (const row of [12]) {
      // the sample places her and lets the hour settle first; the watch begins again at its first counted frame, 120 frames after that
      await page.eval(`(window.__got = undefined, hoopCounts.sample('south', 'night', 240, ${row}).then((r) => { window.__got = r; }, (e) => { window.__got = { error: String(e) }; }), 1)`);
      await page.waitFor('window.__got !== undefined', 'the sample', 180_000, false);
      await page.eval(WATCH);
      const before = await page.eval<number>('window.__game.world.pool.counters.redraw');
      await page.eval(`(window.__done = undefined, (async () => { for (let i = 0; i < 240; i++) await new Promise((r) => window.__game.world.sys.game.events.once('postrender', r)); window.__done = 1; })(), 1)`);
      await page.waitFor('window.__done !== undefined', 'the watch', 180_000, false);
      const line = { build, row, redrawSample: await page.eval('window.__got.redraw ?? window.__got.error'), redrawWatched: await page.eval<number>('window.__game.world.pool.counters.redraw') - before, moved: await page.eval('window.__moved'), steps: await page.eval('(window.__steps ?? []).slice(0, 20)') };
      rows.push(line); console.log(JSON.stringify(line));
    }
    page.close(); local.server.close();
  }
} finally { await browser.close(); }
writeFileSync(join(resolve(out), 'why.json'), JSON.stringify(rows, null, 1));
