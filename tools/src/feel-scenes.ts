/**
 * The scenes of the frame-time gate (queue frame-time-gate, step 3): the places and hours a recording is made in, each a fixed route with its hour and light set through the
 * dev hooks the recorder already uses. A frame budget that is only held at noon in the town square is not held (the owner, 16.12: 60 fps is the minimum, a missed frame is an
 * optimisation task), so the gate walks the dearest scenes too.
 *
 *   town-noon          the town square at noon, clear sky: today's route, unchanged (the default)
 *   town-noon-sky      the same ground, route and hour under the day's own sky: its clouds drift and the shadows under them are cut again, as on a player's page (every other scene holds its sky)
 *   town-night         the same ground and route at night, the lamps lit
 *   town-dusk          the same ground and route while the evening comes: the leg holds 17:00, when the lamps and the windows first light the ground
 *   woods-torch-night  the woods at night, her torch held among the trunks
 *   meadow-wind        the meadow's tall grass at noon, the hour's wind blowing
 *   cross-valley       a minute's walk across several painted units, for the hitch when a unit is first drawn
 *   town-rain          the town square at noon in the rain: the streaks, the marks on the ground and the wet air
 *   future-load        the same rain day with the load the game has not got yet on the square: 50 people walking (each with 3 outfit layers, or baked), 20 wild creatures, the skill and fire effects firing (tools/src/future-load.ts); a measuring scene only
 *
 * The places and hours come from the two measuring rigs of the lanes that own those costs (the depth-light lane's `walkcost2.ts` scenes `woods:1350:..:14.5,10.9` and
 * `town:1350:..:12.6,4.6`; the plants lane's `proto3.ts` spots `meadow` (925, 724 art px of the painted land) and `camp` (800, 860) at minute 720): read there, not changed.
 *
 * This file is data and the checks that a scene took; the recorder (feel-record.ts) walks it. A scene that did not take (no torch, no night, the wrong place) is a failed
 * run (`SceneFault`), never a silent recording of another scene under this one's name.
 */
import type { Page } from '../../game/e2e/cdp';
import { teleport, torchFixture } from '../../game/e2e/teleport';
import { FUTURE_READY, futureLoadSetup } from './future-load';

export const SCENE_NAMES = ['town-noon', 'town-noon-sky', 'town-night', 'town-dusk', 'woods-torch-night', 'camp-night', 'camp-fire-night', 'meadow-wind', 'cross-valley', 'town-rain', 'future-load'] as const;
export type SceneName = (typeof SCENE_NAMES)[number];
export const DEFAULT_SCENE: SceneName = 'town-noon';

/** The seed's sky and cloud every scene but `town-noon-sky` is held at: two builds are measured in the same weather. */
export const SKY_QUERY = '&sky=clear&cloud=0';
/** The rain day's sky, its clouds off (the rain scene's: the grey light, the streaks and the marks, nothing drifting). */
export const RAIN_QUERY = '&sky=rain&cloud=0';
/** The same clear sky with the middling day's clouds drifting over it (bucket 2 of sky.ts `CLOUD_BUCKETS`): what `--clouds` asks for, since under clouds the cast shadows' planes are cut again as they drift. */
export const CLOUDY_QUERY = '&sky=clear&cloud=2';

/** In the page: the scene's hour set, on the first day for a scene that asks it (`first_day`). */
export const setHourJs = (scene: Pick<Scene, 'minute' | 'first_day'>): string => `(window.__painted.${scene.first_day ? 'setMinuteFirstDay' : 'setMinute'}(${scene.minute}), 1)`;

/**
 * Neither the sky nor the clouds named: the day's own sky, which moves as it does for a player (day-air.ts holds it only when the address names one). A page that holds its sky
 * leaves out the clouds' drift and what follows it: the cast shadows cut again as a cloud passes, and their copies for the water, the grass and the covers.
 */
export const OWN_SKY_QUERY = '';

/** A scene under drifting clouds: its own place, hour and route. Its log is named apart (`logName`), so it is not taken for a recording under the bare sky. */
export function underClouds(scene: Scene): Scene {
  if (!scene.query.includes(SKY_QUERY)) throw new SceneFault(`the ${scene.name} scene does not hold the bare sky (${SKY_QUERY}), so it cannot be put under clouds`);
  return { ...scene, query: scene.query.replace(SKY_QUERY, CLOUDY_QUERY) };
}

