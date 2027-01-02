/**
 * Turns the loaded files into one Bundle and reports every structural
 * problem on the way: who may write which type where, duplicate ids, and
 * references to things that do not exist.
 */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { drawingsOf, emptiesOf } from '../../game/src/nodedrawing';
import { walkMissing } from '../../game/src/home-hours';
import { litSide } from '../../game/src/plantlook';
import {
  type BoardEntry,
  type Bundle,
  type ClassInfo,
  type Credit,
  type ItemInfo,
  type MapDef,
  type Meta,
  type Flicker,
  type Params,
  type RecipeDef,
  type SpriteInfo,
  type Telegraph,
  canonical,
  computeValues,
  hashText,
  inRect,
  layoutInstances,
  minChargeFor,
  npcTile,
  staticSolid,
  tagAt,
} from '@game/kernel';
import { BASE_CLASSES, CORE_ONLY_TYPES, type ChunkFile, type ClipInfo, type CreatureClipInfo, type CreatorProfile, SHOP_PRICE_MAX_MG, type ParamsBody, type Shop, type Template, type WhenDef } from '@game/schema';
import { chunkProblems, levelsProblems } from './chunks';
import { emissiveFileOf } from './kit/emissive';
import { normalFileOf, normalsCover } from './kit/normals';
import { toRepoPath, type Issue, type Loaded } from './load';
import { findableItems, startFinds } from './play';
import { largeStoneProblems } from './stone-place';

export interface Assembled {
  bundle: Bundle | undefined;
  issues: Issue[];
  /** kit id -> folder (absolute) and sprite list, for the PNG checks and the copy */
  kits: Record<
    string,
    {
      dir: string;
      rel: string;
      sprites: Record<string, { file: string; w: number; h: number; frames: number; cols?: number; density: 1 | 4; ramps?: string[]; scale?: number; stride?: { travel_mpx: number; anchor: [number, number] }; clip?: ClipInfo; creature_clip?: CreatureClipInfo; still_of?: string; emitters?: SpriteInfo['emitters']; grip?: SpriteInfo['grip']; sign_pivot?: SpriteInfo['sign_pivot']; source?: { spec: string; manifest: string } }>;
      palette?: string[];
      ramps?: { id: string; for?: string; steps: string[] }[];
    }
  >;
  /** record id -> the file it came from */
  origin: Record<string, string>;
}

type RecordKey =
  | 'resources'
  | 'treasures'
  | 'searchables'
  | 'recipes'
  | 'sets'
  | 'npcs'
  | 'quests'
  | 'expeditions'
  | 'passages'
  | 'restores'
  | 'camps'
  | 'races'
  | 'pockets'
  | 'professions'
  | 'schools'
  | 'shops'
  | 'reactions';
/** The longest note a home may carry, in characters: one box of two short lines (GAME_RULES G14). */
export const HOME_NOTE_MAX = 80;

/**
 * The homes whose owner's walk is still being drawn: told as a warning until it is in the kit, then the build asks for the line here to go. Maru (`core/elder`) had his house before anyone
 * walked home; his part of public #1521 lands with his sheets.
 */
export const WALK_AWAITED: ReadonlySet<string> = new Set(['core/elder']);

const KEY_OF: Record<string, RecordKey | undefined> = {
  resource: 'resources',
  treasure: 'treasures',
  recipe: 'recipes',
  set: 'sets',
  npc: 'npcs',
  quest: 'quests',
  expedition: 'expeditions',
  passage: 'passages',
  restore: 'restores',
  camp: 'camps',
  race: 'races',
  pocket: 'pockets',
  profession: 'professions',
  school: 'schools',
  shop: 'shops',
  reaction: 'reactions',
};
const BODY_OF: Record<string, string> = {
  resource: 'node',
  treasure: 'dig',
  recipe: 'recipe',
  set: 'set',
  template: 'template',
  npc: 'npc',
  quest: 'quest',
  expedition: 'expedition',
  passage: 'passage',
  restore: 'restore',
  camp: 'camp',
  race: 'race',
  pocket: 'pocket',
  profession: 'profession',
  school: 'school',
  shop: 'shop',
  reaction: 'reaction',
  params: 'params',
  kit: 'kit',
  map: 'map',
};

/** Which slot kinds each placed type may fill. */
const SLOT_KINDS_FOR: Record<string, string[]> = {
  resource: ['resource'],
  treasure: ['ruin'],
  npc: ['npc'],
  restore: ['restore', 'building'],
};

