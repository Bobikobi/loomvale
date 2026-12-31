/** The list of scenes `pnpm stills` takes (painted-stills.ts), read and checked; pure, so `pnpm remote stills` refuses a bad list before a machine works for it. */
import { eveningShows } from '../../game/src/evening';
import { HOUSES, houseBlocked } from '../../game/src/room-house';

/** Pictures a second of a film whose scene names no rate. */
export const FILM_FPS = 12;

export interface Still {
  name: string;
  /** the tile she stands on */
  at: [number, number];
  /** where her body stands inside `at`, in tiles with a fraction ([20.31, 11.81]); the tile's middle when left out */
  body?: [number, number];
  /** "HH:MM" */
  hour: string;
  /** the game's day, 0 the first (a day runs from noon to noon): which evening it has; left out, an evening is day 1's (`dayFor`) and any other hour the day the game stands in */
  day?: number;
  sky: 'clear' | 'rain' | 'fog';
  /** 0 none to 3 heavy (sky.ts CLOUD_BUCKETS) */
  cloud: number;
  /** the light of hers that burns */
  light: 'none' | 'lantern' | 'torch';
  /** her own fire on this tile, burning */
  fire?: [number, number];
  /** how many logs' worth of wood `fire` still has, a part of one too (0.3: nearly spent); left out, as much as a fire holds */
  logs?: number;
  /** the map's own fires that burn, by the prop's id (a town's fire, an elder's hearth); the others stay as a new game has them */
  hearths: string[];
  /** the camp's pieces that stand, by id; none when left out */
  camp: string[];
  /** the places that are restored, by id, like "core/arch-way"; none when left out */
  restored: string[];
  /** who she is */
  race: 'human' | 'elf' | 'skeleton';
  /** where the game wakes her, before she is set on `at` */
  wake: 'west-bank' | 'north-meadow' | 'slid-bank';
  facing: 'up' | 'down' | 'left' | 'right';
  /** every quest is done */
  done: boolean;
  /** items she carries besides what a new game gives, one of each, by id */
  bag: string[];
  /** she holds a large stone over her head, in both hands */
  carry: boolean;
  /** a trial's own words in the page's address, like "racefx=2" or "nocuts" */
  switches: string[];
  hold: string[];
  moving: boolean;
  /** the picture is of the painted house of this character, she inside it: by the character's id, the cell of the house's walk map she stands on (room-house.ts), and the brightness of a strike's stroke, 0 (none) to 1 (the brightest). `at` is then her place on the doorstep */
  inside?: { house: string; cell: [number, number]; strike: number };
  /**
   * A film beside the still, of the open land only and with `moving`: the game's loop stands still and each picture is one step of 1/fps s, so a slow machine films at the true pace (fps at least 10: parts of the game take no step over 100 ms).
   * `seconds` of film at `fps` pictures a second (12 when left out), after `lead` seconds stepped and not filmed (5); `out`: the last wood of the scene's fires (`fire`, `hearths`) ends this many seconds into the film.
   */
  film?: { seconds: number; fps: number; lead: number; out?: number };
}

/** What stands still in a scene that is not `moving`. The day's clock is held in every scene. */
export const STILL_HOLDS: readonly string[] = ['wind', 'water', 'air', 'fog'];
const SKIES = ['clear', 'rain', 'fog'];
const LIGHTS = ['none', 'lantern', 'torch'];
const KEYS = ['name', 'at', 'body', 'hour', 'day', 'sky', 'cloud', 'light', 'fire', 'logs', 'hearths', 'camp', 'restored', 'race', 'wake', 'facing', 'done', 'bag', 'carry', 'switches', 'hold', 'moving', 'inside', 'film'];
const WAKES = ['west-bank', 'north-meadow', 'slid-bank'];
const FACINGS = ['up', 'down', 'left', 'right'];
const RACES = ['human', 'elf', 'skeleton'];
/** the words of the address this tool writes itself */
const OWN_WORDS = ['debug', 'seed', 'sky', 'cloud', 'hold', 'held'];
export const MAX_STILLS = 60;

