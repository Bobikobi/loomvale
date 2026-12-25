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
 * The fades that run as a scene begins are waited for and endless beats are shown at their first value, so a pair differs by its builds and not by the moment.
 * A scene that did not take (the hour, the weather, a fire, her light, her in the view) is left out and the run ends with 1: no picture is kept under a name it does not show.
 *
 * Known fault of the software renderer (24.12): by day, most of all toward evening, the soft oval of shade under the kit's trees (painted:crown-shade) can be cut along straight
 * level or upright lines. The same scenes on a real card are clean (26,17 at 18:24 and 28,7 at 17:30). Ruled out as the cause: the blur of the cast shadow, its height bands, the
 * clouds' share, the camera's place, shade filled in turns. Judge such an edge on a real card before following it.
 *
 * DIR/<a|b>/<name>.png, or DIR/<name>.png without --beside, and DIR/stills.json: the renderer, each scene's facts and time, and the differing pixels.
 * STILLS_SETTLE_MS (900000) is how long the land may take to settle. Exit 0 all taken, 1 the run broke, 2 bad use.
 */
import { BODY_BOX, FOOT_RADIUS } from '../../game/src/walking';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Browser, sleep, type Page, type Viewport } from '../../game/e2e/cdp';
import { OWN_FIRE } from '@game/kernel';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { T } from '../../game/src/config';
import { ARMS_STONE_KIND } from '../../game/src/stone-art';
import { ART_PX } from '../../game/src/walking';
import { DESKTOP_1080, PHONE } from '../../game/e2e/viewports';
import { GO, SETTLED, STOP } from './painted-gate';
import { BUSY, knownHolds, rgba, SEEDED_RANDOM, spotLine, spotsOf, VIEW_AWAY, diffPixels } from './pixel-compare';
import { byPage, dayFor, minuteOf, pageQuery, readSize, readStills, type Still } from './still-list';
import { stillSceneWrite } from './still-scene';

const SETTLE_MS = Number(process.env.STILLS_SETTLE_MS) > 0 ? Number(process.env.STILLS_SETTLE_MS) : 900_000;
/** frames between two looks at the picture, and how far its mean (of 255) may lie outside what the last looks saw, twice in a row */
const CALM_FRAMES = 10;
const CALM_MEAN = 0.1;
const CALM_LOOKS = 4;

const RENDERER = `(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'no webgl'; })()`;
const FACTS = `(() => { const g = window.__game, w = g.world, p = window.__painted; return { minute: p.minuteNow(), lit: p.litMinute, night: w.night, rain: w.rainNow, light: w.lanternFor !== undefined, pools: w.pool ? (w.pool.litCount > 0 ? w.pool.lastLights.map((l) => l.kind).sort() : []) : null, camp: g.session.state.player.camp, gone: p.spriteObj.map((o, k) => (p.sprites[k].alpha === 0 ? o.i : -1)).filter((i) => i >= 0), restored: g.session.state.player.restored, race: g.session.state.player.race, facing: g.session.facing, sheet: w.player.texture.key, hp: g.session.state.player.hp, chase: g.session.state.player.chase?.hazard ?? null, overcast: p.sunWeather < 1 || p.hold.has('nosun'), cloud: w.cloudDay, day: w.eveningDay, evening: ['calm', 'cold', 'rain', 'haze'].find((e) => w.gradeRows === w.evenings?.[e]) ?? 'none', fires: [...w.fires].filter(([, f]) => f.spr.texture.key === f.lit).map(([id]) => id), at: g.session.pos, body: [w.body.x / ${ART_PX}, w.body.y / ${ART_PX}], zoom: w.cameras.main.zoom, corner: [w.cameras.main.worldView.x * ${ART_PX / T}, w.cameras.main.worldView.y * ${ART_PX / T}] }; })()`;
/** Puts her light out, and says whether it burned. */
const PUT_OUT = `(() => { const w = window.__game.world, burned = w.lanternFor !== undefined; w.lanternFor = undefined; return burned; })()`;

