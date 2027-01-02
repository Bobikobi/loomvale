/**
 * What the game really plays for each drawn kind, read from the code and the content, so `pnpm check` can refuse an answer nothing plays.
 * Two sources: data (a node's work, a map fire, a bowl of fire, the ground under a step) and call sites, the lines of the game that play a
 * sound for one thing, each found again by its text. A voice switched off in `steady-on.ts` is not heard.
 * Not asked here: whether a sound of a place (a fire, a creak) has its row in `game/src/audio/distance.ts`.
 *
 * What this cannot see: that the line still runs, that the sound reaches the ear (gain, distance, a muted place), that it sounds like the
 * thing, and a call site that plays for another thing than the one it names.
 */
import { BURNING_BRANCH, resourceKind, type Bundle, type WorkKind } from '@game/kernel';
import { pickupSound, type PickupSound } from '../../../game/src/audio/pickup';
import { VOICES } from '../../../game/src/audio/recorded';
import { RECORDED_ONLY, SFX_IDS, type SfxId } from '../../../game/src/audio/sfx';
import { STEP_BODIES, STEP_VOICE, STEP_VOICES } from '../../../game/src/audio/steps';
import { steadyOn } from '../../../game/src/audio/steady-on';
import { WILD_CARDS } from '../../../game/src/audio/wild-calls';
import { hammerOf } from '../../../game/src/work-sounds';
import { kindsOfSprite, type Moment, type SoundSprite } from './kinds';

/** A word that names a sound: an effect (`sfx:pluck`), the recorded voice of an animal (`voice:crow`), the fire's recording, a body's footsteps, the step of one ground, the sign's creak, and the two places' voices that wait for a recording. */
export const SOUND_WORDS: readonly string[] = [...[...SFX_IDS, ...RECORDED_ONLY].map((id) => `sfx:${id}`), ...Object.keys(VOICES).map((id) => `voice:${id}`), 'fire', 'steps', ...Object.keys(STEP_VOICES).map((v) => `step:${v}`), 'creak', 'rain', 'stream', 'leaves'];

export const BASE_KIT = 'core/base-kit';

/** Kit id and kind, as one key. */
export const heardKey = (kit: string, kind: string): string => `${kit}|${kind}`;
export type Heard = Map<string, Map<Moment, Set<string>>>;

/** A line of the game that plays a sound for one thing. */
export interface Site {
  file: string;
  has: RegExp;
}

const WORLD = 'game/src/scenes/world.ts';
const WOLVES = 'game/src/scenes/wolves.ts';
const FEEDBACK = 'game/src/ui/feedback.ts';
const FIGHT = 'game/src/fight-feel.ts';
const SOUNDSCAPE = 'game/src/soundscape.ts';
const sfx = (id: SfxId): string => `sound\\.sfx\\('${id}'`;
const line = (file: string, text: string): Site => ({ file, has: new RegExp(text) });
const cue = (event: string, id: SfxId): Site => line(FEEDBACK, `\\b${event}: \\{ sfx: '${id}'`);
// inside its own branch of the blow: the search stops at the next `} else`, so another work's same effect does not stand in
const blow = (kind: string, id: SfxId): Site => line(WORLD, `w\\.kind === '${kind}'\\) \\{(?:(?!\\} else)[\\s\\S])*?${sfx(id)}`);

