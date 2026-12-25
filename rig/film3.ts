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
interface Scene { id: string; label: string; src: string; way: Way; gait: 'walk' | 'run'; stand?: true }
const AFTER = 40;
const SCENES: Scene[] = [];
for (const [what, label, src] of [['chop', 'chop|cut|fell|log|tree|wood', 'core/fallen-logs|core/oak-trees'], ['gather', 'pick|gather|berr|herb', 'core/berry-bushes|core/wild-herbs'], ['lift', 'Lift the large stone', 'stone'], ['pickup', 'Lift the stone|Take a stone', 'small']] as const)
  for (const way of ['right', 'left', 'down', 'up'] as const) SCENES.push({ id: `${what}-${way}`, label, src, way, gait: 'run' });
const CODE: Record<Way, string> = { right: 'ArrowRight', left: 'ArrowLeft', up: 'ArrowUp', down: 'ArrowDown' };
const [dist, out, query = '', only = ''] = process.argv.slice(2) as [string, string, string?, string?];
const OUT = resolve(out);
const wanted = SCENES.filter((s) => only ? only.split(',').some((o) => s.id.startsWith(o)) : true);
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
  await p.eval(`(()=>{const q=__game.session.state.player;q.attrs.might=5;for(const [id,i] of Object.entries(__game.bundle.items))if(i.tool)q.bag[id]=1;return 1})()`);
  const used: string[] = [];
  for (const s of wanted) {
    const dir = `${OUT}/${s.id}`;
    mkdirSync(dir, { recursive: true });
    await closeBoxes(p);
    // a thing of this kind with three free tiles before it on her side
    const spot = await p.eval<{ x: number; y: number; id: string } | null>(`(()=>{const w=__game.world,q=__game.session,b=__game.bundle,d={right:[1,0],left:[-1,0],down:[0,1],up:[0,-1]}['${s.way}'];
      const list='${s.src}'==='stone'||'${s.src}'==='small'?b.map.stones.spots.filter(p=>p.kind===('${s.src}'==='stone'?'core/large-stone':'core/stone')).map(p=>[p.kind,p.x,p.y]):Object.entries(b.instances).filter(([k,i])=>'${s.src}'.split('|').includes(i.source)).map(([k,i])=>[k,i.x,i.y]);
      for(const [id,x,y] of list){let ok=!${JSON.stringify(used)}.includes(x+','+y);for(let n=1;n<=4;n++)if(!w.canWalk(q,x-d[0]*n,y-d[1]*n))ok=false;if(ok)return {id,x,y};}return null})()`);
    if (!spot) { console.log(s.id, 'NO SPOT'); rmSync(dir, { recursive: true }); continue; }
    if (s.src !== 'stone') used.push(`${spot.x},${spot.y}`);
    const d = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] }[s.way] as [number, number];
    const at: [number, number] = [spot.x - d[0] * 4, spot.y - d[1] * 4];
    await p.eval(`(()=>{const q=__game.session.state.player;if(q.stones)q.stones.carry=undefined;return 1})()`);
    await p.eval(moveExpression(at[0], at[1], s.way));
    for (let k = 0; k < 4; k++) { await step(60); await sleep(1200); }
    const run = s.gait === 'run';
    const log: unknown[] = [];
    let pressed: number | undefined;
    let left = 90;
    for (let i = 0; i < left; i++) {
      if (i === 2) { if (run) await key('keydown', 'ShiftLeft', true); await key('keydown', CODE[s.way], run); }
      const now = await read();
      const t = pressed === undefined ? await p.eval<{ label: string; moving: boolean }>(`(()=>{const w=__game.world,q=__game.session;return {label:w.target(q)?.label??'',moving:w.body.moving}})()`) : undefined;
      // small stones and large ones are underfoot: press well inside the tile
      if (t && i > 4 && t.moving && new RegExp(s.label, 'i').test(t.label)) { pressed = i; left = i + AFTER; await key('keydown', 'KeyE', run); await key('keyup', 'KeyE', run); await key('keyup', CODE[s.way], run); if (run) await key('keyup', 'ShiftLeft', false); }
      await step();
      const after = await read();
      const v = Math.hypot(after.x - now.x, after.y - now.y);
      log.push([i, +after.x.toFixed(2), +after.y.toFixed(2), pressed === i ? 'E' : '', after.draw.tex, after.draw.frame, after.draw.flip, after.said, after.view.map(Math.round)]);
      steps.push({ take: wanted.indexOf(s), ...after.draw, speed: v * 60, moving: v > 0.01, scene: s.id });
      const r = (await (p as unknown as { send(m: string, q: object): Promise<{ data: string }> }).send('Page.captureScreenshot', { format: 'png' })).data;
      writeFileSync(`${dir}/${String(i).padStart(3, '0')}.png`, Buffer.from(r, 'base64'));
    }
    if (pressed === undefined) { await key('keyup', CODE[s.way], run); await key('keyup', 'ShiftLeft', false); }
    rows[s.id] = { spot, at, way: s.way, pressed, log };
    writeFileSync(`${OUT}/rows.json`, JSON.stringify({ build, query, scenes: rows }));
    writeFileSync(`${OUT}/steps.json`, JSON.stringify({ build, rows: steps }));
    console.log(s.id, spot.id, 'pressed', pressed, (log.slice(pressed ?? 0, (pressed ?? 0) + 3) as unknown[][]).map((l) => l[4]).join(' '), 'said', [...new Set((log as unknown[][]).map((l) => l[7]))].join('/'));
    // the clip is out; a large stone is set down again, and a step the other way ends the work
    await step(120);
    if (s.src === 'stone' && pressed !== undefined) { await key('keydown', 'KeyE', false); await key('keyup', 'KeyE', false); await step(120); }
    const back = { right: 'left', left: 'right', up: 'down', down: 'up' }[s.way] as Way;
    await key('keydown', CODE[back], false); await step(10); await key('keyup', CODE[back], false);
    await step(300);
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
