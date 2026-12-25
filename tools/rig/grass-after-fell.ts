// grass-after-fell.ts <dist> <outdir>   a rig, not for landing: an oak is felled at noon beside the oak south of it; every 0.1 s of game time it counts the grass blades drawn over that oak's crown
// (read from what the grass layers hold for the card, the crown from its own picture) and says what the grass did in that step. Three passes: the pair by the west bank's path; the same pair with the
// grass told that an oak on paving stands (the cause, tried on the running game); another pair whose lower oak stands on paving, where the build has one.
// It uses only what stood in the repo at v0.1.22 too, so one script runs on both.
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
const STEP = 100;
const rows: string[] = [];
const say = (s: string): void => {
  console.log(s);
  rows.push(s);
  writeFileSync(join(out, 'log.txt'), `${rows.join('\n')}\n`);
};

const readOf = (up: string, low: string): string => `(() => {
  const w = window.__game.world, th = window.__painted.blades && window.__painted.blades.threads;
  if (!th) return { none: true };
  const o = w.nodes.get('${low}'), u = w.nodes.get('${up}');
  const name = (c) => (c.texture ? c.texture['key'] : '');
  const known = th.statics.some((s) => Math.abs(s.depth - o.depth) < 0.01 && Math.abs(s.x + s.w / 2 - (o.x - th.x) * th.art) < 8);
  const m = th.host.mask(o.frame), sx = Math.abs(o.scaleX), sy = Math.abs(o.scaleY);
  const left = o.x - o.originX * o.frame.cutWidth * sx, top = o.y - o.originY * o.frame.cutHeight * sy;
  const on = (x, y) => {
    const i = Math.floor((th.x + (x + 0.5) / th.art - left) / sx), j = Math.floor((th.y + (y + 0.5) / th.art - top) / sy);
    return i >= 0 && j >= 0 && i < m.w && j < m.h * 0.6 && !!m.d[j * m.w + (o.flipX ? m.w - 1 - i : i)];
  };
  const ghost = w.children.list.find((c) => c !== u && c.rotation && name(c).includes('tree_oak') && Math.abs(c.x - u.x) < 40 && Math.abs(c.y - u.y) < 40);
  const by = {}, W = 42;
  let over = 0;
  const sheets = th.pieces.map((s, n) => ['front' + n, s]).concat(th.front ? [['feet', th.front]] : []);
  for (const [label, s] of sheets) {
    if (!s.layer.visible || s.layer.depth <= o.depth || !m) continue;
    const f = s.layer.submitterNode.instanceBufferLayout.buffer.viewF32;
    let n = 0;
    for (let k = 0; k < s.size; k++) {
      if (!f[k * W + 28]) continue;
      if (on(Math.floor((f[k * W] - th.x) * th.art), Math.round((f[k * W + 4] - th.y) * th.art) - 1)) n++;
    }
    if (n) by[label + '@' + s.layer.depth.toFixed(3)] = n;
    // the layer over the walker's feet shows only a box round them: it is listed, not counted
    if (label !== 'feet') over += n;
  }
  const why = {};
  for (const c of th.slots) if (c) for (const p of c.front) if (m && on(p.t.x, p.t.y)) {
    const q = 'lb ' + p.lb.toFixed(2) + ' ub ' + p.ub.toFixed(2);
    why[q] = (why[q] || 0) + 1;
  }
  let h = 0;
  for (const ch of th.staticSig) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return { over, by, why, low: [o.depth, name(o), known, !!m], ghost: ghost ? [ghost.depth, +ghost.alpha.toFixed(2), Math.round(ghost.angle)] : null, look: Math.round(th.scannedAt), sig: h, passes: th.passes, layers: th.used };
})()`;
interface Read {
  over: number;
}
interface Oak {
  id: string;
  x: number;
  y: number;
  pic: string;
}

