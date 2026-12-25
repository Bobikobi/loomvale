// valley-views.ts <dist> <outdir> noon|night   a rig, not for landing: the whole valley in 20 still views at a stepped clock, so two builds can be held against each other pixel by pixel.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { BUSY, FROZEN_CLOCK, SEEDED_RANDOM, TWEEN_PIN, WILD_PIN } from '../src/pixel-compare';

const [dist, out, part] = process.argv.slice(2) as [string, string, string];
const minute = part === 'night' ? 1350 : 720;
mkdirSync(out, { recursive: true });
process.env.E2E_NO_MAIN = '1';
const opening = (await import('../../game/e2e/opening')).IN_PAGE;
const local = await serve(resolve(dist));
const browser = await Browser.launch();
const info: unknown[] = [];
try {
  const page = await browser.newPage(DESKTOP_1080);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEEDED_RANDOM });
  await wake(page, local.url, 'core/west-bank', `&sky=clear&cloud=0${part === 'night' ? '&held=torch' : ''}&hold=wind,water,fog,cloud,nomist,clock`);
  await page.eval(opening);
  await page.eval(`(window.__painted.setMinuteFirstDay(${minute}), 1)`);
  await page.eval(`(() => { const w = window.__game.world; for (const k of ['nextIdleClip', 'nextBlink', 'nextBird', 'nextEyes', 'nextWhisper']) w[k] = 1e15; let n = 0; for (const l of w.light ? w.light.lights : []) l.phase = 0.37 * ++n; for (const f of w.fires.values()) f.phase = 0.9 + 0.5 * ++n; for (const g of w.glows) g.phase = 0.21 * ++n; return 1; })()`);
  await closeBoxes(page);
  for (let k = 0; k < 120; k++) {
    await sleep(500);
    if ((await page.eval<number>(BUSY)) === 0 && k > 6) break;
  }
  await page.eval(FROZEN_CLOCK);
  const step = async (n: number): Promise<void> => {
    for (let k = 0; k < n; k++) {
      await page.eval('window.__step(200)');
      await sleep(5);
    }
  };
  // what walks, flies or burns by chance is left out of the camera, so only what stands is held against the other build
  const still = `(() => { const w = window.__game.world, cam = w.cameras.main; for (const c of w.children.list) { const k = c.texture ? c.texture['key'] : ''; if (c === w.player || (/creatures\\/|chars\\/|^fx-/.test(k) || c.type === 'ParticleEmitter')) cam.ignore(c); } return 1; })()`;
  await step(5);
  await step(60);
  await page.eval(WILD_PIN);
  await page.eval(TWEEN_PIN);
  if (part === 'night') await page.eval('(window.__game.world.lightLantern(), 1)');
  const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
  for (const y of [3, 9, 14, 20, 25])
    for (const x of [5, 15, 25, 35]) {
      const at = `${x}, ${y}`;
      await page.eval(`(() => { const g = window.__game; g.session.pos = [${at}]; g.session.state.player.at = [${at}]; g.world.placePlayer(${at}); return 1; })()`);
      await step(4);
      for (let k = 0; k < 40 && (await page.eval<number>(BUSY)) > 0; k++) await sleep(500);
      await step(16);
      await closeBoxes(page);
      await page.eval(still);
      await step(1);
      const v = await page.eval<object>(`(() => { const w = window.__game.world, v = w.cameras.main.worldView, bl = window.__painted.blades; return { tick: window.__game.session.tick, now: w.time.now, view: [v.x, v.y, v.width, v.height], her: [w.player.x, w.player.y], busy: ${BUSY}, logs: w.children.list.filter((c) => c.texture && /log_(fallen|mossy)$/.test(c.texture['key'])).map((c) => ({ pic: c.texture['key'], box: [c.x - c.displayWidth / 2, c.y - c.displayHeight, c.displayWidth, c.displayHeight], seat: bl.seats.has(c), feet: bl.logFeet.has(c) })) }; })()`);
      info.push({ at: [x, y], ...v });
      const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(out, `${part}-${x}-${y}.png`), Buffer.from(r.data, 'base64'));
      writeFileSync(join(out, `${part}.json`), JSON.stringify(info, null, 1));
      console.log(`${part} ${at} ${JSON.stringify(v).slice(0, 120)}`);
    }
  for (const [x, y] of [[5, 9], [15, 14]] as const) {
    const at = `${x}, ${y}`;
    await page.eval(`(() => { const g = window.__game; g.session.pos = [${at}]; g.session.state.player.at = [${at}]; g.world.placePlayer(${at}); return 1; })()`);
    await step(20);
    for (let k = 0; k < 60 && (await page.eval<number>(BUSY)) > 0; k++) await sleep(500);
    await step(120);
    await closeBoxes(page);
    await page.eval(still);
    await step(1);
    const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, `late-${x}-${y}.png`), Buffer.from(r.data, 'base64'));
    console.log(`late ${at} busy ${await page.eval<number>(BUSY)}`);
  }
  console.log('VALLEY-VIEWS DONE');
} finally {
  await browser.close().catch(() => undefined);
  local.server.close();
}
