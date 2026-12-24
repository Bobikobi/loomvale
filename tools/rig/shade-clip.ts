// shade-clip.ts <base dist> <head dist> <outdir> [from=1090] [to=1110]   one picture a game minute from both builds, the view of piece 409 (tile 26,17 or so in the middle), for a stepped clip at the game's own pace (0.83 s a minute).
// Also the tint of every piece at each minute as the page laid it, setTint calls a minute and in the frames between, and the ms of shadeObjects.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { SETTLED } from '../../tools/src/painted-gate';
import { BUSY, knownHolds } from '../../tools/src/pixel-compare';
import { pageQuery, readStills } from '../../tools/src/still-list';
const [base, head, out] = process.argv.slice(2) as [string, string, string], from = Number(process.argv[5] ?? 1090), to = Number(process.argv[6] ?? 1110);
// the view's middle in one-air's list: corner 1312,908 + 320,180 art px of the painting; the painting starts one tile in
const AT: [number, number] = (process.env.AT?.split(',').map(Number) as [number, number]) ?? [Math.floor((1312 + 320) / 64) + 1, Math.floor((908 + 180) / 64) + 1];
mkdirSync(out, { recursive: true });
for (const [side, dist] of Array.from({ length: Number(process.env.TURNS ?? 1) }, () => [['base', base], ['head', head]] as const).flat()) {
  const { server, url } = await serve(resolve(dist)), browser = await Browser.launch(), stop = setTimeout(() => void browser.close(), 400_000);
  try {
    const page = await browser.newPage(DESKTOP_1080), hold = ['wind', 'water', 'fog', 'cloud', 'clock'].filter((h) => knownHolds().has(h));
    await wake(page, url, 'core/west-bank', pageQuery(readStills([{ name: 'g', at: AT, hour: '18:10', sky: 'clear', cloud: 0, hold }], knownHolds())[0]!));
    await page.eval(`(() => { const g = window.__game, q = g.session, w = g.world; w.skyForce = 'clear'; q.pos = [${AT}]; q.report(q.pos, false, 'walk'); window.__painted.setMinute(${from + 0.3}); w.refresh(); w.placePlayer(${AT[0]}, ${AT[1]}); return 1; })()`);
    let calm = 0; for (const end = Date.now() + 120_000; calm < 4; ) { if (Date.now() > end) throw new Error(`${side}: did not settle`); await sleep(500); await closeBoxes(page); calm = (await page.eval<boolean>(SETTLED)) && (await page.eval<number>(BUSY)) === 0 ? calm + 1 : 0; }
    await page.eval(`(() => { const P = window.__painted, S = window.__s = { ms: [], sets: 0, passes: 0, inside: false }; const f = P.shadeObjects; P.shadeObjects = function (l) { const t = performance.now(); S.inside = true; S.passes++; try { return f.call(this, l); } finally { S.inside = false; S.ms.push(performance.now() - t); } }; const H = P.shadeShare; if (H) { const g = H.next; H.next = function () { if (S.inside || !this.waiting) return g.call(this); const t = performance.now(); try { return g.call(this); } finally { S.ms.push(performance.now() - t); } }; } for (const s of P.sprites) if (s) { const g = s.setTint; s.setTint = function (...a) { S.sets++; return g.apply(this, a); }; } return 1; })()`);
    const tints: number[][] = [], sets: number[] = [], idle: number[] = [];
    for (let m = from; m <= to; m++) {
      const a = await page.eval<number>('window.__s.sets'); await page.eval(`(window.__painted.setMinute(${m + 0.3}), 1)`); await sleep(400);
      const b = await page.eval<number>('window.__s.sets'); await sleep(200); idle.push((await page.eval<number>('window.__s.sets')) - b); sets.push(b - a);
      const lit = await page.eval<number>('window.__painted.litMinute'); if (lit !== m) throw new Error(`${side}: the page is lit at ${lit}, not ${m}`);
      tints.push(await page.eval<number[]>('window.__painted.sprites.map((s) => s ? s.tintTopLeft : -1)')); await page.screenshot(`${out}/${side}-${m}.png`);
    }
    // a carry to another hour and back: the frames of the shade
    const n = await page.eval<number>('window.__s.ms.length'), p0 = await page.eval<number>('window.__s.passes'); for (const m of [600, 1000, 480, 1150, 760]) { await page.eval(`(window.__painted.setMinute(${m + 0.3}), 1)`); await sleep(700); }
    const carry = (await page.eval<number>('window.__s.passes')) - p0;
    const ms = await page.eval<number[]>('window.__s.ms'), top = (x: number[]): string => { const s = [...x].sort((p, q) => p - q); return `median ${s[s.length >> 1]?.toFixed(2)}, longest ${s.at(-1)?.toFixed(2)} of ${s.length}`; };
    writeFileSync(`${out}/${side}.json`, JSON.stringify({ tints, sets, idle, ms }));
    console.log(`${side} at ${AT}: setTint a minute ${[...new Set(sets)].join('/')}, in the frames between ${[...new Set(idle)].join('/')}; passes ${p0} in ${to - from + 1} minutes, ${carry} after 5 carries; shadeObjects ms a minute ${top(ms.slice(1, n))}; after a carry ${top(ms.slice(n))}`);
  } catch (e) { console.log(`${side}: FAILED ${String(e).slice(0, 300)}`); process.exitCode = 1; } finally { clearTimeout(stop); await browser.close().catch(() => {}); server.close(); }
}
