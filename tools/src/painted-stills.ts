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
import { moveExpression } from '../../game/e2e/teleport';
import { IN_PAGE, redraw, seen, type Beast } from './felling-look';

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
    return { png: await shot(page), facts };
  } finally {
    await page.eval(GO);
  }
}

/** The game's clock in this script's hands: `__step(ms)` runs one frame, `__blind(n, ms)` runs n without drawing them (a drawn frame costs seconds without a GPU), with room between two for what the game awaits. `__giveBack()` undoes it. */
const TAKE_CLOCK = `(() => { const game = window.__game.world.game, loop = game.loop, raf = window.requestAnimationFrame, own = Object.getOwnPropertyDescriptor(performance, 'now');
  let q = [], v = performance.now();
  performance.now = () => v; window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
  window.__queued = () => q.length;
  window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; };
  window.__blind = async (n, d, stop) => { const was = loop.callback; loop.callback = game.headlessStep.bind(game); try { for (let i = 0; i < n; i++) { window.__step(d); for (let k = 0; k < 8; k++) await null; if (stop && stop()) return i + 1; } return n; } finally { loop.callback = was; } };
  window.__giveBack = () => { if (own) Object.defineProperty(performance, 'now', own); else delete performance.now; window.requestAnimationFrame = raf; const cbs = q; q = []; for (const cb of cbs) raf.call(window, cb); return 1; };
  return 1; })()`;
const FRAME_MS = 1000 / 60;
/** Frames after the first blow, and after the trunk starts to go, that are pictured. */
const AFTER_BLOW = [12, 48];
const AFTER_FALL = [24, 60, 120, 240, 330];

type FellRow = { hits: string | null; working: boolean; beasts: Beast[] };
interface FellShot { label: string; frame: number; png: Buffer; beasts: Beast[] }
interface Felled { first: number; down: number; log: string[] }

/** She fells a tree on a clock stepped by hand, at the game's own pace; the pictures, and what every animal in earshot did and when. */
async function fell(page: Page, s: Still, keep: (shot: FellShot) => void): Promise<Felled> {
  const { tree, at, wait } = s.felling!;
  await page.eval(IN_PAGE);
  await page.eval(TAKE_CLOCK);
  try {
    await page.waitFor('window.__queued() > 0', "the game's frame to come into the script's hands", 120_000);
    await page.eval(`(() => { const g = window.__game; window.__painted.hold.delete('clock'); g.session.state.player.bag['core/axe'] = 1; g.world.dropWork(); window.__painted.setMinuteFirstDay(${minuteOf(s.hour)}); return 1; })()`);
    await page.eval(moveExpression(s.at[0], s.at[1], s.facing)); // binds the session again: the animals begin at their places
    for (let i = 0; i < wait * 6; i++) await page.eval(`window.__blind(10, ${FRAME_MS})`);
    let n = 0;
    const spots = (await page.eval<Beast[]>(`__film.near(${at.join(', ')})`)).map((a) => a.spot);
    const log: string[] = [];
    const last = new Map<number, string>();
    const note = (r: FellRow): void => {
      for (const b of r.beasts) {
        const now = `${b.state}/${b.verb ?? '-'}${b.under ? ' under' : ''}`;
        if (last.get(b.spot) !== now) log.push(`frame ${n} ${b.kind}#${b.spot} ${now} at ${b.at.join(',')} box ${b.box?.join(',') ?? 'none'}`);
        last.set(b.spot, now);
      }
    };
    const row = () => page.eval<FellRow>(`__film.row(${JSON.stringify(spots)})`);
    const shoot = async (label: string, look = true): Promise<FellShot> => {
      const { beasts } = await row();
      if (look) {
        const shows = await seen(page, spots);
        for (const b of beasts) b.seen = shows.get(b.spot) ?? 0;
      }
      return { label, frame: n, png: await shot(page), beasts };
    };
    const blind = async (to: number, stop?: string): Promise<boolean> => {
      while (n < to) {
        n += await page.eval<number>(`window.__blind(${Math.min(4, to - n)}, ${FRAME_MS}${stop ? `, () => ${stop}` : ''})`);
        note(await row());
        if (stop && (await page.eval<boolean>(stop))) return true;
      }
      return false;
    };
    const drawn = async (): Promise<void> => {
      await page.eval(`window.__step(${FRAME_MS})`);
      n++;
    };
    await drawn();
    note(await row());
    keep(await shoot('00-stands'));
    await page.eval(`(void window.__game.world.startWork(${JSON.stringify(tree)}), 1)`);
    let before: FellShot | undefined;
    let first = -1;
    // the blow's frame is not known beforehand: every frame from the axe's rise is drawn, and the last one without a hit is kept
    for (let i = 0; i < 90 && first < 0; i++) {
      await drawn();
      const r = await row();
      note(r);
      if (typeof r.hits === 'string' && !r.hits.endsWith(':0')) {
        first = n;
        if (before) keep(before);
        keep(await shoot('02-the-blow'));
      } else before = await shoot('01-tick-before-the-blow', false);
      if (i > 30 && !r.working) throw new Error('the work stopped');
    }
    if (first < 0) throw new Error('no blow in 90 frames');
    const to = async (frame: number, label: string): Promise<void> => {
      await blind(frame - 2);
      await drawn();
      await drawn();
      note(await row());
      keep(await shoot(label));
    };
    for (const d of AFTER_BLOW) await to(first + d, `03-blow-plus-${String(d).padStart(3, '0')}`);
    const out = `(() => { const g = window.__game, k = g.session.state.nodes[${JSON.stringify(tree)}]; return (k?.taken ?? 0) === 0 && (k?.readyAt ?? 0) > g.session.tick && !g.world.working; })()`;
    if (!(await blind(first + 60 * 16, out))) throw new Error('the tree still stands');
    const down = n;
    for (const d of AFTER_FALL) await to(down + d, `04-goes-plus-${String(d).padStart(3, '0')}`);
    return { first, down, log };
  } finally {
    await page.eval(`(() => { const g = window.__game; delete g.session.state.nodes[${JSON.stringify(tree)}]; g.world.dropWork(); window.__painted.hold.add('clock'); window.__painted.setMinuteFirstDay(${minuteOf(s.hour)}); return window.__giveBack(); })()`);
  }
}