export function flattenParams(p: ParamsBody): Params {
  return {
    k_permille: p.k_permille.value,
    k_craft_permille: p.k_craft_permille.value,
    r_mg_per_value_ms: p.r_mg_per_value_ms.value,
    t_min_ms: p.t_min_ms.value,
    max_action_ms: p.max_action_ms.value,
    effort_permille: {
      easy: p.effort_permille.easy.value,
      medium: p.effort_permille.medium.value,
      craft: p.effort_permille.craft.value,
      hard: p.effort_permille.hard.value,
    },
    power_cap_permille: [...p.power_cap_permille],
    rarity_budget_permille: p.rarity_budget_permille.value,
    rarity_bonus_ms: { ...p.rarity_bonus_ms },
    open_tiers: p.open_tiers.value,
    tier_min_level: [...p.tier_min_level],
    template_max_recipes: p.template_max_recipes.value,
    craft_chance_bp: [...p.craft_chance_bp],
    craft_level_step_bp: p.craft_level_step_bp.value,
    craft_luck_max_permille: p.craft_luck_max_permille.value,
    craft_miss_keep_pct: p.craft_miss_keep_pct.value,
    wear_effect_max_pct: [...p.wear_effect_max_pct],
    wear_req_level: [...p.wear_req_level],
    attr_bonus_max: [...p.attr_bonus_max],
    attr_bonus_step: p.attr_bonus_step.value,
    drift_budget_permille: p.drift_budget_permille.value,
    find_chance_max_bp: p.find_chance_max_bp?.value ?? 1000,
    first_find_acts: p.first_find_acts?.value ?? 150,
    tool_speed_permille: [...(p.tool_speed_permille ?? [0, 300, 500])],
    helper_speed_permille: [...(p.helper_speed_permille ?? [150, 300, 500])],
    hp_cap: p.hp_cap.value,
    day_length_ms: p.day_length_ms.value,
    walk_step_ms: p.walk_step_ms.value,
    move_reach_max: p.move_reach_max?.value ?? 32,
    pay_gap_ms: p.pay_gap_ms?.value ?? 90000,
    pay_sight_tiles: p.pay_sight_tiles?.value ?? 5,
    hp_low_pct: p.hp_low_pct.value,
    fire: {
      cap: p.fire.cap.value,
      log_ms: p.fire.log_ms.value,
      warn_min: p.fire.warn_min.value,
      safe_tiles: p.fire.safe_tiles.value,
      burn_pct_per_d: p.fire.burn_pct_per_d.value,
      ...(p.fire.touch_full_ms ? { touch_full_ms: p.fire.touch_full_ms.value } : {}),
      ...(p.fire.flicker ? { flicker: Object.fromEntries(Object.entries(p.fire.flicker).map(([k, v]) => [k, v.value])) as unknown as Flicker } : {}),
    },
    hazard: {
      predator: {
        reach: p.hazard.predator.reach.value,
        pace_ms: p.hazard.predator.pace_ms.value,
        eyes: p.hazard.predator.eyes.value,
        catch_ms: p.hazard.predator.catch_ms.value,
        bite_ms: p.hazard.predator.bite_ms.value,
        bite_pct: p.hazard.predator.bite_pct.value,
        refill_bp: p.hazard.predator.refill_bp.value,
        ...(p.hazard.predator.telegraph
          ? { telegraph: Object.fromEntries(Object.entries(p.hazard.predator.telegraph).map(([k, v]) => [k, v.value])) as unknown as Telegraph }
          : {}),
      },
      pit: { harm_pct: p.hazard.pit.harm_pct.value },
      trap: { harm_pct: p.hazard.trap.harm_pct.value },
      deep_water: { harm_pct: p.hazard.deep_water.harm_pct.value },
    },
    bag_grid: { columns: p.bag_grid.columns.value, rows: p.bag_grid.rows.value },
    place_stack: p.place_stack.value,
    load: {
      base: p.load.base.value,
      light_permille: p.load.light_permille.value,
      max_permille: p.load.max_permille.value,
      light_step_ms: p.load.light_step_ms.value,
      slow_walk_step_ms: p.load.slow_walk_step_ms.value,
      heavy_step_ms: p.load.heavy_step_ms.value,
      heavy_breath_permille: p.load.heavy_breath_permille.value,
    },
    gait: {
      run_div: p.gait.run_div.value,
      sneak_mul: p.gait.sneak_mul.value,
      noise_still: p.gait.noise_still.value,
      noise_sneak: p.gait.noise_sneak.value,
      noise_slow_walk: p.gait.noise_slow_walk.value,
      noise_walk: p.gait.noise_walk.value,
      noise_run: p.gait.noise_run.value,
    },
    jump: {
      up_levels: p.jump.up_levels.value,
      breath_cost: p.jump.breath_cost.value,
      breath_refill_per_s: p.jump.breath_refill_per_s.value,
      air_ms: p.jump.air_ms.value,
      fall_two_bp: p.jump.fall_two_bp.value,
      fall_three_bp: p.jump.fall_three_bp.value,
      death_levels: p.jump.death_levels.value,
    },
    liftables: Object.fromEntries(Object.entries(p.liftables).map(([id, entry]) => [id, {
      ...entry,
      weight: entry.weight.value,
      throw_range: entry.throw_range.value,
      roll: entry.roll.value,
    }])),
    ...(p.torch ? { torch: { burn_ms: p.torch.burn_ms.value, flies_as: p.torch.flies_as } } : {}),
    stones: {
      area_tiles: p.stones.area_tiles.value,
      area_cap: p.stones.area_cap.value,
      return_ms: p.stones.return_ms.value,
      pile_max: p.stones.pile_max.value,
      lift_ms: p.stones.lift_ms.value,
      throw_ms: p.stones.throw_ms.value,
      throw_min_power: p.stones.throw_min_power.value,
      throw_charge_ms: p.stones.throw_charge_ms.value,
      throw_hold_ms: p.stones.throw_hold_ms.value,
    },
    hunt: {
      throw_item: p.hunt.throw_item,
      hit_tiles: p.hunt.hit_tiles.value,
      dress_step_ms: p.hunt.dress_step_ms.value,
      meat_spoil_d: p.hunt.meat_spoil_d.value,
      hide_spoil_d: p.hunt.hide_spoil_d.value,
      tan_cure_d: p.hunt.tan_cure_d.value,
      grade2_bp: p.hunt.grade2_bp.value,
      grade3_bp: p.hunt.grade3_bp.value,
    },
    combat: {
      enabled: p.combat.enabled.value,
      swing_quick_ms: p.combat.swing_quick_ms.value,
      swing_standard_ms: p.combat.swing_standard_ms.value,
      swing_heavy_ms: p.combat.swing_heavy_ms.value,
      swing_floor_ms: p.combat.swing_floor_ms.value,
      bare_windup_ms: p.combat.bare_windup_ms.value,
      bare_base: p.combat.bare_base.value,
      tool_strike_permille: p.combat.tool_strike_permille.value,
      windup_min_ms: p.combat.windup_min_ms.value,
      windup_max_ms: p.combat.windup_max_ms.value,
      active_ms: p.combat.active_ms.value,
      rehit_ms: p.combat.rehit_ms.value,
      bite_div: p.combat.bite_div.value,
      behind_permille: p.combat.behind_permille.value,
      weak_permille: p.combat.weak_permille.value,
      mercy_ms: p.combat.mercy_ms.value,
      stun_ms: p.combat.stun_ms.value,
      knockback_tiles: p.combat.knockback_tiles.value,
      dodge_tiles: p.combat.dodge_tiles.value,
      dodge_ms: p.combat.dodge_ms.value,
      dodge_cooldown_ms: p.combat.dodge_cooldown_ms.value,
      breath_base: p.combat.breath_base.value,
      breath_per_stamina: p.combat.breath_per_stamina.value,
      breath_refill: p.combat.breath_refill.value,
      breath_hold_ms: p.combat.breath_hold_ms.value,
      attack_breath: p.combat.attack_breath.value,
      guard_drain: p.combat.guard_drain.value,
      guard_hit_breath: p.combat.guard_hit_breath.value,
      dodge_breath: p.combat.dodge_breath.value,
      breath_stagger_ms: p.combat.breath_stagger_ms.value,
      guard_stagger_ms: p.combat.guard_stagger_ms.value,
      engage_tiles: p.combat.engage_tiles.value,
      leash_tiles: p.combat.leash_tiles.value,
      give_up_ms: p.combat.give_up_ms.value,
      claim_lock_ms: p.combat.claim_lock_ms.value,
      pay_per_s_mg: p.combat.pay_per_s_mg.value,
    },
    wild: {
      tick_ms: p.wild.tick_ms.value,
      think_ms: p.wild.think_ms.value,
      wake_tiles: p.wild.wake_tiles.value,
      awake_max: p.wild.awake_max.value,
      catchup_max_steps: p.wild.catchup_max_steps.value,
      flee_avoid_steps: p.wild.flee_avoid_steps.value,
      refill_clear_tiles: p.wild.refill_clear_tiles.value,
      spread_tiles: p.wild.spread_tiles.value,
      print_ring: p.wild.print_ring.value,
      print_fade_ms: p.wild.print_fade_ms.value,
      den_stay_steps: p.wild.den_stay_steps.value,
      bolt_min_tiles: p.wild.bolt_min_tiles.value,
      bolt_max_tiles: p.wild.bolt_max_tiles.value,
      throw_ms: p.wild.throw_ms.value,
      strike_noise: p.wild.strike_noise.value,
      work_noise: p.wild.work_noise.value,
      fire_keep_day: p.wild.fire_keep_day.value,
      fire_keep_night: p.wild.fire_keep_night.value,
      town_keep_day: p.wild.town_keep_day.value,
      town_keep_night: p.wild.town_keep_night.value,
    },
    starting_gold_mg: p.starting_gold_mg.value,
    attribute_names: p.attribute_names,
    per_point: {
      might: p.per_point.might.value,
      senses: p.per_point.senses.value,
      agility_pct: p.per_point.agility_pct.value,
      luck_permille: p.per_point.luck_permille.value,
      stamina: p.per_point.stamina.value,
      spirit: p.per_point.spirit.value,
    },
    growth: p.growth
      ? {
          cost: { small: p.growth.cost.small.value, major: p.growth.cost.major.value, corner: p.growth.cost.corner.value, keystone: p.growth.cost.keystone.value },
          cost_band: {
            small: [p.growth.cost.small.min, p.growth.cost.small.max],
            major: [p.growth.cost.major.min, p.growth.cost.major.max],
            corner: [p.growth.cost.corner.min, p.growth.cost.corner.max],
            keystone: [p.growth.cost.keystone.min, p.growth.cost.keystone.max],
          },
          slot_levels: [...p.growth.slot_levels],
          nodes_max: p.growth.nodes_max,
        }
      : undefined,
    light: p.light
      ? {
          keys: p.light.keys.map((k) => ({ at: k.at, tint: k.tint, pct: k.pct })),
          ...(p.light.read ? { read: { floor: p.light.read.floor, fog: p.light.read.fog } } : {}),
          ...(p.light.sun
            ? {
                sun: {
                  alpha: p.light.sun.alpha,
                  cap: p.light.sun.cap,
                  keys: p.light.sun.keys.map((k) => ({ at: k.at, right: k.right, down: k.down })),
                },
              }
            : {}),
        }
      : undefined,
  };
}