/** The scene's name in its log: `town-noon+clouds` under clouds, its plain name otherwise. */
export function logName(scene: Scene): string {
  return scene.query.includes(CLOUDY_QUERY) ? `${scene.name}+clouds` : scene.name;
}
/** Art pixels a tile holds (walking.ts ART_PX): the painted land's pictures are in them. */
const ART_PER_TILE = 64;

/** Where a scene is walked: the town square (where the setup's walk ends), an absolute map tile, or a spot in art px of the painted land's picture (its origin is the land's top left). */
export type Place = { kind: 'square' } | { kind: 'tile'; tx: number; ty: number } | { kind: 'art'; ax: number; ay: number };

export interface Scene {
  name: SceneName;
  about: string;
  /** the minute of the day the light is held at when the leg starts (the clock then runs on) */
  minute: number;
  /** the page's whole query after `?debug` and the seed: the sky, and the dev switch that puts a torch in her hand */
  query: string;
  place: Place;
  /** `band`: the fixed keys of feel-record.ts `ROUTE` from a start found near the place; `cross`: the planner walks the valley's own stops for the whole leg */
  route: 'band' | 'cross';
  /** the leg's length, ms */
  leg_ms: number;
  /** the start tiles of a band, as offsets from the place's tile, tried in order (the least blocked wins; the first one at or under `max_blocked` ends the search) */
  starts: readonly [number, number][];
  /** the most of the leg's samples that may stand on blocked ground in the chosen turning of the band */
  max_blocked: number;
  /** a fire of her own burns beside her before the leg: the kernel's own kindle with the camp's inputs in the bag (the fire's answers, its flame and smoke, are what the scene measures) */
  fire?: boolean;
  /** Whether this scene starts with a lit torch. */
  torch: boolean;
  /**
   * The hour is set on the valley's first day, whatever the clock read before. A scene under the day's own sky needs it: its clouds and wind are the day's, and `setMinute` lands
   * on the first day or the second by how long the setup took. A held scene leaves it out (its sky is the address's, the same on every day).
   */
  first_day?: true;
  /** what must hold in the page before the leg, each named for the refusal */
  expects: readonly Expect[];
  /** a measuring scene that stands a crowd on the place before the leg (tools/src/future-load.ts), run by `settleScene` before the expects are read: never part of the live game */
  crowd?: true;
}

export interface Expect {
  /** what the refusal says did not take */
  what: string;
  /** a page expression that is true once it has */
  js: string;
}

/**
 * The tile the town square's start tiles are counted from. The walk to the square stops on the tile she happens to reach: 18,8 on every run of 20.12 and the first of 22.12 (18,3 then: the map has five rows more on top since), 18,7 on the
 * painted nightly's busy run, and from 18,7 none of the start tiles has the band open ("no free ground for the route near the town-noon place", 39-53% blocked). The map and the circles
 * of the ground were the same on both (a kernel read of the two maps and the recorder's own count): only where she stood moved. The squares' scenes count from this tile, wherever she
 * stands; she walks to the start tile chosen from it.
 */
export const SQUARE_ANCHOR: readonly [number, number] = [18, 8];

/** The tile a scene's start tiles are counted from: the fixed anchor for a scene on the town square while that tile is open on the map (a map change that closes it falls back to where she stands, so the anchor never points into a wall), else where she stands after the walk to its place (the walk across the valley has no band: it starts where she stands). */
export const anchorOf = (scene: Pick<Scene, 'place' | 'route'>, standing: readonly [number, number], open: (tx: number, ty: number) => boolean = () => true): [number, number] =>
  scene.place.kind === 'square' && scene.route === 'band' && open(SQUARE_ANCHOR[0], SQUARE_ANCHOR[1]) ? [SQUARE_ANCHOR[0], SQUARE_ANCHOR[1]] : [standing[0], standing[1]];

/** Today's start tiles: the walk's own tile, then eastward along the town square's open band. */
export const SQUARE_STARTS: readonly [number, number][] = [[0, 0], [2, 0], [3, 0], [2, 1], [4, 0], [1, 1]];