try {
  const page = await browser.newPage(DESKTOP_1080);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEEDED_RANDOM });
  await wake(page, local.url, 'core/west-bank', '&sky=clear&cloud=0&hold=wind,water,fog,cloud,nomist');
  await page.eval(opening);
  await closeBoxes(page);
  for (let k = 0; k < 120; k++) {
    await sleep(500);
    if ((await page.eval<number>(BUSY)) === 0 && k > 6) break;
  }
  await page.eval(FROZEN_CLOCK);
  const step = async (n = 1): Promise<void> => {
    for (let k = 0; k < n; k++) {
      await page.eval(`window.__step(${STEP})`);
      await sleep(5);
    }
  };
  const oaks = (): Promise<Oak[]> =>
    page.eval<Oak[]>(`(() => { const w = window.__game.world; return [...w.nodes].filter(([id, s]) => w.b.instances[id] && s.texture).map(([id, s]) => ({ id, x: w.b.instances[id].x, y: w.b.instances[id].y, pic: s.texture['key'] })).filter((o) => o.pic.endsWith('props/tree_oak')); })()`);
  const stand = async (x: number, y: number): Promise<void> => {
    const at = `${x + 2}, ${y + 1}`;
    await page.eval(`(() => { const g = window.__game; g.session.pos = [${at}]; g.session.state.player.at = [${at}]; g.world.placePlayer(${at}); window.__painted.setMinute(720); return 1; })()`);
    await step(10);
    await page.eval(TWEEN_PIN);
    for (let k = 0; k < 60; k++) {
      await step(2);
      if ((await page.eval<number>(BUSY)) === 0 && k > 12) break;
    }
    await closeBoxes(page);
  };
  const till = (id: string, ms: number): string => `(() => { const s = window.__game.session; s.state.nodes['${id}'] = { ...(s.state.nodes['${id}'] ?? {}), readyAt: s.tick + ${ms} }; return 1; })()`;
  const pass = async (name: string, up: string, low: string): Promise<void> => {
    say(`== ${name}: ${up} is felled, ${low} is looked at`);
    const shot = async (file: string): Promise<void> => {
      const f = await page.eval<{ x: number; y: number }>(`(() => { const w = window.__game.world, s = w.nodes.get('${low}'), v = w.cameras.main.worldView, z = innerWidth / v.width; return { x: (s.x - v.x) * z, y: (s.y - v.y) * z }; })()`);
      const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
      const clip = { x: Math.max(0, Math.min(1320, Math.round(f.x - 300))), y: Math.max(0, Math.min(480, Math.round(f.y - 440))), width: 600, height: 600, scale: 1 };
      const r = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png', clip });
      writeFileSync(join(out, `${name}-${file}.png`), Buffer.from(r.data, 'base64'));
    };
    const read = async (ms: number): Promise<Read> => {
      const r = await page.eval<Read>(readOf(up, low));
      say(`${String(ms).padStart(5)} ms ${JSON.stringify(r)}`);
      return r;
    };
    let last = (await read(-100)).over;
    await shot(`0000-over-${last}`);
    await page.eval(till(up, 120_000));
    await page.eval(`(() => { const w = window.__game.world, s = window.__game.session; w.finishWork(s, { node: '${up}', kind: 'fell', facing: 'left' }, true); return 1; })()`);
    let from = -1;
    let to = -1;
    for (let ms = STEP; ms <= 2500; ms += STEP) {
      await step();
      const r = await read(ms);
      if (r.over && from < 0) from = ms;
      if (r.over) to = ms;
      if (r.over !== last || ms === 600 || ms === 1600) await shot(`${String(ms).padStart(4, '0')}-over-${r.over}`);
      last = r.over;
    }
    say(from < 0 ? `${name}: no blade was drawn over the next oak` : `${name}: blades over the next oak from ${from} ms to ${to} ms after the last blow`);
    await page.eval(till(up, -1));
    await step(15);
  };

  const A = 'core/oak-trees#0';
  const B = 'core/oak-trees#1';
  const first = (await oaks()).find((o) => o.id === A)!;
  await stand(first.x, first.y);
  const all = await oaks();
  for (const o of all) say(`oak ${o.id} at ${o.x},${o.y}: ${o.pic}`);
  await pass('pair', A, B);

  const FORGET = `(() => { const th = window.__painted.blades.threads; for (const pic of [...th.standing.keys()]) if (pic.startsWith('stone:')) th.standing.delete(pic); th.staticSig = ''; return 1; })()`;
  // every picture drawn over the grass's own layer that the grass does not count as standing
  const missed = await page.eval<string[]>(`(() => { const w = window.__game.world, th = window.__painted.blades.threads, out = {}; for (const c of w.children.list) { const pic = c.texture ? c.texture['key'] : ''; if (!pic || !c.visible || c.alpha < 0.02 || c.depth <= 3.6 || c.depth >= 8000 || (th.standing.get(pic) & 1)) continue; const k = pic.replace(/[0-9]+/g, 'N'); out[k] = (out[k] || 0) + 1; } return Object.entries(out).map(([k, n]) => k + ' x' + n); })()`);
  say(`not counted as standing: ${missed.join(' | ')}`);
  const told = await page.eval<number>(`(() => { const th = window.__painted.blades.threads; let n = 0; for (const [, s] of window.__game.world.nodes) { const pic = s.texture ? s.texture['key'] : ''; if (pic.startsWith('stone:')) { th.standing.set(pic, 3); n++; } } th.staticSig = ''; return n; })()`);
  say(`the grass is told of ${told} trees on paving`);
  await step(12);
  if (told) {
    await pass('told', A, B);
    await page.eval(FORGET);
    await step(12);
    await pass('untold', A, B);
  }

  const paved = (o: Oak): boolean => o.pic.startsWith('stone:');
  const next = all.flatMap((low) => (paved(low) && low.id !== B ? all.filter((up) => up.id !== low.id && low.y - up.y >= 1 && low.y - up.y <= 3 && Math.abs(up.x - low.x) <= 3).map((up) => [up, low] as const) : []))[0];
  if (next) {
    await stand(next[0].x, next[0].y);
    await pass('other', next[0].id, next[1].id);
  } else say('no other pair with its lower oak on paving');
  say('GRASS-AFTER-FELL DONE');
} finally {
  await browser.close().catch(() => undefined);
  local.server.close();
}