export function assemble(files: Loaded[], board: Record<string, BoardEntry> = {}): Assembled {
  const issues: Issue[] = [];
  const err = (f: Loaded | string, where: string, message: string) =>
    issues.push({ file: typeof f === 'string' ? f : toRepoPath(f.abs), where, message, level: 'error' });

  const kitFiles: Record<string, string> = {};
  const items: Record<string, ItemInfo> = {};
  const classes: Record<string, ClassInfo> = {};
  const templates: TemplateDef[] = [];
  const records: Record<RecordKey, Record<string, unknown>> = {
    resources: {},
    treasures: {},
    searchables: {},
    recipes: {},
    sets: {},
    npcs: {},
    quests: {},
    expeditions: {},
    passages: {},
    restores: {},
    camps: {},
    races: {},
    pockets: {},
    professions: {},
    schools: {},
    shops: {},
    reactions: {},
  };
  const origin: Record<string, string> = {};
  const credits: Credit[] = [];
  const kits: Assembled['kits'] = {};
  let params: Params | undefined;
  let map: MapDef | undefined;
  const creators: Record<string, CreatorProfile> = {};

  for (const f of files) {
    const d = f.data;
    const file = toRepoPath(f.abs);
    const top = f.rel.split('/')[0];
    // where a file lives decides who may have written it
    if (top === 'core') {
      if (d.creator !== 'core') err(f, 'creator', 'files under content/core are written by "core"');
    } else if (top === 'extensions') {
      const handle = f.rel.split('/')[1];
      if (d.creator !== handle) err(f, 'creator', `files under content/extensions/${handle}/ must have creator "${handle}"`);
      if ((CORE_ONLY_TYPES as readonly string[]).includes(d.type)) err(f, 'type', `"${d.type}" files are part of the core and cannot be extensions`);
    } else if (top === 'kit') {
      if (d.type !== 'kit' && d.type !== 'sounds') err(f, 'type', 'content/kit holds kit and sounds files only');
      if (d.type === 'sounds' && d.creator !== f.rel.split('/')[1]) err(f, 'creator', `the sounds file under content/kit/${f.rel.split('/')[1]}/ must have creator "${f.rel.split('/')[1]}"`);
    } else {
      err(f, '', 'content files go under content/core, content/extensions/<your handle>/ or content/kit');
    }
    if (d.type === 'kit' && top !== 'kit') err(f, 'type', 'kit files go under content/kit/<creator>/');
    if (d.type === 'sounds' && top !== 'kit') err(f, 'type', 'sounds files go under content/kit/<creator>/');
    if (!d.id.startsWith(`${d.creator}/`)) err(f, 'id', `ids start with your creator handle: "${d.creator}/..."`);
    if (origin[d.id]) err(f, 'id', `"${d.id}" is already used by ${origin[d.id]}`);
    origin[d.id] = file;

    for (const [i, item] of (d.items ?? []).entries()) {
      if (!item.id.startsWith(`${d.creator}/`)) err(f, `items.${i}.id`, `item ids start with "${d.creator}/"`);
      if (items[item.id]) err(f, `items.${i}.id`, `item "${item.id}" is already defined in ${items[item.id]!.file}`);
      items[item.id] = { ...item, creator: d.creator, file };
    }
    for (const [i, c] of (d.classes ?? []).entries()) {
      if (!c.id.startsWith(`${d.creator}/`)) err(f, `classes.${i}.id`, `class ids start with "${d.creator}/"`);
      if (classes[c.id]) err(f, `classes.${i}.id`, `class "${c.id}" is already defined in ${classes[c.id]!.file}`);
      classes[c.id] = { ...c, creator: d.creator, file };
    }
    if (d.type !== 'creator' && d.type !== 'sounds') credits.push({ id: d.id, type: d.type, title: d.title, creator: d.creator, file, ai_tools: d.ai_tools ?? [] });

    // a treasure file is a dig spot or a searchable, never both and never neither
    if (d.type === 'treasure' && (d.dig === undefined) === (d.search === undefined)) {
      err(f, d.dig === undefined ? 'dig' : 'search', 'a treasure file carries "dig" (a spot to dig) or "search" (a thing to search), one of them');
      continue;
    }
    const searchable = d.type === 'treasure' && d.search !== undefined && d.dig === undefined;
    const body = (d as unknown as Record<string, unknown>)[searchable ? 'search' : (BODY_OF[d.type] ?? '')];
    const meta = { id: d.id, creator: d.creator, title: d.title, file, ...(d.ai_tools ? { ai_tools: d.ai_tools } : {}) };
    const key = searchable ? 'searchables' : KEY_OF[d.type];
    if (key) {
      records[key][d.id] = { ...meta, ...(body as object) };
    } else if (d.type === 'template') {
      templates.push({ ...meta, ...d.template });
    } else if (d.type === 'creator') {
      if (d.id !== `${d.creator}/profile`) err(f, 'id', `a creator profile has the id "${d.creator}/profile"`);
      if (creators[d.creator]) err(f, '', `"${d.creator}" already has a profile`);
      creators[d.creator] = d.profile;
    } else if (d.type === 'params') {
      if (params) err(f, '', 'there is more than one params file');
      params = flattenParams(d.params);
    } else if (d.type === 'map') {
      if (map) err(f, '', 'there is more than one map file (a second region comes later)');
      map = { ...meta, ...d.map };
    } else if ((d as { type: string }).type === 'chunk') {
      // a chunk is not in the bundle yet (NEXT section 19 b streams it); its shape is checked here all the same
      for (const p of chunkProblems((d as unknown as ChunkFile).chunk)) err(f, p.where, p.message);
    } else if (d.type === 'story') {
      // a story is the generator's input (tools/src/gen); the chunks it writes are the content, the story itself is not in the bundle
    } else if (d.type === 'sounds') {
      // what each drawn kind sounds like is read by `pnpm check` alone (tools/src/sound); the game does not load it
    } else if (d.type === 'kit') {
      kitFiles[d.id] = toRepoPath(f.abs);
      kits[d.id] = {
        dir: dirname(f.abs),
        rel: toRepoPath(dirname(f.abs)),
        sprites: Object.fromEntries(
          Object.entries(d.kit.sprites).map(([name, s]) => [
            name,
            {
              file: s.file,
              w: s.w,
              h: s.h,
              frames: s.frames ?? 1,
              ...(s.cols === undefined ? {} : { cols: s.cols }),
              density: s.density ?? 1,
              ...(s.grip ? { grip: s.grip } : {}),
              ...(s.ramps ? { ramps: s.ramps } : {}),
              ...(s.stride ? { stride: { travel_mpx: s.stride.travel_mpx, anchor: [s.stride.anchor[0], s.stride.anchor[1]] as [number, number] } } : {}),
              ...(s.clip ? { clip: { ...s.clip, anchor: [s.clip.anchor[0], s.clip.anchor[1]] as [number, number], ...(s.clip.hand === undefined ? {} : { hand: s.clip.hand.map((h) => [h[0], h[1]] as [number, number]) }) } } : {}),
              ...(s.creature_clip ? { creature_clip: { creature: s.creature_clip.creature, view: s.creature_clip.view, verb: s.creature_clip.verb, frame_ms: s.creature_clip.frame_ms, ...(s.creature_clip.lead === undefined ? {} : { lead: s.creature_clip.lead }), anchor: [s.creature_clip.anchor[0], s.creature_clip.anchor[1]] as [number, number], ...(s.creature_clip.fit_permille === undefined ? {} : { fit_permille: s.creature_clip.fit_permille }), ...(s.creature_clip.root_dx === undefined ? {} : { root_dx: s.creature_clip.root_dx }), ...(s.creature_clip.phase_ms === undefined ? {} : { phase_ms: { tell: [s.creature_clip.phase_ms.tell[0], s.creature_clip.phase_ms.tell[1]] as [number, number], strike: s.creature_clip.phase_ms.strike, recover: s.creature_clip.phase_ms.recover } }), ...(s.creature_clip.head === undefined ? {} : { head: [s.creature_clip.head[0], s.creature_clip.head[1]] as [number, number] }) } } : {}),
              ...(s.still_of === undefined ? {} : { still_of: s.still_of }),
              ...(s.sign_pivot ? { sign_pivot: s.sign_pivot } : {}),
              ...(s.emitters ? { emitters: s.emitters.map((e) => ({ row: e.row, at: [e.at[0], e.at[1]] as [number, number], foot: e.foot })) } : {}),
              // read by the scale check (tools/src/kit/scale.ts); the bundle does not carry it
              ...(s.scale === undefined ? {} : { scale: s.scale }),
              // read by the hole check (tools/src/kit/holes.ts) to name the re-import; the bundle does not carry it
              ...(s.source === undefined ? {} : { source: s.source }),
            },
          ]),
        ),
        ...(d.kit.palette ? { palette: d.kit.palette } : {}),
        ...(d.kit.ramps ? { ramps: d.kit.ramps } : {}),
      };
    }
  }

  if (!params) err('content/core/params.json', '', 'the params file is missing');
  if (!map) err('content/core/map.json', '', 'the map file is missing');
  if (!params || !map) return { bundle: undefined, issues, kits, origin };

  const sprites: Record<string, SpriteInfo> = {};
  for (const [kitId, kit] of Object.entries(kits)) {
    for (const [name, s] of Object.entries(kit.sprites)) {
      if (s.sign_pivot && (!name.startsWith('props/') || s.frames !== 1 || s.sign_pivot[0] > s.w || s.sign_pivot[1] > s.h)) {
        err(kitFiles[kitId]!, `kit.sprites.${name}.sign_pivot`, 'the pivot must lie within a single-frame prop');
      }
      // `clip`, `creature_clip` and `still_of` ride on the entry for the client (game/src/clips.ts reads them); the kernel's SpriteInfo does not name them
      // `normal`: the sheet's normal map is there for the lights (game/src/normal-maps.ts); pnpm check refuses a covered sprite without a current one
      const normal = normalsCover(kitId, name) && existsSync(join(kit.dir, normalFileOf(s.file)));
      // `emissive`: the mask of the pixels that are a light themselves (tools/src/kit/emissive.ts), found by its file as the normal map is
      // (a file that is another sprite's picture is that sprite, never a mask: `tiles/shore_e` is the shore's east edge)
      const emissive = !Object.values(kit.sprites).some((x) => x.file === emissiveFileOf(s.file)) && existsSync(join(kit.dir, emissiveFileOf(s.file)));
      sprites[`${kitId}:${name}`] = {
        ...(s.sign_pivot ? { sign_pivot: s.sign_pivot } : {}),
        ...(normal ? { normal: true as const } : {}), ...(emissive ? { emissive: true as const } : {}), ...(s.emitters ? { emitters: s.emitters } : {}), ...(s.grip ? { grip: s.grip } : {}), url: `kit/${kitId}/${s.file}`, w: s.w, h: s.h, frames: s.frames, ...(s.cols === undefined ? {} : { cols: s.cols }), density: s.density, ...(s.stride ? { stride: s.stride } : {}), ...(s.clip ? { clip: s.clip } : {}), ...(s.creature_clip ? { creature_clip: s.creature_clip } : {}), ...(s.still_of === undefined ? {} : { still_of: s.still_of }) };
      if (s.grip && (s.grip.point[0] >= s.w || s.grip.point[1] >= s.h)) {
        issues.push({ file: kitFiles[kitId]!, where: `kit.sprites.${name}.grip.point`, message: 'the grip point must be inside the picture', level: 'error' });
      }
    }
  }

  // a clip is found by verb + race + view + look (game/src/clips.ts); each lookup has its own sequence of takes
  const clipAt = new Map<string, string>();
  for (const [kitId, kit] of Object.entries(kits)) {
    for (const [name, s] of Object.entries(kit.sprites)) {
      if (!s.clip) continue;
      const where = `kit.sprites.${name}.clip`;
      const file = kitFiles[kitId]!;
      if (!records.races[s.clip.race]) issues.push({ file, where: `${where}.race`, message: `"${s.clip.race}" is not a race`, level: 'error' });
      // a hand is one point a frame from the first: more points than frames would name frames the clip does not have
      if (s.clip.hand && s.clip.hand.length > s.frames) {
        issues.push({ file, where: `${where}.hand`, message: `${s.clip.hand.length} hand points for ${s.frames} frames: a hand is at most one point a frame`, level: 'error' });
      }
      // a hidden frame still has its point, where a light in the hand stays
      const beyond = s.clip.hand_hidden?.find((frame) => frame >= (s.clip!.hand?.length ?? 0));
      if (beyond !== undefined) {
        issues.push({ file, where: `${where}.hand_hidden`, message: `frame ${beyond} has no hand point: a hidden frame is one of the hand's`, level: 'error' });
      }
      if (s.clip.hand_tool) {
        if (s.clip.hand_tool.length !== s.frames || s.clip.hand?.length !== s.frames) {
          issues.push({ file, where: `${where}.hand_tool`, message: 'a tool track needs one hand point and one angle and layer per frame', level: 'error' });
        } else if (s.clip.hand.some(([x, y]) => x >= s.w || y >= s.h)) {
          issues.push({ file, where: `${where}.hand`, message: 'each tool hand point must be inside its frame', level: 'error' });
        }
      }
      if (s.clip.lead !== undefined && s.clip.lead >= s.frames) {
        issues.push({ file, where: `${where}.lead`, message: `a lead of ${s.clip.lead} leaves no frame to loop: it is less than the sheet's ${s.frames} frames`, level: 'error' });
      }
      const look = s.clip.look_sprite ? ` for ${s.clip.look_sprite}` : '';
      const lookup = `${s.clip.verb} ${s.clip.race} ${s.clip.view}${look} take ${s.clip.take ?? 1}`;
      const other = clipAt.get(lookup);
      if (other) issues.push({ file, where, message: `${other} already plays ${lookup}: a clip take is one sheet for one verb, race, view and look`, level: 'error' });
      else clipAt.set(lookup, `${kitId}:${name}`);
    }
  }
  // a later take is a variant of a first one: a take with no first take would play on its own, and a gap (take 3 with no take 2) is a sheet that went missing
  for (const lookup of clipAt.keys()) {
    const m = / take (\d+)$/.exec(lookup);
    const n = Number(m![1]);
    if (n > 1 && !clipAt.has(lookup.replace(/ take \d+$/, ` take ${n - 1}`))) {
      const [kitId, name] = clipAt.get(lookup)!.split(':') as [string, string];
      issues.push({ file: kitFiles[kitId]!, where: `kit.sprites.${name}.clip.take`, message: `${lookup} has no take ${n - 1}: takes run from the first with no gap`, level: 'error' });
    }
  }

  // a creature clip is found by creature + verb + view (game/src/clips.ts): the creature is a kind of the map, and two sheets for one lookup would leave the world to guess
  const creatureClipAt = new Map<string, string>();
  const kindIds = new Set(Object.keys(map.creatures?.kinds ?? {}));
  for (const [kitId, kit] of Object.entries(kits)) {
    for (const [name, s] of Object.entries(kit.sprites)) {
      const file = kitFiles[kitId]!;
      if (s.still_of !== undefined && !kindIds.has(s.still_of)) {
        issues.push({ file, where: `kit.sprites.${name}.still_of`, message: `"${s.still_of}" is not a creature kind of the map (map.creatures.kinds)`, level: 'error' });
      }
      const c = s.creature_clip;
      if (!c) continue;
      const where = `kit.sprites.${name}.creature_clip`;
      if (!kindIds.has(c.creature)) issues.push({ file, where: `${where}.creature`, message: `"${c.creature}" is not a creature kind of the map (map.creatures.kinds)`, level: 'error' });
      if (s.clip) issues.push({ file, where, message: 'a sheet is a character clip or a creature clip, not both', level: 'error' });
      if (c.lead !== undefined && c.lead >= s.frames) issues.push({ file, where: `${where}.lead`, message: `a lead of ${c.lead} leaves no frame to loop: it is less than the sheet's ${s.frames} frames`, level: 'error' });
      if (c.head && (c.head[0] >= s.w || c.head[1] >= s.h)) issues.push({ file, where: `${where}.head`, message: `the head point ${c.head.join(',')} is outside the ${s.w} x ${s.h} frame`, level: 'error' });
      if (c.anchor[0] >= s.w || c.anchor[1] >= s.h) issues.push({ file, where: `${where}.anchor`, message: `the ground point ${c.anchor.join(',')} is outside the ${s.w} x ${s.h} frame`, level: 'error' });
      const lookup = `${c.verb} ${c.creature} ${c.view}`;
      const other = creatureClipAt.get(lookup);
      if (other) issues.push({ file, where, message: `${other} already plays ${lookup}: a creature clip is one sheet for one verb, creature and view`, level: 'error' });
      else creatureClipAt.set(lookup, `${kitId}:${name}`);
    }
  }

  const r = records as unknown as Pick<Bundle, RecordKey>;
  // one profession per gathering verb; the one craft verb has a profession per station family
  // (DECISIONS.md, 2026-10-09), and the check reports a station worked twice
  const verbs = { gather: '', fell: '', dig: '', fish: '', craft: '' };
  const stations: Record<string, string> = {};
  const crafters: string[] = [];
  for (const id of Object.keys(r.professions).sort()) {
    const pr = r.professions[id]!;
    if (pr.verb === 'craft') {
      crafters.push(id);
      for (const station of pr.stations ?? []) stations[station] ??= id;
    } else if (verbs[pr.verb]) err(origin[id]!, 'profession.verb', `"${pr.verb}" is already trained by ${verbs[pr.verb]}`);
    else verbs[pr.verb] = id;
  }
  // the craft verb's own profession is the one at the fire, where crafting starts
  verbs.craft = stations.fire ?? crafters[0] ?? '';
  for (const v of Object.keys(verbs) as (keyof typeof verbs)[]) {
    if (!verbs[v]) err('content/core', '', `no profession trains "${v}"`);
  }

  expandTemplates(templates, { params, items, classes, recipes: r.recipes }, origin, issues);

  const content = { params, items, classes, ...r, map, sprites, verbs, stations, credits };
  const tag = hashText(canonical(content));
  const instances = layoutInstances(map, r.resources, r.treasures);
  // the map goes in for the hunted kinds, the fifth source (docs/design/HUNTING.md section 9)
  const { values, made } = computeValues({ params, items, resources: r.resources, treasures: r.treasures, recipes: r.recipes, reactions: r.reactions, map });
  // an offer left without a price takes the R8 floor from the value just solved: no price is typed by hand
  const shops = fillShopPrices(content.shops as unknown as Record<string, Meta & Shop>, values, params, origin, issues);
  const bundle: Bundle = { format: 1, tag, ...content, shops, instances, values, made, creators, board };
  checkReferences(bundle, origin, issues);
  return { bundle, issues, kits, origin };
}

