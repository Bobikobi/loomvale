/**
 * Whole-frame stills of the painted valley from a list of scenes, many from one page.
 *
 *   pnpm stills --dist DIR [--beside DIR] --scenes FILE.json --out DIR [--size 1920x1080 | --phone]
 *
 * The list is an array of scenes (`Still`): a name, the tile she stands on and the hour, and whatever differs from a clear, still day: the sky, the clouds,
 * her light, a fire of hers, the map's fires that burn, the camp's built pieces, restored places, who she is, a trial's switches in the address, `hold=` levers, `body` for a point off the tile's middle, and `moving` to leave the wind, the water, the air and the fog running. Example: tools/stills/scenes/proof.json.
 * With --beside the same scenes are taken from a second build in the same browser, and the report says how many pixels differ: two pictures are compared only
 * when one machine drew both, because a software renderer and a GPU do not draw the same pixels.
 *
 * It works without a GPU, which is what `pnpm remote stills` uses. There the first scene of a page costs minutes and the next ones little, so scenes that need the
 * same page (the same race, switches, levers, clouds and torch) are taken from one page, whatever their order in the list. The clock of the day is held at the scene's hour.
 * A scene that did not take (the hour, the weather, a fire, her light, her in the view) is left out and the run ends with 1: no picture is kept under a name it does not show.
 *
 * DIR/<a|b>/<name>.png, or DIR/<name>.png without --beside, and DIR/stills.json: the renderer, each scene's facts and time, and the differing pixels.
 * STILLS_SETTLE_MS (900000) is how long the land may take to settle. Exit 0 all taken, 1 the run broke, 2 bad use.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Browser, sleep, type Page, type Viewport } from '../../game/e2e/cdp';
import { OWN_FIRE } from '@game/kernel';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { T } from '../../game/src/config';
import { ART_PX } from '../../game/src/walking';
import { DESKTOP_1080, PHONE } from '../../game/e2e/viewports';
import { GO, SETTLED, STOP } from './painted-gate';
import { BUSY, knownHolds, rgba, SEEDED_RANDOM, spotLine, spotsOf, VIEW_AWAY, diffPixels } from './pixel-compare';
import { byPage, minuteOf, pageQuery, readSize, readStills, type Still } from './still-list';
import { stillSceneWrite } from './still-scene';

const SETTLE_MS = Number(process.env.STILLS_SETTLE_MS) > 0 ? Number(process.env.STILLS_SETTLE_MS) : 900_000;
/** frames between two looks at the picture, and how far its mean (of 255) may lie outside what the last looks saw, twice in a row */
const CALM_FRAMES = 10;
const CALM_MEAN = 0.1;
const CALM_LOOKS = 4;

const RENDERER = `(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'no webgl'; })()`;
const FACTS = `(() => { const g = window.__game, w = g.world, p = window.__painted; return { minute: p.minuteNow(), lit: p.litMinute, night: w.night, rain: w.rainNow, light: w.lanternFor !== undefined, pools: w.pool ? (w.pool.litCount > 0 ? w.pool.lastLights.map((l) => l.kind).sort() : []) : null, camp: g.session.state.player.camp, gone: p.spriteObj.map((o, k) => (p.sprites[k].alpha === 0 ? o.i : -1)).filter((i) => i >= 0), restored: g.session.state.player.restored, race: g.session.state.player.race, facing: g.session.facing, hp: g.session.state.player.hp, chase: g.session.state.player.chase?.hazard ?? null, overcast: p.sunWeather < 1 || p.hold.has('nosun'), cloud: w.cloudDay, fires: [...w.fires].filter(([, f]) => f.spr.texture.key === f.lit).map(([id]) => id), at: g.session.pos, body: [w.body.x / ${ART_PX}, w.body.y / ${ART_PX}], zoom: w.cameras.main.zoom, corner: [w.cameras.main.worldView.x * ${ART_PX / T}, w.cameras.main.worldView.y * ${ART_PX / T}] }; })()`;
/** Puts her light out, and says whether it burned. */
const PUT_OUT = `(() => { const w = window.__game.world, burned = w.lanternFor !== undefined; w.lanternFor = undefined; return burned; })()`;