/** Start tiles round a place the route has no band of known open ground at (the woods, the meadow): the tile itself, then the rings out to four tiles, nearest first, in a fixed order. */
export function startsAround(radius = 4): [number, number][] {
  const out: [number, number][] = [];
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) out.push([dx, dy]);
  return out.sort((a, b) => Math.max(Math.abs(a[0]), Math.abs(a[1])) - Math.max(Math.abs(b[0]), Math.abs(b[1])) || a[1] - b[1] || a[0] - b[0]);
}

/** The hour is night: the world's own darkness over 0.15, the level the night's flames and pool wake at. */
const NIGHT: Expect[] = [{ what: 'the night (the world is not dark: the hour did not take)', js: `window.__game.world.night > 0.15` }];
/** The day's own sky moves: the page holds neither the sky nor the clouds (the field is private in painted.ts and read at run time, like the rain's). */
const OWN_SKY: Expect[] = [
  { what: 'the day\'s own sky (the page holds its sky or its clouds: this would be town-noon under another name)', js: `window.__painted.movingSky === true` },
  // a recorder that holds the moving layers (counter:gate holds the wind and the clouds) makes no cloud shade at all: its counts would carry this scene's name and no drifting cloud
  { what: 'the clouds and the wind free to move (this recorder holds them: the scene is for the timed runs, not for a frozen count)', js: `!window.__painted.hold.has('cloud') && !window.__painted.hold.has('wind')` },
];
/** The town's lamp posts stand: the painted land's lamps, which burn in the night's hours. */
const LAMPS: Expect[] = [{ what: 'the lamps (the land has no lamp posts)', js: `window.__game.world.lamps.length > 0` }];
/** The evening has not come: the lamps' first minute (17:00, light.ts GATES) is still ahead with room for the walk to the start, so the leg holds it. */
const BEFORE_LAMPS: Expect[] = [{ what: 'the afternoon (the lamps\' hour has passed: the leg would not hold their first minute)', js: `window.__painted.litMinute >= 960 && window.__painted.litMinute < 1014` }];
/** Her own fire burns and the scene draws it (`fire: true` scenes): the kernel holds it, and the world has the fire's look. */
const OWN_FIRE_BURNS: Expect[] = [{ what: 'her own fire (the kindle was refused or the scene did not draw it)', js: `!!window.__game.session.state.player.own && window.__game.world.fires.has('own')` }];
/** The tiles beside her the kindle is tried on, nearest first (it takes only the next tiles). */
const FIRE_SPOTS: readonly [number, number][] = [[1, 0], [0, 1], [0, -1], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 0], [0, 2], [-2, 0], [0, -2]];
/** Where she steps to kindle when the tiles beside her are refused (she walks the camp-night place, which lies inside the camp slot 12,17 5 x 4: the kernel kindles only outside every slot): the tile west of the slot (a walk sent to 11,18 ends here). */
export const FIRE_STAND: readonly [number, number] = [11, 17];
/** The kernel's own kindle on the first free tile beside her, with the camp's inputs put in the bag first: true once a tile took it, else the refusals told ('x,y: why | ...'). */
export const KINDLE_BESIDE_HER = `(() => {
  const g = window.__game, s = g.session, camp = g.bundle.camps['core/campfire'];
  for (const i of camp.inputs) s.state.player.bag[i.item] = (s.state.player.bag[i.item] ?? 0) + i.qty;
  const [px, py] = s.pos, refused = [];
  for (const [dx, dy] of ${JSON.stringify(FIRE_SPOTS)}) {
    const r = s.act({ t: 'kindle', fire: [px + dx, py + dy], at: [px, py] });
    if (r && r.ok === true) return true;
    refused.push((px + dx) + ',' + (py + dy) + ': ' + (r && r.error || 'refused'));
  }
  return 'she stands on ' + px + ',' + py + '; ' + refused.join(' | ');
})()`;
const TORCH: Expect[] = [
  { what: 'the lit torch in her hand', js: 'window.__game.world.torchLit' },
  { what: 'the torch’s pool', js: "window.__game.world.pool?.lastLights.some((l) => l.held && l.kind === 'torch')" },
];
/** It rains: the world's rain has eased in over 0.5 (a build with no painted rain holds the same number: only the streaks are the change's). */
// the field is private in world.ts and read here at run time like the other expects read the page's own state: a rename makes every town-rain run fail with this refusal
const RAINING: Expect[] = [{ what: 'the rain (the world is dry: the sky did not take)', js: `window.__game.world.rainNow > 0.5` }];
/** The hour's wind is blowing: the painted land's wind strength over 0, which the meadow's grass and the leaning pieces read. */
const WIND: Expect[] = [{ what: 'the wind (the hour\'s wind is calm: the grass would stand still)', js: `!!window.__painted.wind && window.__painted.wind.k > 0` }];