export const SITES = {
  torchLands: { file: WORLD, has: /if \(torch\) \{\s*sound\.sfx\('step'\)/ },
  hoopFlame: cue('torch_lit', 'sizzle'),
  hoopTaken: line('game/src/scenes/torch-hoops.ts', `take\\([\\s\\S]{0,280}?sound\\.sfx\\(pickupSound\\(`),
  hoopHung: line('game/src/scenes/torch-hoops.ts', `private land\\([\\s\\S]{0,220}?${sfx('latch')}`),
  pickup: { file: FEEDBACK, has: /case 'gain':\s*cue = \{ sfx: pickupSound\(/ },
  journal: { file: FEEDBACK, has: /case 'discover':\s*cue = \{ sfx: 'journal'/ },
  drop: cue('drop', 'drop'),
  hurt: cue('hurt', 'thud'),
  fall: cue('fall', 'bell'),
  seen: cue('seen', 'growl'),
  sizzle: cue('fire', 'sizzle'),
  douse: cue('fire_out', 'douse'),
  // a fire that was out takes; a log on a burning one sizzles
  fireLit: line(FEEDBACK, `tookFire\\([^\\n]*\\) cue = \\{ sfx: 'fire-lit' \\}`),
  axe: blow('fell', 'axe'),
  // what was felled comes down: a tree that stood breaks and lands with its boughs, a lying log cracks and drops
  treeBreak: line(WORLD, `if \\(tree\\) ${sfx('treebreak')}`),
  treeHit: line(WORLD, `if \\(tree\\) ${sfx('treehit')}`),
  logCrack: line(WORLD, `else ${sfx('branch')}`),
  logDrop: line(WORLD, `else sound\\.sfx\\('log-drop', \\{ heard: landed`),
  mineStrike: blow('mine', 'pick'),
  mineSplit: line(WORLD, `private breakStone\\([\\s\\S]{0,300}?${sfx('stone-split')}`),
  pick: blow('pick', 'gather'),
  dig: line(WORLD, sfx('shovel')),
  tug: line(WORLD, `w\\.bitten = true;\\s*sound\\.sfx\\('tug'\\)`),
  catch: line(WORLD, `w\\.kind === 'fish' && !leaving[^\\n]*\\{\\s*sound\\.sfx\\('fishout'`),
  fishRise: line('game/src/cues.ts', `fish_rise: \\{ sfx: 'fishrise'`),
  // the rain that is drawn is heard, inside a house through its walls
  rain: line(WORLD, `sound\\.rain\\(strength, this\\.room !== undefined\\)`),
  hammer: line(WORLD, `this\\.busyBlows = blows;\\s*sound\\.sfx\\(this\\.hammer\\)`),
  latch: line(WORLD, `private enter\\(npcId: string\\)[\\s\\S]{0,300}?sound\\.sfx\\('latch'\\)`),
  setStone: line(WORLD, `t: 'setdown'[\\s\\S]{0,200}?${sfx('step')}`),
  liftStone: line(WORLD, `t: 'lift'[\\s\\S]{0,300}?sound\\.sfx\\(pickupSound\\(`),
  jump: line(WORLD, `e\\.e === 'jump'\\)[\\s\\S]{0,600}?${sfx('step')}`),
  footsteps: line(WORLD, `sound\\.footsteps\\(`),
  boards: line('game/src/room-sound.ts', `sound\\.boards\\(`),
  ruinSand: line(WORLD, `tile\\.tag === 'ruin' && baseName\\(tile\\.sprite\\) === 'sand'`),
  howl: line('game/src/telegraph.ts', `predator: \\{ far: 'howl'`),
  snarl: line(WOLVES, `winding && !art\\.winding\\) sound\\.sfx\\('snarl'`),
  bite: line(WOLVES, `for \\(const bite of fresh\\)[^\\n]*sound\\.sfx\\('snap'`),
  // the drawn animals' voices and the cat's: which kind has which is read from the game's own cards
  wild: line(WORLD, `of heard\\) sound\\.voice\\(voice, row, \\{ owner: 'world'`),
  purr: line('game/src/room-sound.ts', `sound\\.voice\\('purr'`),
  paws: line(WOLVES, `leap\\.landed = true;\\s*sound\\.sfx\\('thud'`),
  playerBlow: line(FIGHT, `id: 'swing'[\\s\\S]{0,200}?id: 'blow'[\\s\\S]{0,200}?id: 'crack'`),
  guarded: line(FIGHT, `'fight_guard' \\? \\{ id: 'strike'`),
  voice: line('game/src/ui/dialog.ts', sfx('voice')),
  campFire: line(SOUNDSCAPE, `\\?\\.slot === 'fire'`),
  mapFire: line(SOUNDSCAPE, `p\\.fire === true`),
  bowls: line(SOUNDSCAPE, `p\\.sprite in BOWL_FLAMES`),
  signCreak: line('game/src/sign-boards.ts', `sound\\.signCreak\\(`),
  unlit: line(WORLD, `FIRE_UNLIT_SPRITE = 'core/base-kit:props/campfire_unlit'`),
  roomLeave: line('game/src/scenes/room.ts', `leave\\(\\): void \\{[\\s\\S]{0,120}?sound\\.sfx\\('latch'\\)`),
  // the painted rooms and the plain ones share the scene that plays these three
  bed: line('game/src/scenes/room.ts', `if \\(slept\\) ${sfx('bed')}`),
  papers: line('game/src/scenes/room.ts', `piece\\.act\\.by\\) ${sfx('papers')}`),
  drawer: line('game/src/ui/ui.ts', `spotId === DESK_SPOT\\) ${sfx('drawer')}`),
  hearth: line('game/src/room-sound.ts', `stone_hearth: \\{[\\s\\S]{0,80}?iron_stove: \\{`),
} satisfies Record<string, Site>;
export type SiteName = keyof typeof SITES;

/** The bodies that talk: the two named people, under their own names and as the town draws them. */
const SPEAKERS = ['elder', 'maru', 'trader', 'pell'] as const;

export interface HeardInput {
  bundle: Bundle;
  kits: readonly { id: string; sprites: Readonly<Record<string, SoundSprite>> }[];
  /** the painted lands' kinds (`painted/oak`) */
  painted: readonly string[];
  /** a repo file's text, or '' when there is none */
  source: (file: string) => string;
}

/** The sprites of the bowls of fire, as bowl-flames.ts names them. */
function bowlSprites(source: string): string[] {
  const table = /BOWL_FLAMES[^=]*=\s*\{([\s\S]*?)\n\};/.exec(source)?.[1] ?? '';
  return [...table.matchAll(/'([^']+:props\/[^']+)':/g)].map((m) => m[1]!);
}

export function heardOf({ bundle: b, kits, painted, source }: HeardInput): { heard: Heard; lost: SiteName[] } {
  const heard: Heard = new Map();
  const lost = (Object.keys(SITES) as SiteName[]).filter((n) => !SITES[n].has.test(source(SITES[n].file)));
  const gone = new Set(lost);
  const add = (kit: string, kind: string, moment: Moment, word: string, site: SiteName): void => {
    if (gone.has(site)) return;
    const key = heardKey(kit, kind);
    const row = heard.get(key) ?? new Map<Moment, Set<string>>();
    heard.set(key, row);
    row.set(moment, (row.get(moment) ?? new Set<string>()).add(word));
  };
  const sprites = new Map(kits.map((k) => [k.id, k.sprites]));
  /**
   * Adds to the kind of a sprite named `<kit>:<sprite>`. `owner`: the id of the content that ties the two. A creator's content on a core
   * drawing is not read into the core's table: it would turn a core row false, and fail the check in a file that creator does not own.
   */
  const onSprite = (ref: string | undefined, moment: Moment, id: string, site: SiteName, owner?: string): void => {
    if (ref === undefined) return;
    const [kit, name] = ref.split(':') as [string, string];
    if (kit === BASE_KIT && owner !== undefined && !owner.startsWith('core/')) return;
    const s = sprites.get(kit)?.[name];
    if (s) for (const kind of kindsOfSprite(name, s)) add(kit, kind, moment, id, site);
  };

  type Way = [Moment, string, SiteName];
  const treeFalls: Way[] = [['falls', 'sfx:treebreak', 'treeBreak'], ['falls', 'sfx:treehit', 'treeHit']];
  const logFalls: Way[] = [['falls', 'sfx:branch', 'logCrack'], ['falls', 'sfx:log-drop', 'logDrop']];
  const work: Record<WorkKind, Way[]> = {
    fell: [['acted', 'sfx:axe', 'axe']],
    mine: [['acted', 'sfx:pick', 'mineStrike'], ['acted', 'sfx:stone-split', 'mineSplit']],
    pick: [['acted', 'sfx:gather', 'pick']],
    dig: [['acted', 'sfx:shovel', 'dig']],
    fish: [['acted', 'sfx:tug', 'tug'], ['acted', 'sfx:fishout', 'catch']],
  };
  /** `grows`: what is felled stood as a tree, as the game tells it from a lying log */
  const worked = (owner: string | undefined, refs: readonly (string | undefined)[], kind: WorkKind, grows = false): void => {
    const ways = kind === 'fell' ? [...work.fell, ...(grows ? treeFalls : logFalls)] : work[kind];
    for (const ref of refs) for (const [moment, id, site] of ways) onSprite(ref, moment, id, site, owner);
  };
  for (const [owner, r] of Object.entries(b.resources)) worked(owner, [r.sprite, ...(r.sprite_more ?? []), r.sprite_hours], resourceKind(r), r.growth !== undefined);
  // a node a reaction makes appear is worked like any node
  for (const [owner, r] of Object.entries(b.reactions)) if ('appear' in r.then) worked(owner, [r.then.appear.sprite], resourceKind({ tool: r.then.appear.tool }));
  if (Object.values(b.treasures).some((t) => t.tool === 'trowel')) worked(undefined, [`${BASE_KIT}:props/dig_spot`], 'dig');

  for (const [owner, c] of Object.entries(b.camps)) {
    onSprite(c.sprite, 'acted', `sfx:${hammerOf(owner)}`, 'hammer', owner);
    if (c.slot !== 'fire') continue;
    onSprite(c.sprite, 'lives', 'fire', 'campFire', owner);
    onSprite(c.sprite, 'acted', 'sfx:fire-lit', 'fireLit', owner);
    onSprite(c.sprite, 'acted', 'sfx:sizzle', 'sizzle', owner);
    onSprite(c.sprite, 'acted', 'sfx:douse', 'douse', owner);
  }
  for (const [owner, r] of Object.entries(b.restores)) onSprite(r.after, 'acted', `sfx:${hammerOf(owner)}`, 'hammer', owner);
  // whoever talks has the voice, drawn by whichever kit
  for (const [owner, n] of Object.entries(b.npcs)) onSprite(n.sprite, 'acted', 'sfx:voice', 'voice', owner);
  onSprite(`${BASE_KIT}:props/campfire_unlit`, 'acted', 'sfx:fire-lit', gone.has('unlit') ? 'unlit' : 'fireLit');
  add(BASE_KIT, 'props/burnt_logs', 'acted', 'sfx:fire-lit', 'fireLit');
  for (const p of b.map.props) {
    if (b.sprites[p.sprite]?.sign_pivot) onSprite(p.sprite, 'moves', 'creak', 'signCreak');
    if (p.fire !== true) continue;
    onSprite(p.sprite, 'lives', 'fire', 'mapFire');
    onSprite(p.sprite, 'acted', 'sfx:fire-lit', 'fireLit');
    onSprite(p.sprite, 'acted', 'sfx:sizzle', 'sizzle');
    onSprite(p.sprite, 'acted', 'sfx:douse', 'douse');
  }
  for (const ref of bowlSprites(source('game/src/bowl-flames.ts'))) onSprite(ref, 'lives', 'fire', 'bowls');

  const itemPickups = new Map<string, Set<PickupSound>>();
  for (const item of Object.values(b.items)) {
    if (item.sprite.startsWith(`${BASE_KIT}:`) && !item.id.startsWith('core/')) continue;
    const sounds = itemPickups.get(item.sprite) ?? new Set<PickupSound>();
    sounds.add(pickupSound(item));
    itemPickups.set(item.sprite, sounds);
  }
  // Items are picked up by their own data and dropped with the one drop.
  for (const kit of kits) {
    for (const [name, s] of Object.entries(kit.sprites)) {
      if (!name.startsWith('items/')) continue;
      for (const kind of kindsOfSprite(name, s)) {
        for (const id of itemPickups.get(`${kit.id}:${name}`) ?? ['pickup']) {
          add(kit.id, kind, 'acted', `sfx:${id}`, 'pickup');
        }
        add(kit.id, kind, 'acted', 'sfx:journal', 'journal');
        add(kit.id, kind, 'falls', 'sfx:drop', 'drop');
      }
    }
  }
  for (const [kind, l] of Object.entries(b.params.liftables)) {
    onSprite(l.sprite, 'acted', `sfx:${pickupSound(b.items[kind])}`, 'liftStone');
    onSprite(l.sprite, 'falls', 'sfx:step', 'setStone');
  }
  if (b.params.torch) onSprite('core/base-kit:props/torch', 'falls', 'sfx:step', 'torchLands');

  for (const t of Object.values(b.map.legend)) {
    const voice = t.sprite.endsWith(':tiles/bridge') ? 'wood' : STEP_VOICE[t.tag];
    if (!t.solid && voice !== 'none') onSprite(t.sprite, 'acted', `step:${voice}`, 'footsteps');
    if (t.tag === 'water' && steadyOn('river')) onSprite(t.sprite, 'lives', 'stream', 'footsteps');
  }
  // drawn in place of ground the legend names: boards in the rooms, the sand inside the ruins
  onSprite(`${BASE_KIT}:tiles/planks`, 'acted', 'step:wood', 'boards');
  onSprite(`${BASE_KIT}:tiles/sand_ruin`, 'acted', `step:${STEP_VOICE.ruin}`, 'ruinSand');
  // what hurts to step on: the blow's own thud
  for (const prop of ['hazard_pit', 'hazard_trap']) onSprite(`${BASE_KIT}:props/${prop}`, 'acted', 'sfx:thud', 'hurt');

  // a fish rising on the water is the trout's move; its catch is the fishing's
  add(BASE_KIT, 'creatures/trout', 'moves', 'sfx:fishrise', 'fishRise');
  // a voice without its recording is silent, so it is not heard here either
  for (const [kind, { call, flee }] of Object.entries(WILD_CARDS)) {
    const creature = `creatures/${kind.slice(kind.indexOf('/') + 1)}`;
    if (call && VOICES[call.voice]) add(BASE_KIT, creature, 'lives', `voice:${call.voice}`, 'wild');
    for (const id of [flee.voice, flee.alarm]) if (id && VOICES[id]) add(BASE_KIT, creature, 'moves', `voice:${id}`, 'wild');
  }
  if (VOICES.purr) add(BASE_KIT, 'rooms/sleeping_cat', 'lives', 'voice:purr', 'purr');
  add(BASE_KIT, 'creatures/wolf', 'lives', 'sfx:howl', 'howl');
  add(BASE_KIT, 'creatures/wolf', 'lives', 'sfx:growl', 'seen');
  add(BASE_KIT, 'creatures/wolf', 'lives', 'sfx:snarl', 'snarl');
  add(BASE_KIT, 'creatures/wolf', 'lives', 'sfx:snap', 'bite');
  add(BASE_KIT, 'creatures/wolf', 'moves', 'sfx:thud', 'paws');
  // what is done to it: the player's blow
  for (const id of ['sfx:blow', 'sfx:crack']) add(BASE_KIT, 'creatures/wolf', 'acted', id, 'playerBlow');

  const move = (verb: string, id: string, site: SiteName): void => add(BASE_KIT, `moves/${verb}`, 'moves', id, site);
  for (const verb of ['jog', 'run', 'sneak', 'slow_walk', 'carry']) move(verb, 'steps', 'footsteps');
  move('jump', 'sfx:step', 'jump');
  move('dig', 'sfx:shovel', 'dig');
  move('quarry', 'sfx:pick', 'mineStrike');
  move('quarry', 'sfx:stone-split', 'mineSplit');
  move('fell', 'sfx:axe', 'axe');
  move('fish', 'sfx:tug', 'tug');
  move('fish', 'sfx:fishout', 'catch');
  move('pickup', 'sfx:pickup', 'pickup');
  move('pickup', 'sfx:pickup-tool', 'pickup');
  move('lift', 'sfx:pickup', 'liftStone');
  for (const id of ['sfx:swing', 'sfx:blow', 'sfx:crack']) move('strike', id, 'playerBlow');
  move('guard', 'sfx:strike', 'guarded');
  for (const verb of ['hit', 'hit_heavy', 'hit_behind']) move(verb, 'sfx:thud', 'hurt');
  for (const verb of ['die', 'down']) move(verb, 'sfx:bell', 'fall');

  for (const race of Object.keys(STEP_BODIES)) add(BASE_KIT, `bodies/${race.slice(race.indexOf('/') + 1)}`, 'moves', 'steps', 'footsteps');
  for (const who of SPEAKERS) add(BASE_KIT, `bodies/${who}`, 'acted', 'sfx:voice', 'voice');

  // the doors the player walks through are the painted houses'
  if (painted.includes('painted/torch-hoop')) {
    add(BASE_KIT, 'painted/torch-hoop', 'lives', 'sfx:sizzle', 'hoopFlame');
    add(BASE_KIT, 'painted/torch-hoop', 'acted', `sfx:${pickupSound(b.items[BURNING_BRANCH])}`, 'hoopTaken');
    add(BASE_KIT, 'painted/torch-hoop', 'falls', 'sfx:latch', 'hoopHung');
  }
  if (painted.includes('painted/house')) add(BASE_KIT, 'painted/house', 'acted', 'sfx:latch', 'latch');
  if (steadyOn('leaves')) for (const kind of ['painted/bush', 'painted/oak', 'painted/pine']) add(BASE_KIT, kind, 'moves', 'leaves', 'footsteps');
  for (const id of ['stone_hearth', 'iron_stove']) add(BASE_KIT, `rooms/${id}`, 'lives', 'fire', 'hearth');
  // the two painted windows: the rain the room hears is the rain on their panes
  for (const id of ['house_window', 'shop_window']) add(BASE_KIT, `rooms/${id}`, 'lives', 'rain', 'rain');
  // Maru's room, plain and painted: the bed she lies down in, the desk that is searched, the map read off the wall
  for (const id of ['props/maru_bed', 'rooms/house_bed']) add(BASE_KIT, id, 'acted', 'sfx:bed', 'bed');
  for (const id of ['props/maru_desk', 'rooms/maru_desk']) add(BASE_KIT, id, 'acted', 'sfx:drawer', 'drawer');
  for (const id of ['props/maru_map', 'rooms/maru_map']) add(BASE_KIT, id, 'acted', 'sfx:papers', 'papers');
  // she steps out across the sill and the door's latch plays
  add(BASE_KIT, 'rooms/door_sill', 'acted', 'sfx:latch', 'roomLeave');

  // a move, a core body and a core creature sound the same whoever drew the sheet: a creator's kit hears what the core's does
  for (const kit of kits) {
    if (kit.id === BASE_KIT) continue;
    for (const [name, sprite] of Object.entries(kit.sprites)) {
      const creature = sprite.creature_clip?.creature ?? sprite.still_of;
      const race = sprite.clip?.race;
      for (const kind of kindsOfSprite(name, sprite)) {
        const shared = kind.startsWith('moves/') || (kind.startsWith('bodies/') && (race === undefined || race.startsWith('core/'))) || (kind.startsWith('creatures/') && creature?.startsWith('core/'));
        if (!shared) continue;
        for (const [moment, words] of heard.get(heardKey(BASE_KIT, kind)) ?? []) {
          const key = heardKey(kit.id, kind);
          const row = heard.get(key) ?? new Map<Moment, Set<string>>();
          heard.set(key, row);
          row.set(moment, new Set([...(row.get(moment) ?? []), ...words]));
        }
      }
    }
  }

  return { heard, lost };
}