/** Gives each shop offer with no `price_mg` the lowest price R8 allows, `r` times the item's value; an item with no value stays an error. */
export function fillShopPrices(
  shops: Record<string, Meta & Shop>,
  values: Bundle['values'],
  params: Params,
  origin: Record<string, string>,
  issues: Issue[],
): Bundle['shops'] {
  const out: Bundle['shops'] = {};
  for (const [id, s] of Object.entries(shops)) {
    const sells = s.sells.map((o, i): { item: string; price_mg: number } => {
      if (o.price_mg !== undefined) return { item: o.item, price_mg: o.price_mg };
      const v = values[o.item];
      if (v === undefined) {
        issues.push({
          file: origin[id] ?? 'content',
          where: `shop.sells.${i}.price_mg`,
          message: `${o.item} has no value, so its price cannot be left out: write a price_mg`,
          level: 'error',
        });
        return { item: o.item, price_mg: 1 };
      }
      const price = minChargeFor(params, v);
      if (price > SHOP_PRICE_MAX_MG) {
        issues.push({
          file: origin[id] ?? 'content',
          where: `shop.sells.${i}.price_mg`,
          message: `${o.item} would be priced ${price} mg at the R8 floor, over the ${SHOP_PRICE_MAX_MG} mg a shop price may carry`,
          level: 'error',
        });
        return { item: o.item, price_mg: SHOP_PRICE_MAX_MG };
      }
      return { item: o.item, price_mg: price };
    });
    out[id] = { ...s, sells };
  }
  return out;
}

type TemplateDef = Meta & Template;

/**
 * Whether an item of class `cls` fits an input that asks for class `want`.
 * A base class takes its own items and every class declared under it; a
 * declared class takes only its own items.
 */
export function classFits(classes: Record<string, ClassInfo>, cls: string | undefined, want: string): boolean {
  if (cls === undefined) return false;
  if (cls === want) return true;
  return (BASE_CLASSES as readonly string[]).includes(want) && classes[cls]?.base === want;
}

/**
 * Recipe templates (DECISIONS.md, 2026-10-09): each becomes one concrete
 * recipe for every combination of items that fit its class inputs, in id
 * order, so the kernel and the value table see concrete recipes only. A
 * template that would make more than `template_max_recipes` makes none.
 */
function expandTemplates(
  templates: TemplateDef[],
  world: { params: Params; items: Record<string, ItemInfo>; classes: Record<string, ClassInfo>; recipes: Record<string, RecipeDef> },
  origin: Record<string, string>,
  issues: Issue[],
): void {
  const { params, items, classes, recipes } = world;
  const ids = Object.keys(items).sort();
  for (const t of [...templates].sort((x, y) => (x.id < y.id ? -1 : 1))) {
    const err = (where: string, message: string) => issues.push({ file: t.file, where, message, level: 'error' });
    if (!t.inputs.some((input) => 'class' in input)) {
      err('template.inputs', 'no input names a class: write a recipe instead of a template');
      continue;
    }
    const choices = t.inputs.map((input, i) => {
      if (!('class' in input)) return [input.item];
      const fit = ids.filter((id) => {
        const it = items[id]!;
        return (
          classFits(classes, it.class, input.class) &&
          (input.family === undefined || it.family === input.family) &&
          (it.tier ?? 1) >= input.min_tier &&
          // a grade asked for takes that grade or finer (HUNTING section 5); a plain good is grade 1
          (it.grade?.step ?? 1) >= (input.min_grade ?? 1)
        );
      });
      if (fit.length === 0) {
        const family = input.family === undefined ? '' : ` and family "${input.family}"`;
        err(`template.inputs.${i}`, `no item of class "${input.class}"${family} at tier ${input.min_tier} or above`);
      }
      return fit;
    });
    if (choices.some((c) => c.length === 0)) continue;
    const count = choices.reduce((n, c) => n * c.length, 1);
    if (count > params.template_max_recipes) {
      err(
        'template.inputs',
        `fits ${count} combinations, more than template_max_recipes (${params.template_max_recipes}): name a family, a narrower class or a higher min_tier`,
      );
      continue;
    }
    let combos: string[][] = [[]];
    for (const c of choices) combos = combos.flatMap((combo) => c.map((id) => [...combo, id]));
    for (const combo of combos) {
      const picked = combo.filter((_, i) => 'class' in t.inputs[i]!);
      // "+" is outside the id alphabet, so no two templates or item lists can make the same id
      const id = `${t.id}+${picked.join('+')}`;
      if (origin[id]) {
        err('template', `makes the recipe "${id}", an id already used by ${origin[id]}`);
        continue;
      }
      const inputs: { item: string; qty: number }[] = [];
      combo.forEach((item, i) => {
        const same = inputs.find((s) => s.item === item);
        if (same) same.qty += t.inputs[i]!.qty;
        else inputs.push({ item, qty: t.inputs[i]!.qty });
      });
      origin[id] = t.file;
      recipes[id] = {
        id,
        creator: t.creator,
        title: `${t.title} (${picked.map((item) => items[item]!.name).join(', ')})`,
        file: t.file,
        ...(t.ai_tools ? { ai_tools: t.ai_tools } : {}),
        station: t.station,
        active_ms: t.active_ms,
        level: t.level,
        ...(t.profession ? { profession: t.profession } : {}),
        inputs,
        outputs: t.outputs.map((o) => ({ ...o })),
        ...(t.miss ? { miss: structuredClone(t.miss) } : {}),
        known: 'start',
        template: t.id,
      };
    }
  }
}

