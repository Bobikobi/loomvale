// missed-by-blades.ts <dist> <outdir>   a rig, not for landing: which things on the valley's map the blade layer's own lists (painted-blades.ts PLACED, STANDS_KIT) miss, because each wears a copy of its picture.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { BUSY } from '../src/pixel-compare';

const [dist, out] = process.argv.slice(2) as [string, string];
mkdirSync(out, { recursive: true });
process.env.E2E_NO_MAIN = '1';
const opening = (await import('../../game/e2e/opening')).IN_PAGE;
const local = await serve(resolve(dist));
const browser = await Browser.launch();
try {
  const page = await browser.newPage(DESKTOP_1080);
  await wake(page, local.url, 'core/west-bank', '&sky=clear&cloud=0&hold=wind,water,fog,cloud,nomist');
  await page.eval(opening);
  await closeBoxes(page);
  for (let k = 0; k < 120; k++) {
    await sleep(500);
    if ((await page.eval<number>(BUSY)) === 0 && k > 12) break;
  }
  const r = await page.eval<{ sown: boolean; rows: unknown[] }>(`(() => {
    const w = window.__game.world, bl = window.__painted.blades;
    const strip = (k) => k.replace(/^(?:stone:|bark\\d+:|cut\\d+:)+/, '');
    const PLACED = /^(core\\/base-kit:(props\\/(?!fog|grass)|items\\/)|painted:(objects|wind)@)/;
    const STANDS = /^core\\/base-kit:props\\/(sign|sign_hanging|sign_town|standing_stone|broken_statue|lantern_post(?:_stone(?:_[bc])?)?|dead_tree)$/;
    const LYING = /props\\/log_(fallen|mossy)$/;
    const rows = [];
    for (const c of w.children.list) {
      const k = c.texture ? c.texture['key'] : '';
      if (!k || !/(props|items)\\//.test(k)) continue;
      const plain = strip(k);
      rows.push({ pic: k, plain, at: [+(c.x / 16).toFixed(1), +(c.y / 16).toFixed(1)], seen: c.visible && c.alpha > 0.02, copied: plain !== k, placed: PLACED.test(k), wouldBe: PLACED.test(plain), stands: STANDS.test(plain), lies: LYING.test(plain), seat: bl.seats.has(c), feet: bl.logFeet.has(c) });
    }
    return { sown: bl.sown, rows };
  })()`);
  writeFileSync(join(out, 'missed.json'), JSON.stringify(r, null, 1));
  console.log(`rows ${r.rows.length}, thread grass ${r.sown}`);
  console.log('MISSED-BY-BLADES DONE');
} finally {
  await browser.close().catch(() => undefined);
  local.server.close();
}
