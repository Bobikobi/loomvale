// E2E_GPU=1 pnpm exec tsx .scratch/film.ts DIST OUT [query] [scene,scene] : every step a picture (60 a second), the body's place in rows.json
process.env.E2E_NO_MAIN = '1';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { PNG } from '../tools/node_modules/pngjs/lib/png.js';
import { Browser, sleep } from '../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../game/e2e/frame-probe';
import { moveExpression } from '../game/e2e/teleport';
import { DESKTOP_1080 } from '../game/e2e/viewports';
import { FROZEN_CLOCK, SEEDED_RANDOM, SEED_QUERY, TWEEN_PIN, WILD_PIN } from '../tools/src/pixel-compare';
import { stillSceneWrite } from '../tools/src/still-scene';

type Way = 'right' | 'left' | 'up' | 'down';
interface Scene { id: string; at: [number, number]; way: Way; gait?: 'walk' | 'run'; jump: number | { past: number }; again?: number; frames: number; upAt?: number; turn?: [number, Way]; only?: true }
const F = 95;
const SCENES: Scene[] = [
  { id: '01-walk', at: [1480, 1352], way: 'right', gait: 'walk', jump: 45, frames: 120, upAt: 105 },
  { id: '02-run', at: [1480, 1352], way: 'right', gait: 'run', jump: 30, frames: 95, upAt: 75 },
  { id: '03-run-two', at: [1480, 1352], way: 'right', gait: 'run', jump: 25, again: 37, frames: 110, upAt: 85 },
  { id: '04-arch-stand', at: [1310, 712], way: 'right', jump: 15, frames: 65, only: true },
  { id: '05-log-refused', at: [1120, 544], way: 'right', jump: 15, frames: 65 },
  { id: '06-edge-right', at: [1916, 1376], way: 'right', jump: 15, frames: 60 },
  { id: '07-edge-left', at: [1860, 1376], way: 'left', jump: 15, frames: 60 },
  { id: '08-edge-down', at: [1888, 1400], way: 'down', jump: 15, frames: 60 },
  { id: '09-edge-up', at: [1888, 1350], way: 'up', jump: 15, frames: 60 },
  { id: '10a-heap-down', at: [992, 800], way: 'down', jump: 15, frames: 60 },
  { id: '10b-ring-down', at: [1504, 736], way: 'down', jump: 15, frames: 60 },
  { id: '10c-wall-up', at: [1696, 608], way: 'up', jump: 15, frames: 60 },
  { id: '11-path', at: [736, 480], way: 'right', jump: 15, frames: 60 },
  { id: '12-river-run', at: [540, 720], way: 'right', gait: 'run', jump: { past: 606 }, frames: F, upAt: 55 },
  { id: '13-river-walk', at: [540, 720], way: 'right', gait: 'walk', jump: { past: 606 }, frames: 105, upAt: 90 },
  { id: '14-pond-run', at: [828, 1412], way: 'left', gait: 'run', jump: { past: 800 }, frames: 75, upAt: 38 },
  { id: '18-low-run', at: [490, 784], way: 'right', gait: 'run', jump: { past: 556 }, frames: 90, upAt: 55 },
  { id: '19-low-walk', at: [510, 784], way: 'right', gait: 'walk', jump: { past: 556 }, frames: 105, upAt: 75 },
  { id: '15-south-a', at: [740, 1484], way: 'up', jump: 15, frames: 60 },
  { id: '16-south-b', at: [716, 1500], way: 'up', jump: 15, frames: 60 },
  { id: '17-south-c', at: [756, 1524], way: 'up', jump: 15, frames: 60 },
  { id: '31-side-run', at: [1480, 1352], way: 'right', gait: 'run', jump: 20, frames: 56, only: true },
  { id: '32-side-walk', at: [1480, 1352], way: 'right', gait: 'walk', jump: 20, frames: 56, only: true },
  { id: '33-front-run', at: [1916, 1270], way: 'down', gait: 'run', jump: 14, frames: 46, upAt: 40, only: true },
  { id: '34-front-walk', at: [1916, 1290], way: 'down', gait: 'walk', jump: 20, frames: 56, only: true },
  // the run trial's own: by name only, on both runs of one build (query &run=1.5 and none)
  { id: '21-turn-stop', at: [1480, 1352], way: 'right', gait: 'run', jump: 9999, frames: 130, turn: [55, 'left'], upAt: 100, only: true },
  { id: '22-worst', at: [740, 1584], way: 'up', gait: 'run', jump: { past: 1525 }, frames: 90, upAt: 60, only: true },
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
const seen: Record<string, [number, number][]> = {};
try {
  const p = await b.newPage(DESKTOP_1080);
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: SEEDED_RANDOM });
  await wake(p, local.url, 'core/west-bank', SEED_QUERY + query);
  await p.eval((await import('../game/e2e/opening')).IN_PAGE);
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
      if (s.gait && i === 5) { if (run) await key('keydown', 'ShiftLeft', true); await key('keydown', CODE[s.way], run); }
      const now = await read();
      const due = typeof s.jump === 'number' ? i === s.jump : pressed === undefined && (s.way === 'right' ? now.x >= s.jump.past : s.way === 'left' ? now.x <= s.jump.past : s.way === 'up' ? now.y <= s.jump.past : now.y >= s.jump.past);
      if (due || (s.again !== undefined && i === s.again)) { pressed = i; await key('keydown', 'KeyC', run); await key('keyup', 'KeyC', run); }
      if (s.turn && i === s.turn[0]) { await key('keydown', CODE[s.turn[1]], run); await key('keyup', CODE[s.way], run); }
      if (i === s.upAt) { await key('keyup', CODE[s.turn ? s.turn[1] : s.way], run); if (run) await key('keyup', 'ShiftLeft', false); }
      await step();
      const after = await read();
      log.push([i, +after.x.toFixed(2), +after.y.toFixed(2), after.hop, due || i === s.again ? 'C' : '', after.said, after.view.map(Math.round)]);
      const d = Math.hypot(after.x - now.x, after.y - now.y);
      steps.push({ take: wanted.indexOf(s), ...after.draw, speed: d * 60, moving: d > 0.01, scene: s.id });
      const r = (await (p as unknown as { send(m: string, q: object): Promise<{ data: string }> }).send('Page.captureScreenshot', { format: 'png' })).data;
      writeFileSync(`${dir}/${String(i).padStart(3, '0')}.png`, Buffer.from(r, 'base64'));
      if (process.env.SEEN && i % 10 === 5) {
        // the same moment drawn again without her sprite, no update between (figure_seen of clip:gate)
        const shot = async (vis: boolean): Promise<PNG> => {
          await p.eval(`(()=>{const g=__game.world.game,q=__game.world.player;q.visible=${vis};g.renderer.preRender();g.scene.render(g.renderer);g.renderer.postRender();return 1})()`);
          return PNG.sync.read(Buffer.from((await (p as unknown as { send(m: string, q: object): Promise<{ data: string }> }).send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
        };
        const box = await p.eval<{ l: number; t: number; w: number; h: number; ink: number }>(`(()=>{const w=__game.world,c=w.cameras.main,v=c.worldView,q=w.player,z=c.zoom,f=q.frame,k=document.createElement('canvas');k.width=f.cutWidth;k.height=f.cutHeight;const x=k.getContext('2d');x.drawImage(f.source.image,f.cutX,f.cutY,f.cutWidth,f.cutHeight,0,0,f.cutWidth,f.cutHeight);const d=x.getImageData(0,0,k.width,k.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i]>40)n++;const W=q.displayWidth*z,H=q.displayHeight*z;return {l:(q.x-v.x)*z-q.originX*W,t:(q.y-v.y)*z-q.originY*H,w:W,h:H,ink:n*W*H/(k.width*k.height)}})()`);
        const [off, on] = [await shot(false), await shot(true)];
        let n = 0;
        for (let y = Math.max(0, Math.floor(box.t)); y < Math.min(on.height, box.t + box.h); y++) for (let x = Math.max(0, Math.floor(box.l)); x < Math.min(on.width, box.l + box.w); x++) { const j = (y * on.width + x) * 4; if (Math.abs(on.data[j]! - off.data[j]!) + Math.abs(on.data[j + 1]! - off.data[j + 1]!) + Math.abs(on.data[j + 2]! - off.data[j + 2]!) > 12) n++; }
        (seen[s.id] ??= []).push([i, +(n / box.ink).toFixed(3)]);
      }
    }
    // a scene that ends with its keys down lets go of them: held on, she walks through the next scene's start
    if (s.gait && s.upAt === undefined) { await key('keyup', CODE[s.turn ? s.turn[1] : s.way], run); await key('keyup', 'ShiftLeft', false); }
    rows[s.id] = { seen: seen[s.id], at: s.at, way: s.way, gait: s.gait ?? 'stand', pressed, log };
    writeFileSync(`${OUT}/rows.json`, JSON.stringify({ build, query, scenes: rows }));
    writeFileSync(`${OUT}/steps.json`, JSON.stringify({ build, rows: steps }));
    const last = log.at(-1) as unknown[];
    console.log(s.id, 'pressed', pressed, 'from', s.at.join(), 'to', last[1], last[2], 'hops', log.filter((l) => (l as unknown[])[3]).length, 'said', [...new Set(log.map((l) => (l as unknown[])[5]))].join('/'));
    execFileSync('nice', ['-n', '19', 'ffmpeg', '-v', 'error', '-y', '-threads', '2', '-framerate', '60', '-i', `${dir}/%03d.png`, '-c:v', 'libx264', '-crf', '10', '-pix_fmt', 'yuv420p', `${OUT}/${s.id}.mp4`]);
    rmSync(dir, { recursive: true });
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
