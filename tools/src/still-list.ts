/** The list of scenes `pnpm stills` takes (painted-stills.ts), read and checked; pure, so `pnpm remote stills` refuses a bad list before a machine works for it. */

export interface Still {
  name: string;
  /** the tile she stands on */
  at: [number, number];
  /** "HH:MM" */
  hour: string;
  sky: 'clear' | 'rain' | 'fog';
  /** 0 none to 3 heavy (sky.ts CLOUD_BUCKETS) */
  cloud: number;
  /** never-lit: her lantern has not burned once since the page was loaded, as for a player who comes to a night in town. On open ground, where the game would light it at dark, that is held off: a picture no player sees, for finding a cause; none: it is out, and may have burned before */
  light: 'none' | 'never-lit' | 'lantern' | 'torch';
  /** her own fire on this tile, burning */
  fire?: [number, number];
  /** the map's own fires that burn, by the prop's id (a town's fire, an elder's hearth); the others stay as a new game has them */
  hearths: string[];
  /** the camp's pieces that stand, by id; none when left out */
  camp: string[];
  hold: string[];
  moving: boolean;
}

/** What stands still in a scene that is not `moving`. The day's clock is held in every scene. */
export const STILL_HOLDS: readonly string[] = ['wind', 'water', 'air', 'fog'];
const SKIES = ['clear', 'rain', 'fog'];
const LIGHTS = ['none', 'never-lit', 'lantern', 'torch'];
const KEYS = ['name', 'at', 'hour', 'sky', 'cloud', 'light', 'fire', 'hearths', 'camp', 'hold', 'moving'];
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
    if (typeof s.hour !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.hour)) throw bad('`hour` is "HH:MM"');
    const sky = s.sky ?? 'clear';
    if (!SKIES.includes(sky as string)) throw bad(`\`sky\` is ${SKIES.join(', ')}`);
    const cloud = s.cloud ?? 0;
    if (!Number.isInteger(cloud) || (cloud as number) < 0 || (cloud as number) > 3) throw bad('`cloud` is 0 to 3');
    const light = s.light ?? 'none';
    if (!LIGHTS.includes(light as string)) throw bad(`\`light\` is ${LIGHTS.join(', ')}`);
    if (s.fire !== undefined && !tile(s.fire)) throw bad('`fire` is a tile, [x, y]');
    const ids = (v: unknown): v is string[] => Array.isArray(v) && v.every((c) => typeof c === 'string' && /^[a-z0-9-]+\/[a-z0-9-]+$/.test(c));
    const hearths = s.hearths ?? [];
    if (!ids(hearths)) throw bad('`hearths` is a list of the map\'s fires, like "core/town-fire"');
    const camp = s.camp ?? [];
    if (!ids(camp)) throw bad('`camp` is a list of camp pieces, like "core/campfire"');
    const hold = s.hold ?? [];
    if (!Array.isArray(hold) || hold.some((h) => typeof h !== 'string' || !/^[a-z0-9]+$/.test(h))) throw bad('`hold` is a list of levers');
    const unknown = known && (hold as string[]).find((h) => !known.has(h));
    if (unknown) throw bad(`no such hold= lever: ${unknown}`);
    if (s.moving !== undefined && typeof s.moving !== 'boolean') throw bad('`moving` is true or false');
    return { name: s.name, at: s.at, hour: s.hour, sky, cloud, light, fire: s.fire, hearths, camp, hold, moving: s.moving ?? false } as Still;
  });
}

/** What a page is loaded with for a scene. Scenes with the same words share a page; the hour, the place, the sky, the lantern and the fire change inside it. */
export function pageQuery(s: Still): string {
  const holds = [...new Set(['clock', ...(s.moving ? [] : STILL_HOLDS), ...s.hold])].sort();
  return `&sky=clear&cloud=${s.cloud}&hold=${holds.join(',')}${s.light === 'torch' ? '&held=torch' : ''}`;
}

/** The scenes by the page they share, in the list's order, but those of a lantern never lit first: a lantern cannot be unlit again. */
export function byPage(stills: readonly Still[]): Map<string, Still[]> {
  const pages = new Map<string, Still[]>();
  for (const s of stills) pages.set(pageQuery(s), [...(pages.get(pageQuery(s)) ?? []), s]);
  for (const [query, group] of pages) pages.set(query, [...group.filter((s) => s.light === 'never-lit'), ...group.filter((s) => s.light !== 'never-lit')]);
  return pages;
}

export const minuteOf = (hour: string): number => Number(hour.slice(0, 2)) * 60 + Number(hour.slice(3));

/** WIDTHxHEIGHT, or nothing when it is not one. */
export function readSize(text: string): { width: number; height: number } | undefined {
  const m = /^(\d{3,4})x(\d{3,4})$/.exec(text);
  return m ? { width: Number(m[1]), height: Number(m[2]) } : undefined;
}