/** A reward of the story holds the camera at a stone, closer than her own view: true while it does. */
const VIEW_HELD = `window.__game.world.stoneHeld === true`;
/** The page's own zoom did not come back. */
const ZOOM_LOST = `window.__game.world.cameras.main.zoom !== window.__zoom`;

interface Facts {
  minute: number;
  lit: number;
  night: number;
  rain: number;
  light: boolean;
  /** the lights whose pools lie on the ground now, by kind; null while the page has made no pools */
  pools: string[] | null;
  /** the camp's pieces that stand */
  camp: string[];
  /** the land's painted pieces that are not drawn (alpha 0), by their place in the scene file */
  gone: number[];
  restored: string[];
  race: string;
  facing: string;
  hp: number;
  /** the beast that is after her */
  chase: string | null;
  /** the weather lies over the sun (rain, fog), and the day's weight of cloud */
  overcast: boolean;
  cloud: number;
  /** the fires that stand in their burning look, the map's and her own */
  fires: string[];
  at: [number, number];
  /** where her body stands, in tiles with a fraction */
  body: [number, number];
  zoom: number;
  /** the picture's upper left corner on the land, in art px */
  corner: [number, number];
}

/** The page works and does not show what the scene asks for: the other scenes are still taken. */
class NotTaken extends Error {}

const burns = (s: Still): boolean => s.light === 'lantern' || s.light === 'torch';

/** Why the page does not show the scene, or nothing. */
export function notTaken(s: Still, f: Facts): string | undefined {
  const off = (m: number) => Math.min(Math.abs(m - minuteOf(s.hour)), 1440 - Math.abs(m - minuteOf(s.hour)));
  if (off(f.minute) > 6 || off(f.lit) > 6) return `the hour is minute ${Math.round(f.minute)} and the light minute ${Math.round(f.lit)}, not ${s.hour}`;
  if (s.sky === 'rain' ? !(f.rain > 0.9) : f.rain > 0.01) return `the rain is at ${f.rain}`;
  if (s.sky === 'fog' && !f.overcast) return 'the sky is not overcast, as fog makes it';
  if (f.cloud !== s.cloud) return `the clouds weigh ${f.cloud}, not ${s.cloud}`;
  const dead = [...s.hearths, ...(s.fire ? [OWN_FIRE] : [])].filter((id) => !f.fires.includes(id));
  if (dead.length > 0) return `no fire burns at ${dead.join(', ')}`;
  if ([...f.camp].sort().join() !== [...s.camp].sort().join()) return `the camp holds ${f.camp.join(', ') || 'nothing'}`;
  if ([...f.restored].sort().join() !== [...s.restored].sort().join()) return `restored is ${f.restored.join(', ') || 'nothing'}`;
  if (f.race !== `core/${s.race}`) return `she is ${f.race}`;
  if (f.facing !== s.facing) return `she faces ${f.facing}`;
  if (burns(s) !== f.light) return f.light ? 'her light burns' : 'her light does not burn';
  if (f.at[0] !== s.at[0] || f.at[1] !== s.at[1]) return `she stands at ${f.at.join(',')}`;
  if (s.body && Math.hypot(f.body[0] - s.body[0], f.body[1] - s.body[1]) > 0.02) return `her body is at ${f.body.join(',')}`;
  return undefined;
}

/**
 * Waits for n frames of the game; without a GPU the first ones of a page take minutes, so the limit is the land's own.
 * `before`: how many errors the page had when the scene began. One thrown since then ends the wait.
 */
async function frames(page: Page, n: number, before: number): Promise<void> {
  const from = await page.eval<number>('window.__game.world.game.loop.frame');
  const end = Date.now() + SETTLE_MS;
  while ((await page.eval<number>('window.__game.world.game.loop.frame')) < from + n) {
    // the game's loop ends for good at the first exception inside a frame, so waiting on would only hide it
    const thrown = page.errors.slice(before).filter((e) => /\n\s+at /.test(e));
    if (thrown.length > 0) throw new Error(`the page broke: ${thrown.join(' | ').slice(0, 2000)}`);
    if (Date.now() > end) throw new Error(`${n} frames were not drawn in ${SETTLE_MS / 1000} s; the page's errors: ${page.errors.join(' | ').slice(0, 2000) || 'none'}`);
    await sleep(250);
  }
}