function checkReferences(b: Bundle, origin: Record<string, string>, issues: Issue[]): void {
  const err = (id: string, where: string, message: string) =>
    issues.push({ file: origin[id] ?? b.items[id]?.file ?? 'content', where, message, level: 'error' });
  const warn = (id: string, where: string, message: string) => issues.push({ file: origin[id] ?? 'content', where, message, level: 'warning' });
  const item = (owner: string, where: string, id: string) => {
    if (!b.items[id]) err(owner, where, `no item "${id}" exists`);
  };
  const sprite = (owner: string, where: string, ref: string) => {
    if (!b.sprites[ref]) err(owner, where, `no sprite "${ref}" in any kit: list it under kit.sprites in content/kit/${ref.split('/')[0]}/kit.json (docs/creators/README.md, "Your own art")`);
  };
  const slotFill: Record<string, string[]> = {};
  const place = (owner: string, type: string, slotId: string) => {
    const slot = b.map.slots.find((s) => s.id === slotId);
    if (!slot) return err(owner, 'place.slot', `no slot "${slotId}" on the map`);
    const allowed = SLOT_KINDS_FOR[type] ?? [];
    if (!allowed.includes(slot.kind)) err(owner, 'place.slot', `"${slotId}" is a ${slot.kind} slot; a ${type} needs one of: ${allowed.join(', ')}`);
    if (slot.reserved !== undefined) err(owner, 'place.slot', `"${slotId}" is reserved: ${slot.reserved}`);
    (slotFill[slotId] ??= []).push(owner);
  };

  for (const [id, it] of Object.entries(b.items)) {
    sprite(id, 'sprite', it.sprite);
    if (it.class !== undefined && !(BASE_CLASSES as readonly string[]).includes(it.class) && !b.classes[it.class]) {
      err(id, 'class', `no class "${it.class}": use a base class (${BASE_CLASSES.join(', ')}) or declare it under "classes"`);
    }
    if (it.fragment && !b.recipes[it.fragment.unlocks]) err(id, 'fragment.unlocks', `no recipe "${it.fragment.unlocks}"`);
    if (it.kind === 'food' && !it.food) err(id, 'food', 'a food item needs "food": { "satiety": n }');
    if (it.food && it.food.satiety === 0 && it.food.hurt === undefined) err(id, 'food', 'a food feeds ("satiety" above 0) or hurts ("hurt"): this one does neither');
    // a weapon-only hand is an item of kind "tool" with a weapon block in place of the tool block (WEAPONS 1)
    if (it.kind === 'tool' && !it.tool && !it.weapon) err(id, 'tool', 'a tool item needs "tool": { kind, tier }, and "uses" when it wears out');
    if (it.wear?.req && !b.professions[it.wear.req.school]) err(id, 'wear.req.school', `no profession "${it.wear.req.school}"`);
    if (it.kind === 'fragment' && !it.fragment) err(id, 'fragment', 'a fragment item needs "fragment": { "unlocks": recipe id }');
  }
  for (const [id, res] of Object.entries(b.resources)) {
    item(id, 'node.output', res.output);
    if (res.growth_days !== undefined && (res.tool !== 'axe' || !res.sprite_empty || res.growth?.length !== 2)) {
      err(id, 'node.growth_days', 'a growing tree needs an axe, a stump and two young drawings');
    }
    if (res.young_adult) {
      if (res.growth_days === undefined) err(id, 'node.young_adult', 'young adults need a growth period');
      const { yields, from_permille } = res.young_adult;
      if (yields.length > 1000 - from_permille || yields.some((qty, i) => qty >= res.yield || (i > 0 && qty <= yields[i - 1]!))) {
        err(id, 'node.young_adult.yields', 'each age must have its own increasing yield below the full-grown yield');
      }
    }
    if (res.find) item(id, 'node.find.item', res.find.item);
    sprite(id, 'node.sprite', res.sprite);
    res.sprite_more?.forEach((d, i) => {
      const where = `node.sprite_more.${i}`;
      sprite(id, where, d);
      if (d === res.sprite || res.sprite_more!.indexOf(d) < i) return err(id, where, `"${d}" is already a drawing of this node: name each picture once, "sprite" is the first of them`);
      // a picture is known by its node (nodedrawing.ts): one that is also a stage, another node's look, a camp part or a mended thing would answer for two
      const other = [
        ...Object.values(b.resources).map((o) => ({ id: o.id, looks: [...emptiesOf(o), ...(o.growth ?? []), ...(o.sprite === res.sprite ? [] : drawingsOf(o))] })),
        ...Object.values(b.camps).map((c) => ({ id: c.id, looks: [c.sprite] })),
        ...Object.values(b.restores).map((r) => ({ id: r.id, looks: [r.before, r.after] })),
      ].find((o) => o.looks.includes(d));
      if (other) return err(id, where, `"${d}" is already the look of "${other.id}": a further drawing belongs to one node, and is no stump or young stage`);
      // a node is turned by its first drawing's rule, so a picture lit another way would stand with its light on the wrong side
      const [own, first] = [d, res.sprite].map((ref) => litSide(ref.split('/').pop()!));
      if (own !== undefined && first !== undefined && own !== first) err(id, where, `"${d}" is lit another way than "${res.sprite}" (game/src/plantlook.ts): a further drawing takes its light from the same side as the first`);
    });
    if (res.sprite_hours) {
      sprite(id, 'node.sprite_hours', res.sprite_hours);
      if (!res.hours) err(id, 'node.sprite_hours', 'a sheet that opens with the hour needs "hours": without them the node is always open');
      const sheet = b.sprites[res.sprite_hours];
      if (sheet && (sheet.frames ?? 1) < 2) err(id, 'node.sprite_hours', `"${res.sprite_hours}" has one frame: the sheet holds the closed one first and the open one last`);
    }
    if (res.sprite_empty) sprite(id, 'node.sprite_empty', res.sprite_empty);
    if (res.sprite_empty_more) {
      const [want, have] = [res.sprite_more?.length ?? 0, res.sprite_empty_more.length];
      if (!res.sprite_empty) err(id, 'node.sprite_empty_more', 'the gathered pictures of the further drawings come after "sprite_empty": name the first drawing\'s one first');
      if (want !== have) err(id, 'node.sprite_empty_more', `${have} gathered picture(s) for ${want} further drawing(s): name one for each entry of "sprite_more", in the same order`);
    }
    res.sprite_empty_more?.forEach((e, i) => {
      const where = `node.sprite_empty_more.${i}`;
      sprite(id, where, e);
      if (e === res.sprite_empty) return;
      // known by its node's first gathered picture (nodedrawing.ts), so it may be no other look
      const other = [
        ...Object.values(b.resources).map((o) => ({ id: o.id, looks: [...drawingsOf(o), ...(o.growth ?? []), ...(o.sprite_empty === res.sprite_empty ? [] : emptiesOf(o))] })),
        ...Object.values(b.camps).map((c) => ({ id: c.id, looks: [c.sprite] })),
        ...Object.values(b.restores).map((r) => ({ id: r.id, looks: [r.before, r.after] })),
      ].find((o) => o.looks.includes(e));
      if (other) err(id, where, `"${e}" is already the look of "${other.id}": a gathered picture belongs to one node, and is no standing drawing or young stage`);
      const [own, first] = [e, res.sprite_empty ?? e].map((ref) => litSide(ref.split('/').pop()!));
      if (own !== undefined && first !== undefined && own !== first) err(id, where, `"${e}" is lit another way than "${res.sprite_empty}" (game/src/plantlook.ts): a gathered picture takes its light from the same side as the first`);
    });
    res.growth?.forEach((g, i) => sprite(id, `node.growth.${i}`, g));
    if (res.growth && !res.sprite_empty) err(id, 'node.growth', 'growth stages come after "sprite_empty": name the stump or the bare ground first');
    res.opens_after?.forEach((w, i) => {
      if (!b.quests[w.quest]) err(id, `node.opens_after.${i}.quest`, `no quest "${w.quest}"`);
    });
    // one wait per wake pocket: a character is offered at most one of the quests, so the refusal has one line
    for (const pocket of Object.keys(b.pockets)) {
      const offered = (res.opens_after ?? []).filter((w) => {
        const q = b.quests[w.quest];
        return q !== undefined && (q.pocket === undefined || q.pocket === pocket);
      });
      if (offered.length > 1) err(id, 'node.opens_after', `${offered.map((w) => w.quest).join(' and ')} are both offered to ${pocket}: a node waits for one quest per wake pocket`);
    }
    place(id, 'resource', res.place.slot);
    for (const extra of res.place.scatter ?? []) place(id, 'resource', extra);
  }
  for (const [id, t] of Object.entries(b.treasures)) {
    t.finds.forEach((f, i) => item(id, `dig.finds.${i}.item`, f.item));
    const chance = t.finds.reduce((n, f) => n + f.chance_pct, 0);
    if (chance > 100) err(id, 'dig.finds', `chances add up to ${chance}%, at most 100%`);
    if (t.pocket !== undefined && !b.pockets[t.pocket]) err(id, 'dig.pocket', `no wake pocket "${t.pocket}"`);
    place(id, 'treasure', t.place.slot);
  }
  for (const [id, sr] of Object.entries(b.searchables)) {
    sr.rows.forEach((row, i) => item(id, `search.rows.${i}.item`, row.item));
    const dup = sr.rows.find((row, i) => sr.rows.findIndex((o) => o.item === row.item) !== i);
    if (dup) err(id, 'search.rows', `"${dup.item}" is in the table twice: one row per item`);
    const { prop: propId, home: homeId, piece } = sr.place;
    if (piece !== undefined && homeId === undefined) err(id, 'search.place.piece', 'a piece belongs to a room: it goes only beside "home"');
    if (sr.once) sr.rows.forEach((row, i) => {
      if (row.chance_pct !== 100) err(id, `search.rows.${i}.chance_pct`, 'a find that comes once is drawn once: under 100 some players would look and find nothing for good');
    });
    if ((propId === undefined) === (homeId === undefined)) {
      err(id, 'search.place', 'a searchable hangs on a map prop ("prop") or on a character\'s home ("home"), one of them');
    } else if (propId !== undefined) {
      const prop = b.map.props.find((p) => p.id === propId);
      if (!prop) err(id, 'search.place.prop', `no prop "${propId}" on the map: give a map prop that id`);
      else if (prop.hazard || prop.fire || prop.sign || prop.note !== undefined) err(id, 'search.place.prop', `"${propId}" already does something else (hazard, fire, sign or note): search a plain prop`);
      const other = Object.values(b.searchables).find((o) => o.id < id && o.place.prop === propId);
      if (other) err(id, 'search.place.prop', `"${propId}" is already searched through ${other.id}`);
    } else {
      if (!b.npcs[homeId!]?.home) err(id, 'search.place.home', `"${homeId}" is not a character with a home: give the id of an npc whose file has "home"`);
      const other = Object.values(b.searchables).find((o) => o.id < id && o.place.home === homeId && o.place.piece === piece);
      if (other) err(id, 'search.place.home', `the home of "${homeId}" already holds ${other.id}${piece === undefined ? '' : ` at its ${piece}`}: one searchable to a home and piece`);
    }
  }
  for (const [id, c] of Object.entries(b.recipes)) {
    c.inputs.forEach((s, i) => item(id, `recipe.inputs.${i}.item`, s.item));
    c.outputs.forEach((s, i) => item(id, `recipe.outputs.${i}.item`, s.item));
    if (c.profession && !b.professions[c.profession]) err(id, 'recipe.profession', `no profession "${c.profession}"`);
  }
  // a line that waits for the world names only things that exist (GRUNT S-1)
  const when = (owner: string, where: string, w: WhenDef) => {
    const named: [keyof WhenDef, string, (ref: string) => boolean][] = [
      ['done', 'quest', (r) => !!b.quests[r]],
      ['active', 'quest', (r) => !!b.quests[r]],
      ['not_done', 'quest', (r) => !!b.quests[r]],
      ['restored', 'restore', (r) => !!b.restores[r]],
      ['built', 'camp part', (r) => !!b.camps[r]],
      ['has', 'item', (r) => !!b.items[r]],
      ['visited', 'slot', (r) => b.map.slots.some((sl) => sl.id === r)],
      ['race', 'race', (r) => !!b.races[r]],
    ];
    for (const [key, kind, exists] of named) {
      const refs = w[key];
      if (!Array.isArray(refs)) continue;
      refs.forEach((r, i) => {
        if (!exists(r)) err(owner, `${where}.${key}.${i}`, `no ${kind} "${r}"`);
      });
    }
  };
  for (const [id, n] of Object.entries(b.npcs)) {
    sprite(id, 'npc.sprite', n.sprite);
    place(id, 'npc', n.place.slot);
    if (n.shop && !b.shops[n.shop]) err(id, 'npc.shop', `no shop "${n.shop}"`);
    if (n.treat) {
      item(id, 'npc.treat.item', n.treat.item);
      const dish = b.items[n.treat.item];
      if (dish && (dish.kind !== 'food' || !dish.food || dish.food.satiety < 1 || (dish.food.hurt ?? 0) > 0)) err(id, 'npc.treat.item', `"${n.treat.item}" is no dish that heals: a free dish is a food, and never one that hurts`);
    }
    if (n.home) {
      if (n.home.when) when(id, 'npc.home.when', n.home.when);
      // the line fits one box (G14)
      if (n.home.note !== undefined && [...n.home.note].length > HOME_NOTE_MAX) err(id, 'npc.home.note', `the note is ${[...n.home.note].length} characters: at most ${HOME_NOTE_MAX} (one box, G14)`);
      const hours = n.home.hours;
      if (hours && hours[0] === hours[1]) err(id, 'npc.home.hours', `from ${hours[0]} to ${hours[1]} is no time at all: leave "hours" out for 20 to 5`);
      // nobody is seen to change place with no walk: a home waits for its owner's three walk sheets and their pace (public #1521)
      const missing = walkMissing(n.sprite, (ref) => b.sprites[ref] !== undefined);
      if (missing.length > 0) (WALK_AWAITED.has(id) ? warn : err)(id, 'npc.home', `they have no walk to their door yet, missing: ${missing.join(', ')}`);
      else if (WALK_AWAITED.has(id)) err(id, 'npc.home', 'their walk is in the kit: take them off WALK_AWAITED (tools/src/assemble.ts)');
      const [hx, hy] = n.home.door;
      if (hx >= b.map.width || hy + 1 >= b.map.height) err(id, 'npc.home.door', `the door (${hx}, ${hy}) and the step below it must lie on the map`);
      // inside, the session keeps the player on the step, and the kernel takes and gives work beside the owner's place (checkAt): the step has to be there
      const own = npcTile(b, id);
      if (own && (Math.abs(own[0] - hx) > 1 || Math.abs(own[1] - (hy + 1)) > 1)) err(id, 'npc.home.door', `the step (${hx}, ${hy + 1}) is not beside their place (${own[0]}, ${own[1]}): work could not be given or taken inside`);
      if (n.shop && b.shops[n.shop]?.interior) err(id, 'npc.home', 'a character with a shop to walk into has the shop for a room; a home is a second room: not built');
      // one door, one room: no two doors on a tile (a shop keeper's place is their door, a home's door is its own tile)
      for (const [other, o] of Object.entries(b.npcs)) {
        if (other === id) continue;
        const at = o.home ? o.home.door : o.shop && b.shops[o.shop]?.interior ? npcTile(b, other) : undefined;
        if (at && at[0] === hx && at[1] === hy) err(id, 'npc.home.door', `the tile (${hx}, ${hy}) is already the door of "${other}"`);
      }
    }
    (n.remarks ?? []).forEach((r, i) => when(id, `npc.remarks.${i}.when`, r.when));
    (n.topics ?? []).forEach((t, i) => {
      if (t.when) when(id, `npc.topics.${i}.when`, t.when);
    });
  }
  for (const [id, s] of Object.entries(b.shops)) s.sells.forEach((o, i) => item(id, `shop.sells.${i}.item`, o.item));
  const findable = findableItems(b);
  const groundRule = (id: string, w: string, s: { item: string; instead?: string }) => {
    for (const [pid, p] of Object.entries(b.pockets)) {
      const ground = p.ground.map((g) => g.item);
      if (!ground.includes(s.item)) continue;
      if (s.instead === undefined) err(id, w, `the wake pocket "${pid}" lays "${s.item}" on the ground: name an item for it in "instead"`);
      else if (ground.includes(s.instead)) err(id, `${w}.instead`, `the wake pocket "${pid}" lays "${s.instead}" on the ground too`);
    }
  };
  const propIds = new Set(b.map.props.flatMap((p) => (p.id === undefined ? [] : [p.id])));
  for (const [id, q] of Object.entries(b.quests)) {
    if (q.giver && !b.npcs[q.giver]) err(id, 'quest.giver', `no npc "${q.giver}"`);
    if (q.pocket !== undefined && !b.pockets[q.pocket]) err(id, 'quest.pocket', `no wake pocket "${q.pocket}"`);
    (q.talk?.variants ?? []).forEach((v, i) => when(id, `quest.talk.variants.${i}.when`, v.when));
    if (q.talk?.done_bitten && !q.talk.done) err(id, 'quest.talk.done_bitten', 'a line for a bitten hand-in needs the plain "done" line too: without it a hand-in with no bite says nothing');
    const gifts = q.pocket === undefined ? new Set<string>() : startFinds(b, q.pocket);
    (q.requires ?? []).forEach((r, i) => {
      if (!b.quests[r]) err(id, `quest.requires.${i}`, `no quest "${r}"`);
    });
    q.steps.forEach((st, i) => {
      const w = `quest.steps.${i}`;
      if (st.kind === 'bring') item(id, w, st.item);
      if (st.kind === 'make' && !b.recipes[st.recipe]) err(id, w, `no recipe "${st.recipe}"`);
      if (st.kind === 'restore' && !b.restores[st.restore]) err(id, w, `no restore "${st.restore}"`);
      if (st.kind === 'build' && !b.camps[st.camp]) err(id, w, `no camp part "${st.camp}"`);
      if (st.kind === 'visit' && !b.map.slots.some((s) => s.id === st.slot)) err(id, w, `no slot "${st.slot}"`);
      if (st.kind === 'find') {
        item(id, w, st.item);
        // a start's own first task may find the gift of its own spot
        if (b.items[st.item] && !findable.has(st.item) && !gifts.has(st.item)) {
          err(id, w, `"${st.item}" is sold, made or grows in more than one place: a find must be found, dug up or picked in one timed place`);
        }
      }
      if (st.kind === 'riddle') {
        st.props.forEach((p, j) => {
          if (!propIds.has(p)) err(id, `${w}.props.${j}`, `no map prop with id "${p}"`);
        });
        const a = st.answer;
        if (a.kind === 'dig' && !b.treasures[a.treasure]) err(id, `${w}.answer`, `no dig spot "${a.treasure}"`);
        if (a.kind === 'visit' && !b.map.slots.some((s) => s.id === a.slot)) err(id, `${w}.answer`, `no slot "${a.slot}"`);
      }
    });
    (q.reward.items ?? []).forEach((s, i) => {
      const w = `quest.reward.items.${i}`;
      item(id, w, s.item);
      if (s.instead !== undefined) item(id, `${w}.instead`, s.instead);
      // no reward repeats a pocket's tool: a character whose wake pocket lays the item on the ground gets `instead`, which that ground lacks
      groundRule(id, w, s);
    });
    (q.reward.recipes ?? []).forEach((rid, i) => {
      if (!b.recipes[rid]) err(id, `quest.reward.recipes.${i}`, `no recipe "${rid}"`);
    });
    (q.reward.opens ?? []).forEach((rid, i) => {
      if (!b.restores[rid]) err(id, `quest.reward.opens.${i}`, `no restore "${rid}"`);
    });
  }
  for (const [id, x] of Object.entries(b.expeditions)) {
    if (!b.map.slots.some((s) => s.id === x.place)) err(id, 'expedition.place', `no slot "${x.place}"`);
    if (!b.map.slots.some((s) => s.id === x.exit)) err(id, 'expedition.exit', `no slot "${x.exit}"`);
    if (!b.map.slots.some((s) => s.id === x.climax.slot)) err(id, 'expedition.climax.slot', `no slot "${x.climax.slot}"`);
    x.chain.forEach((qid, i) => {
      if (!b.quests[qid]) err(id, `expedition.chain.${i}`, `no quest "${qid}"`);
    });
    (x.reward.items ?? []).forEach((s, i) => {
      const w = `expedition.reward.items.${i}`;
      item(id, w, s.item);
      if (s.instead !== undefined) item(id, `${w}.instead`, s.instead);
      groundRule(id, w, s);
    });
    (x.reward.opens ?? []).forEach((rid, i) => {
      if (!b.restores[rid]) err(id, `expedition.reward.opens.${i}`, `no restore "${rid}"`);
    });
  }
  const exits = new Set((b.map.plan?.exits ?? []).map((x) => x.id));
  for (const [id, p] of Object.entries(b.passages)) {
    if (!exits.has(p.from)) err(id, 'passage.from', `no exit "${p.from}" in the map plan`);
    if (p.to !== undefined && !exits.has(p.to)) err(id, 'passage.to', `no exit "${p.to}" in the map plan`);
    if (p.fare) item(id, 'passage.fare.item', p.fare.item);
    (p.requires ?? []).forEach((r, i) => {
      if (!b.quests[r]) err(id, `passage.requires.${i}`, `no quest "${r}"`);
    });
    p.events.forEach((e, i) => {
      const w = `passage.events.${i}`;
      if (e.act.kind === 'bring') item(id, `${w}.act.item`, e.act.item);
      (e.reward.items ?? []).forEach((s, k) => {
        item(id, `${w}.reward.items.${k}`, s.item);
        if (s.instead !== undefined) item(id, `${w}.reward.items.${k}.instead`, s.instead);
      });
    });
  }
  const opened = new Set([
    ...Object.values(b.quests).flatMap((q) => q.reward.opens ?? []),
    ...Object.values(b.expeditions).flatMap((x) => x.reward.opens ?? []),
  ]);
  for (const [id, r] of Object.entries(b.restores)) {
    if (r.inputs.length === 0 && !r.work && !opened.has(id)) err(id, 'restore.inputs', 'no inputs and no quest opens it: it could never open');
    if (r.work) {
      if (r.inputs.length > 0) err(id, 'restore.work', 'a place opened by work asks for nothing: take out its inputs, or the work');
      const slot = b.map.slots.find((s) => s.id === r.place.slot);
      const seen = new Set<string>();
      r.work.stages.forEach((st, i) => {
        if (seen.has(st.id)) err(id, `restore.work.stages.${i}.id`, `"${st.id}" is named twice`);
        seen.add(st.id);
        if (slot && (st.x + st.w > slot.w || st.y + st.h > slot.h)) err(id, `restore.work.stages.${i}`, `"${st.id}" lies outside the slot "${slot.id}" (${slot.w} by ${slot.h} tiles)`);
      });
    }
    r.inputs.forEach((s, i) => item(id, `restore.inputs.${i}.item`, s.item));
    sprite(id, 'restore.before', r.before);
    sprite(id, 'restore.after', r.after);
    place(id, 'restore', r.place.slot);
  }
  for (const [id, c] of Object.entries(b.camps)) {
    c.inputs.forEach((s, i) => item(id, `camp.inputs.${i}.item`, s.item));
    sprite(id, 'camp.sprite', c.sprite);
    if (c.upgrades !== undefined && !b.camps[c.upgrades]) err(id, 'camp.upgrades', `no camp part "${c.upgrades}"`);
  }
  for (const [id, r] of Object.entries(b.races)) {
    sprite(id, 'race.sprite', r.sprite);
    if (r.sprite_alt) sprite(id, 'race.sprite_alt', r.sprite_alt);
    r.outfit?.forEach((k, i) => item(id, `race.outfit.${i}.item`, k.item));
    const named = r.body?.effects.map((e) => e.effect) ?? [];
    if (new Set(named).size !== named.length) err(id, 'race.body.effects', 'each body effect is named once');
    const total = Object.values(r.attributes).reduce((n, v) => n + v, 0);
    if (total !== RACE_POINTS) err(id, 'race.attributes', `attributes add up to ${total}; every race has exactly ${RACE_POINTS}`);
  }
  for (const [id, p] of Object.entries(b.pockets)) p.ground.forEach((k, i) => item(id, `pocket.ground.${i}.item`, k.item));
  for (const [slotId, owners] of Object.entries(slotFill)) {
    if (owners.length > 1) {
      const kind = b.map.slots.find((s) => s.id === slotId)?.kind;
      const free = b.map.slots.filter((s) => s.kind === kind && slotFill[s.id] === undefined && s.reserved === undefined).map((s) => s.id);
      const next =
        free.length > 0
          ? `; free ${kind} slots: ${free.join(', ')}`
          : `; no ${kind} slot is free: open a "Request for the valley" issue to ask for one`;
      for (const owner of owners) err(owner, 'place.slot', `slot "${slotId}" is taken by more than one extension: ${owners.join(', ')}${next}`);
    }
  }
  checkMap(b, origin, issues);
}

