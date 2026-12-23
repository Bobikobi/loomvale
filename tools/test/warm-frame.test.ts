// A count, not a gate: the frame in which the night boxes' shared pictures are made on the card, what that frame sends, and whether a lit frame came before it. The frame clock is stepped, so a slow machine counts what a fast one does.
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { SEEDED_RANDOM, knownHolds } from '../src/pixel-compare';
import { stillSceneWrite } from '../src/still-scene';
import { pageQuery, readStills } from '../src/still-list';

const DT = 1000 / 60;
const CLOCK = `(() => { const raf = window.requestAnimationFrame.bind(window); let q = []; let v = performance.now(); window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
 window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return new Promise((ok) => raf(() => ok(cbs.length))); }; return 1; })()`;
/** one step, and what stands after it: the pool there, its lights laid, the land's picture made, bytes sent by the boxes' card so far, tiles so far, boxes made, boxes drawn so far, the hour the land is lit for */
const STEP = `(async () => { await window.__step(${DT}); const w = window.__game.world, p = w.pool, c = p && p.boxGl;
 return [p ? 1 : 0, p && p.live ? p.litCount : 0, c && c.land ? 1 : 0, c ? c.sent.bytes : 0, c ? c.sent.tiles : 0, p ? p.boxes.length : 0, c ? c.sent.draws : 0, Math.round(window.__painted.litMinute)]; })()`;
/** the hours each case goes through, with the frames each is given */
const CASES = {
  'an evening in town, from before the lamps': [[1000, 60], [1021, 60]],
  'the hour set straight to the night': [[1350, 60]],
} as const;

it.each(Object.keys(CASES) as (keyof typeof CASES)[])('%s', async (name) => {
  const began = Date.now();
  const s = readStills([{ name: 'g', at: [18, 3], hour: '16:00', sky: 'clear', cloud: 0, moving: true, light: 'none', hold: ['water', 'fog', 'grass', 'cloud'] }], knownHolds())[0]!;
  const local = await serve(resolve('game/dist'));
  const browser = await Browser.launch();
  const rows: number[][] = [];
  try {
    const page = await browser.newPage(DESKTOP_1080);
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEEDED_RANDOM });
    await wake(page, local.url, 'core/human', pageQuery(s), 'Human');
    await page.eval(`(() => { const g = window.__game, q = g.session, w = g.world; w.skyForce = 'clear'; q.pos = [18, 3]; q.report(q.pos, false, 'walk'); ${stillSceneWrite({ minute: 960 })}; w.refresh(); w.placePlayer(18, 3); return 1; })()`);
    const ready = `(() => { const P = window.__painted; return !!P && !!P.stream && P.stream.standingLit() && P.settled() && !!P.standingField && !P.standingJob && !P.standingStale && !P.alphaQueue.length && !P.shadeQueue.length; })()`;
    for (let calm = 0; calm < 4; ) {
      if (Date.now() - began > 12 * 60_000) throw new Error('did not settle');
      await sleep(1000);
      await closeBoxes(page);
      calm = (await page.eval<boolean>(ready)) ? calm + 1 : 0;
    }
    await page.eval(CLOCK);
    for (let i = 0; i < 5; i++) rows.push(await page.eval<number[]>(STEP));
    for (const [minute, frames] of CASES[name]) {
      console.log(`${name}: from frame ${rows.length} the hour is ${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, '0')}`);
      await page.eval(stillSceneWrite({ minute }));
      for (let i = 0; i < frames; i++) rows.push(await page.eval<number[]>(STEP));
    }
    console.log('errors on the page', page.errors.length, page.errors.slice(0, 3), 'the card given up:', await page.eval<string>(`window.__game.world.pool?.boxGlOff ?? 'no pool'`));
  } finally {
    await browser.close();
    local.server.close();
    const made = rows.findIndex((r) => r[2]);
    const lit = rows.findIndex((r) => r[1]! > 0);
    const sent = (i: number) => (i < 0 ? 0 : rows[i]![3]! - (rows[i - 1]?.[3] ?? 0));
    console.log(`${name}: the land's picture is made in frame ${made}, which sends ${sent(made)} bytes and draws ${made < 0 ? 0 : rows[made]![6]! - (rows[made - 1]?.[6] ?? 0)} boxes; the first lit frame is ${lit}, which sends ${sent(lit)} bytes; boxes made before the picture ${rows[made - 1]?.[5] ?? 0}`);
    console.log('changes (frame: pool, lights laid, picture, bytes, tiles, boxes, draws, hour lit):', JSON.stringify(rows.flatMap((r, i) => (i && r.every((v, k) => v === rows[i - 1]![k]) ? [] : [[i, ...r]]))));
  }
  expect(rows.some((r) => r[2])).toBe(true);
}, 25 * 60_000);
