// A count, not a gate: what the night boxes send while she walks between lit lamps and the land's field is made anew, as a unit's arrival makes it. The frame clock is stepped at 1/60 s, so a slow machine counts what a fast one does.
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { SEEDED_RANDOM, knownHolds } from '../src/pixel-compare';
import { stillSceneWrite } from '../src/still-scene';
import { minuteOf, pageQuery, readStills } from '../src/still-list';

const DT = 1000 / 60;
const MOST_MS = 47 * 60_000;
/** the walking frames at which the land is marked changed round her, the last step of a unit's arrival: the game then makes its field again in its own slices. A unit in view cannot arrive late here (the field waits for every unit in view), and this view shows them all */
const CHANGED = [30, 190, 350, 510];
const FRAMES = 480;
const LEG = 160;
const CHANGE = `(() => { const P = window.__painted, b = window.__game.world.body, f = P.standingField, x = Math.round(b.x - f.ox * 4), y = Math.round(b.y - f.oy * 4), r = { x0: Math.max(0, x - 80), y0: Math.max(0, y - 80), x1: Math.min(f.data.w, x + 80), y1: Math.min(f.data.h, y + 80) }; if (r.x1 <= r.x0 || r.y1 <= r.y0) throw new Error('she stands off the land: ' + x + ',' + y); P.standingDirty.push(r); P.standingStale = true; return x + ',' + y; })()`;
const CLOCK = `(() => { const raf = window.requestAnimationFrame.bind(window); let q = []; let v = performance.now(); window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
 window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return new Promise((ok) => raf(() => ok(cbs.length))); }; return 1; })()`;
const WATCH = `(() => { const g = window.__game.world.pool.boxGl, last = new Map(), set = g.tiles.set; window.__again = 0; window.__kinds = {};
 g.tiles.set = function (slot, v) { const k = v.tx + ',' + v.ty; if (last.get(k) === v.st) window.__again++; last.set(k, v.st); return set.call(this, slot, v); };
 const f = g.send; g.send = function (t, x, y, w, h, b) { const k = w === 128 ? 'land' : w === 256 ? (h === 4 ? 'colour' : 'her') : 'boxes'; window.__kinds[k] = (window.__kinds[k] || 0) + b.length; return f.call(this, t, x, y, w, h, b); }; return 1; })()`;
/** one step, and what it did: tiles, bytes of the land, bytes in all, a new field, lights laid, her place, sent again so far, pieces that have arrived */
const STEP = `(async () => { const w = window.__game.world, P = window.__painted, c = w.pool.boxGl.sent, k = window.__kinds, t = c.tiles, l = k.land || 0, b = c.bytes, st = P.standingField; await window.__step(${DT});
 return [c.tiles - t, (k.land || 0) - l, c.bytes - b, P.standingField !== st ? 1 : 0, w.pool.litCount, w.body.x / 64, w.body.y / 64, window.__again, P.pieceAlpha.size]; })()`;

