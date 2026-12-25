// valley-views.ts <dist> <outdir> noon|night   a rig, not for landing: the whole valley in 20 still views at a stepped clock, each taken four times in one page: mended, with the renamed logs unknown to the grass as on develop, mended, unknown.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { BUSY, FROZEN_CLOCK, SEEDED_RANDOM, TWEEN_PIN } from '../src/pixel-compare';

const [dist, out, part, half] = process.argv.slice(2) as [string, string, string, string];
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
  await page.eval(`(window.__painted.setMinuteFirstDay(${minute}), 1)`);
  await step(5);
  await page.eval(TWEEN_PIN);
  // the grass sways by the frame's time, which moves on from shot to shot in one page: its wave is asked at one moment
  await page.eval('(() => { const t = window.__painted.blades.threads, was = t.uniforms.bind(t); t.uniforms = (f) => was({ ...f, time: 60000 }); return 1; })()');
  if (part === 'night') await page.eval('(window.__game.world.lightLantern(), 1)');
  const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
  for (const y of [25, 14])
    for (const x of y === 25 ? [15] : [5]) {
      const at = `${x}, ${y}`;
      await page.eval(`(() => { const g = window.__game; g.session.pos = [${at}]; g.session.state.player.at = [${at}]; g.world.placePlayer(${at}); return 1; })()`);
      await step(8);
      for (let k = 0; k < 40 && (await page.eval<number>(BUSY)) > 0; k++) await sleep(500);
      await step(14);
      for (const [n, known] of [['m1', true], ['m1b', true], ['d1', false], ['d1b', false], ['m2', true], ['zm1', true], ['zm1b', true], ['zd1', false], ['zd1b', false], ['zm2', true]] as const) {
        if (n === 'zm1') await page.eval(`(() => { const t = window.__painted.blades.threads; t.host = Object.create(t.host, { wind: { value: () => ({ k: 0, speed: 0, x: 1, y: 0 }) } }); return 1; })()`);
        // the grass's own question 'does it lie' answers no for a log under a copied name: develop's reading; the hour stands (hold=clock), for each move of it would go on to the next day and its other shadows
        await page.eval(`(() => { const bl = window.__painted.blades; delete bl.lying; if (!${known}) { const was = bl.lying.bind(bl); bl.lying = (a) => !/^(stone:|bark|cut)/.test(a.texture['key']) && was(a); for (const [a, im] of [...bl.seats]) if (!bl.lying(a)) { im.destroy(); bl.seats.delete(a); } for (const a of [...bl.logFeet.keys()]) if (!bl.lying(a)) bl.logFeet.delete(a); } return 1; })()`);
        await step(3);
        for (let k = 0; k < 40 && (await page.eval<number>(BUSY)) > 0; k++) await sleep(500);
        await step(8);
        await closeBoxes(page);
        await page.eval(still);
        await step(1);
        const v = await page.eval<object>(`(() => { const w = window.__game.world, v = w.cameras.main.worldView, bl = window.__painted.blades; const T = bl.threads, H = (x) => { let h = 7; for (const c of String(x)) h = (h * 31 + c.charCodeAt(0)) | 0; return h; }; return { now: w.time.now, waves: [...T.waves], own: [...T.own], windNow: [...T.windNow], bend: H([...T.bend]), statics: H(T.staticSig), n: T.statics.length, lies: T.lies.length, skirt: H(T.skirtSig), wind: JSON.stringify(window.__painted.windNow), shade: window.__painted.shadeArrived + '/' + window.__painted.shadeCopied, tick: window.__game.session.tick, view: [v.x, v.y, v.width, v.height], busy: ${BUSY}, logs: w.children.list.filter((c) => c.texture && /log_(fallen|mossy)$/.test(c.texture['key'])).map((c) => ({ pic: c.texture['key'], box: [c.x - c.displayWidth / 2, c.y - c.displayHeight, c.displayWidth, c.displayHeight], seat: bl.seats.has(c), feet: bl.logFeet.has(c) })) }; })()`);
        info.push({ at: [x, y], n, ...v });
        const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
        writeFileSync(join(out, `${part}-${x}-${y}-${n}.png`), Buffer.from(r.data, 'base64'));
        writeFileSync(join(out, `${part}.json`), JSON.stringify(info, null, 1));
      }
      console.log(`${part} ${at}`);
    }
  console.log('VALLEY-VIEWS DONE');
} finally {
  await browser.close().catch(() => undefined);
  local.server.close();
}