export const SCENES: Record<SceneName, Scene> = {
  'town-noon': {
    name: 'town-noon',
    about: 'the town square at noon, clear sky: the route the gate has always walked',
    minute: 780,
    query: SKY_QUERY,
    place: { kind: 'square' },
    route: 'band',
    leg_ms: 20_000,
    starts: SQUARE_STARTS,
    max_blocked: 0.2,
    torch: false,
    expects: [],
  },
  'town-noon-sky': {
    name: 'town-noon-sky',
    about: 'the town square at noon under the day\'s own sky: town-noon\'s ground, route and hour with the clouds drifting, the page a player has by day',
    minute: 780,
    query: OWN_SKY_QUERY,
    first_day: true,
    place: { kind: 'square' },
    route: 'band',
    leg_ms: 20_000,
    starts: SQUARE_STARTS,
    max_blocked: 0.2,
    torch: false,
    expects: OWN_SKY,
  },
  'town-night': {
    name: 'town-night',
    about: 'the town square at night, the lamps lit: the pool of light and the lamp heads\' glow',
    minute: 1350,
    query: SKY_QUERY,
    place: { kind: 'square' },
    route: 'band',
    leg_ms: 20_000,
    starts: SQUARE_STARTS,
    max_blocked: 0.2,
    torch: false,
    expects: [...NIGHT, ...LAMPS],
  },
  'town-dusk': {
    name: 'town-dusk',
    about: 'the town square as the evening comes: the clock runs from 16:10 through the setup, and the leg holds 17:00, when every lamp and window lays its first light',
    // 1.2 minutes a second: the walk to the start and the warm-up take 10 to 35 s, the leg's 45 s are 54 minutes, so 17:00 falls inside it
    minute: 970,
    query: SKY_QUERY,
    place: { kind: 'square' },
    route: 'band',
    leg_ms: 45_000,
    starts: SQUARE_STARTS,
    max_blocked: 0.2,
    torch: false,
    expects: [...BEFORE_LAMPS, ...LAMPS],
  },
  'woods-torch-night': {
    name: 'woods-torch-night',
    about: 'the woods at night with her torch among the trunks: the held light\'s pool and every trunk\'s shadow',
    minute: 1350,
    query: SKY_QUERY,
    place: { kind: 'tile', tx: 14, ty: 15 },
    route: 'band',
    leg_ms: 20_000,
    starts: startsAround(),
    max_blocked: 0.35,
    torch: true,
    expects: [...NIGHT, ...TORCH],
  },
  'camp-night': {
    name: 'camp-night',
    about: 'the camp\'s ground at night: the slot where a player\'s fire is built, her at its edge in the dark (the fire itself is not seeded yet: it is the player\'s own state, a night with the fire burning is the next step of this scene)',
    minute: 1350,
    query: SKY_QUERY,
    place: { kind: 'art', ax: 800, ay: 860 },
    route: 'band',
    leg_ms: 20_000,
    starts: startsAround(),
    max_blocked: 0.35,
    torch: false,
    expects: NIGHT,
  },
  'camp-fire-night': {
    name: 'camp-fire-night',
    about: 'the camp-night ground with a fire of her own burning beside her (the kernel\'s own kindle, before the leg): the flame, its smoke and embers, its light and the answers to wind, rain and a fed log are in the frame, which camp-night leaves out',
    minute: 1350,
    query: SKY_QUERY,
    place: { kind: 'art', ax: 800, ay: 860 },
    route: 'band',
    leg_ms: 20_000,
    starts: startsAround(),
    max_blocked: 0.35,
    torch: false,
    fire: true,
    expects: [...NIGHT, ...OWN_FIRE_BURNS],
  },
  'meadow-wind': {
    name: 'meadow-wind',
    about: 'the meadow at noon, the tall grass and the leaning pieces in the hour\'s wind',
    minute: 720,
    query: SKY_QUERY,
    place: { kind: 'art', ax: 925, ay: 724 },
    route: 'band',
    leg_ms: 20_000,
    starts: startsAround(),
    max_blocked: 0.35,
    torch: false,
    expects: WIND,
  },
  'cross-valley': {
    name: 'cross-valley',
    about: 'a minute across the valley, from the town square to the town\'s edge, the night ruins\' gate, the old bridge and the camp: units drawn for the first time',
    minute: 720,
    query: SKY_QUERY,
    place: { kind: 'square' },
    route: 'cross',
    leg_ms: 60_000,
    starts: [[0, 0]],
    max_blocked: 1,
    torch: false,
    expects: [],
  },
  'town-rain': {
    name: 'town-rain',
    about: 'the town square at noon in the rain: the fine streaks over the cobbles, the marks the drops leave and the wet air, the dearest rain frame of the valley',
    minute: 720,
    query: RAIN_QUERY,
    place: { kind: 'square' },
    route: 'band',
    leg_ms: 20_000,
    starts: SQUARE_STARTS,
    max_blocked: 0.2,
    torch: false,
    expects: RAINING,
  },
  'future-load': {
    name: 'future-load',
    about: 'the rain day on the town square with the load still to come: 50 people walking (3 outfit layers each, or baked with `&crowd=baked`), 20 wild creatures, the skill and fire effects firing (a measuring scene only)',
    minute: 720,
    query: RAIN_QUERY,
    place: { kind: 'square' },
    route: 'band',
    leg_ms: 20_000,
    starts: SQUARE_STARTS,
    max_blocked: 0.2,
    torch: false,
    crowd: true,
    expects: [...RAINING, { what: 'the crowd (50 people, their outfit layers, 20 creatures and the fires did not all stand: see __futureLoad.missing)', js: FUTURE_READY }],
  },
};