/** A reward of the story holds the camera at a stone, closer than her own view: true while it does. */
const VIEW_HELD = `window.__game.world.stoneHeld === true`;
/**
 * The one-time fades (a tween of `alpha`) that run as a scene begins, kept once a scene: only these are waited for. A bird that crosses or an eye that opens later is the
 * land's own life, never at an end, and waiting for it could last for ever. A beat without an end (`repeat: -1`) never rests either: BEATS_AT_START holds it.
 */
export const NOTE_FADES = `(window.__fades = window.__game.world.tweens.getTweens().filter((t) => !t.isInfinite && t.data.some((d) => d.key === 'alpha')), 1)`;
/** How many of them still run. */
export const FADES_LEFT = `window.__fades.filter((t) => t.isPlaying()).length`;
/**
 * Every endless beat of the world shown at its first value (an empty camp slot's marker goes from 0.3 to 0.6 and back for ever, the mist of a slot breathes), so two stills never
 * catch it at two moments. Only the drawn value is written, from what the beat itself began at: the beat goes on from where it was. One that has not begun yet is still at that value.
 */
export const BEATS_AT_START = `(() => { for (const t of window.__game.world.tweens.getTweens()) if (t.isInfinite && t.isPlaying()) for (const d of t.data) if (!d.isPendingRender() && !d.isDelayed() && t.targets[d.targetIndex]) t.targets[d.targetIndex][d.key] = d.start; return 1; })()`;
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
  /** the sheet she shows */
  sheet: string;
  hp: number;
  /** the beast that is after her */
  chase: string | null;
  /** the weather lies over the sun (rain, fog), and the day's weight of cloud */
  overcast: boolean;
  cloud: number;
  /** the game's day, and the evening it has (evening.ts) */
  day: number;
  evening: string;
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

/** In the page: whether a solid thing of the map (a tree, a rock) stands on this tile. */
export const solidOn = (at: readonly [number, number]): string => `window.__game.bundle.map.props.some((p) => p.solid && ${at[0]} >= p.x && ${at[0]} < p.x + (p.w ?? 1) && ${at[1]} >= p.y && ${at[1]} < p.y + (p.h ?? 1))`;