/** The scenes of a list, with what was left out filled in; throws with the reason when a scene cannot be read. */
export function readStills(list: unknown, known?: ReadonlySet<string>): Still[] {
  if (!Array.isArray(list) || list.length === 0) throw new Error('the list of scenes is an array with at least one scene');
  if (list.length > MAX_STILLS) throw new Error(`${list.length} scenes: ${MAX_STILLS} at most in one run`);
  const names = new Set<string>();
  return list.map((raw: unknown, i) => {
    const s = (raw ?? {}) as Record<string, unknown>;
    const bad = (why: string) => new Error(`scene ${typeof s.name === 'string' ? s.name : i + 1}: ${why}`);
    const tile = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every((n) => Number.isInteger(n) && n >= 0 && n < 1000);
    const strange = Object.keys(s).find((k) => !KEYS.includes(k));
    if (strange) throw bad(`no field is called ${strange} (${KEYS.join(', ')})`);
    if (typeof s.name !== 'string' || !/^[a-z0-9][a-z0-9-]{0,59}$/.test(s.name)) throw bad('the name is lowercase letters, digits and dashes');
    if (names.has(s.name)) throw bad('the name is taken twice');
    names.add(s.name);
    if (!tile(s.at)) throw bad('`at` is the tile she stands on, [x, y]');
    const at = s.at;
    const inside = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every((n, k) => typeof n === 'number' && Math.floor(n) === at[k]);
    if (s.body !== undefined && !inside(s.body)) throw bad('`body` is a point inside the tile of `at`, in tiles, like [20.31, 11.81] for `at` [20, 11]');
    if (typeof s.hour !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.hour)) throw bad('`hour` is "HH:MM"');
    if (s.day !== undefined && (!Number.isInteger(s.day) || (s.day as number) < 0 || (s.day as number) > 999)) throw bad('`day` is a whole number, 0 to 999');
    const sky = s.sky ?? 'clear';
    if (!SKIES.includes(sky as string)) throw bad(`\`sky\` is ${SKIES.join(', ')}`);
    const cloud = s.cloud ?? 0;
    if (!Number.isInteger(cloud) || (cloud as number) < 0 || (cloud as number) > 3) throw bad('`cloud` is 0 to 3');
    const light = s.light ?? 'none';
    if (!LIGHTS.includes(light as string)) throw bad(`\`light\` is ${LIGHTS.join(', ')}`);
    if (s.fire !== undefined && !tile(s.fire)) throw bad('`fire` is a tile, [x, y]');
    if (s.logs !== undefined && (s.fire === undefined || typeof s.logs !== 'number' || !(s.logs >= 0.1 && s.logs <= 10))) throw bad('`logs` is the wood of `fire`, 0.1 to 10 logs');
    const ids = (v: unknown): v is string[] => Array.isArray(v) && v.every((c) => typeof c === 'string' && /^[a-z0-9-]+\/[a-z0-9-]+$/.test(c));
    const hearths = s.hearths ?? [];
    if (!ids(hearths)) throw bad('`hearths` is a list of the map\'s fires, like "core/town-fire"');
    const camp = s.camp ?? [];
    if (!ids(camp)) throw bad('`camp` is a list of camp pieces, like "core/campfire"');
    const restored = s.restored ?? [];
    if (!ids(restored)) throw bad('`restored` is a list of restored places, like "core/arch-way"');
    const race = s.race ?? 'human';
    if (!RACES.includes(race as string)) throw bad(`\`race\` is ${RACES.join(', ')}`);
    const wake = s.wake ?? 'west-bank';
    if (!WAKES.includes(wake as string)) throw bad(`\`wake\` is ${WAKES.join(', ')}`);
    const facing = s.facing ?? 'down';
    if (!FACINGS.includes(facing as string)) throw bad(`\`facing\` is ${FACINGS.join(', ')}`);
    if (s.done !== undefined && typeof s.done !== 'boolean') throw bad('`done` is true or false');
    const bag = s.bag ?? [];
    if (!ids(bag)) throw bad('`bag` is a list of items, like "core/trowel"');
    if (s.carry !== undefined && typeof s.carry !== 'boolean') throw bad('`carry` is true or false');
    const switches = s.switches ?? [];
    if (!Array.isArray(switches) || switches.some((w) => typeof w !== 'string' || !/^[a-z0-9]+(=[a-z0-9.-]+)?$/.test(w))) throw bad('`switches` is a list of words for the page, like "racefx=2"');
    const own = (switches as string[]).find((w) => OWN_WORDS.includes(w.split('=')[0]!));
    if (own) throw bad(`${own} is not a trial's switch: the scene has a field for it, or the tool sets it itself`);
    const hold = s.hold ?? [];
    if (!Array.isArray(hold) || hold.some((h) => typeof h !== 'string' || !/^[a-z0-9]+$/.test(h))) throw bad('`hold` is a list of levers');
    const unknown = known && (hold as string[]).find((h) => !known.has(h));
    if (unknown) throw bad(`no such hold= lever: ${unknown}`);
    if (s.moving !== undefined && typeof s.moving !== 'boolean') throw bad('`moving` is true or false');
    const room = s.inside as { house?: unknown; cell?: unknown; strike?: unknown } | undefined;
    const strike = room?.strike ?? 0;
    if (room !== undefined && (!room || !ids([room.house]) || !tile(room.cell) || typeof strike !== 'number' || !(strike >= 0 && strike <= 1) || Object.keys(room).some((k) => !['house', 'cell', 'strike'].includes(k)))) throw bad('`inside` is { "house": "core/elder", "cell": [x, y], "strike": 0 to 1 }');
    if (room) {
      const house = Object.hasOwn(HOUSES, room.house as string) ? HOUSES[room.house as string] : undefined;
      if (!house) throw bad(`no painted house belongs to ${String(room.house)} (${Object.keys(HOUSES).join(', ')})`);
      const [cx, cy] = room.cell as [number, number];
      if (cx >= house.cols || cy >= house.rows || houseBlocked(house).has(`${cx},${cy}`)) throw bad(`nobody can stand on the cell ${cx},${cy} of that house`);
    }
    const film = s.film as { seconds?: unknown; fps?: unknown; lead?: unknown; out?: unknown } | undefined;
    const within = (v: unknown, from: number, to: number) => typeof v === 'number' && v >= from && v <= to;
    const fps = film?.fps ?? FILM_FPS;
    const lead = film?.lead ?? 5;
    if (film !== undefined) {
      if (!film || Object.keys(film).some((k) => !['seconds', 'fps', 'lead', 'out'].includes(k)) || !within(film.seconds, 1, 120) || !within(fps, 10, 30) || !within(lead, 0, 60) || (film.out !== undefined && !within(film.out, 0, 120))) throw bad('`film` is { "seconds": 1 to 120, "fps": 10 to 30, "lead": 0 to 60, "out": 0 to 120 }');
      if (s.moving !== true || room !== undefined) throw bad('`film` is of the open land with `moving`: true');
      if (film.out !== undefined && s.fire === undefined && hearths.length === 0) throw bad('`film.out` ends a fire of the scene: give `fire` or `hearths`');
      if (film.out !== undefined && (film.out as number) >= (film.seconds as number)) throw bad('`film.out` is inside the film, before `film.seconds`');
    }
    return { name: s.name, at: s.at, body: s.body, hour: s.hour, day: s.day, sky, cloud, light, fire: s.fire, hearths, camp, restored, race, wake, facing, done: s.done ?? false, bag, carry: s.carry ?? false, switches, hold, moving: s.moving ?? false, ...(s.logs === undefined ? {} : { logs: s.logs }), ...(room ? { inside: { ...room, strike } } : {}), ...(film ? { film: { ...film, fps, lead } } : {}) } as Still;
  });
}

