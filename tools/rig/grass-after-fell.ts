// grass-after-fell.ts <dist> <outdir>   a rig, not for landing: the oak core/oak-trees#0 is felled at noon beside the oak south of it; every 0.1 s of game time it counts the grass blades drawn over that
// oak's crown (read from what the grass layers hold for the card) and says what the grass did in that step. It uses only what stood in the repo at v0.1.22 too, so one script runs on both.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { BUSY, FROZEN_CLOCK, SEEDED_RANDOM, TWEEN_PIN } from '../src/pixel-compare';

const [dist, out] = process.argv.slice(2) as [string, string];
mkdirSync(out, { recursive: true });
process.env.E2E_NO_MAIN = '1';
const opening = (await import('../../game/e2e/opening')).IN_PAGE;
const local = await serve(resolve(dist));
const browser = await Browser.launch();
const FELLED = 'core/oak-trees#0';
const NEXT = 'core/oak-trees#1';
const STEP = 100;
const rows: string[] = [];
const say = (s: string): void => { console.log(s); rows.push(s); writeFileSync(join(out, 'log.txt'), `${rows.join('\n')}\n`); };
const READ = `(() => { const w = window.__game.world, P = window.__painted, th = P.blades && P.blades.threads; if (!th) return { none: true };
  const o = w.nodes.get('${NEXT}'), up = w.nodes.get('${FELLED}');
  const st = th.statics.find((s) => Math.abs(s.depth - o.depth) < 0.01 && Math.abs(s.x + s.w / 2 - (o.x - th.x) * th.art) < 8);
  const ghost = w.children.list.find((c) => c !== up && c.rotation && c.texture && c.texture.key.includes('tree_oak') && Math.abs(c.x - up.x) < 40 && Math.abs(c.y - up.y) < 40);
  const by = {}; let over = 0; const W = 42;
  const sheets = th.pieces.map((s, n) => ['front' + n, s, n < th.used]).concat(th.front ? [['feet', th.front, true]] : []);
  for (const [name, s, used] of sheets) { if (!s.layer.visible || s.layer.depth <= o.depth || !st) continue; const f = s.layer.submitterNode.instanceBufferLayout.buffer.viewF32; let n = 0;
    for (let k = 0; k < Math.min(s.size, s.layer.memberCount ?? s.size); k++) { if (!f[k * W + 28]) continue; const x = Math.floor((f[k * W] - th.x) * th.art), y = Math.round((f[k * W + 4] - th.y) * th.art) - 1;
      if (y > st.y && y < st.y + st.h * 0.6 && st.hits(x, y, x + 1, y + 1)) n++; }
    if (n) { by[name + '@' + s.layer.depth.toFixed(3) + (used ? '' : ' unused')] = n; over += n; } }
  let want = 0; const why = {};
  for (const c of th.slots) if (c) for (const p of c.front) if (st && p.t.y > st.y && p.t.y < st.y + st.h * 0.6 && st.hits(p.t.x, p.t.y, p.t.x + 1, p.t.y + 1)) { want++; const q = 'lb ' + p.lb.toFixed(2) + ' ub ' + p.ub.toFixed(2); why[q] = (why[q] || 0) + 1; }
  let h = 0; for (const ch of th.staticSig) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return { over, by, want, why, next: [o.depth, o.alpha, o.texture.key, !!st], ghost: ghost ? [ghost.depth, +ghost.alpha.toFixed(2), Math.round(ghost.angle)] : null, scan: Math.round(th.scannedAt), sig: h, passes: th.passes, dirty: th.dirty, used: th.used }; })()`;
interface Read { none?: boolean; over: number; by: object; want: number; why: object; next: unknown[]; ghost: unknown[] | null; scan: number; sig: number; passes: number; dirty: boolean; used: number }
try {
  const page = await browser.newPage(DESKTOP_1080);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEEDED_RANDOM });
  await wake(page, local.url, 'core/west-bank', '&sky=clear&cloud=0&hold=wind,water,fog,cloud');
  await page.eval(opening);
  await closeBoxes(page);
  for (let k = 0; k < 120; k++) { await sleep(500); if ((await page.eval<number>(BUSY)) === 0 && k > 6) break; }
  await page.eval(FROZEN_CLOCK);
  const step = async (n = 1): Promise<void> => { for (let k = 0; k < n; k++) { await page.eval(`window.__step(${STEP})`); await sleep(5); } };
  const [ox, oy] = await page.eval<[number, number]>(`(() => { const i = window.__game.world.b.instances['${FELLED}']; return [i.x, i.y]; })()`);
  const at = [ox + 2, oy + 1];
  await page.eval(`(() => { const g = window.__game; g.session.pos = [${at}]; g.session.state.player.at = [${at}]; g.world.placePlayer(${at}); window.__painted.setMinute(720); return 1; })()`);
  await step(10);
  await page.eval(TWEEN_PIN);
  for (let k = 0; k < 40; k++) { await step(2); if ((await page.eval<number>(BUSY)) === 0 && k > 12) break; }
  await closeBoxes(page);
  const shot = async (name: string): Promise<void> => {
    const f = await page.eval<{ x: number; y: number }>(`(() => { const w = window.__game.world, s = w.nodes.get('${FELLED}'), v = w.cameras.main.worldView, z = innerWidth / v.width; return { x: (s.x - v.x) * z, y: (s.y - v.y) * z }; })()`);
    const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
    const clip = { x: Math.max(0, Math.min(1160, Math.round(f.x - 380))), y: Math.max(0, Math.min(440, Math.round(f.y - 380))), width: 760, height: 640, scale: 1 };
    const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png', clip });
    writeFileSync(join(out, `${name}.png`), Buffer.from(r.data, 'base64'));
  };
  const read = async (ms: number): Promise<Read> => { const r = await page.eval<Read>(READ); say(`${String(ms).padStart(5)} ms ${JSON.stringify(r)}`); return r; };
  await read(-100);
  await shot('0000-standing');
  await page.eval(`(() => { const w = window.__game.world, s = window.__game.session, id = '${FELLED}'; s.state.nodes[id] = { ...(s.state.nodes[id] ?? {}), readyAt: s.tick + 120000 }; w.finishWork(s, { node: id, kind: 'fell', facing: 'left' }, true); return 1; })()`);
  let last = 0;
  let from = -1;
  let to = -1;
  for (let ms = STEP; ms <= 4000; ms += STEP) {
    await step();
    const r = await read(ms);
    if (r.over && from < 0) from = ms;
    if (r.over) to = ms;
    if (r.over !== last || ms === 600 || ms === 1600) await shot(`${String(ms).padStart(4, '0')}-over-${r.over}`);
    last = r.over;
  }
  say(from < 0 ? 'no blade was drawn over the next oak' : `blades over the next oak from ${from} ms to ${to} ms after the last blow`);
  say('GRASS-AFTER-FELL DONE');
} finally {
  await browser.close().catch(() => undefined);
  local.server.close();
}