/** The stops of the cross-valley walk, in order, as the opening e2e's own slots (game/e2e/valley-walk.ts walks the same ones): the far ones first, so the units not yet drawn come early. */
export const CROSS_STOPS = ['core/town-edge', 'core/ruins-gate', 'core/old-bridge', 'core/camp', 'core/town-square'] as const;

/** Thrown when a scene did not take; the recorder turns it into a failed run (exit 3). */
export class SceneFault extends Error {}

/** The scene a name asks for, or a fault naming the known ones. */
export function sceneOf(name: string): Scene {
  const s = (SCENES as Record<string, Scene | undefined>)[name];
  if (!s) throw new SceneFault(`unknown scene "${name}" (known: ${SCENE_NAMES.join(', ')})`);
  return s;
}

/** `--scenes a,b` as scenes, or why it is not: unknown names and repeats are refused (a repeat would double a scene's runs under one name). */
export function parseScenes(list: string): Scene[] | string {
  const names = list.split(',').map((s) => s.trim());
  if (names.some((n) => n === '')) return `an empty scene name in "${list}"`;
  const bad = names.filter((n) => !(SCENE_NAMES as readonly string[]).includes(n));
  if (bad.length > 0) return `unknown scene ${bad.map((b) => `"${b}"`).join(', ')} (known: ${SCENE_NAMES.join(', ')})`;
  const again = names.find((n, i) => names.indexOf(n) !== i);
  if (again) return `the scene "${again}" is named twice`;
  return names.map((n) => SCENES[n as SceneName]);
}

/** The tile a spot in art px of the painted land's picture stands on, from the land's top-left tile (the plants rig's own conversion: x0 + ax / 64 - 0.5, y0 + ay / 64 - 1, floored). */
export function tileOfArt(x0: number, y0: number, ax: number, ay: number): [number, number] {
  return [Math.floor(x0 + ax / ART_PER_TILE - 0.5), Math.floor(y0 + ay / ART_PER_TILE - 1)];
}

