// order-stills.ts <dist> <outdir>: a rig, not for landing. A man at reachable places close beside a trunk, his soles past its foot, noon and 22:30 with the torch; at the oaks to fell he swings the axe.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { BUSY, FROZEN_CLOCK, SEEDED_RANDOM, TWEEN_PIN } from '../src/pixel-compare';

const [dist, out] = process.argv.slice(2) as [string, string];
mkdirSync(out, { recursive: true });
// body place in the world's art px, the side he looks to, and the oak he fells
const PLACES: [string, number, number, string, string?][] = [
  ['fell-19-15', 1212, 980, 'right', 'core/oak-trees#1'],
  ['fell-1-13', 128, 856, 'left', 'core/oak-trees#3'],
  ['fell-by-pine', 152, 836, 'left', 'core/oak-trees#3'],
  ['fell-19-18', 1192, 1172, 'right', 'core/oak-trees#14'],
  ['common-oak', 1536, 1120, 'down'],
  ['pine', 324, 868, 'down'],
  ['small-oak', 1644, 992, 'down'],
];
const HOURS = [['noon', 720], ['torch', 1350]] as const;
let bad = 0;
let want: [number, number] = [0, 0];
const local = await serve(resolve(dist));
const browser = await Browser.launch();
try {
  const page = await browser.newPage(DESKTOP_1080);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEEDED_RANDOM });
  await wake(page, local.url, 'core/west-bank', '&sky=clear&cloud=0');
  await closeBoxes(page);
  for (let k = 0; k < 120; k++) {
    await sleep(500);
    if ((await page.eval<number>(BUSY)) === 0 && k > 6) break;
  }
  await page.eval(`(document.getElementById('ui').style.visibility = 'hidden', 1)`);
  await page.eval(FROZEN_CLOCK);
  const step = async (n: number, ms: number): Promise<void> => {
    for (let k = 0; k < n; k++) {
      await page.eval(`window.__step(${ms})`);
      await sleep(5);
    }
  };
  const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
  const shot = async (name: string): Promise<void> => {
    const f = await page.eval<{ x: number; y: number }>(`(() => { const w = window.__game.world, s = w.player, v = w.cameras.main.worldView, z = innerWidth / v.width; return { x: (s.x - v.x) * z, y: (s.y - v.y) * z }; })()`);
    const seen = await page.eval<{ visible: boolean; body: number[]; errors: number }>(`(() => { const w = window.__game.world; return { visible: w.player.visible && w.player.alpha > 0.5, body: [w.body.x, w.body.y] }; })()`);
    if (!seen.visible || Math.abs(seen.body[0]! - want[0]) > 1 || Math.abs(seen.body[1]! - want[1]) > 1 || f.x < 0 || f.x > 1920 || f.y < 0 || f.y > 1080 || page.errors.length) {
      console.log('NOT THERE', name, JSON.stringify({ ...seen, f, want }), page.errors.slice(0, 3));
      bad++;
      page.errors.length = 0;
    }
    const clip = { x: Math.max(0, Math.min(1280, Math.round(f.x - 320))), y: Math.max(0, Math.min(440, Math.round(f.y - 420))), width: 640, height: 640, scale: 1 };
    const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png', clip });
    writeFileSync(join(out, `${name}.png`), Buffer.from(r.data, 'base64'));
    console.log('STILL', name, JSON.stringify(await page.eval(`(() => { const g = window.__game, w = g.world; return { pos: g.session.pos, body: [w.body.x, w.body.y], depth: w.player.depth, see: window.__painted.seeAmount, clip: w.figure.active, working: w.working, lit: w.lanternFor !== undefined }; })()`)));
  };
  for (const [hour, minute] of HOURS) for (const [name, bx, by, facing, node] of PLACES) {
    const at = `${bx / 64 - 0.5}, ${by / 64 - 0.5}`;
    const tile = `${Math.floor(bx / 64)}, ${Math.floor(by / 64)}`;
    const put = `(() => { const g = window.__game, s = g.session; s.pos = [${tile}]; s.state.player.at = [${tile}]; s.facing = '${facing}'; s.state.player.bag['core/axe'] = 1; g.world.dropWork(); g.world.placePlayer(${at}); g.world.faceFrame(); window.__painted.setMinute(${minute}); return 1; })()`;
    want = [bx, by];
    await page.eval(put);
    await step(6, 100);
    if (hour === 'torch') await page.eval(`(window.__game.world.lightLantern(), 1)`);
    await page.eval(TWEEN_PIN).catch((e: unknown) => console.log('pin', String(e)));
    for (let k = 0; k < 60; k++) {
      await step(2, 100);
      if ((await page.eval<number>(BUSY)) === 0 && k > 12) break;
    }
    await closeBoxes(page);
    await page.eval(put);
    await step(12, 50);
    await shot(`${hour}-${name}`);
    if (node) {
      const said = await page.eval<string>(`(async () => { const g = window.__game, w = g.world; await w.startWork('${node}'); return 'working ' + w.working + ' clip ' + w.figure.active; })()`).catch((e: unknown) => `threw ${String(e)}`);
      console.log('FELL', hour, name, said);
      for (const ms of [300, 600, 900]) {
        await step(6, 50);
        await shot(`${hour}-${name}-swing${ms}`);
      }
    }
  }
  if (page.errors.length) console.log('page errors', page.errors.slice(0, 5));
} finally {
  await browser.close().catch(() => undefined);
  local.server.close();
}
console.log(bad ? `ORDER-STILLS ${bad} without him` : 'ORDER-STILLS DONE');
