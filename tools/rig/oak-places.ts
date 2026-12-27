import { stillSceneWrite } from '../../tools/src/still-scene';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
const [dist, out, only] = process.argv.slice(2) as [string, string, string?];
mkdirSync(out, { recursive: true });
const PLACES: [string, number, number, string, string?][] = [
  ['at-1-13', 128, 856, 'left', 'core/oak-trees#3'], ['small-oak', 1644, 992, 'down'], ['at-18-18', 1192, 1172, 'right', 'core/oak-trees#14'],
  ['oak-19-15', 1212, 980, 'right'], ['common-24-17', 1536, 1120, 'down'], ['pine-5-13', 324, 868, 'down'], ['shoulder-6-12', 416, 800, 'down'], ['house-square', 915, 217, 'down'], ['house-east', 2104, 1124, 'down'], ['lost-a', 900, 812, 'down'], ['lost-b', 2148, 248, 'down'], ['lost-c', 1436, 1152, 'down'], ['lost-d', 2348, 1812, 'down'], ['rock-601', 1163, 1717, 'down'], ['ruin-314', 1645, 840, 'down'],
];
for (const s of (process.env.SPOTS ?? '').split(' ').filter(Boolean)) { const [n, x, y, f, node] = s.split(','); PLACES.push([n!, +x!, +y!, f ?? 'down', node]); }
const local = await serve(resolve(dist));
const browser = await Browser.launch();
try {
  const page = await browser.newPage(DESKTOP_1080);
  await wake(page, local.url, 'core/west-bank', '&sky=clear&cloud=0' + (process.env.Q ?? ''));
  await sleep(6000);
  await closeBoxes(page);
  await page.eval(`(document.getElementById('ui').style.visibility = 'hidden', 1)`);
  if (process.env.MIN) { await page.eval(stillSceneWrite({ minute: +process.env.MIN })); await page.eval('(window.__game.world.lightLantern(), 1)'); await sleep(4000); }
  // no beast on his trail and no wound: a bite's white flash, or a fall, is not what these pictures ask
  await page.eval(`(setInterval(() => { const s = window.__game.session; s.state.player.hp = 100000; s.state.player.chase = null; }, 40), 1)`);
  const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
  type Shot = { tag: string; pose?: [string, number] };
  const at = (): Promise<[number, number]> => page.eval(`(() => { const P = window.__painted, [sx, so] = P.soleOf(window.__game.world.player), [ox, oy] = P.origin; return [(sx - ox) * 4, (so - oy) * 4]; })()`);
  const put = (x: number, y: number, facing: string): Promise<unknown> => page.eval(`(() => { const g = window.__game, s = g.session, t = [${Math.floor(x / 64)}, ${Math.floor(y / 64)}]; s.pos = t; s.state.player.at = t; s.facing = '${facing}'; s.state.player.bag['core/axe'] = 1; g.world.dropWork(); g.world.placePlayer(${x / 64 - 0.5}, ${y / 64 - 0.5}); g.world.faceFrame(); window.__painted.setMinute(720); return 1; })()`);
  const K = `(() => { const P = window.__painted, w = window.__game.world; window.__game.session.state.player.hp = 100000; return JSON.stringify({ hid: P.hidden.now, open: [...P.seeMasks].map(([s, m]) => [([...w.nodes].find(([, q]) => q === s) ?? ['piece'])[0], +m.k.toFixed(2)]).filter((q) => q[1] > 0) }); })()`;
  const read = `(() => { const P = window.__painted, p = window.__game.world.player; let n = 0; P.sprites.forEach((s, i) => { const o = P.spriteObj[i]; if (o && s.visible && Math.abs(s.x - p.x) < 60 && Math.abs(s.y - p.y) < 80 && !P.pieceAlpha.get(o.i)) n++; }); return n; })()`;
  /** stands her with her soles on a place of the land's own art px */
  const stand = async (x: number, y: number, facing: string): Promise<void> => {
    let [mx, my] = [x + 64, y + 384];
    for (let i = 0; i < 3; i++) { await put(mx, my, facing); await sleep(500); const [gx, gy] = await at(); mx += x - gx; my += y - gy; }
    await put(mx, my, facing);
  };
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 300 && (await page.eval<number>(read)) > 0; i++) await sleep(1000);
    for (let i = 0, last = '', same = 0; i < 40 && (i < 4 || same < 3); i++) { await sleep(700); const k = await page.eval<string>(K); same = k === last ? same + 1 : 0; last = k; }
    await closeBoxes(page);
  };
  const shoot = async (s: Shot): Promise<void> => {
    if (s.pose) await page.eval(`(() => { const g = window.__game, w = g.world, k = 'core/base-kit:chars/${s.pose![0]}'; if (!w.textures.exists(k)) return 'none'; w.showPlayer(k, ${s.pose![1]}, w.player.flipX); g.game.renderer.preRender(); g.game.scene.render(g.game.renderer); g.game.renderer.postRender(); return k; })()`).then((q) => console.log('POSE', s.tag, q));
    const f = await page.eval<{ x: number; y: number }>(`(() => { const w = window.__game.world, s = w.player, v = w.cameras.main.worldView, z = innerWidth / v.width; return { x: (s.x - v.x) * z, y: (s.y - v.y) * z }; })()`);
    const clip = { x: Math.max(0, Math.min(1500, Math.round(f.x - 210))), y: Math.max(0, Math.min(660, Math.round(f.y - 290))), width: 420, height: 420, scale: 1 };
    writeFileSync(join(out, `${s.tag}.png`), Buffer.from((await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png', clip })).data, 'base64'));
  };
  // the needless openings: the pose's typical place, and its worst
  for (const [name, x, y, f] of [['beach', 636, 1256, 'down'], ['typical', 1780, 1712, 'up'], ['worst', 1332, 236, 'up'], ['new', 1884, 1724, 'up']] as const) {
    await stand(x, y, f); await settle();
    console.log('PLACE', name, JSON.stringify(await at()), await page.eval(K));
    await shoot({ tag: name });
    if (name !== 'beach') { await page.eval('(window.__game.game.loop.sleep(), 1)'); await shoot({ tag: name + '-jog', pose: ['human_jog_back', 2] }); await page.eval('(window.__game.game.loop.wake(), 1)'); }
  }
  // along the crown's edge, 4 art px at a time: what the window does at each
  for (let k = 0; k <= 32; k++) {
    await stand(1700 + k * 6, 1712, 'right'); if (k === 0) await settle(); else await sleep(900);
    console.log('WALKED', k, JSON.stringify(await at()), await page.eval(K));
    if (k % 4 === 0) await shoot({ tag: `walk${String(k / 4)}` });
  }
  // a chop at an oak beside a crown
  { const s = PLACES.find((q) => q[0] === 'at-1-13')!; await put(s[1], s[2], s[3]); await settle();
    console.log('CHOP before', await page.eval(K));
    await page.eval(`(window.__game.world.startWork('${s[4]}'), 1)`);
    let swing: string[] = [];
    for (let i = 0; i < 60; i++) { await sleep(50); swing.push(await page.eval<string>(`(() => { const w = window.__game.world; return w.player.frame.name + ' ' + ${K}; })()`)); if (i % 6 === 0) await shoot({ tag: `chop${String(i / 6)}` }); }
    console.log('CHOP', swing.join('\nCHOP ')); }
  if (page.errors.length) console.log('page errors', page.errors.slice(0, 5));
} finally { await browser.close().catch(() => undefined); local.server.close(); }
console.log('PROBE DONE');