async function shot(page: Page): Promise<Buffer> {
  const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
  return Buffer.from((await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png' })).data, 'base64');
}

/** The mean of a picture's colours, over every 97th pixel. */
export function meanOf(data: Uint8Array): number {
  let sum = 0;
  let n = 0;
  for (let i = 0; i + 2 < data.length; i += 4 * 97) {
    sum += data[i]! + data[i + 1]! + data[i + 2]!;
    n += 3;
  }
  return sum / n;
}

/** Whether a picture's light holds: a light that eases in moves its mean on and on, a fire's flicker moves it to and fro inside what was seen before. */
export function holds(seen: readonly number[], mean: number): boolean {
  const last = seen.slice(-CALM_LOOKS);
  return last.length > 0 && mean > Math.min(...last) - CALM_MEAN && mean < Math.max(...last) + CALM_MEAN;
}

/** Waits until the land is lit, nothing is on its way and the picture's light holds. */
async function settle(page: Page, s: Still, before: number): Promise<void> {
  const what = s.name;
  const lit = burns(s);
  const end = Date.now() + SETTLE_MS;
  let calm = 0;
  let seen: number[] = [];
  while (calm < 2) {
    if (Date.now() > end) throw new Error(`${what}: the picture did not settle in ${SETTLE_MS / 1000} s; its last means: ${seen.slice(-8).map((m) => m.toFixed(2)).join(' ') || 'none, the land was still at work'}`);
    await frames(page, CALM_FRAMES, before);
    await closeBoxes(page);
    // the game lights her lantern by itself when dark finds her out of the town, some time after the scene began: a scene without her light puts it out again
    if (!lit && (await page.eval<boolean>(PUT_OUT))) {
      calm = 0;
      continue;
    }
    if ((await page.eval<boolean>(VIEW_HELD)) || !(await page.eval<boolean>(SETTLED)) || (await page.eval<number>(BUSY)) > 0) {
      calm = 0;
      seen = [];
      continue;
    }
    const mean = meanOf(rgba(await shot(page)).data);
    calm = holds(seen, mean) ? calm + 1 : 0;
    seen.push(mean);
  }
}

async function take(page: Page, s: Still): Promise<{ png: Buffer; facts: Facts }> {
  const before = page.errors.length;
  const strange = await page.eval<string | null>(`${JSON.stringify(s.camp)}.find((id) => !window.__game.bundle.camps[id]) ?? null`);
  if (strange) throw new Error(`${s.name}: the camp has no piece called ${strange}`);
  const nowhere = await page.eval<string | null>(`${JSON.stringify(s.restored)}.find((id) => !window.__game.bundle.restores[id]) ?? null`);
  if (nowhere) throw new Error(`${s.name}: no place to restore is called ${nowhere}`);
  const noItem = await page.eval<string | null>(`${JSON.stringify(s.bag)}.find((id) => !window.__game.bundle.items[id]) ?? null`);
  if (noItem) throw new Error(`${s.name}: no item is called ${noItem}`);
  const cold = await page.eval<string | null>(`${JSON.stringify(s.hearths)}.find((id) => !window.__game.world.fires.has(id)) ?? null`);
  if (cold) throw new Error(`${s.name}: the map has no fire called ${cold}`);
  // one write: dark on open ground with no fire yet would light her lantern by itself (ui.ts warnAtNight)
  await page.eval(`(() => { const g = window.__game, s = g.session, w = g.world;
    w.skyForce = ${JSON.stringify(s.sky)};
    s.pos = [${s.at[0]}, ${s.at[1]}]; s.report(s.pos, false, 'walk'); s.facing = ${JSON.stringify(s.facing)};
    s.state.player.own = null;
    s.state.player.camp = ${JSON.stringify(s.camp)};
    s.state.player.restored = ${JSON.stringify(s.restored)};
    ${stillSceneWrite({ minute: minuteOf(s.hour), ...(s.fire ? { fire: { at: s.fire, lit: true } } : {}) })};
    window.__quests ??= { ...s.state.player.quests }; window.__bag ??= { ...s.state.player.bag };
    s.state.player.quests = ${s.done} ? Object.fromEntries(Object.keys(g.bundle.quests).map((id) => [id, 'done'])) : { ...window.__quests };
    s.state.player.bag = { ...window.__bag };
    for (const id of ${JSON.stringify(s.bag)}) s.state.player.bag[id] = 1;
    window.__fires ??= { ...s.state.player.fires };
    s.state.player.fires = { ...window.__fires };
    for (const id of ${JSON.stringify(s.hearths)}) s.state.player.fires[id] = { lit: s.tick - 1000, until: s.tick + 10 * g.bundle.params.day_length_ms };
    w.refresh();
    // the game keeps her tile; only the drawn body goes off the tile's middle, as free walking leaves it
    ${s.body ? `w.body.x = ${s.body[0] * ART_PX}; w.body.y = ${s.body[1] * ART_PX}; w.drawBody(); window.__offMiddle = true;` : `if (window.__offMiddle) { w.placePlayer(${s.at[0]}, ${s.at[1]}); window.__offMiddle = false; }`}
    return 1; })()`);
  // the game lights her lantern by itself once, at dark on open ground; a scene that asks for her light does not wait for it
  await page.eval(burns(s) ? '(window.__game.world.lightLantern(), 1)' : PUT_OUT);
  if (burns(s) && !(await page.eval<boolean>('window.__game.world.lanternFor !== undefined'))) throw new NotTaken(`${s.name} did not take: no light of hers burns at ${s.at.join(',')} at ${s.hour} (never by day, in the town or in a camp's safe round)`);
  await settle(page, s, before);
  await page.eval(STOP);
  try {
    const facts = await page.eval<Facts>(FACTS);
    const why = notTaken(s, facts) ?? ((await page.eval<boolean>(ZOOM_LOST)) ? `the zoom is ${facts.zoom}` : undefined) ?? (await page.eval<string | null>(VIEW_AWAY)) ?? undefined;
    if (why) throw new NotTaken(`${s.name} did not take: ${why}`);
    return { png: await shot(page), facts };
  } finally {
    await page.eval(GO);
  }
}

export async function main(argv: readonly string[]): Promise<number> {
  const usage = 'usage: pnpm stills --dist DIR [--beside DIR] --scenes FILE.json --out DIR [--size 1920x1080 | --phone]';
  let stills: Still[];
  let v: { dist?: string; beside?: string; scenes?: string; out?: string; size?: string; phone?: boolean };
  let view: Viewport = DESKTOP_1080;
  try {
    v = parseArgs({ args: [...argv], options: { dist: { type: 'string' }, beside: { type: 'string' }, scenes: { type: 'string' }, out: { type: 'string' }, size: { type: 'string' }, phone: { type: 'boolean' } } }).values;
    if (!v.dist || !v.scenes || !v.out) throw new Error('--dist, --scenes and --out are needed');
    if (v.phone) view = PHONE;
    if (v.size) {
      const size = readSize(v.size);
      if (!size || v.phone) throw new Error('--size is WIDTHxHEIGHT, without --phone');
      view = { ...size, mobile: false };
    }
    stills = readStills(JSON.parse(readFileSync(v.scenes, 'utf8')), knownHolds());
  } catch (e) {
    console.error(`${(e as Error).message}\n${usage}`);
    return 2;
  }
  const out = v.out!;
  const builds = v.beside ? [{ id: 'a', dist: v.dist! }, { id: 'b', dist: v.beside }] : [{ id: '', dist: v.dist! }];
  const rows: { build: string; name: string; seconds: number; facts: Facts }[] = [];
  const kept = new Map<string, Buffer>();
  const missed: string[] = [];
  let renderer = '';
  const report = { size: [view.width, view.height], renderer, scenes: stills, rows, differs: [] as { name: string; pixels: number; share: number; where: string }[] };
  const save = () => writeFileSync(join(out, 'stills.json'), `${JSON.stringify({ ...report, renderer }, null, 1)}\n`);
  for (const b of builds) mkdirSync(join(out, b.id), { recursive: true });
  const browser = await Browser.launch();
  try {
    for (const build of builds) {
      const local = await serve(resolve(build.dist));
      try {
        const groups = [...byPage(stills).values()];
        for (let group = groups.shift(); group; group = groups.shift()) {
          let t0 = Date.now();
          const page = await browser.newPage(view);
          await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEEDED_RANDOM });
          const { race, wake: pocket } = group[0]!;
          await wake(page, local.url, `core/${pocket}`, pageQuery(group[0]!), race[0]!.toUpperCase() + race.slice(1));
          renderer = await page.eval<string>(RENDERER);
          if (process.env.E2E_GPU === '1' && /swiftshader|llvmpipe|no webgl/i.test(renderer)) throw new Error(`E2E_GPU=1 asked for a real GPU and the renderer is ${renderer}`);
          if (!(await page.eval<boolean>('!!(window.__painted && window.__painted.stream)'))) throw new Error('this build has no painted land: it was built with the pixel ground');
          await page.eval(`(() => { document.getElementById('ui').style.visibility = 'hidden'; return 1; })()`);
          await page.eval('(window.__zoom = window.__game.world.cameras.main.zoom, 1)');
          for (const [i, s] of group.entries()) {
            let got: Awaited<ReturnType<typeof take>>;
            try {
              got = await take(page, s);
            } catch (e) {
              const why = e instanceof Error ? e.message : String(e);
              missed.push(`${build.id ? `${build.id}/` : ''}${why.startsWith(s.name) ? why : `${s.name}: ${why}`}`);
              console.log(`MISSED ${missed.at(-1)}`);
              t0 = Date.now();
              if (e instanceof NotTaken) continue;
              // the page itself may be broken: the rest of its scenes get a new one
              if (i + 1 < group.length) groups.unshift(group.slice(i + 1));
              break;
            }
            const { png, facts } = got;
            {
              const dump = await page.eval<string>(`(() => { const P=__painted,w=__game.world,B=P.blades,T=B.threads,p=w.player; const o=P.origin,f=B.fig;
                const near=w.children.list.filter(a=>a.texture&&a.visible&&a.depth>0&&a.depth<4000&&a.getBounds).map(a=>{const b=a.getBounds();return {k:a.texture.key,f:String(a.frame&&a.frame.name),d:a.depth,a:a.alpha,b:[(b.x-o[0])*4,(b.y-o[1])*4,b.width*4,b.height*4].map(Math.round)}}).filter(q=>q.b[0]<1275&&q.b[0]+q.b[2]>1230&&q.b[1]<530&&q.b[1]+q.b[3]>500);
                const th=[]; for(const c of T.slots) if(c) c.threads.forEach((t,k)=>{ if(Math.abs(t.x-f.ax)<=24&&Math.abs(t.y-f.ay)<=16) th.push([t.x,t.y,t.h,c.gone.has(k)?1:0,(c.wins.find(q=>q[0]===k)||[]).slice(1)]); });
                return JSON.stringify({origin:o,pd:p.depth,py:p.y,vis:p.visible,alpha:p.alpha,crop:p.isCropped,tex:p.texture.key,falling:!!w.falling,fig:f,run:B.run,stable:B.stable,rule:B.rule,see:P.seeAmount,edge:B.edge&&{x0:B.edge.x0,high:B.edge.high,tips:[...B.edge.tips].map(v=>isFinite(v)?Math.round(v*10)/10:null)},mask:!!P.grassMask,filters:p.filters&&p.filters.internal&&p.filters.internal.list.length,meadow:f&&[[-f.hw/2,0],[f.hw/2,0],[0,0],[0,-3],[0,2]].map(([x,y])=>B.host.meadow(f.ax+x,f.ay+y)),threads:th,sheets:T.pieces.slice(0,T.used).map(s=>[s.layer.depth,s.layer.visible]),front:T.front&&[T.front.layer.depth,T.front.layer.visible,[...T.front.box]],near},(k,v)=>v===Infinity?'inf':v===-Infinity?'-inf':v); })()`);
              writeFileSync(join(out, build.id, s.name + '.json'), dump);
              const turn = async (n: number): Promise<void> => {
                const f0 = await page.eval<number>('window.__game.world.game.loop.frame');
                for (let q = 0; q < 600 && (await page.eval<number>('window.__game.world.game.loop.frame')) < f0 + n; q++) await new Promise((ok) => setTimeout(ok, 100));
              };
              if (s.name === 'temple-wall') {
                await page.eval("(Object.defineProperty(__painted.hidden, 'now', { configurable: true, get: () => false, set() {} }), 1)");
                await turn(40);
                writeFileSync(join(out, build.id, 'temple-wall-shut.json'), await page.eval<string>('(() => { const f = __painted.blades.fig; let gone = 0, all = 0; for (const c of __painted.blades.threads.slots) if (c) c.threads.forEach((t, k) => { if (Math.abs(t.x - f.ax) <= 60 && Math.abs(t.y - f.ay) <= 60) { all++; if (c.gone.has(k)) gone++; } }); return JSON.stringify({ see: __painted.seeAmount, all, gone }); })()'));
                writeFileSync(join(out, build.id, 'temple-wall-shut.png'), await shot(page));
                await page.eval('(delete __painted.hidden.now, 1)');
              }
              const walk = /^walk-(\d+)-(\d+)-(\d+)/.exec(s.name);
              if (walk) {
                const [x0, x1, y] = walk.slice(1).map((v) => Number(v) / 100) as [number, number, number];
                const rows: unknown[] = [];
                for (let x = x0; x <= x1; x += 0.0625) {
                  await page.eval('(() => { const w = __game.world; w.body.x = ' + x * ART_PX + '; w.body.y = ' + y * ART_PX + '; w.drawBody(); return 1; })()');
                  for (const n of [1, 3]) {
                    await turn(n);
                    rows.push(JSON.parse(await page.eval<string>("(() => { const P = __painted, B = P.blades, T = B.threads, f = B.fig, near = T.statics.filter((q) => q.x < f.ax + 30 && q.x + q.w > f.ax - 30 && q.y < f.ay + 6 && q.y + q.h > f.ay - 20); return JSON.stringify({ x: " + x + ", ax: f.ax, ay: f.ay, on: f.on, strips: near.filter((q) => q.id.includes('walls@')).length, near: near.length, before: T.slots.reduce((n, c) => n + (c ? c.before.size : 0), 0), stripThreads: T.slots.reduce((n, c) => { if (c) c.threads.forEach((t, k) => { if (c.before.has(k) && Math.abs(t.x - f.ax) <= 24 && Math.abs(t.y - f.ay) <= 3) n++; }); return n; }, 0), edge: B.edge ? [...B.edge.tips].map((v) => (isFinite(v) ? Math.round((f.ay - v) * 10) / 10 : null)) : null }); })()")));
                  }
                }
                writeFileSync(join(out, build.id, s.name + '-rows.json'), JSON.stringify(rows));
              }
            }
            writeFileSync(join(out, build.id, `${s.name}.png`), png);
            kept.set(`${build.id}/${s.name}`, png);
            const seconds = Math.round((Date.now() - t0) / 1000);
            rows.push({ build: build.id, name: s.name, seconds, facts });
            console.log(`${join(build.id, s.name)}.png  ${seconds} s`);
            save();
            t0 = Date.now();
          }
          page.close();
        }
      } finally {
        local.server.close();
      }
    }
    if (v.beside) {
      for (const s of stills.filter(({ name }) => kept.has(`a/${name}`) && kept.has(`b/${name}`))) {
        const a = rgba(kept.get(`a/${s.name}`)!);
        const b = rgba(kept.get(`b/${s.name}`)!);
        const pixels = diffPixels(a.data, b.data);
        report.differs.push({ name: s.name, pixels, share: pixels / (a.width * a.height), where: spotLine(spotsOf(a, b).slice(0, 5)) });
        console.log(`${s.name}: ${pixels} px differ (${((100 * pixels) / (a.width * a.height)).toFixed(2)}%; the grass alone moves about a tenth between two runs of one build)`);
      }
    }
    save();
    console.log(`${rows.length} stills at ${view.width}x${view.height}, ${renderer}`);
    if (missed.length > 0) console.error(`${missed.length} not taken:\n${missed.join('\n')}`);
    return missed.length > 0 ? 1 : 0;
  } finally {
    await browser.close();
  }
}

if (process.argv[1]?.endsWith('painted-stills.ts')) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e: unknown) => {
      console.error(e);
      process.exit(1);
    },
  );
}