/** The tile a scene's place is on, read from the page where the place needs it (a spot in art px needs the land's origin). */
export async function placeTile(page: Pick<Page, 'eval'>, place: Place): Promise<[number, number] | undefined> {
  if (place.kind === 'square') return undefined;
  if (place.kind === 'tile') return [place.tx, place.ty];
  const origin = await page.eval<{ x0: number; y0: number } | null>(`(() => { const p = window.__painted; return p && Number.isFinite(p.x0) && Number.isFinite(p.y0) ? { x0: p.x0, y0: p.y0 } : null; })()`);
  if (!origin) throw new SceneFault('the painted land has no origin to place the spot on (window.__painted.x0 / y0)');
  return tileOfArt(origin.x0, origin.y0, place.ax, place.ay);
}

/**
 * After the hour is set and she stands at the place: the light she holds is lit (a night scene), then every `expects` of the scene must be true within `waitMs`. A scene that did not
 * take is a `SceneFault` naming what did not. The calls are in this order and no other, so a test with a page that records them sees it.
 */
export async function settleScene(page: Pick<Page, 'eval' | 'waitFor'>, scene: Scene, waitMs = 15_000, put: (x: number, y: number) => Promise<unknown> = (x, y) => teleport(page, x, y)): Promise<void> {
  if (scene.torch) await page.eval(torchFixture(true));
  if (scene.fire) {
    let lit = await page.eval<true | string>(KINDLE_BESIDE_HER);
    if (lit !== true) {
      // her place is inside a slot, where no fire may stand: she steps to the tile west of it, kindles there, and goes back to where she stood
      const home = await page.eval<[number, number]>('[...window.__game.session.pos]');
      await put(FIRE_STAND[0], FIRE_STAND[1]);
      const again = await page.eval<true | string>(KINDLE_BESIDE_HER);
      await put(home[0], home[1]);
      lit = again === true ? true : `${lit} || from ${FIRE_STAND.join(',')}: ${again}`;
    }
    if (lit !== true) throw new SceneFault(`the scene ${scene.name} did not take: the kernel refused a fire of her own on every tile beside her (${lit})`);
  }
  if (scene.crowd) await page.eval(`(${futureLoadSetup()}, 1)`);
  for (const e of scene.expects) {
    try {
      await page.waitFor(e.js, `${scene.name}: ${e.what}`, waitMs);
    } catch {
      throw new SceneFault(`the scene ${scene.name} did not take: ${e.what}`);
    }
  }
}

/**
 * Why a cross-valley log is no walk across the valley, or undefined: too few frames, a short leg, too few of the planner's stops reached (`legs` as 'stop:state', the way the recorder prints
 * them), or, with no legs given, too little ground covered. The stops lie closer than the minute's full pace would cover, so the reaching of them is the proof of the crossing and the ground only
 * a floor: a standing valley hitches nowhere.
 */
export function crossFault(log: { frames: { t_ms: number; x_art: number; y_art: number }[] }, legMs: number, paceArtPxPerS: number, legs?: readonly string[], minShare = 0.1, minStops = 3): string | undefined {
  const f = log.frames;
  if (f.length < 100) return `only ${f.length} frames in the leg`;
  if (f.at(-1)!.t_ms < legMs * 0.9) return `the leg ran ${Math.round(f.at(-1)!.t_ms)} ms of ${legMs}`;
  let moved = 0;
  for (let i = 1; i < f.length; i++) moved += Math.hypot(f[i]!.x_art - f[i - 1]!.x_art, f[i]!.y_art - f[i - 1]!.y_art);
  const full = (paceArtPxPerS * legMs) / 1000;
  if (moved < minShare * full) return `the walk across the valley moved her ${moved.toFixed(0)} art px of the ${full.toFixed(0)} the full pace covers in ${legMs / 1000} s: she did not cross it`;
  const reached = legs?.filter((l) => l.endsWith(':ok')).length;
  if (reached !== undefined && reached < minStops) return `the walk across the valley reached ${reached} of its stops, fewer than ${minStops} (${legs!.join(' ')}): she did not cross it`;
  return undefined;
}