/** What a page is loaded with for a scene. Scenes with the same words share a page; the hour, the place, the sky, the lantern and the fire change inside it. */
export function pageQuery(s: Still): string {
  const holds = [...new Set(['clock', ...(s.moving ? [] : STILL_HOLDS), ...s.hold])].sort();
  return `&sky=clear&cloud=${s.cloud}&hold=${holds.join(',')}${s.light === 'torch' ? '&held=torch' : ''}${[...s.switches].sort().map((w) => `&${w}`).join('')}`;
}

/** The scenes by the page they share (who she is, where she wakes and the page's words), in the list's order. */
export function byPage(stills: readonly Still[]): Map<string, Still[]> {
  const pages = new Map<string, Still[]>();
  for (const s of stills) {
    const key = `${s.race} ${s.wake} ${pageQuery(s)}`;
    pages.set(key, [...(pages.get(key) ?? []), s]);
  }
  return pages;
}

export const minuteOf = (hour: string): number => Number(hour.slice(0, 2)) * 60 + Number(hour.slice(3));

/** The day a scene is taken on. Between 17:30 and 20:00 the day's number is in the picture (evening.ts), so a scene that names none is always on day 1, whose clear evening is the calm one, whatever scene the page drew before it. */
export const dayFor = (s: Pick<Still, 'day' | 'hour'>): number | undefined => s.day ?? (eveningShows(minuteOf(s.hour)) ? 1 : undefined);

/** WIDTHxHEIGHT, or nothing when it is not one. */
export function readSize(text: string): { width: number; height: number } | undefined {
  const m = /^(\d{3,4})x(\d{3,4})$/.exec(text);
  return m ? { width: Number(m[1]), height: Number(m[2]) } : undefined;
}
