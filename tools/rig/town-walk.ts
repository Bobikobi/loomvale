// town-walk.ts <base dist> <head dist> <outdir> [runs a side=3]   the guard's count for the townspeople's light (#1995): a torch carried past Maru at 22:00 (from tile 13,2, right and back twice), then standing there.
// Counts only, any load: body fills, bodies kept, shadows cast, redraws, each a drawn frame; and Maru's own fills. Bar: head within the spread of develop's own runs.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { SETTLED } from '../../tools/src/painted-gate';
import { BUSY, knownHolds } from '../../tools/src/pixel-compare';
import { pageQuery, readStills } from '../../tools/src/still-list';
import { stillSceneWrite } from '../../tools/src/still-scene';

const [base, head, outdir] = process.argv.slice(2) as [string, string, string];
const runs = Number(process.argv[5] ?? 3);
if (!outdir || ![base, head].every((d) => existsSync(resolve(d, 'index.html')))) { console.error('usage: town-walk.ts <base dist> <head dist> <outdir> [runs]'); process.exit(2); }
mkdirSync(outdir, { recursive: true });
const KEYS = ['fill', 'gpuFill', 'casters', 'casterKept', 'herCast', 'herReuse', 'redraw', 'frames'];
const READ = `(() => { const w = window.__game.world, p = w.pool, m = Object.entries(p.bodyWho).filter((e) => e[0].includes('maru')).reduce((a, e) => a + e[1][0], 0); return [${KEYS.map((k) => `p.counters.${k}`).join(', ')}, m, w.player.x, w.player.y]; })()`;
const got: Record<string, number[][]> = {};
const servers = [await serve(resolve(base)), await serve(resolve(head))];
let bad = 0;
try {
  for (let n = 0; n < runs * 2; n++) {
    const side = ((n + 1) >> 1) % 2 ? 'head' : 'base';
    const browser = await Browser.launch(), stop = setTimeout(() => void browser.close(), 240_000);
    try {
      const page = await browser.newPage(DESKTOP_1080);
      const scene = readStills([{ name: 'g', at: [13, 2], hour: '22:00', sky: 'clear', cloud: 0, moving: true, light: 'torch' }], knownHolds())[0]!;
      await wake(page, servers[side === 'base' ? 0 : 1]!.url, 'core/west-bank', pageQuery(scene));
      await page.eval(`(() => { const g = window.__game, q = g.session, w = g.world; w.skyForce = 'clear'; q.pos = [13, 2]; q.report(q.pos, false, 'walk'); ${stillSceneWrite({ minute: 1320 })}; w.refresh(); w.placePlayer(13, 2); return 1; })()`);
      await page.eval('(window.__game.world.lightLantern(), 1)');
      let calm = 0;
      for (const end = Date.now() + 90_000; calm < 3; ) {
        if (Date.now() > end) throw new Error('did not settle');
        await sleep(500); await closeBoxes(page);
        calm = (await page.eval<boolean>(SETTLED)) && (await page.eval<number>(BUSY)) === 0 ? calm + 1 : 0;
      }
      if (!(await page.eval<boolean>('window.__game.world.lanternFor !== undefined'))) throw new Error('no light in her hand');
      await page.eval('window.__game.world.pool.why = true');
      const at = [await page.eval<number[]>(READ)];
      for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowRight', 'ArrowLeft']) { await page.key(key, 'keyDown'); await sleep(1500); await page.key(key, 'keyUp'); await sleep(150); at.push(await page.eval<number[]>(READ)); }
      const walked = at.at(-1)!; await sleep(4000); if (!(await page.eval<boolean>('window.__game.world.lanternFor !== undefined'))) throw new Error('her light went out on the way'); const stood = await page.eval<number[]>(READ);
      const per = (a: number[], b: number[]): number[] => { const f = b[7]! - a[7]! || 1; return b.slice(0, 9).map((v, k) => (k === 7 ? f : (v - a[k]!) / f)); };
      for (const [part, r] of [['walk', per(at[0]!, walked)], ['stand', per(walked, stood)]] as const) {
        (got[`${side} ${part}`] ??= []).push(r);
        console.log(`run ${n + 1} ${side} ${part}: load ${loadavg()[0]!.toFixed(1)}, frames ${r[7]}, x ${at.map((q) => q[9]!.toFixed(0)).join(' ')}; a frame: ${KEYS.map((k, i) => (i === 7 ? '' : `${k} ${r[i]!.toFixed(3)}`)).filter(Boolean).join(', ')}, maru ${r[8]!.toFixed(3)}`);
      }
      writeFileSync(`${outdir}/n${n + 1}-${side}.json`, JSON.stringify({ at, stood }));
    } catch (e) { bad++; console.log(`run ${n + 1} ${side}: NOT VALID, ${String(e).slice(0, 300)}`); }
    finally { clearTimeout(stop); await browser.close().catch(() => {}); }
  }
} finally { for (const s of servers) s.server.close(); }
for (const part of ['walk', 'stand']) for (const [i, k] of [...KEYS, 'maru'].entries()) {
  if (i === 7) continue;
  const f = (s: string): string => { const v = (got[`${s} ${part}`] ?? []).map((r) => r[i]!); return v.length ? `${Math.min(...v).toFixed(3)} to ${Math.max(...v).toFixed(3)}` : 'none'; };
  console.log(`${part} ${k} a frame: develop ${f('base')}, head ${f('head')}`);
}
process.exit(bad ? 4 : 0);