/** Why the page does not show the scene, or nothing. */
export function notTaken(s: Still, f: Facts): string | undefined {
  const off = (m: number) => Math.min(Math.abs(m - minuteOf(s.hour)), 1440 - Math.abs(m - minuteOf(s.hour)));
  if (off(f.minute) > 6 || off(f.lit) > 6) return `the hour is minute ${Math.round(f.minute)} and the light minute ${Math.round(f.lit)}, not ${s.hour}`;
  if (s.sky === 'rain' ? !(f.rain > 0.6) : f.rain > 0.01) return `the rain is at ${f.rain}`;
  if (s.sky === 'fog' && !f.overcast) return 'the sky is not overcast, as fog makes it';
  if (f.cloud !== s.cloud) return `the clouds weigh ${f.cloud}, not ${s.cloud}`;
  if (s.day !== undefined && f.day !== s.day) return `the day is ${f.day}, not ${s.day}`;
  const dead = [...s.hearths, ...(s.fire ? [OWN_FIRE] : [])].filter((id) => !f.fires.includes(id));
  if (dead.length > 0) return `no fire burns at ${dead.join(', ')}`;
  if ([...f.camp].sort().join() !== [...s.camp].sort().join()) return `the camp holds ${f.camp.join(', ') || 'nothing'}`;
  if ([...f.restored].sort().join() !== [...s.restored].sort().join()) return `restored is ${f.restored.join(', ') || 'nothing'}`;
  if (f.race !== `core/${s.race}`) return `she is ${f.race}`;
  if (f.facing !== s.facing) return `she faces ${f.facing}`;
  if (s.carry !== /_carry_[a-z]+$/.test(f.sheet)) return `she shows ${f.sheet}`;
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

/**
 * In the page: how far the night's light on the painted pieces has come: the pieces read so far (painted.ts pieceMaps, two a frame) and the turns waited for so far
 * (painted-pool.ts STEADY_FILLS, two a frame). While either still moves, a piece in view stands without its own light: a lamp's glass is pale. A game that counts them apart (`steadyDark`)
 * leaves out the turns waited for under a cover that moved: the player breathes, and the pieces behind her are lit again for ever. '' by day, with no pool made.
 */
export const LIT_SO_FAR = `(() => { const c = window.__game.world.pool?.counters, m = window.__painted.pieceMapsOf; return c ? m.size + ' ' + (c.steadyDark ?? c.steadyWait) : ''; })()`;

/**
 * In the page: which pieces were lit again since the last call and what of their key moved (painted-pool.ts steadyWas), with the pool's own tally of why. Read twice, some frames
 * apart, when the wait does not end: it names what keeps the pieces busy.
 */
export const LIT_AGAIN = `(() => { const P = window.__game.world.pool; if (!P) return ''; const c = P.counters, was = window.__litWas ?? new Map(), now = new Map([...P.steadyWas].map(([k, v]) => [k, { ...v }])); window.__litWas = now;
  const cut = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; const at = Math.max(0, i - 24); return a.slice(at, i + 60) + ' > ' + b.slice(at, i + 60); };
  const out = []; for (const [k, v] of now) { const w = was.get(k); if (!w) continue; for (const f of ['place', 'light', 'shade']) if (w[f] !== v[f]) out.push(v.place.split(',')[0] + ' ' + f + ': ' + cut(w[f], v[f])); }
  return 'fills ' + c.steadyFill + ', waits ' + c.steadyWait + ', why new ' + c.whyNew + ' place ' + c.whyPlace + ' light ' + c.whyLight + ' shade ' + c.whyShade + ' other ' + c.whyOther + '; covers ' + JSON.stringify(P.coverWho) + '; pieces known ' + now.size + ' | ' + out.slice(0, 10).join(' | '); })()`;

/** Waits until the land is lit, every piece in view has its light, nothing is on its way, no fade runs and the picture's light holds. */
async function settle(page: Page, s: Still, before: number): Promise<number> {
  const what = s.name;
  const lit = burns(s);
  const end = Date.now() + SETTLE_MS;
  let calm = 0;
  let seen: number[] = [];
  let fades = 0;
  let litSoFar = '';
  // looks in a row that found pieces still waiting for their light
  let litLeft = 0;
  await frames(page, CALM_FRAMES, before);
  await page.eval(NOTE_FADES);
  while (calm < 2) {
    if (Date.now() > end && litLeft > 0) {
      await page.eval(LIT_AGAIN);
      await frames(page, CALM_FRAMES, before);
      console.log(`${what}: lit again in ${CALM_FRAMES} frames: ${await page.eval<string>(LIT_AGAIN)}`);
      throw new Error(`${what}: after ${SETTLE_MS / 1000} s painted pieces still wait for their night light (${litLeft} looks in a row found the count moving; pieces read and turns waited: ${litSoFar})`);
    }
    if (Date.now() > end) throw new Error(`${what}: the picture did not settle in ${SETTLE_MS / 1000} s; its last means: ${seen.slice(-8).map((m) => m.toFixed(2)).join(' ') || (fades > 0 ? `none, ${fades} fades still ran` : 'none, the land was still at work')}`);
    await frames(page, CALM_FRAMES, before);
    await closeBoxes(page);
    // the game lights her lantern by itself when dark finds her out of the town, some time after the scene began: a scene without her light puts it out again
    if (!lit && (await page.eval<boolean>(PUT_OUT))) {
      calm = 0;
      litLeft = 0;
      continue;
    }
    if ((await page.eval<boolean>(VIEW_HELD)) || !(await page.eval<boolean>(SETTLED)) || (await page.eval<number>(BUSY)) > 0 || (fades = await page.eval<number>(FADES_LEFT)) > 0) {
      calm = 0;
      seen = [];
      litLeft = 0;
      continue;
    }
    // the pieces take the night's light two a frame, too few to move the picture's mean past CALM_MEAN: asked by name, or a still shows lamps that do not burn
    const now = await page.eval<string>(LIT_SO_FAR);
    if (now !== litSoFar) {
      litSoFar = now;
      litLeft++;
      calm = 0;
      seen = [];
      continue;
    }
    litLeft = 0;
    const mean = meanOf(rgba(await shot(page)).data);
    calm = holds(seen, mean) ? calm + 1 : 0;
    seen.push(mean);
  }
  return Number(litSoFar.split(' ')[0] || 0);
}

/** RIG: every jump round a scene's body, flown by the running game's own planner and sorter; which drawn thing changes sides with her, when, and how much of her lies under it. */
const RIG_GAIT = { walk: 364, run: 182 };
const RIG_JUMP = `window.__jump = (X0, Y0, RX, RY, gait, from, to, only) => {
  const w = window.__game.world, m = window.__painted, s = window.__game.session, p = w.player, A = 4, T = 16;
  if (!window.__things) {
    const seen = new Set(), add = (q, id) => { if (q && !seen.has(q) && q.frame && q.texture) { seen.add(q); q.__id = id; } };
    m.sprites.forEach((q, i) => add(q, 'piece ' + m.spriteObj[i].i + ' ' + m.spriteObj[i].kind));
    for (const n of m.stand ? m.stand.shown() : []) n.imgs.forEach((q) => add(q, 'rows of ' + n.o.i));
    for (const q of w.children.list) if (q !== p && q.texture && /^core\\//.test(q.texture.key) && /props|sign|lantern|tree|arch|stone|statue|stag/.test(q.texture.key) && !/chars|creature|fx/.test(q.texture.key)) add(q, q.texture.key + ' ' + Math.round(q.x / T) + ',' + Math.round(q.y / T));
    window.__things = [...seen];
    window.__px = new Map();
  }
  const pixels = (f) => { let a = window.__px.get(f); if (!a) { const c = document.createElement('canvas'); c.width = f.cutWidth; c.height = f.cutHeight; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight); a = { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data }; window.__px.set(f, a); } return a; };
  const on = (q, a, x, y) => { let u = Math.floor(((x - q.x) / q.displayWidth + q.originX) * a.w); const v = Math.floor(((y - q.y) / q.displayHeight + q.originY) * a.h); if (q.flipX) u = a.w - 1 - u; return u >= 0 && v >= 0 && u < a.w && v < a.h && a.d[(v * a.w + u) * 4 + 3] > 127; };
  const share = (q) => { let n = 0, all = 0; const fa = pixels(p.frame), L = p.x - p.displayWidth * p.originX, U = p.y - p.displayHeight * p.originY; let qa; try { qa = pixels(q.frame); } catch { return -1; }
    for (let y = U + 0.125; y < U + p.displayHeight; y += 0.5) for (let x = L + 0.125; x < L + p.displayWidth; x += 0.5) if (on(p, fa, x, y)) { all++; if (on(q, qa, x, y)) n++; } return all ? n / all : 0; };
  const near = window.__things.filter((q) => q.visible && q.alpha > 0 && Math.abs((q.x - q.displayWidth * (q.originX - 0.5)) * A - X0) < RX + 90 + q.displayWidth * 2 && Math.abs((q.y - q.displayHeight * (q.originY - 0.5)) * A - Y0) < RY + 110 + q.displayHeight * 2 && q.displayHeight * A >= 26);
  const discs = w.landingGround(s).discs, starts = [];
  const free = (x, y) => { for (const d of discs) if (Math.hypot(x - d.x, y - d.y) < d.r + FOOTR) return false; for (const dx of [-HX, HX]) for (const dy of [-HY, HY]) { const t = [Math.floor((x + dx) / 64), Math.floor((y + dy) / 64)]; if (!w.canWalk(s, t[0], t[1], t)) return false; } return true; };
  const WAYS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  if (only) starts.push(only); else for (let y = Y0 - RY; y <= Y0 + RY; y += 8) for (let x = X0 - RX; x <= X0 + RX; x += 8) for (let q = 0; q < 8; q++) starts.push([x, y, q]);
  const pos = [...s.pos], was = [w.body.x, w.body.y], facing = s.facing, out = { starts: starts.length, near: near.length, flights: 0, same: 0, twice: 0, once: 0, rows: [] };
  const lows = () => { m.stepLow(); m.standStep(); };
  for (const [x, y, q] of starts.slice(from, to)) {
    if (!free(x, y)) continue;
    s.pos = [Math.floor(x / 64), Math.floor(y / 64)];
    const n = Math.hypot(...WAYS[q]), way = [WAYS[q][0] / n, WAYS[q][1] / n];
    s.facing = way[0] > 0.1 ? 'right' : way[0] < -0.1 ? 'left' : way[1] > 0 ? 'down' : 'up';
    w.hop = null; w.lift = 0; w.body.x = x; w.body.y = y;
    const v = 64 / GAIT[gait]; w.paceX = way[0] * v; w.paceY = way[1] * v;
    const f = w.flight(s);
    if (!f) continue;
    out.flights++;
    w.drawBody(); lows();
    const side = near.map((q) => q.depth > p.depth), first = [...side], ch = near.map(() => []);
    w.hop = { from: f.from, to: f.to, tile: [f.tile[0], f.tile[1]], gone: 0, ms: f.ms, peak: 18, harm: 0, runs: true };
    const N = Math.ceil(f.ms / (1000 / 60));
    const place = (i) => { const k = Math.min(1, (i * 1000 / 60) / f.ms); w.body.x = f.from[0] + (f.to[0] - f.from[0]) * k; w.body.y = f.from[1] + (f.to[1] - f.from[1]) * k; w.lift = 18 * 4 * k * (1 - k); };
    for (let i = 1; i <= N; i++) {
      place(i);
      if (i === N) { w.hop = null; w.lift = 0; }
      w.drawBody(); lows();
      near.forEach((q, j) => { const b = q.depth > p.depth; if (b !== side[j]) { side[j] = b; ch[j].push([i, b ? 'behind' : 'front', +share(q).toFixed(2)]); } });
    }
    near.forEach((q, j) => {
      const c = ch[j];
      if (!c.some((e) => e[2] > 0.02)) return;
      const same = first[j] === side[j];
      if (c.length === 1) out.once++; else if (same) out.same++; else out.twice++;
      const top = Math.max(...c.map((e) => e[2]));
      if (c.length === 1 && top <= 0.2 && !only) return;
      // the least of her under it at any frame of the flight
      let least = 1, at = 0; w.hop = { from: f.from, to: f.to, tile: f.tile, gone: 0, ms: f.ms, peak: 18, harm: 0, runs: true };
      if (c.length === 1) for (let i = 1; i < N; i++) { place(i); w.drawBody(); const e = share(q); if (e < least) { least = e; at = i; } }
      out.rows.push([q.__id, gait, x, y, WAYS[starts_way(x, y, way)].join(), N, c, c.length === 1 ? [at, +least.toFixed(2)] : 0]);
    });
    w.hop = null; w.lift = 0;
  }
  function starts_way(_x, _y, way) { return WAYS.findIndex((e) => Math.sign(e[0]) === Math.sign(Math.round(way[0] * 10)) && Math.sign(e[1]) === Math.sign(Math.round(way[1] * 10))); }
  s.pos = pos; s.facing = facing; w.paceX = w.paceY = 0; w.hop = null; w.lift = 0; w.body.x = was[0]; w.body.y = was[1]; w.drawBody(); lows();
  return JSON.stringify(out);
}, 1`;
async function rigJumps(page: Page, s: Still): Promise<void> {
  await page.eval(RIG_JUMP.replace('FOOTR', String(FOOT_RADIUS)).replaceAll('HX', String(BODY_BOX.w / 2)).replaceAll('HY', String(BODY_BOX.h / 2)).replace('GAIT', JSON.stringify(RIG_GAIT)));
  await page.eval('(window.__things = undefined, 1)');
  const X = Math.round(s.body![0] * 8) * 8, Y = Math.round(s.body![1] * 8) * 8;
  for (const gait of ['walk', 'run']) {
    const sum = { flights: 0, same: 0, twice: 0, once: 0, near: 0 };
    const rows: unknown[] = [];
    for (let at = 0, total = 1; at < total; at += 400) {
      const got = JSON.parse(await page.eval<string>(`window.__jump(${X}, ${Y}, 120, 120, '${gait}', ${at}, ${at + 400})`)) as { starts: number; near: number; flights: number; same: number; twice: number; once: number; rows: unknown[] };
      total = got.starts; sum.near = got.near;
      for (const k of ['flights', 'same', 'twice', 'once'] as const) sum[k] += got[k];
      rows.push(...got.rows);
    }
    console.log(`JUMP ${s.name} ${gait} ${JSON.stringify(sum)}`);
    for (const row of rows) console.log(`JROW ${s.name} ${JSON.stringify(row)}`);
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
    ${stillSceneWrite({ minute: minuteOf(s.hour), ...(dayFor(s) === undefined ? {} : { day: dayFor(s)! }), ...(s.fire ? { fire: { at: s.fire, lit: true } } : {}) })};
    window.__quests ??= { ...s.state.player.quests }; window.__bag ??= { ...s.state.player.bag };
    s.state.player.quests = ${s.done} ? Object.fromEntries(Object.keys(g.bundle.quests).map((id) => [id, 'done'])) : { ...window.__quests };
    s.state.player.bag = { ...window.__bag };
    for (const id of ${JSON.stringify(s.bag)}) s.state.player.bag[id] = 1;
    if (window.__stones === undefined) window.__stones = s.state.player.stones ? { ...s.state.player.stones } : null;
    s.state.player.stones = ${s.carry} ? { taken: {}, placed: {}, returns: [], ...window.__stones, carry: ${JSON.stringify(ARMS_STONE_KIND)} } : (window.__stones ?? undefined);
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
  const pieces = await settle(page, s, before);
  if (pieces > 0) console.log(`${s.name}: the night light is in; painted pieces read on this page so far: ${pieces}`);
  // in one go: a frame between the two would move the beats on
  await page.eval(`(${BEATS_AT_START}, ${STOP})`);
  try {
    const facts = await page.eval<Facts>(FACTS);
    const why = notTaken(s, facts) ?? ((await page.eval<boolean>(ZOOM_LOST)) ? `the zoom is ${facts.zoom}` : undefined) ?? (await page.eval<string | null>(VIEW_AWAY)) ?? undefined;
    if (why) {
      // a scene on a solid thing's tile may be taken while the page is held and refused with `moving`: the way out is the scene's
      const stuck = why.startsWith('she stands at') && (await page.eval<boolean>(solidOn(s.at)));
      throw new NotTaken(`${s.name} did not take: ${why}${stuck ? `, a prop stands on ${s.at.join(',')}: stand one tile off` : ''}`);
    }
    { const png = await shot(page); return { png, facts }; }
  } finally {
    try { await rigJumps(page, s); } catch (e) { console.log(`JUMP failed ${String(e).slice(0, 700)}`); }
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