it('counts the land tiles of a night walk', async () => {
  const began = Date.now();
  const left = () => MOST_MS - (Date.now() - began);
  const at = () => `${((Date.now() - began) / 60_000).toFixed(1)} min`;
  const s = readStills([{ name: 'g', at: [18, 3], hour: '22:30', sky: 'clear', cloud: 0, moving: true, light: 'torch', hold: ['water', 'fog', 'grass', 'cloud'] }], knownHolds())[0]!;
  const local = await serve(resolve('game/dist'));
  const browser = await Browser.launch();
  const rows: number[][] = [];
  try {
    const page = await browser.newPage(DESKTOP_1080);
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEEDED_RANDOM });
    await wake(page, local.url, 'core/human', pageQuery(s), 'Human');
    await page.eval(`(() => { const g = window.__game, q = g.session, w = g.world; w.skyForce = 'clear'; q.pos = [18, 3]; q.report(q.pos, false, 'walk'); ${stillSceneWrite({ minute: minuteOf(s.hour) })}; w.refresh(); w.placePlayer(18, 3); w.lightLantern(); return 1; })()`);
    console.log(at(), 'awake');
    const ready = `(() => { const P = window.__painted, w = window.__game.world; return !!P && !!P.stream && P.stream.standingLit() && P.settled() && !!P.standingField && !P.standingJob && !P.standingStale && !P.alphaQueue.length && !P.shadeQueue.length && w.pool.litCount > 0 && !!w.pool.boxGl; })()`;
    for (let calm = 0; calm < 4; ) {
      if (left() < 15 * 60_000) throw new Error('did not settle: ' + (await page.eval<string>(`(() => { const P = window.__painted, w = window.__game.world; return JSON.stringify({ lit: P.stream?.standingLit(), settled: P.settled(), field: !!P.standingField, job: !!P.standingJob, stale: P.standingStale, a: P.alphaQueue.length, sh: P.shadeQueue.length, lights: w.pool.litCount, card: !!w.pool.boxGl, minute: P.litMinute }); })()`)));
      await sleep(1000);
      await closeBoxes(page);
      calm = (await page.eval<boolean>(ready)) ? calm + 1 : 0;
    }
    const pieces = await page.eval<string>(`(() => { const P = window.__painted; return P.pieceAlpha.size + ' of ' + P.scene.objects.length; })()`);
    console.log(at(), 'settled; pieces of the land here before the walk', pieces, '; the lamps, in tiles', await page.eval<string>(`window.__painted.lamps().map((l) => (l.x ?? l[0]) / 16 + ',' + (l.y ?? l[1]) / 16).join(' ')`));
    await page.eval(CLOCK);
    await page.eval(WATCH);
    for (let i = 0; i < 30; i++) await page.eval(STEP);
    let key = '';
    for (let i = 0; i < FRAMES && left() > 60_000; i++) {
      if (i % LEG === 0) {
        if (key) await page.key(key, 'keyUp');
        await closeBoxes(page);
        key = (i / LEG) % 2 ? 'ArrowLeft' : 'ArrowRight';
        await page.key(key, 'keyDown');
      }
      if (CHANGED.includes(i)) { console.log(at(), `frame ${i}: the land is marked changed round its pixel ${await page.eval<string>(CHANGE)}`); }
      rows.push(await page.eval<number[]>(STEP));
    }
    if (key) await page.key(key, 'keyUp');
    console.log(at(), 'errors on the page', page.errors.length, page.errors.slice(0, 3), 'the card given up:', await page.eval<string>(`JSON.stringify([window.__game.world.pool.glOff ?? '', window.__game.world.pool.boxGlOff ?? ''])`), 'KB by kind', await page.eval<string>('JSON.stringify(Object.fromEntries(Object.entries(window.__kinds).map(([k, v]) => [k, Math.round(v / 1000)])))'));
  } finally {
    await browser.close();
    local.server.close();
    let gone = 0;
    const walked = rows.map((r, i) => { const p = rows[i - 1]; const d = p ? Math.hypot(r[5]! - p[5]!, r[6]! - p[6]!) : 0; gone += d; return d > 0; });
    const walk = rows.filter((_, i) => walked[i]);
    const kb = (list: number[][], k: number) => (list.reduce((n, r) => n + r[k]!, 0) / 1000 / Math.max(1, list.length)).toFixed(1);
    console.log(`frames ${rows.length}, walking ${walk.length}, she covered ${gone.toFixed(1)} tiles: ${(walk.length / Math.max(0.01, gone)).toFixed(1)} frames a tile (at 60 fps and 364 ms a tile: 21.8); lights laid ${Math.min(...rows.map((r) => r[4]!))}-${Math.max(...rows.map((r) => r[4]!))}`);
    console.log('new fields (frame, walking, tiles in it and the 5 after, her tile, pieces here):', JSON.stringify(rows.flatMap((r, i) => (r[3] ? [[i, walked[i] ? 1 : 0, rows.slice(i, i + 6).map((q) => q[0]), [r[5]!.toFixed(1), r[6]!.toFixed(1)], r[8]]] : []))));
    console.log(`walking frames with 0 tiles ${((100 * walk.filter((r) => !r[0]).length) / Math.max(1, walk.length)).toFixed(1)}%, most tiles in one ${Math.max(0, ...walk.map((r) => r[0]!))}; land KB a walking frame ${kb(walk, 1)}, all kinds ${kb(walk, 2)}; sent again under the same field: before the walk ${rows[0]?.[7]}, at its end ${rows.at(-1)?.[7]}`);
    const fresh = rows.flatMap((r, i) => (r[3] ? [i] : []));
    const since = (i: number) => i - (fresh.filter((f) => f <= i).at(-1) ?? -1e9);
    console.log('frames with tiles (frame, first sends, repeats, walking):', JSON.stringify(rows.flatMap((r, i) => { const again = r[7]! - (rows[i - 1]?.[7] ?? 0); return r[0] ? [[i, r[0] - again, again, walked[i] ? 1 : 0]] : []; })));
    console.log('frames over 16 tiles (frame, tiles, frames since the last new field):', JSON.stringify(rows.flatMap((r, i) => (r[0]! > 16 ? [[i, r[0], since(i)]] : []))), '; two in a row over 16:', rows.some((r, i) => r[0]! > 16 && (rows[i - 1]?.[0] ?? 0) > 16));
  }
  expect(rows.filter((r) => r[3]).length).toBeGreaterThanOrEqual(3);
}, 50 * 60_000);
