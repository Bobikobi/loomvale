// E2E_GPU=1 pnpm exec tsx tools/src/film-order.ts DIST OUT: every step a picture (60 a second), the body in rows.json and steps.json
process.env.E2E_NO_MAIN = '1';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { moveExpression } from '../../game/e2e/teleport';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { FROZEN_CLOCK, SEEDED_RANDOM, SEED_QUERY, TWEEN_PIN, WILD_PIN } from './pixel-compare';
import { stillSceneWrite } from './still-scene';

type Way = 'right' | 'left' | 'up' | 'down';
interface Scene { id: string; at: [number, number]; way: Way; gait?: 'walk' | 'run'; jump: number | { past: number }; again?: number; frames: number; upAt?: number; turn?: [number, Way]; only?: true; also?: Way }
const F = 95;
const SCENES: Scene[] = [
  { id: 'a2-oak', at: [1228, 1348], way: 'right', also: 'up', gait: 'run', jump: { past: 1236 }, frames: 60, upAt: 40 },
  { id: 'b2-oak', at: [1068, 1412], way: 'right', also: 'up', gait: 'walk', jump: { past: 1072 }, frames: 60, upAt: 40 },
  { id: 'c2-pine', at: [956, 1356], way: 'left', also: 'down', gait: 'run', jump: { past: 952 }, frames: 60, upAt: 40 },
  { id: 'd2-whole', at: [1100, 1364], way: 'left', also: 'down', gait: 'walk', jump: { past: 1096 }, frames: 60, upAt: 40 },
  { id: 'e2-lamp', at: [1336, 280], way: 'right', gait: 'run', jump: { past: 1344 }, frames: 60, upAt: 40 },
  { id: 'f2-house', at: [988, 300], way: 'left', also: 'up', gait: 'walk', jump: { past: 984 }, frames: 60, upAt: 40 },
];
const CODE: Record<Way, string> = { right: 'ArrowRight', left: 'ArrowLeft', up: 'ArrowUp', down: 'ArrowDown' };
const [dist, out, query = '', only = ''] = process.argv.slice(2) as [string, string, string?, string?];
const OUT = resolve(out);
const wanted = SCENES.filter((s) => only ? only.split(',').some((o) => s.id.startsWith(o)) : !s.only);
const local = await serve(resolve(dist));
const b = await Browser.launch();
console.log('PID', (b as unknown as { proc: { pid: number } }).proc.pid);
const rows: Record<string, unknown> = {};
const steps: unknown[] = [];
const build = createHash('sha256').update(readFileSync(join(resolve(dist), 'index.html'))).digest('hex');
let bad = 0;
try {
  const p = await b.newPage(DESKTOP_1080);
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: SEEDED_RANDOM });
  await wake(p, local.url, 'core/west-bank', SEED_QUERY + query);
  await p.eval((await import('../../game/e2e/opening')).IN_PAGE);
  await closeBoxes(p);
  const gl = await p.eval<string>(`(()=>{const g=document.createElement('canvas').getContext('webgl');const e=g&&g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'none'})()`);
  console.log(gl);
  if (/swiftshader|llvmpipe|none/i.test(gl)) throw new Error(`software renderer: ${gl}`);
  await p.eval(stillSceneWrite({ minute: 780 }));
  await p.waitFor(`Math.abs(__painted.litMinute-780)<=6`, 'noon', 60_000);
  await closeBoxes(p);
  await sleep(5000);
  await p.eval(FROZEN_CLOCK);
  const step = async (n = 1): Promise<void> => { for (let i = 0; i < n; i++) await p.eval(`__step(1000/60)`); };
  await step(60);
  await p.eval(WILD_PIN);
  await p.eval(TWEEN_PIN);
  const key = (type: 'keydown' | 'keyup', code: string, shift: boolean): Promise<unknown> => p.eval(`(window.dispatchEvent(new KeyboardEvent('${type}',{code:'${code}',key:'${code}',shiftKey:${shift},bubbles:true})),1)`);
  const read = (): Promise<{ x: number; y: number; hop: boolean; pos: [number, number]; said: string; view: number[]; draw: Record<string, unknown> }> => p.eval(`(()=>{const w=__game.world,c=w.cameras.main,v=c.worldView,q=w.player;return {x:w.body.x,y:w.body.y,hop:!!w.hop,pos:[...__game.session.pos],said:[...document.querySelectorAll('.toast')].map(e=>e.textContent).join('|'),view:[(q.x-v.x)*c.zoom,(q.y-v.y)*c.zoom],draw:{tex:q.texture.key,frame:String(q.frame.name),flip:q.flipX,x:q.x,dw:q.displayWidth,ox:q.originX,bpx:w.body.x,bpy:w.body.y}}})()`);
  for (const s of wanted) {
    const dir = `${OUT}/${s.id}`;
    mkdirSync(dir, { recursive: true });
    await closeBoxes(p);
    await p.eval(moveExpression(Math.floor(s.at[0] / 64), Math.floor(s.at[1] / 64), s.way));
    await step(5);
    await p.eval(`(()=>{const w=__game.world;w.body.x=${s.at[0]};w.body.y=${s.at[1]};__game.session.facing='${s.way}';return 1})()`);
    // the camera comes, the ground's textures load in real time
    for (let k = 0; k < 4; k++) { await step(60); await sleep(1200); }
    const from = await read();
    if (Math.hypot(from.x - s.at[0], from.y - s.at[1]) > 2) { console.log(s.id, 'STANDS ELSEWHERE', JSON.stringify(from)); bad = 1; }
    const run = s.gait === 'run';
    let pressed: number | undefined;
    const log: unknown[] = [];
    for (let i = 0; i < s.frames; i++) {
      if (s.gait && i === 5) { if (run) await key('keydown', 'ShiftLeft', true); await key('keydown', CODE[s.way], run); if (s.also) await key('keydown', CODE[s.also], run); }
      const now = await read();
      const due = typeof s.jump === 'number' ? i === s.jump : pressed === undefined && (s.way === 'right' ? now.x >= s.jump.past : s.way === 'left' ? now.x <= s.jump.past : s.way === 'up' ? now.y <= s.jump.past : now.y >= s.jump.past);
      if (due || (s.again !== undefined && i === s.again)) { pressed = i; await key('keydown', 'KeyC', run); await key('keyup', 'KeyC', run); }
      if (s.turn && i === s.turn[0]) { await key('keydown', CODE[s.turn[1]], run); await key('keyup', CODE[s.way], run); }
      if (i === s.upAt) { if (s.also) await key('keyup', CODE[s.also], run); await key('keyup', CODE[s.turn ? s.turn[1] : s.way], run); if (run) await key('keyup', 'ShiftLeft', false); }
      await step();
      const after = await read();
      log.push([i, +after.x.toFixed(2), +after.y.toFixed(2), after.hop, due || i === s.again ? 'C' : '', after.said, after.view.map(Math.round)]);
      const d = Math.hypot(after.x - now.x, after.y - now.y);
      steps.push({ take: wanted.indexOf(s), ...after.draw, speed: d * 60, moving: d > 0.01, scene: s.id });
      const r = (await (p as unknown as { send(m: string, q: object): Promise<{ data: string }> }).send('Page.captureScreenshot', { format: 'png' })).data;
      writeFileSync(`${dir}/${String(i).padStart(3, '0')}.png`, Buffer.from(r, 'base64'));
    }
    rows[s.id] = { at: s.at, way: s.way, gait: s.gait ?? 'stand', pressed, log };
    writeFileSync(`${OUT}/rows.json`, JSON.stringify({ build, query, scenes: rows }));
    writeFileSync(`${OUT}/steps.json`, JSON.stringify({ build, rows: steps }));
    const last = log.at(-1) as unknown[];
    console.log(s.id, 'pressed', pressed, 'from', s.at.join(), 'to', last[1], last[2], 'hops', log.filter((l) => (l as unknown[])[3]).length, 'said', [...new Set(log.map((l) => (l as unknown[])[5]))].join('/'));
    await step(30);
  }
  p.close();
} catch (e) {
  bad = 1;
  console.log('FAILED', String(e).slice(0, 800));
} finally {
  await b.close();
  local.server.close();
}
process.exit(bad);