/** The rain begins and ends over animals that stand in the open, on a clock stepped by hand at the game's own pace (#2028): the pictures, and what each animal did and when. */
async function rainOver(page: Page, s: Still, keep: (shot: FellShot) => void): Promise<Felled> {
  const { spots, wait, rain, dry, look } = s.raining!;
  await page.eval(IN_PAGE);
  await page.eval(TAKE_CLOCK);
  try {
    await page.waitFor('window.__queued() > 0', "the game's frame to come into the script's hands", 120_000);
    await page.eval(`(() => { const g = window.__game; g.world.skyForce = 'clear'; window.__painted.hold.delete('clock'); window.__painted.setMinuteFirstDay(${minuteOf(s.hour)}); return 1; })()`);
    await page.eval(moveExpression(s.at[0], s.at[1], s.facing)); // binds the session again: the animals begin at their places
    // the picture follows her until here: a rig may set it on a place, in the land's own px (64 a tile, the land begins at its x0, y0)
    if (look) await page.eval(`(() => { const P = window.__painted; P.lookAt((${look[0]} - P.x0) * 64, (${look[1]} - P.y0) * 64); return 1; })()`);
    let n = 0;
    const log: string[] = [];
    const last = new Map<number, string>();
    const row = () => page.eval<FellRow>(`__film.row(${JSON.stringify(spots)})`);
    const blind = async (to: number): Promise<void> => {
      while (n < to) {
        n += await page.eval<number>(`window.__blind(${Math.min(6, to - n)}, ${FRAME_MS})`);
        for (const b of (await row()).beasts) {
          const now = `${b.state}/${b.verb ?? '-'} ${b.at.join(',')}`;
          if (last.get(b.spot) !== now) log.push(`${(n / 60).toFixed(1)} s ${b.kind}#${b.spot} ${now} box ${b.box?.join(',') ?? 'none'}`);
          last.set(b.spot, now);
        }
      }
    };
    const picture = async (label: string): Promise<void> => {
      // the light of a sky that turned is worked out beside the game: the moment is drawn again until that work is home
      for (let i = 0, calm = 0; i < 80 && calm < 2; i++) {
        await redraw(page);
        await sleep(150);
        calm = (await page.eval<boolean>(SETTLED)) && (await page.eval<number>(BUSY)) === 0 ? calm + 1 : 0;
      }
      const { beasts } = await row();
      const shows = await seen(page, spots);
      for (const b of beasts) b.seen = shows.get(b.spot) ?? 0;
      keep({ label, frame: n, png: await shot(page), beasts });
    };
    await blind(Math.round(wait * 60));
    await picture('00-before-the-rain');
    const first = n;
    await page.eval(`(window.__game.world.skyForce = 'rain', 1)`);
    for (const d of rain) { await blind(first + Math.round(d * 60)); await picture(`01-rain-plus-${String(d).padStart(4, '0')}s`); }
    const down = n;
    await page.eval(`(window.__game.world.skyForce = 'clear', 1)`);
    for (const d of dry) { await blind(down + Math.round(d * 60)); await picture(`02-dry-plus-${String(d).padStart(4, '0')}s`); }
    return { first, down, log };
  } finally {
    await page.eval(`(() => { const w = window.__game.world; w.skyForce = 'clear'; w.cameras.main.startFollow(w.player, true); window.__painted.hold.add('clock'); window.__painted.setMinuteFirstDay(${minuteOf(s.hour)}); return window.__giveBack(); })()`);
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
  const report = { size: [view.width, view.height], renderer, scenes: stills, rows, differs: [] as { name: string; pixels: number; share: number; where: string }[], fellings: [] as ({ build: string; name: string; shots: Omit<FellShot, 'png'>[] } & Partial<Felled>)[] };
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
            if (s.felling || s.raining) {
              const told: { build: string; name: string; shots: Omit<FellShot, 'png'>[] } & Partial<Felled> = { build: build.id, name: s.name, shots: [] };
              report.fellings.push(told);
              try {
                Object.assign(told, await (s.raining ? rainOver : fell)(page, s, ({ png: picture, ...rest }) => {
                  writeFileSync(join(out, build.id, `${s.name}-${rest.label}.png`), picture);
                  told.shots.push(rest);
                  save();
                  console.log(`${s.name}-${rest.label}.png  frame ${rest.frame}  ${rest.beasts.map((q) => `${q.kind}#${q.spot} ${q.state} seen ${q.seen ?? '-'} box ${q.box?.join(',') ?? 'none'}`).join(' ; ')}`);
                }));
                console.log(`${s.name}: ${s.raining ? 'first drop' : 'first blow'} at ${told.first}, ${s.raining ? 'last drop' : 'the trunk goes'} at ${told.down}\n${told.log?.join('\n')}`);
              } catch (e) {
                missed.push(`${s.name}: ${e instanceof Error ? e.message : String(e)}`);
                console.log(`MISSED ${missed.at(-1)}`);
              }
              save();
            }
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