/** Every race gets the same number of attribute points: different, never better (DECISIONS.md, 2026-10-22: total 7 over six attributes). */
export const RACE_POINTS = 7;

function checkMap(b: Bundle, origin: Record<string, string>, issues: Issue[]): void {
  const m = b.map;
  const file = origin[m.id] ?? 'content/core/map.json';
  const err = (where: string, message: string) => issues.push({ file, where, message, level: 'error' });
  if (m.ground.length !== m.height) err('map.ground', `has ${m.ground.length} rows, the map is ${m.height} high`);
  m.ground.forEach((row, y) => {
    if (row.length !== m.width) err(`map.ground.${y}`, `row is ${row.length} wide, the map is ${m.width} wide`);
    for (const ch of new Set(row)) if (!m.legend[ch]) err(`map.ground.${y}`, `"${ch}" is not in the legend`);
  });
  if (m.levels) for (const p of levelsProblems(m.levels, m.ground, 'map.levels')) err(p.where, p.message);
  for (const [ch, tile] of Object.entries(m.legend)) {
    if (!b.sprites[tile.sprite]) err(`map.legend.${ch}`, `no sprite "${tile.sprite}"`);
  }
  const propIds = new Set<string>();
  m.props.forEach((p, i) => {
    if (!b.sprites[p.sprite]) err(`map.props.${i}`, `no sprite "${p.sprite}"`);
    if (p.x + p.w > m.width || p.y + p.h > m.height) err(`map.props.${i}`, 'reaches past the edge of the map');
    if (p.sign && !m.slots.some((s) => s.id === p.sign)) err(`map.props.${i}.sign`, `no slot "${p.sign}"`);
    if (p.id !== undefined) {
      if (propIds.has(p.id)) err(`map.props.${i}.id`, `prop id "${p.id}" is used twice`);
      propIds.add(p.id);
      if ((m.retired_fires ?? []).some((r) => r.id === p.id)) err(`map.props.${i}.id`, `"${p.id}" is a retired fire: a replay of an old log feeds it where it stood, so a prop never takes its id again`);
    }
  });
  const retiredSeen = new Set<string>();
  (m.retired_fires ?? []).forEach((r, i) => {
    if (retiredSeen.has(r.id)) err(`map.retired_fires.${i}.id`, `retired fire id "${r.id}" is listed twice`);
    retiredSeen.add(r.id);
    if (r.x >= m.width || r.y >= m.height) err(`map.retired_fires.${i}`, 'lies past the edge of the map');
  });
  const movedSeen = new Set<string>();
  (m.moved_nodes ?? []).forEach((r, i) => {
    const key = `${r.id} ${r.x},${r.y}`;
    if (movedSeen.has(key)) err(`map.moved_nodes.${i}`, `the old tile ${r.x},${r.y} of "${r.id}" is listed twice`);
    movedSeen.add(key);
    if (r.x >= m.width || r.y >= m.height) err(`map.moved_nodes.${i}`, 'lies past the edge of the map');
  });
  // a prop or a loose stone the map moved: the row names a thing that is there, and a tile it has left
  const movedThing = (where: string, seen: Set<string>, who: string, now: { x: number; y: number } | undefined, r: { x: number; y: number }) => {
    const key = `${who} ${r.x},${r.y}`;
    if (seen.has(key)) err(where, `the old tile ${r.x},${r.y} of ${who} is listed twice`);
    seen.add(key);
    if (!now) err(where, `there is no ${who} on the map`);
    else if (now.x === r.x && now.y === r.y) err(where, `${who} still stands on ${r.x},${r.y}: a row names a tile it has left`);
    if (r.x >= m.width || r.y >= m.height) err(where, 'lies past the edge of the map');
  };
  const movedProps = new Set<string>();
  (m.moved_props ?? []).forEach((r, i) => {
    movedThing(`map.moved_props.${i}`, movedProps, `prop "${r.id}"`, m.props.find((p) => p.id === r.id), r);
    if (!Object.values(b.searchables).some((s) => s.place.prop === r.id)) err(`map.moved_props.${i}.id`, `nothing is searched at "${r.id}": the row speaks to a logged search only`);
  });
  const movedPeople = new Set<string>();
  (m.moved_people ?? []).forEach((r, i) => {
    const where = `map.moved_people.${i}`;
    const npc = b.npcs[r.npc];
    const now = npcTile(b, r.npc);
    movedThing(where, movedPeople, `character "${r.npc}"`, now && { x: now[0], y: now[1] }, r);
    if (!r.door) return;
    if (!npc?.home) err(`${where}.door`, `"${r.npc}" has no home, so no door of it moved`);
    else if (npc.home.door[0] === r.door[0] && npc.home.door[1] === r.door[1]) err(`${where}.door`, `the door still stands on ${r.door[0]},${r.door[1]}: a row names a tile it has left`);
    if (r.door[0] >= m.width || r.door[1] >= m.height) err(`${where}.door`, 'lies past the edge of the map');
  });
  const movedStones = new Set<string>();
  (m.moved_stones ?? []).forEach((r, i) => movedThing(`map.moved_stones.${i}`, movedStones, `stone spot ${r.spot}`, m.stones?.spots[r.spot], r));
  for (const p of largeStoneProblems(b)) issues.push({ file, where: p.where, message: p.message, level: 'warning' });
  // the tiles a slot names for its nodes or dig spots: open ground of its own, one for each
  const shut = staticSolid(m);
  m.slots.forEach((slot, n) => {
    const at = `map.slots.${n}.tiles`;
    const mine = slot.tiles_for;
    if (mine !== undefined && !slot.tiles) return err(`${at}_for`, `"${slot.id}" says whose its tiles are, and names no tiles`);
    if (mine?.startsWith('core/')) return err(`${at}_for`, `"${mine}" is the core's: only an extension's node or treasure is named here`);
    if (!slot.tiles) return;
    // a slot that only takes one of a scattered node has one tile's work to give
    const fill = [...Object.values(b.resources), ...Object.values(b.treasures)]
      .flatMap((o) => [...(o.place.slot === slot.id ? [{ id: o.id, count: o.count }] : []), ...('scatter' in o.place ? (o.place.scatter ?? []) : []).filter((x) => x === slot.id).map(() => ({ id: o.id, count: 1 }))]);
    // tiles named for an extension's node wait while it is not here: the slot is any creator's then
    if (mine !== undefined && !fill.some((o) => o.id === mine)) {
      // its creator is here and the id is not in this slot: a slip or an old name, which would lay the node by itself without a word
      const creator = `${mine.split('/')[0]}/`;
      if ([...Object.keys(b.resources), ...Object.keys(b.treasures)].some((id) => id.startsWith(creator))) err(`${at}_for`, `no node or treasure called "${mine}" fills "${slot.id}"`);
      return;
    }
    // a character's slot names the one tile they stand on: nobody walks through them, so it may be shut ground, but somebody has to be able to come up to them
    const person = Object.entries(b.npcs).find(([, o]) => o.place.slot === slot.id)?.[0];
    if (person && fill.length === 0) {
      if (slot.tiles.length !== 1) err(at, `names ${slot.tiles.length} tiles for "${person}": a character stands on one`);
      const p = slot.tiles[0]!;
      if (!inRect(p.x, p.y, slot)) return err(`${at}.0`, `the tile ${p.x},${p.y} lies outside the slot "${slot.id}"`);
      const beside = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => [p.x + dx, p.y + dy] as const)).filter(([x, y]) => (x !== p.x || y !== p.y) && x >= 0 && y >= 0 && x < m.width && y < m.height);
      if (beside.every(([x, y]) => shut[y * m.width + x])) err(`${at}.0`, `nobody can come up to "${person}" on ${p.x},${p.y}: every tile round it is shut`);
      const held = Object.entries(b.instances).find(([, o]) => o.x === p.x && o.y === p.y);
      if (held) err(`${at}.0`, `the tile ${p.x},${p.y} already holds ${held[0]}`);
      return;
    }
    slot.tiles.forEach((p, i) => { if (p.dx !== undefined) err(`${at}.${i}.dx`, 'only a character is drawn beside the middle of their tile'); });
    const t = fill[0];
    if (!t) return err(at, `"${slot.id}" names tiles, and no node, treasure or character fills it`);
    if (fill.length > 1) return err(at, `"${slot.id}" names tiles and is filled by ${fill.map((o) => o.id).join(' and ')}: named tiles belong to one of them`);
    if (slot.tiles.length !== t.count) err(at, `names ${slot.tiles.length} tiles for the ${t.count} spots of ${t.id}: one tile for each of its "count"`);
    slot.tiles.forEach((p, i) => {
      const where = `${at}.${i}`;
      const edge = mine === undefined ? 0 : 1;
      // the margin reaches ground that may be another slot's: its person, camp or building stands there
      const next = edge && !inRect(p.x, p.y, slot) ? m.slots.find((o) => o !== slot && inRect(p.x, p.y, o)) : undefined;
      if (p.x < 0 || p.y < 0 || p.x >= m.width || p.y >= m.height) err(where, `the tile ${p.x},${p.y} lies off the map`);
      else if (!inRect(p.x, p.y, { x: slot.x - edge, y: slot.y - edge, w: slot.w + 2 * edge, h: slot.h + 2 * edge })) err(where, `the tile ${p.x},${p.y} lies ${edge ? 'more than a tile ' : ''}outside the slot "${slot.id}"`);
      else if (next) err(where, `the tile ${p.x},${p.y} lies in the slot "${next.id}"`);
      else if (shut[p.y * m.width + p.x] || tagAt(m, p.x, p.y) === 'path') err(where, `the tile ${p.x},${p.y} is a path or shut ground: a spot lies on open ground beside the road`);
      const twice = slot.tiles!.findIndex((o) => o.x === p.x && o.y === p.y) < i;
      if (twice) err(where, `the tile ${p.x},${p.y} is named twice`);
      // the slot puts one of its own there; a second one there came from another slot, of another thing or a scattered one of the same
      const there = Object.entries(b.instances).filter(([, o]) => o.x === p.x && o.y === p.y);
      const other = there.find(([, o]) => o.source !== t.id) ?? (slot.tiles!.filter((o) => o.x === p.x && o.y === p.y).length < there.length ? there.at(-1) : undefined);
      if (other && !twice) err(where, `the tile ${p.x},${p.y} already holds ${other[0]}`);
    });
  });
  const seen = new Set<string>();
  m.slots.forEach((s, i) => {
    if (seen.has(s.id)) err(`map.slots.${i}`, `slot id "${s.id}" is used twice`);
    seen.add(s.id);
    if (s.x + s.w > m.width || s.y + s.h > m.height) err(`map.slots.${i}`, 'reaches past the edge of the map');
  });
  if (m.creatures) {
    const kinds = m.creatures.kinds;
    for (const [id, k] of Object.entries(kinds)) {
      // a night kind wraps midnight (the wolf's 20 to 5, CREATURE_BEHAVIOUR section 4): only an empty window is refused
      if (k.hours && k.hours[0] === k.hours[1]) err(`map.creatures.kinds.${id}.hours`, 'an empty window: from and to are the same hour');
    }
    m.creatures.spots.forEach((c, i) => {
      const kind = kinds[c.kind];
      const where = `map.creatures.spots.${i}`;
      if (!kind) return err(where, `no creature kind "${c.kind}"`);
      if (c.x >= m.width || c.y >= m.height) return err(where, 'is outside the map');
      const tile = m.legend[m.ground[c.y]?.[c.x] ?? ''];
      if (!tile) return;
      const ok = kind.perch === 'water' ? tile.tag === 'water' : kind.perch === 'tree' ? tile.tag === 'grove' && tile.solid : !tile.solid;
      if (!ok) err(where, `a ${kind.perch} creature cannot sit on this tile`);
    });
  }
  if (m.spawn.x >= m.width || m.spawn.y >= m.height) err('map.spawn', 'is outside the map');
  const row = m.ground[m.spawn.y] ?? '';
  if (m.legend[row[m.spawn.x] ?? '']?.solid) err('map.spawn', 'is on a solid tile');
}
