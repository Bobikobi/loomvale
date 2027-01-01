/**
 * `pnpm check`: everything a pull request must pass, readable by a person and
 * by an AI tool (`--json`). The same command runs in CI and on a creator's
 * machine (requirement V-5).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { hexOfPacked, packedColors, readPng } from './pngcache';
import {
  type Bundle,
  DRESS_PART_STEPS,
  attrBonusMax,
  computeValues,
  huntGoods,
  areaKey,
  idiv,
  itemCategory,
  makeWalkable,
  MAX_SHEET_PX,
  minChargeFor,
  missOutcome,
  rarityBudget,
  rarityRank,
  frameRect,
  sheetGrid,
  tagAt,
  wearReqLevel,
} from '@game/kernel';
import { GOODS, RARITIES, TRAIT_SLOTS, type ChunkFile, type ParamsBody } from '@game/schema';
import { checkFight } from './fight';
import { MANY_POSES_PER_S_MAX, checkDrawings, mayShowMany } from './clip-gate-many';
import { CLIP_LIMITS } from './standards/clip-score';
import { checkWild } from './wild';
import { assemble, type Assembled } from './assemble';
import { readBoard } from './board';
import { holeProblems } from './kit/holes';
import { CORE_PALETTE, coreRamp } from './kit/palette';
import { accentsOf, allowedColors, rampProblems } from './kit/ramps';
import { clipBaseProblems } from './kit/bases';
import { CORE_KIT, richProblem, staleLeft } from './kit/rich';
import { HELD_WAIVERS, heldProblems, heldRows } from './kit/held';
import { ROOT_KINDS, rootKindProblem } from './kit/root-kinds';
import { scaleProblems } from './kit/scale';
import { checkSound } from './sound/check';
import { APPROVED_FILE, approvedIssues } from './kit/approved';
import { checkColors } from './colors';
import { ownStrays, strayIssue } from './art/stray';
import { tagIssues } from './art/tags-check';
import { angleOutsideIssues } from './angles/outside';
import { ruleValueIssues } from './decisions/rule-values';
import { nodeCrownIssues } from './node-crowns';
import { shelterIssues } from './shelter-trees';
import { valleyOverlapIssues } from './valley-overlap';
import { checkOccluders } from './occluder-gate';
import { checkWildNumbers, checkWildParams } from './wild-numbers';
import { raceHeightIssues } from './art/race-height';
import { checkInk, checkOwnEdge } from './ink-check';
import { checkSideReach } from './side-reach-check';
import { checkFacing } from './facing-check';
import { MASK_SIDE } from '../../game/src/figure-mask';
import { torchSheetOf } from '../../game/src/torch-compose';
import { checkObjectSizes } from './object-sizes-check';
import { checkRoomSizes } from './room-sizes-check';
import { emissiveFileOf, emitterProblem, maskProblem } from './kit/emissive';
import { domeProblem, mapClash, normalFileOf, normalProblem, normalsCover, paintedMapProblem, paintedSheetsOf, readNormalsLock, partnerOf, pieceOf } from './kit/normals';
import { LOCK_FILE, REPO_ROOT, loadAll, toRepoPath, type Issue } from './load';
import { baseOf } from './material';
import { checkHazards } from './hazards';
import { checkRegions } from './regions';
import { checkDanger } from './danger';
import { checkReactions } from './reactions';
import { checkPlay, rewardItems, itemSources } from './play';
import { checkDeadProps } from './deadprops';
import { borrowedIssues } from './borrowed-pictures';
import { twinIssues } from './twins';
import { checkPaintedFalls } from './painted-falls';
import { checkPaintedHand } from './painted-hand';
import { checkReach } from './reach';
import { checkPayGap } from './paygap';
import { checkMapPlan } from './mapplan';
import { checkRaces } from './races';
import { checkFamilies } from './families';
import { checkSchools } from './schools';
import { checkHands } from './hands';
import { checkShut } from './shut';
import { checkRichness } from './richness';
import { checkSearch } from './search';
import { checkSea } from './sea';
import { checkStarts } from './starts';
import { checkLock } from './lock';
import { checkBalance } from './balance/check';
import { gitFolderTexts, gitReader, mergedPullRequests, resolveBase } from './decisions/base';
import { NEXT_FILE, checkNext } from './decisions/next';
import { checkOtherGames, formatOtherGameIssue } from './other-games';
import { RATCHETS, checkRatchets } from './decisions/ratchets';
import { DECISIONS_DIR, DECISIONS_FILE, checkDecisionsCap, checkDecisionsPlace } from './decisions/entry-cap';
import { checkDecisionFiles, decisionFiles } from './decisions/files';
import { recordIssues } from './record-guard';

export interface CheckResult {
  issues: Issue[];
  files: number;
  assembled: Assembled;
  otherGamesSummary?: string;
}

/**
 * The content without any creator's extension (content/extensions/). A pinned list and a generated page are read from this,
 * so a creator's file adds nothing to either and asks its author to update nothing. The check itself reads everything: runCheck.
 */
export function assembleCore(root?: string): Assembled {
  const files = loadAll(root).files.filter((f) => !f.rel.startsWith('extensions/'));
  return assemble(files, root ? {} : readBoard());
}

/** `root` is the content folder; tests point it at a copy with extra files. */
export function runCheck(root?: string): CheckResult {
  const { files, issues } = loadAll(root);
  const assembled = assemble(files, root ? {} : readBoard());
  issues.push(...assembled.issues);
  const b = assembled.bundle;
  if (b) {
    const paramsFile = files.find((f) => f.data.type === 'params')?.data;
    issues.push(...checkParams(paramsFile?.type === 'params' ? paramsFile : undefined));
    issues.push(...checkEconomy(b, assembled.origin));
    issues.push(...checkReactions(b, assembled.origin));
    issues.push(...checkCrafting(b, assembled.origin));
    issues.push(...checkNodeTools(b, assembled.origin));
    issues.push(...checkSideFinds(b, assembled.origin));
    issues.push(...checkWear(b));
    issues.push(...checkUngiven(b));
    issues.push(...checkPaintedNormals(root ?? REPO_ROOT));
    issues.push(...checkEquipment(b));
    issues.push(...checkHunt(b, assembled.origin));
    issues.push(...checkStones(b, assembled.origin));
    issues.push(...checkFrame(b, assembled.origin));
    const chunks = files
      .filter((f) => (f.data as { type: string }).type === 'chunk')
      .map((f) => ({ chunk: (f.data as unknown as ChunkFile).chunk, file: toRepoPath(f.abs) }));
    issues.push(...checkWild(b, assembled.origin, chunks));
    issues.push(...checkFight(b, assembled.origin));
    issues.push(...checkDrift(b));
    issues.push(...checkRetiredWords());
    issues.push(...checkKits(assembled));
    // nothing drawn enters before it is asked what it sounds like; the painted lands, the rooms and the waiting list are the repo's own
    issues.push(...checkSound(files, assembled, root === undefined));
    issues.push(...checkColors(assembled));
    issues.push(...checkInk(assembled), ...checkOwnEdge(assembled));
    issues.push(...checkSideReach(assembled));
    issues.push(...checkFacing(assembled));
    issues.push(...checkObjectSizes(b, assembled.origin));
    // the painted rooms are the repo's own, so a test's copy or a world of its own is not held to them
    if (root === undefined) issues.push(...checkRoomSizes(REPO_ROOT));
    issues.push(...checkPlay(b, assembled.origin));
    issues.push(...checkRaces(b, assembled.origin));
    issues.push(...checkSchools(b, assembled.origin));
    issues.push(...checkFamilies(b, assembled.origin));
    issues.push(...checkStarts(b, assembled.origin));
    issues.push(...checkLock(b, assembled.origin, root));
    issues.push(...checkReach(b, assembled.origin));
    issues.push(...checkPayGap(b, assembled.origin));
    issues.push(...checkDeadProps(b, assembled.origin));
    // the list of waiting pairs is the repo's own valley's, so a test's copy or a world of its own is not held to it
    if (root === undefined) issues.push(...twinIssues(b, assembled.origin, REPO_ROOT));
    // so is the list of the items that still show another item's picture
    if (root === undefined) issues.push(...borrowedIssues(b, assembled.origin, REPO_ROOT));
    issues.push(...checkHazards(b, assembled.origin));
    issues.push(...checkRegions(b, assembled.origin));
    issues.push(...checkDanger(b, assembled.origin));
    issues.push(...checkRichness(b, assembled.origin));
    issues.push(...checkSearch(b, assembled.origin));
    issues.push(...checkSea(b, assembled.origin));
    issues.push(...checkMapPlan(b, assembled.origin));
    issues.push(...checkHands(b, assembled.origin));
    issues.push(...checkShut(b, assembled.origin));
    issues.push(...checkBalance(b, paramsFile?.type === 'params' ? paramsFile.params : undefined));
  }
  return { issues: dedupe(issues), files: files.length, assembled };
}

/**
 * `pnpm check`: runCheck() over the content, then the checks over the repository itself (next-status,
 * list-shrinks against the base, base-available). runCheck() stays content-only for its many callers.
 */
export function runRepoCheck(opts: { root?: string; repo?: string; env?: Readonly<Record<string, string | undefined>> } = {}): CheckResult {
  const result = runCheck(opts.root);
  const repo = opts.repo ?? REPO_ROOT;
  const issues = [...result.issues];
  const env = opts.env ?? process.env;
  const base = resolveBase(env, repo);
  issues.push(...base.issues);
  const readHead = (file: string): string | null => {
    const path = join(repo, file);
    return existsSync(path) ? readFileSync(path, 'utf8') : null;
  };
  const next = readHead(NEXT_FILE);
  if (next !== null) {
    const streams = readHead('docs/team/streams.json');
    const ids = streams ? (JSON.parse(streams) as { streams: { id: string }[] }).streams.map((s) => s.id) : [];
    // a pull request counts as merged when the base names it: CI's base is the tip of develop; on a machine
    // the merge base is where the branch started, so the tip of origin/develop is read instead
    const mergedRef = env.DECISIONS_BASE?.trim() && base.ref ? base.ref : 'origin/develop';
    issues.push(...checkNext(next, ids, mergedPullRequests(repo, mergedRef) ?? undefined));
  }
  const atBase = base.ref ? gitReader(base.ref, RATCHETS.map((r) => r.file), repo) : null;
  issues.push(...checkRatchets(readHead, atBase ? (file) => atBase.get(file) ?? null : null));
  const capBase = base.ref ? gitReader(base.ref, [DECISIONS_FILE, APPROVED_FILE], repo) : null;
  const log = readHead(DECISIONS_FILE);
  const baseLog = capBase?.get(DECISIONS_FILE) ?? null;
  issues.push(...checkDecisionsCap(log, baseLog));
  issues.push(...checkDecisionsPlace(log, baseLog, base.ref ? gitFolderTexts(base.ref, DECISIONS_DIR, repo) : []));
  issues.push(...checkDecisionFiles(decisionFiles(repo)));
  issues.push(...strayIssue(ownStrays(repo)));
  issues.push(...tagIssues(repo));
  issues.push(...angleOutsideIssues(result.assembled, base.ref, repo));
  issues.push(...ruleValueIssues(repo));
  issues.push(...valleyOverlapIssues(repo));
  issues.push(...checkOccluders(repo, opts.root));
  if (result.assembled.bundle) {
    const { map, params } = result.assembled.bundle;
    issues.push(...nodeCrownIssues(result.assembled.bundle, repo), ...shelterIssues(result.assembled.bundle, repo));
    // the shipped valley whole: a world of parts (a test's, a creator's folder alone) lacks pieces the list names
    if (opts.root === undefined) issues.push(...checkPaintedHand(result.assembled.bundle), ...checkPaintedFalls(result.assembled.bundle));
    issues.push(...checkWildNumbers(map.creatures, result.assembled.origin[map.id] ?? 'content/core/map.json', repo), ...checkWildParams(params, repo));
  }
  issues.push(...approvedIssues(readHead(APPROVED_FILE), capBase?.get(APPROVED_FILE) ?? null, repo));
  issues.push(...raceHeightIssues(repo));
  issues.push(...recordIssues(base.ref, repo));
  const otherGames = checkOtherGames(repo, env);
  issues.push(...otherGames.issues);
  return { ...result, issues: dedupe(issues), otherGamesSummary: otherGames.summary };
}

function dedupe(issues: Issue[]): Issue[] {
  const seen = new Set<string>();
  return issues.filter((i) => {
    const k = `${i.file}|${i.where}|${i.message}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Rule R12: every constant sits inside its own bounds. */
function checkParams(file: { params?: ParamsBody } | undefined): Issue[] {
  const issues: Issue[] = [];
  if (!file?.params) return issues;
  const visit = (node: unknown, path: string) => {
    if (typeof node !== 'object' || node === null || Array.isArray(node)) return;
    const o = node as Record<string, unknown>;
    if (typeof o.value === 'number' && typeof o.min === 'number' && typeof o.max === 'number') {
      if (o.min > o.max) issues.push({ file: 'content/core/params.json', where: path, message: 'min is above max', level: 'error' });
      if (o.value < o.min || o.value > o.max) {
        issues.push({ file: 'content/core/params.json', where: path, message: `value ${o.value} is outside [${o.min}, ${o.max}]`, level: 'error' });
      }
      return;
    }
    for (const [k, v] of Object.entries(o)) visit(v, path ? `${path}.${k}` : k);
  };
  visit(file.params, 'params');
  const caps = file.params.power_cap_permille;
  for (let i = 1; i < caps.length; i++) {
    if ((caps[i] ?? 0) < (caps[i - 1] ?? 0)) {
      issues.push({ file: 'content/core/params.json', where: `params.power_cap_permille.${i}`, message: 'the power cap may not fall with level', level: 'error' });
    }
  }
  // R8 with made goods (CR-18): a made good sells for at least a raw one, and no vote lets the trader pay what the shop charges
  const { k_permille: k, k_craft_permille: made } = file.params;
  if (made.value < k.value) {
    issues.push({ file: 'content/core/params.json', where: 'params.k_craft_permille.value', message: 'a made good may not sell for less than a raw one (k_permille)', level: 'error' });
  }
  for (const [name, bounds] of [['k_permille', k], ['k_craft_permille', made]] as const) {
    if (bounds.max >= 1000) {
      issues.push({ file: 'content/core/params.json', where: `params.${name}.max`, message: 'the trader may never pay as much as the shop charges: keep the share below 1000', level: 'error' });
    }
  }
  if (file.params.move_reach_max && (file.params.move_reach_max.value < 2 || file.params.move_reach_max.value > 32)) {
    issues.push({ file: 'content/core/params.json', where: 'params.move_reach_max.value', message: 'keep G56 movement reach between 2 and 32 tiles', level: 'error' });
  }
  // G48 with whole logs: a burning fire takes a log only once cap - 1 logs of burn or less are left, so its
  // warning opens inside that window or it asks for a log the fire refuses (and a cap of one never takes one)
  const { cap, log_ms: logMs, warn_min: warnMin } = file.params.fire;
  if (idiv(warnMin.value * file.params.day_length_ms.value, 24 * 60) > (cap.value - 1) * logMs.value) {
    issues.push({ file: 'content/core/params.json', where: 'params.fire', message: 'the fire would warn before it takes a log: keep warn_min within cap - 1 logs of burn (G48)', level: 'error' });
  }
  // the hunt's dressing (HUNTING 6): a part is six steps and one action, so it sits inside the action cap (G43), and
  // the meat goes before the rest
  const { dress_step_ms: dressStep, meat_spoil_d: meatD, hide_spoil_d: hideD } = file.params.hunt;
  if (DRESS_PART_STEPS * dressStep.value > file.params.max_action_ms.value) {
    issues.push({
      file: 'content/core/params.json',
      where: 'params.hunt.dress_step_ms',
      message: `a part of the dressing is ${DRESS_PART_STEPS} steps and one action: keep ${DRESS_PART_STEPS} x dress_step_ms within max_action_ms (G43)`,
      level: 'error',
    });
  }
  if (meatD.value > hideD.value) {
    issues.push({ file: 'content/core/params.json', where: 'params.hunt.meat_spoil_d', message: 'the meat goes before the rest: keep meat_spoil_d at or under hide_spoil_d (HUNTING 6)', level: 'error' });
  }
  // the wild's shared distances (CREATURE_BEHAVIOUR 2; HUNT_FAMILIES 3.1)
  const wild = file.params.wild;
  const wildErr = (key: string, message: string) => issues.push({ file: 'content/core/params.json', where: `params.wild.${key}`, message, level: 'error' });
  if (wild.fire_keep_night.value < file.params.fire.safe_tiles.value + 1) {
    wildErr('fire_keep_night', 'at night prey keeps outside the fire\'s safe ring and one tile more: keep fire_keep_night at or over fire.safe_tiles + 1 (CREATURE_BEHAVIOUR 2)');
  }
  if (wild.town_keep_night.value < wild.town_keep_day.value) {
    wildErr('town_keep_night', 'the lamps push the town\'s wall out at night, never in: keep town_keep_night at or over town_keep_day (CREATURE_BEHAVIOUR 2)');
  }
  if (wild.bolt_min_tiles.value > wild.bolt_max_tiles.value) {
    wildErr('bolt_min_tiles', 'a den\'s bolt hole ring runs from bolt_min_tiles out to bolt_max_tiles: keep the first at or under the second (HUNT_FAMILIES 3.1)');
  }
  return issues;
}

/** A respawn at least this slow makes a node rarer (V-2) and gates a high tier. */
const SLOW_RESPAWN_MS = 300_000;

/** Rarity the data implies, from how hard a thing is to get. */
function computedRarity(b: Bundle, itemId: string, visiting: Set<string> = new Set()): number | undefined {
  if (visiting.has(itemId)) return undefined;
  visiting.add(itemId);
  let best: number | undefined;
  const take = (r: number) => {
    best = best === undefined ? r : Math.min(best, r);
  };
  for (const t of Object.values(b.treasures)) {
    if (t.pocket !== undefined) continue; // a wake pocket's own find is a gift, not how the item is obtained
    for (const f of t.finds) {
      if (f.item !== itemId) continue;
      take(f.chance_pct >= 30 ? 0 : f.chance_pct >= 10 ? 1 : f.chance_pct >= 3 ? 2 : 3);
    }
  }
  for (const r of Object.values(b.resources)) {
    if (r.output !== itemId) continue;
    const gated = (r.hours ? 1 : 0) + (r.level >= 4 ? 1 : 0) + (r.respawn_ms >= SLOW_RESPAWN_MS ? 1 : 0);
    take(Math.min(3, gated));
  }
  for (const r of Object.values(b.resources)) {
    if (r.find?.item !== itemId) continue;
    const bp = r.find.chance_bp;
    take(bp >= 3000 ? 0 : bp >= 1000 ? 1 : bp >= 300 ? 2 : 3);
  }
  for (const c of Object.values(b.recipes)) {
    if (!c.outputs.some((o) => o.item === itemId)) continue;
    const inputs = c.inputs.map((s) => computedRarity(b, s.item, visiting) ?? 0);
    take(Math.min(3, Math.max(0, ...inputs) + (c.known === 'found' ? 1 : 0)));
  }
  visiting.delete(itemId);
  return best;
}

/** Rules R6-R8 and V-2: activity records, the computed value table, shop prices, declared rarity. */
function checkEconomy(b: Bundle, origin: Record<string, string>): Issue[] {
  const issues: Issue[] = [];
  const at = (id: string) => origin[id] ?? b.items[id]?.file ?? 'content';
  const p = b.params;
  const timed: [string, string, number][] = [
    ...Object.values(b.resources).map((r) => [r.id, 'node.active_ms', r.active_ms] as [string, string, number]),
    ...Object.values(b.treasures).map((t) => [t.id, 'dig.active_ms', t.active_ms] as [string, string, number]),
    ...Object.values(b.recipes).map((c) => [c.id, 'recipe.active_ms', c.active_ms] as [string, string, number]),
  ];
  for (const [id, where, ms] of timed) {
    if (ms < p.t_min_ms || ms > p.max_action_ms) {
      issues.push({ file: at(id), where, message: `active time ${ms} ms is outside [${p.t_min_ms}, ${p.max_action_ms}] ms`, level: 'error' });
    }
  }

  const table = computeValues(b);
  for (const v of table.issues) issues.push({ file: at(v.source), where: '', message: v.message, level: 'error' });

  // R7 reachability: everything asked for must be obtainable somewhere; a quest's or an expedition's reward gives its item and its `instead`
  const sold = new Set(Object.values(b.shops).flatMap((s) => s.sells.map((o) => o.item)));
  const rewarded = rewardItems([...Object.values(b.quests), ...Object.values(b.expeditions)].map((x) => x.reward));
  const obtainable = (id: string) => b.values[id] !== undefined || sold.has(id) || rewarded.has(id);
  const needs: [string, string, string][] = [
    ...Object.values(b.recipes).flatMap((c) => c.inputs.map((s, i) => [c.id, `recipe.inputs.${i}`, s.item] as [string, string, string])),
    ...Object.values(b.restores).flatMap((r) => r.inputs.map((s, i) => [r.id, `restore.inputs.${i}`, s.item] as [string, string, string])),
    ...Object.values(b.camps).flatMap((c) => c.inputs.map((s, i) => [c.id, `camp.inputs.${i}`, s.item] as [string, string, string])),
    ...Object.values(b.quests).flatMap((q) =>
      q.steps.flatMap((st, i) => (st.kind === 'bring' ? [[q.id, `quest.steps.${i}`, st.item] as [string, string, string]] : [])),
    ),
  ];
  for (const [id, where, item] of needs) {
    if (b.items[item] && !obtainable(item)) issues.push({ file: at(id), where, message: `nothing in the world gives "${item}"`, level: 'error' });
  }

  // R8: a shop never sells a valued item below its value
  for (const s of Object.values(b.shops)) {
    s.sells.forEach((o, i) => {
      const v = b.values[o.item];
      if (v !== undefined && o.price_mg < minChargeFor(p, v)) {
        issues.push({
          file: at(s.id),
          where: `shop.sells.${i}.price_mg`,
          message: `${o.item} is worth ${minChargeFor(p, v)} mg; the shop may not sell it for less`,
          level: 'error',
        });
      }
    });
  }

  // V-2: declared rarity within one tier of what the data implies
  for (const [id, it] of Object.entries(b.items)) {
    const computed = computedRarity(b, id);
    if (computed === undefined) continue;
    const declared = rarityRank(it.rarity);
    if (Math.abs(declared - computed) > 1) {
      issues.push({
        file: it.file,
        where: `items.${id}.rarity`,
        message: `declared "${it.rarity}", but how it is obtained makes it "${RARITIES[computed]}"`,
        level: 'error',
      });
    }
  }
  return issues;
}

/** The effects and attributes that raise the chance of a rare find (kernel/src/step.ts rareFindPermille). */
const raisesFinds = (b: Bundle, id: string): boolean => {
  const wear = b.items[id]?.wear;
  const set = wear?.set === undefined ? undefined : b.sets[wear.set];
  return (wear?.effects ?? []).some((e) => e.effect === 'rare_find_pct') || set?.effect === 'rare_find_pct' || (wear?.attrs?.luck ?? 0) > 0;
};

/** Every item that can be had with no node's rare find: from another source, or made of such. */
function hadWithoutFinds(b: Bundle): Set<string> {
  const had = new Set([...itemSources(b)].filter(([, how]) => [...how].some((h) => h !== 'found while gathering' && h !== 'made')).map(([id]) => id));
  for (const r of Object.values(b.reactions)) if ('appear' in r.then) had.add(r.then.appear.output);
  for (const r of Object.values(b.races)) for (const o of r.outfit ?? []) had.add(o.item);
  for (const p of Object.values(b.passages)) for (const id of rewardItems(p.events.map((e) => e.reward))) had.add(id);
  for (let grew = true; grew; ) {
    grew = false;
    const add = (id: string) => {
      if (had.has(id)) return;
      had.add(id);
      grew = true;
    };
    for (const c of Object.values(b.recipes)) if (c.inputs.every((i) => had.has(i.item))) c.outputs.forEach((o) => add(o.item));
    // a finer grade comes out of the same hunt as the plain one
    for (const [id, it] of Object.entries(b.items)) if (it.grade && had.has(it.grade.of)) add(id);
  }
  return had;
}

/**
 * A node's rare find is a bonus and stays one (docs/design/COLLECTING.md 2): it is no second helping of the node's own
 * output, its chance is under the ceiling, it is never above the node's tier (G41), nothing asks for an item that only
 * such a find gives, and neither it nor what is made of it raises a find's chance (PROGRESSION 4.7 (a): no loop).
 */
export function checkSideFinds(b: Bundle, origin: Record<string, string>): Issue[] {
  const issues: Issue[] = [];
  const holders = Object.values(b.resources).filter((r) => r.find !== undefined);
  if (holders.length === 0) return issues;
  const had = hadWithoutFinds(b);
  const asked = new Map<string, string>();
  const ask = (item: string, by: string) => {
    if (!asked.has(item)) asked.set(item, by);
  };
  // a template makes one recipe for each item that fits: it needs none of them while another of them can be had
  const open = new Set(Object.values(b.recipes).filter((c) => c.template !== undefined && c.inputs.every((i) => had.has(i.item))).map((c) => c.template));
  for (const c of Object.values(b.recipes)) if (c.template === undefined || !open.has(c.template)) for (const i of c.inputs) ask(i.item, c.id);
  for (const c of Object.values(b.camps)) for (const i of c.inputs) ask(i.item, c.id);
  for (const r of Object.values(b.restores)) for (const i of r.inputs) ask(i.item, r.id);
  for (const q of Object.values(b.quests)) for (const st of q.steps) if (st.kind === 'bring' || st.kind === 'find') ask(st.item, q.id);
  for (const p of Object.values(b.passages)) {
    if (p.fare) ask(p.fare.item, p.id);
    for (const e of p.events) if (e.act.kind === 'bring') ask(e.act.item, p.id);
  }

  for (const r of holders) {
    const { item, chance_bp } = r.find!;
    const err = (where: string, message: string) => issues.push({ file: origin[r.id] ?? r.file, where: `node.find.${where}`, message, level: 'error' });
    if (item === r.output) err('item', `"${item}" is what the node surely gives: a rare find is another thing`);
    if (chance_bp > b.params.find_chance_max_bp) err('chance_bp', `a chance of ${chance_bp} is over find_chance_max_bp (${b.params.find_chance_max_bp})`);
    const tier = b.items[item]?.tier ?? 1;
    const own = b.items[r.output]?.tier ?? 1;
    if (tier > own) err('item', `"${item}" is tier ${tier} and the node gives tier ${own}: a find is never above its node's tier (G41)`);

    // the roll does not know what the player has learned, and a page that keeps coming is no find (a dig leaves it out)
    if (b.items[item]?.fragment) err('item', `"${item}" is a recipe's page: pages are dug, searched for or given, never a node's find`);

    // what the find can become
    const reach = new Set([item]);
    for (const id of reach) {
      for (const c of Object.values(b.recipes)) if (c.inputs.some((i) => i.item === id)) c.outputs.forEach((o) => reach.add(o.item));
    }
    const needed = [...reach].find((id) => asked.has(id) && !had.has(id));
    if (needed !== undefined) err('item', `${asked.get(needed)} asks for "${needed}", which only a rare find gives: nobody may need one (COLLECTING 1)`);
    const loop = [...reach].find((id) => raisesFinds(b, id));
    if (loop !== undefined) err('item', `"${loop}" raises the chance of rare finds, and this find ${loop === item ? 'is it' : 'leads to it'}: no find feeds its own chance (PROGRESSION 4.7 (a))`);
  }
  return issues;
}

const PARAMS_FILE = 'content/core/params.json';
/** From this tier up an item comes only from a gated source (DECISIONS.md, 2026-10-09). */
const GATED_TIER = 3;
/** From this tier up no shop sells a tool, a weapon or ammunition: a better one is made, found or earned (DECISIONS.md, 2026-10-09; WEAPONS 13). */
const SOLD_TOOL_TIER = 2;

/** The tools that mark a node as mined: it trains digging only when it says `work: "mine"` (kernel/src/state.ts nodeVerb). */
const MINED_TOOLS: readonly string[] = ['pick', 'hammer', 'trowel'];

/**
 * The tools a node names (QUARRYING 2, 16 rows 1 and 2). A node that names a pick, a hammer or a trowel says
 * `work: "mine"`, or it would be gathered and train Foraging; this row alone reads a pick or a hammer on a resource
 * node (starts.ts keeps only the staff off one). A node a reaction makes appear has no `work` field, so it names none
 * of the three: it would train Foraging, and with a pick or a trowel it would also run by itself. And a tool a node
 * or a dig spot requires is one every race can reach: a shop sells one at tier 1, or a start-known recipe makes one;
 * a race's outfit does not count, since only that race starts with it. The axe keeps its stricter row in starts.ts: a
 * shop sells it, since a broken axe must be bought again before the first fire.
 */
export function checkNodeTools(b: Bundle, origin: Record<string, string>): Issue[] {
  const issues: Issue[] = [];
  const err = (file: string, where: string, message: string) => issues.push({ file, where, message, level: 'error' });
  const firstTier = (item: string, kind: string) => {
    const tool = b.items[item]?.tool;
    return tool !== undefined && tool.kind === kind && tool.tier === 1;
  };
  const sold = Object.values(b.shops).flatMap((s) => s.sells.map((o) => o.item));
  const made = Object.values(b.recipes)
    .filter((r) => r.known === 'start')
    .flatMap((r) => r.outputs.map((o) => o.item));
  const reachable = (kind: string) => sold.some((item) => firstTier(item, kind)) || made.some((item) => firstTier(item, kind));
  const a = (kind: string) => `${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind}`;
  const locked = (id: string, kind: string) =>
    `"${id}" requires ${a(kind)}, but no shop sells one and no start-known recipe makes one at tier 1: no race may be locked out of a node (QUARRYING 2)`;

  for (const [id, r] of Object.entries(b.resources)) {
    const file = origin[id] ?? r.file;
    if (r.tool === undefined) continue;
    if (MINED_TOOLS.includes(r.tool) && r.work !== 'mine') {
      err(file, 'node.tool', `"${id}" names ${a(r.tool)} but not work: "mine", so it would be gathered and train Foraging (kernel/src/state.ts nodeVerb): name work: "mine" (QUARRYING 2)`);
    }
    if (!reachable(r.tool)) err(file, 'node.tool', locked(id, r.tool));
  }
  for (const [id, x] of Object.entries(b.reactions)) {
    const tool = 'appear' in x.then ? x.then.appear.tool : undefined;
    if (tool === undefined) continue;
    const file = origin[id] ?? x.file;
    if (MINED_TOOLS.includes(tool)) {
      err(file, 'reaction.then.appear.tool', `"${id}" makes a node appear that names ${a(tool)}, but an appearing node cannot say work: "mine", so it would train Foraging (kernel/src/state.ts nodeVerb): name an axe or a rod, or none (QUARRYING 2)`);
    }
    if (!reachable(tool)) err(file, 'reaction.then.appear.tool', locked(id, tool));
  }
  for (const [id, d] of Object.entries(b.treasures)) {
    if (d.tool !== undefined && !reachable(d.tool)) err(origin[id] ?? d.file, 'dig.tool', locked(id, d.tool));
  }
  return issues;
}

/**
 * The material grammar and the two ladders (DECISIONS.md, 2026-10-09: the
 * grammar, the ladders, one craft verb, metal): every item has a class and a
 * tier, every tier a level band, a recipe climbs one tier at a time at a
 * station of its tier and is gated by one craft profession, a high tier comes
 * from a gated source, and the world's rarity bonuses stay inside their
 * budget (kernel review 8.2).
 */
function checkCrafting(b: Bundle, origin: Record<string, string>): Issue[] {
  const issues: Issue[] = [];
  const p = b.params;
  const at = (id: string) => origin[id] ?? b.items[id]?.file ?? 'content';
  const err = (file: string, where: string, message: string) => issues.push({ file, where, message, level: 'error' });
  const tierOf = (id: string) => b.items[id]?.tier ?? 1;
  const worth = (stacks: readonly { item: string; qty: number }[]) => stacks.reduce((n, s) => n + (b.values[s.item] ?? 0) * s.qty, 0);

  // the level bands: tier 1 starts at level 1, each next tier higher
  const starts = p.tier_min_level;
  if (starts[0] !== 1) err(PARAMS_FILE, 'params.tier_min_level.0', 'tier 1 starts at level 1');
  for (let i = 1; i < starts.length; i++) {
    if (starts[i]! <= starts[i - 1]!) err(PARAMS_FILE, `params.tier_min_level.${i}`, 'each tier starts at a higher level than the one before');
  }
  if (starts.length < p.open_tiers) {
    err(PARAMS_FILE, 'params.tier_min_level', `${starts.length} entries for ${p.open_tiers} open tiers: every open tier needs one`);
  }
  const band = (tier: number): [number, number] => [starts[tier - 1] ?? 1, (starts[tier] ?? 21) - 1];
  // the craft chance never rises with the tier, and the cap on a worn effect never falls (G40, G44)
  const chances = p.craft_chance_bp;
  for (let i = 1; i < chances.length; i++) {
    if (chances[i]! > chances[i - 1]!) err(PARAMS_FILE, `params.craft_chance_bp.${i}`, 'the craft chance never rises with the tier');
  }
  const wornCaps = p.wear_effect_max_pct;
  for (let i = 1; i < wornCaps.length; i++) {
    if (wornCaps[i]! < wornCaps[i - 1]!) err(PARAMS_FILE, `params.wear_effect_max_pct.${i}`, 'the cap on a worn effect never falls with the tier');
  }
  // a better tool is never a slower one (COLLECTING.md 3)
  for (const key of ['tool_speed_permille', 'helper_speed_permille'] as const) {
    p[key].forEach((v, i) => {
      if (i > 0 && v < p[key][i - 1]!) err(PARAMS_FILE, `params.${key}.${i}`, 'the speed a tool adds never falls with its tier');
    });
  }
  // the wear requirement starts at level 1 and the attribute bonus cap never falls (PROGRESSION 5.6; CLOTHING 7.4, 7.5)
  const reqLevels = p.wear_req_level;
  if (reqLevels[0] !== 1) err(PARAMS_FILE, 'params.wear_req_level.0', 'tier 1 asks level 1');
  for (let i = 1; i < reqLevels.length; i++) {
    if (reqLevels[i]! < reqLevels[i - 1]!) err(PARAMS_FILE, `params.wear_req_level.${i}`, 'the wear requirement never falls with the tier');
  }
  const attrCaps = p.attr_bonus_max;
  for (let i = 1; i < attrCaps.length; i++) {
    if (attrCaps[i]! < attrCaps[i - 1]!) err(PARAMS_FILE, `params.attr_bonus_max.${i}`, 'the largest attribute bonus never falls with the tier');
  }
  // the three paces run light, steady, heavy, and the hard edge lies beyond the limit (DECISIONS.md, 2026-10-23)
  if (!(p.load.light_step_ms <= p.walk_step_ms && p.walk_step_ms <= p.load.heavy_step_ms)) {
    err(PARAMS_FILE, 'params.load', 'the paces run light, steady, heavy: load.light_step_ms <= walk_step_ms <= load.heavy_step_ms');
  }
  // the gaits (ANIMATION.md section 2): a run divides every pace into whole milliseconds, and the noise only grows from still to run
  for (const pace of [p.load.light_step_ms, p.walk_step_ms, p.load.heavy_step_ms]) {
    if (pace % p.gait.run_div !== 0) err(PARAMS_FILE, 'params.gait.run_div', `a run is a whole number of milliseconds a tile: ${pace} does not divide by ${p.gait.run_div}`);
  }
  if (!(p.load.light_step_ms <= p.load.slow_walk_step_ms && p.load.slow_walk_step_ms <= p.load.light_step_ms * p.gait.sneak_mul)) {
    err(PARAMS_FILE, 'params.load.slow_walk_step_ms', 'the slow walk takes a step time between the normal pace and a sneak');
  }
  if (!(p.gait.noise_still <= p.gait.noise_sneak && p.gait.noise_sneak <= p.gait.noise_slow_walk &&
    p.gait.noise_slow_walk <= p.gait.noise_walk && p.gait.noise_walk <= p.gait.noise_run)) {
    err(PARAMS_FILE, 'params.gait', 'the noise grows with the pace: still, sneak, slow walk, normal pace, run');
  }
  // the jump and the fall (DECISIONS.md, 2026-11-22): the fall hurts more with height and a death comes after the last hurt
  if (!(0 < p.jump.fall_two_bp && p.jump.fall_two_bp < p.jump.fall_three_bp && p.jump.fall_three_bp < 10_000)) {
    err(PARAMS_FILE, 'params.jump', 'a fall hurts more with its height and never takes the whole bar short of death: 0 < fall_two_bp < fall_three_bp < 10000');
  }
  if (p.jump.death_levels < 4) err(PARAMS_FILE, 'params.jump.death_levels', 'a fall of one, two or three levels never kills by its height alone: death_levels is 4 or more');
  if (p.jump.breath_cost > p.combat.breath_base) err(PARAMS_FILE, 'params.jump.breath_cost', 'one jump costs no more breath than the lowest breath cap (combat.breath_base), or a player with no stamina could never jump');
  if (p.load.light_permille >= 1000) err(PARAMS_FILE, 'params.load.light_permille', 'the light pace ends before the limit: under 1000');
  if (p.load.max_permille <= 1000) err(PARAMS_FILE, 'params.load.max_permille', 'the hard edge lies beyond the limit: over 1000');

  for (const [id, it] of Object.entries(b.items)) {
    const where = `items.${id}`;
    // WEAPONS 3, 16: the grammar is ready, every weapon waits for the fight (G35, G44)
    if (it.weapon) err(it.file, `${where}.weapon`, 'a weapon waits for combat: no weapon block yet (G35, G44)');
    if (it.class === undefined || it.tier === undefined) {
      err(it.file, where, 'every item names a "class" and a "tier"; see "Classes and tiers" in docs/creators/README.md');
      continue;
    }
    if (it.tier > p.open_tiers) err(it.file, `${where}.tier`, `tier ${it.tier} is not open yet: the world has tiers 1 to ${p.open_tiers}`);
    if (it.tool && it.tier !== it.tool.tier) err(it.file, `${where}.tier`, `a tool has the tier of its "tool": ${it.tool.tier}`);
    const base = baseOf(b, it.class);
    if (base === undefined) continue;
    if (base === 'metal') err(it.file, `${where}.class`, 'metal waits for its discovery: no metal items yet (DECISIONS.md, 2026-10-09)');
    if (it.kind === 'tool' && base !== 'tool') err(it.file, `${where}.class`, 'a tool is of class "tool"');
    if (it.kind !== 'tool' && base === 'tool') err(it.file, `${where}.class`, 'class "tool" is for items of kind "tool"');
    if (base === 'meal' && it.kind !== 'food') err(it.file, `${where}.class`, 'a meal is eaten: class "meal" is for items of kind "food"');
  }
  for (const [id, c] of Object.entries(b.classes)) {
    if (c.base === 'metal') err(c.file, `classes.${id}`, 'metal waits for its discovery: no classes under it yet (DECISIONS.md, 2026-10-09)');
  }

  // one craft profession per station
  const workedBy: Record<string, string> = {};
  for (const [id, pr] of Object.entries(b.professions)) {
    for (const station of pr.stations ?? []) {
      if (pr.verb !== 'craft') err(at(id), 'profession.stations', `${pr.name} trains "${pr.verb}": only a craft profession works stations`);
      else if (workedBy[station]) err(at(id), 'profession.stations', `the ${station} is already worked by ${workedBy[station]}`);
      else workedBy[station] = id;
    }
  }

  const stationTier: Record<string, number> = {};
  for (const c of Object.values(b.camps)) {
    const tier = c.tier ?? 1;
    if (tier > p.open_tiers) err(at(c.id), 'camp.tier', `tier ${tier} is not open yet: the world has tiers 1 to ${p.open_tiers}`);
    if (c.provides) stationTier[c.provides] = Math.max(stationTier[c.provides] ?? 0, tier);
  }

  // an upgrade stands in the slot of the part it replaces and gives at least what that part gave
  for (const c of Object.values(b.camps)) {
    const base = c.upgrades === undefined ? undefined : b.camps[c.upgrades];
    if (!base) continue;
    const file = at(c.id);
    if (base.slot !== c.slot) err(file, 'camp.upgrades', `an upgrade stands in the slot of the part it replaces: ${base.id} is in "${base.slot}", this one in "${c.slot}"`);
    if (base.provides !== undefined && c.provides !== base.provides) err(file, 'camp.upgrades', `${base.id} provides a ${base.provides}; an upgrade over it provides one too`);
    if ((c.tier ?? 1) < (base.tier ?? 1)) err(file, 'camp.upgrades', `an upgrade gives at least the tier of ${base.id} (${base.tier ?? 1})`);
    if ((c.bag_rows ?? 0) < (base.bag_rows ?? 0)) err(file, 'camp.upgrades', `an upgrade keeps at least the bag rows of ${base.id} (${base.bag_rows ?? 0})`);
    let cur: string | undefined = c.upgrades;
    for (let guard = 0; cur !== undefined && guard <= Object.keys(b.camps).length; guard++) {
      if (cur === c.id) {
        err(file, 'camp.upgrades', 'the upgrades go round in a circle: one part has to stand first');
        break;
      }
      cur = b.camps[cur]?.upgrades;
    }
  }

  // families sort a craft profession's recipes (CLOTHING 6): a gathering profession has none
  for (const [id, pr] of Object.entries(b.professions)) {
    if (pr.families !== undefined && pr.verb !== 'craft') err(at(id), 'profession.families', `${pr.name} trains "${pr.verb}": only a craft profession sorts its recipes into families (CLOTHING 6)`);
  }

  // the kernel teaches a recipe in two places only: a fragment's unlocks (learn) and a quest reward's recipes (applyReward)
  const taught = new Set<string>([
    ...Object.values(b.items).flatMap((it) => (it.fragment ? [it.fragment.unlocks] : [])),
    ...Object.values(b.quests).flatMap((q) => q.reward.recipes ?? []),
  ]);
  for (const [id, c] of Object.entries(b.recipes)) {
    const file = at(id);
    const w = c.template ? 'template' : 'recipe';
    const named = (message: string) => (c.template ? `${message} (in the recipe "${id}")` : message);
    const top = Math.max(...c.inputs.map((s) => tierOf(s.item)));
    const tier = Math.max(...c.outputs.map((o) => tierOf(o.item)));
    c.outputs.forEach((o, i) => {
      const t = tierOf(o.item);
      if (t > top + 1) err(file, `${w}.outputs.${i}`, named(`${o.item} is tier ${t}; a recipe climbs one tier at most, and its highest input is tier ${top}`));
    });
    const [lo, hi] = band(tier);
    if (c.level < lo || c.level > hi) err(file, `${w}.level`, named(`a tier ${tier} recipe asks for a level from ${lo} to ${hi}, not ${c.level}`));
    const prof = c.profession ?? workedBy[c.station];
    const pr = prof === undefined ? undefined : b.professions[prof];
    if (prof === undefined) err(file, `${w}.station`, named(`no profession works the ${c.station}: name one in "profession"`));
    else if (pr && pr.verb !== 'craft') err(file, `${w}.profession`, named(`${pr.name} trains "${pr.verb}", not "craft"`));
    else if (pr && c.level > pr.xp_levels.length + 1) err(file, `${w}.level`, named(`${pr.name} stops at level ${pr.xp_levels.length + 1}`));
    // a recipe's family is one its profession declares (CLOTHING 6, 17 row 1)
    if (c.family !== undefined && pr) {
      const families = pr.families ?? [];
      if (!families.includes(c.family)) {
        err(
          file,
          `${w}.family`,
          named(`"${c.family}" is not one of ${pr.name}'s families (${families.length > 0 ? families.join(', ') : 'it declares none'}): name a family its profession declares (CLOTHING 6)`),
        );
      }
    }
    // a closed recipe waits for its gate, and nothing in the world may teach it before (CLOTHING 6, "Before the take verb")
    if (c.gate !== undefined && c.known !== 'start') {
      err(file, `${w}.gate`, named(`a recipe behind the ${c.gate} gate is known from the start, never found: nothing in the world teaches a closed recipe (CLOTHING 6)`));
    }
    // a made piece never gains weight (MATERIALS M7; CLOTHING 7.7, 17 row 6): worn outputs only, so a meal of weightless herbs stays free
    const inputWeight = c.inputs.reduce((n, s) => n + s.qty * (b.items[s.item]?.weight ?? 1), 0);
    c.outputs.forEach((o, i) => {
      const out = b.items[o.item];
      if (!out?.wear) return;
      const weight = o.qty * (out.weight ?? 1);
      if (weight > inputWeight) {
        err(file, `${w}.outputs.${i}`, named(`${o.item} is worn and weighs ${weight}, more than its inputs (${inputWeight}): a made piece never gains weight (MATERIALS M7) (CLOTHING 7.7)`));
      }
    });
    // a dug-up recipe is taught by something in the world (DECISIONS.md, 2026-10-10: higher tiers are dug up; WEAPONS 5)
    if (c.known === 'found' && !taught.has(id)) {
      err(file, `${w}.known`, named('a found recipe needs a teacher: no fragment\'s "unlocks" and no quest reward\'s "recipes" names it (DECISIONS.md, 2026-10-10)'));
    }
    const has = stationTier[c.station];
    if (has === undefined) err(file, `${w}.station`, named(`no camp part provides a ${c.station}`));
    else if (has < tier) err(file, `${w}.station`, named(`a tier ${tier} recipe needs a ${c.station} of tier ${tier}; the best camp part gives tier ${has}`));
    // a miss keeps part of the inputs, worth less than a success (G40)
    const left = worth(missOutcome(b, c).keep);
    const success = worth(c.outputs);
    if (success > 0 && left >= success) {
      err(file, `${w}.miss`, named(`a miss leaves ${left} of value, no less than a success gives (${success}): a miss keeps a part (G40)`));
    }
    // a try pays back its inputs on average, at the recipe's own level and before luck (CR-16):
    // chance * V(outputs) + (1 - chance) * V(kept on a miss) >= V(inputs)
    const chance = chances[Math.min(tier, chances.length) - 1] ?? 10_000;
    const spent = worth(c.inputs);
    if (chance * success + (10_000 - chance) * left < 10_000 * spent) {
      const average = Math.floor((chance * success + (10_000 - chance) * left) / 10_000);
      err(
        file,
        `${w}.outputs`,
        named(
          `a try gives ${average} of value on average for ${spent} of inputs: a craft never loses value on average; give it more time or fewer inputs (DECISIONS.md, 2026-10-09: the crafting economy)`,
        ),
      );
    }
  }

  // from GATED_TIER up: a level gate or a slow respawn on a node, never a shop
  for (const r of Object.values(b.resources)) {
    const t = tierOf(r.output);
    if (t < GATED_TIER) continue;
    const gate = band(t)[0];
    if (r.level < gate && r.respawn_ms < SLOW_RESPAWN_MS) {
      err(at(r.id), 'node', `${r.output} is tier ${t}: its node needs level ${gate} or a respawn of at least ${SLOW_RESPAWN_MS} ms`);
    }
  }
  for (const s of Object.values(b.shops)) {
    s.sells.forEach((o, i) => {
      const t = tierOf(o.item);
      const sold = b.items[o.item];
      const cat = sold ? itemCategory(sold) : undefined;
      if (t >= GATED_TIER) err(at(s.id), `shop.sells.${i}`, `${o.item} is tier ${t}: from tier ${GATED_TIER} up a thing is found, made or earned, never sold`);
      else if (t >= SOLD_TOOL_TIER && (cat === 'tool' || cat === 'weapon')) {
        err(
          at(s.id),
          `shop.sells.${i}`,
          `${o.item} is a tier ${t} ${cat}: a shop sells a tool, a weapon or ammunition at tier 1 only; a better one is made, found or earned (DECISIONS.md, 2026-10-09)`,
        );
      }
    });
  }

  // kernel review 8.2: (nodes / respawn) * bonus, summed over the merged world
  const budget = rarityBudget(b);
  if (budget.used_ppm > budget.limit_ppm) {
    const pct = (ppm: number) => `${(ppm / 10_000).toFixed(2)}%`;
    const largest = budget.parts[0]!;
    err(
      at(largest.id),
      '',
      `the rarity bonuses of the world add ${pct(budget.used_ppm)}, over the budget of ${pct(budget.limit_ppm)}; the largest part, ${pct(largest.ppm)}, is this one. Fewer nodes, a slower respawn or a lower rarity bring it back.`,
    );
  }
  return issues;
}

/** Somewhere in the game gives it: a value (a node, a dig spot, a recipe, a hunt), a shop for gold, or a quest or expedition reward (G39). */
function inGameSources(b: Bundle): (id: string) => boolean {
  const sold = new Set(Object.values(b.shops).flatMap((s) => s.sells.map((o) => o.item)));
  const rewarded = rewardItems([...Object.values(b.quests), ...Object.values(b.expeditions)].map((x) => x.reward));
  return (id) => b.values[id] !== undefined || sold.has(id) || rewarded.has(id);
}

/**
 * An extension's item that nothing gives passes every other rule and no player ever holds it. Given: what `itemSources`
 * names, a reaction's appear node, a race's first outfit, or a finer grade of a thing given (the hunt yields it in place
 * of the plain one).
 */
function checkUngiven(b: Bundle): Issue[] {
  const given = new Set([
    ...itemSources(b).keys(),
    ...Object.values(b.reactions).flatMap((r) => ('appear' in r.then ? [r.then.appear.output] : [])),
    ...Object.values(b.races).flatMap((r) => (r.outfit ?? []).map((o) => o.item)),
  ]);
  return Object.entries(b.items)
    .filter(([id, it]) => it.creator !== 'core' && !given.has(id) && !(it.grade && given.has(it.grade.of)))
    .map(([id, it]) => ({
      file: it.file,
      where: `items.${id}`,
      message: 'no player can get this item: no recipe, node, find, quest or shop gives it. Give it one, or leave it out of "items" until something does',
      level: 'warning' as const,
    }));
}

/**
 * Worn items and the premium marker (DECISIONS.md, 2026-10-09: the upgrade;
 * crafting and money): a worn item fits its class and its place, a work piece
 * carries small effects capped by its tier, a set can be worn whole, a look
 * counts for nothing, and only a look with no effect carries the premium
 * marker, while staying obtainable in the game (G39, G44).
 */
function checkWear(b: Bundle): Issue[] {
  const issues: Issue[] = [];
  const err = (file: string, where: string, message: string) => issues.push({ file, where, message, level: 'error' });
  const caps = b.params.wear_effect_max_pct;
  const fromGame = inGameSources(b);
  const sets: Record<string, string[]> = {};
  for (const [id, it] of Object.entries(b.items)) {
    const where = `items.${id}`;
    // the bag's cells were halved on 19.12.2026 (kernel 0.53.0): a size an extension wrote before then is in the old cells, so a thing of 1 x 1 reads as a coin
    if (it.size && it.file.startsWith('content/extensions/') && it.size[0] === 1 && it.size[1] === 1) {
      issues.push({ file: it.file, where: `${where}.size`, message: 'the bag\'s cells are half the old size (2026-12-19): a footprint of [1, 1] is now a coin; a thing that took one cell before is [2, 2], the default, so leave "size" out (docs/creators/README.md)', level: 'warning' });
    }
    const base = baseOf(b, it.class);
    const w = it.wear;
    if (!w) {
      if (base === 'garment' || base === 'jewelry') err(it.file, where, `a ${base} piece is worn: give it "wear" with its slot (G44)`);
      if (it.premium_later) err(it.file, `${where}.premium_later`, 'only a look item with no effect may carry the premium marker (G39)');
      continue;
    }
    if (it.kind === 'food' || it.kind === 'fragment') err(it.file, `${where}.wear`, `a ${it.kind} is not worn`);
    if (w.slot === 'hand') {
      if (it.kind !== 'tool') err(it.file, `${where}.wear.slot`, 'the hand holds a tool: an item of kind "tool"');
    } else if (w.slot === 'jewelry') {
      if (base !== 'jewelry') err(it.file, `${where}.wear.slot`, 'the jewelry places take items of class "jewelry"');
    } else if (base !== 'garment') {
      err(it.file, `${where}.wear.slot`, `the ${w.slot} takes items of class "garment"`);
    }
    // a bag on the back gives a grid, and a frame bag a weight bonus (DECISIONS.md, 2026-10-23, 2026-12-09)
    if ((w.grid !== undefined || w.load_bonus !== undefined) && (w.slot !== 'back' || w.look)) {
      err(it.file, `${where}.wear.grid`, 'only a work piece worn on the back gives a grid or a weight bonus');
    }
    if (w.load_bonus !== undefined && w.grid === undefined) err(it.file, `${where}.wear.load_bonus`, 'a weight bonus comes with a bag: give it a "grid" too');
    if (w.look) {
      if (w.effects) err(it.file, `${where}.wear.effects`, 'a look shows and counts for nothing: it has no effects (G44)');
      if (w.set) err(it.file, `${where}.wear.set`, 'a look belongs to no set');
      if (w.slot === 'hand') err(it.file, `${where}.wear.slot`, 'the hand holds a working tool, not a look');
    }
    const tier = it.tier ?? 1;
    const cap = caps[Math.min(tier, caps.length) - 1] ?? 0;
    const named = new Set<string>();
    (w.effects ?? []).forEach((e, i) => {
      if (named.has(e.effect)) err(it.file, `${where}.wear.effects.${i}`, `${e.effect} is named twice: each effect once`);
      named.add(e.effect);
      if (e.value > cap) err(it.file, `${where}.wear.effects.${i}.value`, `a tier ${tier} piece gives at most ${cap}% (wear_effect_max_pct), not ${e.value}% (G44)`);
    });
    if (w.set) {
      if (!w.set.startsWith(`${it.creator}/`)) err(it.file, `${where}.wear.set`, `a set holds one creator's pieces: its id starts with "${it.creator}/"`);
      const set = b.sets[w.set];
      if (!set) err(it.file, `${where}.wear.set`, `no set "${w.set}": declare its effect and value in a content sets row`);
      else if (set.creator !== it.creator) err(it.file, `${where}.wear.set`, `the set "${w.set}" belongs to ${set.creator}, not ${it.creator}`);
      if (!w.look) (sets[w.set] ??= []).push(id);
    }
    if (it.premium_later) {
      if (!w.look || w.effects) err(it.file, `${where}.premium_later`, 'only a look item with no effect may carry the premium marker (G39)');
      else if (!fromGame(id)) {
        err(it.file, `${where}.premium_later`, 'a look with the premium marker stays obtainable in the game: a node, a dig spot, a recipe, a shop for gold, a quest or an expedition gives it (G39)');
      }
    }
  }
  for (const [set, pieces] of Object.entries(sets).sort(([x], [y]) => (x < y ? -1 : 1))) {
    const first = b.items[pieces[0]!]!;
    const where = `items.${first.id}.wear.set`;
    if (pieces.length < 2) {
      err(first.file, where, `the set "${set}" has one piece: a set has two at least`);
      continue;
    }
    const per: Record<string, number> = {};
    for (const id of pieces) {
      const slot = b.items[id]!.wear!.slot;
      per[slot] = (per[slot] ?? 0) + 1;
    }
    const crowded = Object.keys(per)
      .sort()
      .filter((slot) => per[slot]! > (slot === 'jewelry' ? 2 : 1));
    if (per.outfit && (per.top || per.legs)) crowded.push('outfit');
    if (crowded.length > 0) err(first.file, where, `the set "${set}" cannot be worn whole: too many pieces for the ${crowded.join(', ')} (G44)`);
    // a set runs from uncommon to rare (PROGRESSION 5.7; CLOTHING 8 rule 1, 17 row 4): a common piece carries one thing, a legendary one sits at its cap
    for (const id of pieces) {
      const piece = b.items[id]!;
      if (piece.rarity === 'common' || piece.rarity === 'legendary') {
        err(piece.file, `items.${id}.wear.set`, `a ${piece.rarity} piece belongs to no set: sets run from uncommon to rare (PROGRESSION 5.7) (CLOTHING 8)`);
      }
    }
    // a set is one family of one class (MATERIALS M8; CLOTHING 8 rule 2, 17 row 5)
    const kinds = [...new Set(pieces.map((id) => `${b.items[id]!.class}${b.items[id]!.family === undefined ? '' : ` (${b.items[id]!.family})`}`))].sort();
    if (kinds.length > 1) err(first.file, where, `the set "${set}" mixes ${kinds[0]} and ${kinds[1]}: a set is one family of one class (MATERIALS M8) (CLOTHING 8)`);
    const bonus = b.sets[set];
    if (bonus) {
      const highestTier = Math.max(...pieces.map((id) => b.items[id]!.tier ?? 1));
      const cap = caps[Math.min(highestTier, caps.length) - 1] ?? 0;
      const pieceValue = pieces.reduce(
        (sum, id) => sum + (b.items[id]!.wear!.effects ?? []).filter((e) => e.effect === bonus.effect).reduce((n, e) => n + e.value, 0),
        0,
      );
      if (pieceValue + bonus.value > pieces.length * cap) {
        err(bonus.file, `sets.${set}.value`, `the set "${set}" gives ${pieceValue + bonus.value}% ${bonus.effect}; ${pieces.length} pieces give at most ${pieces.length * cap}% at tier ${highestTier} (G44)`);
      }
    }
  }
  for (const [id, set] of Object.entries(b.sets).sort(([x], [y]) => (x < y ? -1 : 1))) {
    if (!sets[id]) err(set.file, `sets.${id}`, `the set "${id}" has no pieces`);
  }
  return issues;
}

/**
 * The equipment foundations (EQUIPMENT 3.3, 3.6; CLOTHING 7.4, 7.5, 7.6, 11; DECISIONS.md, 2026-11-01): a worn
 * piece's soft requirement asks its tier's level, worn attributes and garment traits wait for their readers and
 * keep to their caps and places, and only a look binds: power is never bound (EQUIPMENT 3.6).
 */
function checkEquipment(b: Bundle): Issue[] {
  const issues: Issue[] = [];
  const err = (file: string, where: string, message: string, level: Issue['level'] = 'error') => issues.push({ file, where, message, level });
  const fromGame = inGameSources(b);
  for (const [id, it] of Object.entries(b.items)) {
    const where = `items.${id}`;
    const w = it.wear;
    const tier = it.tier ?? 1;
    if (w?.req) {
      if (w.look) err(it.file, `${where}.wear.req`, 'a look has no wear requirement');
      const asked = wearReqLevel(b, tier);
      if (w.req.level !== asked) {
        err(it.file, `${where}.wear.req.level`, `a tier ${tier} piece asks level ${asked} (wear_req_level), not ${w.req.level} (PROGRESSION 5.6)`);
      }
      const pr = b.professions[w.req.school];
      if (pr && w.req.level > pr.xp_levels.length + 1) {
        err(
          it.file,
          `${where}.wear.req.level`,
          `level ${w.req.level} is above ${pr.name}'s top level ${pr.xp_levels.length + 1}: below it the piece counts up to what a piece one tier above the wearer's own gives`,
          'warning',
        );
      }
    }
    if (w?.attrs) {
      err(it.file, `${where}.wear.attrs`, 'an attribute bonus waits for its reader: no verb reads worn attributes yet (PROGRESSION 5.6)');
      if (w.look) err(it.file, `${where}.wear.attrs`, 'a look shows and counts for nothing: no attribute bonus (G44)');
      const cap = attrBonusMax(b, tier);
      for (const [a, v] of Object.entries(w.attrs)) {
        if (v !== undefined && v > cap) err(it.file, `${where}.wear.attrs.${a}`, `a tier ${tier} piece gives at most ${cap} (attr_bonus_max), not ${v} (PROGRESSION 5.6)`);
      }
    }
    if (w?.trait) {
      err(it.file, `${where}.wear.trait`, 'a garment trait waits for its reader: no place condition is built yet (BODY_CLOCKS 9; G34)');
      const places = TRAIT_SLOTS[w.trait];
      if (!places.includes(w.slot)) err(it.file, `${where}.wear.trait`, `${w.trait} goes on the ${places.join(', ')}, not the ${w.slot} (BODY_CLOCKS 6.1)`);
      if (w.look) err(it.file, `${where}.wear.trait`, 'a look carries no trait');
    }
    // binding (EQUIPMENT 3.6): left out or none, the item trades
    if (it.bind === undefined || it.bind === 'none') continue;
    if (it.weapon) {
      err(it.file, `${where}.bind`, 'a weapon is never bound (WEAPONS 13; EQUIPMENT 3.6)');
      continue;
    }
    if (w?.look !== true) {
      err(it.file, `${where}.bind`, 'only a look binds; power is never bound (EQUIPMENT 3.6)');
      continue;
    }
    if (it.bind === 'character') continue;
    if (it.premium_later) {
      err(it.file, `${where}.bind`, 'the premium marker is on the copy found in the game, which trades (G39)');
    } else if (fromGame(id)) {
      err(it.file, `${where}.bind`, 'the found copy trades (G39): a look bought with money is its own item, bound to the account; this one comes from the game');
    }
  }
  return issues;
}

/**
 * Words a change retired, which the creators' guide must not teach any more
 * (DECISIONS.md, 2026-10-22: the races replace the starters; a start is a race
 * in a wake pocket).
 */
const RETIRED_WORDS: { file: string; word: RegExp; now: string }[] = [
  { file: 'docs/creators/README.md', word: /\bstarters?\b/i, now: 'a race (chosen) in a wake pocket (drawn by the seed): "race" and "pocket"' },
];

/** Spawn caps per 1000 habitat tiles by danger (docs/design/HUNTING.md section 8): fleeing, defending, hunting. */
const HUNT_CAPS = [12, 8, 5] as const;

/**
 * Loose stones (DECISIONS.md, 2026-11-22; docs/design/LOOSE_STONES.md): the numbers say what they must (a large stone
 * is thrown shorter than a small one, needs the might a bare-handed start lacks yet a start with one point has, and
 * every pile fits its area), and each spot lies on ground a foot stands on, once, with room left in its area for the
 * stones a player sets down and throws.
 */
function checkStones(b: Bundle, origin: Record<string, string>): Issue[] {
  const issues: Issue[] = [];
  const mapFile = origin[b.map.id] ?? 'content';
  const err = (file: string, where: string, message: string) => issues.push({ file, where, message, level: 'error' });
  const c = b.params.stones;
  const entries = b.params.liftables;
  for (const [id, entry] of Object.entries(entries)) {
    const where = `params.liftables.${id}`;
    if (!b.sprites[entry.sprite]) err(PARAMS_FILE, `${where}.sprite`, `no sprite "${entry.sprite}" in any kit`);
    if (entry.class === 'hand' && b.items[id]?.weight !== entry.weight) {
      err(PARAMS_FILE, `${where}.weight`, 'a hand entry must name an item with the same weight');
    }
    if (entry.class === 'hand' || entry.class === 'arms') {
      if (entry.throw_range < 1) err(PARAMS_FILE, `${where}.throw_range`, 'a throwable entry needs a positive range');
    } else if (entry.throw_range !== 0 || entry.roll !== 0) {
      err(PARAMS_FILE, where, 'push and fixed entries must have zero throw range and roll');
    }
  }
  if (entries[b.params.hunt.throw_item]?.class !== 'hand') err(PARAMS_FILE, 'params.hunt.throw_item', 'the hunt throw item must name a hand liftable');
  const torch = b.params.torch;
  if (torch && entries[torch.flies_as]?.class !== 'hand') err(PARAMS_FILE, 'params.torch.flies_as', 'a thrown torch flies as a hand liftable');
  for (const [id, item] of Object.entries(b.items)) {
    if (item.tool?.kind !== 'torch') continue;
    if (!torch) err(item.file, `items.${id}.tool.kind`, 'a torch needs the numbers of `params.torch`');
    if (item.wear?.slot !== 'hand') err(item.file, `items.${id}.wear`, 'a torch is held: give it "wear" with the slot "hand"');
  }
  if (c.pile_max > c.area_cap) err(PARAMS_FILE, 'params.stones.pile_max', 'a pile never holds more than an area does: pile_max <= area_cap');
  // The original stones keep their specific range, roll and starting-might balance.
  const small = entries['core/stone'];
  const large = entries['core/large-stone'];
  if (small && large) {
    const where = 'params.liftables.core/large-stone';
    if (large.throw_range > small.throw_range) err(PARAMS_FILE, `${where}.throw_range`, 'a large stone is thrown no farther than a small one');
    if (large.roll > small.roll) err(PARAMS_FILE, `${where}.roll`, 'a large stone runs on no farther than a small one');
    const hardEdge = (might: number) => idiv((b.params.load.base + b.params.per_point.might * might) * b.params.load.max_permille, 1000);
    if (large.weight <= hardEdge(0) || large.weight > hardEdge(1)) {
      err(PARAMS_FILE, `${where}.weight`, `a large stone needs one point of might at a bare start: weight is over ${hardEdge(0)} and at most ${hardEdge(1)}`);
    }
  }
  const spots = b.map.stones?.spots ?? [];
  const walkable = makeWalkable(b);
  const seen = new Set<string>();
  const perArea: Record<string, number> = {};
  spots.forEach((spot, i) => {
    const where = `map.stones.spots[${i}]`;
    const key = `${spot.x},${spot.y}`;
    if (!entries[spot.kind]) err(mapFile, `${where}.kind`, `no liftable entry "${spot.kind}" exists`);
    if (spot.x >= b.map.width || spot.y >= b.map.height) return err(mapFile, where, `(${key}) is outside the map`);
    if (!walkable(spot.x, spot.y, { restored: [], camp: [] }) || tagAt(b.map, spot.x, spot.y) === 'water') err(mapFile, where, `(${key}) is not ground a foot stands on: a stone lies where it can be lifted`);
    if (seen.has(key)) err(mapFile, where, `two stones lie at ${key}: one spot a tile`);
    seen.add(key);
    const area = areaKey(b, spot.x, spot.y);
    perArea[area] = (perArea[area] ?? 0) + 1;
  });
  for (const [area, n] of Object.entries(perArea).sort(([x], [y]) => (x < y ? -1 : 1))) {
    if (n > c.area_cap - 2) err(mapFile, 'map.stones.spots', `area ${area} holds ${n} stones at their spots: at most area_cap - 2 (${c.area_cap - 2}), so stones can still be set down and thrown there`);
  }
  return issues;
}

/**
 * The hunt foundations (docs/design/HUNTING.md sections 5-10; DECISIONS.md, "The hunt foundations"): a hunted kind drops plain goods
 * of the five goods classes at or below its tier, with shares that sum to 100, under the spawn cap of its danger; a
 * protected kind is never dressed; a grade is a plain good's twin; and no good of the hunt is sold.
 */
/**
 * A map of a later frame says how every earlier save is carried (kernel/src/adapt.ts): the ordered `earlier` steps,
 * then today's one shift (`moved`) or slot-by-slot carry (`remap`). A remap names each source and target slot once,
 * and a source id must still be a target in that step (a slot that left the map carries nothing, so naming it is a
 * mistake to catch here, not a tile lost quietly on the phone).
 */
export function checkFrame(b: Bundle, origin: Record<string, string>): Issue[] {
  const issues: Issue[] = [];
  const file = origin[b.map.id] ?? 'content';
  const err = (where: string, message: string) => issues.push({ file, where, message, level: 'error' });
  const { frame, moved, remap, earlier } = b.map;
  if (moved && remap) err('map.remap', 'a map carries saves by `moved` or by `remap`, not both');
  if ((moved || remap) && (frame ?? 1) <= 1) err(remap ? 'map.remap' : 'map.moved', 'only a map of frame 2 or more carries saves: raise `frame` with it');
  const today = new Set(b.map.slots.map((s) => s.id));
  const seen = new Set<string>();
  (remap?.slots ?? []).forEach((s, i) => {
    if (seen.has(s.id)) err(`map.remap.slots.${i}.id`, `"${s.id}" is listed twice`);
    seen.add(s.id);
    if (!today.has(s.id)) err(`map.remap.slots.${i}.id`, `"${s.id}" is no slot of today's map, so nothing saved in it can be carried`);
  });
  const now = frame ?? 1;
  if (now >= 2 || earlier) {
    if (now >= 2 && !moved && !remap) err('map', `a map of frame ${frame} needs a \`moved\` or \`remap\` step into today's frame`);
    const frames = new Set<number>();
    let previous = 1;
    for (const [i, step] of (earlier ?? []).entries()) {
      const where = `map.earlier.${i}`;
      if (step.frame < 2) err(`${where}.frame`, 'an earlier step starts at frame 2, not frame 1');
      if (step.frame >= now) err(`${where}.frame`, `frame ${step.frame} is not earlier than today's frame ${now}`);
      if (frames.has(step.frame)) err(`${where}.frame`, `frame ${step.frame} is listed twice: each earlier frame has one step`);
      else frames.add(step.frame);
      if (step.frame < previous) err(`${where}.frame`, `earlier steps ascend by frame: ${step.frame} comes after ${previous}`);
      previous = step.frame;

      if (step.moved && step.remap) err(where, 'an earlier step carries saves by `moved` or by `remap`, not both');
      else if (!step.moved && !step.remap) err(where, 'an earlier step needs `moved` or `remap` to carry saves');

      if (step.moved && step.slots) err(`${where}.slots`, 'a moved step has no slots: its whole frame shifts together');
      if (step.remap) {
        if (!step.slots) err(`${where}.slots`, 'a remap step needs the slots of its own frame as targets');
        const fromSeen = new Set<string>();
        step.remap.slots.forEach((slot, n) => {
          if (fromSeen.has(slot.id)) err(`${where}.remap.slots.${n}.id`, `"${slot.id}" is listed twice in this earlier remap`);
          fromSeen.add(slot.id);
        });
        const targets = new Set<string>();
        (step.slots ?? []).forEach((slot, n) => {
          if (targets.has(slot.id)) err(`${where}.slots.${n}.id`, `"${slot.id}" is listed twice in this earlier frame's slots`);
          targets.add(slot.id);
        });
        step.remap.slots.forEach((slot, n) => {
          if (!targets.has(slot.id)) err(`${where}.remap.slots.${n}.id`, `"${slot.id}" is no slot of frame ${step.frame}, so nothing saved in it can be carried`);
        });
        (step.slots ?? []).forEach((slot, n) => {
          if (slot.x + slot.w > step.width || slot.y + slot.h > step.height) err(`${where}.slots.${n}`, `"${slot.id}" reaches outside frame ${step.frame} (${step.width}x${step.height})`);
        });
        // the next remap lists the same ground, moved by the steps between: the two may not disagree. Where only moves follow, today's
        // slots stand in for it loosely, since a slot may have been given a new place: slots copied from today without the move are caught
        let n = i + 1;
        let dx = 0;
        let dy = 0;
        while (earlier![n]?.moved) {
          dx += earlier![n]!.moved!.dx;
          dy += earlier![n]!.moved!.dy;
          n++;
        }
        const into = earlier![n]?.frame ?? now;
        const source = earlier![n]?.remap ?? (n === earlier!.length ? remap : undefined);
        if (n === earlier!.length && moved) {
          dx += moved.dx;
          dy += moved.dy;
          const last = new Map(b.map.slots.map((s) => [s.id, s]));
          const at = (ox: number, oy: number) => (step.slots ?? []).filter((s) => last.get(s.id)?.x === s.x + ox && last.get(s.id)?.y === s.y + oy).length;
          if ((dx !== 0 || dy !== 0) && at(0, 0) > at(dx, dy)) err(`${where}.slots`, `these are today's slots, already moved by ${dx},${dy}: give them where they lay in frame ${step.frame}`);
        }
        const later = new Map((source?.slots ?? []).map((s) => [s.id, s]));
        (step.slots ?? []).forEach((slot, k) => {
          const same = later.get(slot.id);
          if (into > step.frame && same && (same.x !== slot.x + dx || same.y !== slot.y + dy || same.w !== slot.w || same.h !== slot.h)) {
            err(`${where}.slots.${k}`, `"${slot.id}" lies elsewhere in the remap into frame ${into}: both name where it lay in frame ${step.frame}`);
          }
        });
      }
    }
    for (let n = 2; n < now; n++) if (!frames.has(n)) err('map.earlier', `no earlier step carries saves into frame ${n}`);
  }
  return issues;
}

function checkHunt(b: Bundle, origin: Record<string, string>): Issue[] {
  const issues: Issue[] = [];
  const mapFile = origin[b.map.id] ?? 'content';
  const err = (file: string, where: string, message: string) => issues.push({ file, where, message, level: 'error' });
  const kinds = b.map.creatures?.kinds ?? {};
  const hunted = Object.entries(kinds)
    .filter(([, k]) => k.hunt)
    .sort(([x], [y]) => (x < y ? -1 : 1));
  const goodsClasses = new Set(GOODS.map((g) => `core/${g}`));
  if (hunted.length > 0) {
    for (const cls of goodsClasses) if (!b.classes[cls]) err(mapFile, 'map.creatures.kinds', `the goods class "${cls}" is not declared (content/core/items/goods.json)`);
  }
  for (const [id, k] of Object.entries(kinds).sort(([x], [y]) => (x < y ? -1 : 1))) {
    const where = `map.creatures.kinds.${id}`;
    if (k.protected && k.hunt) err(mapFile, `${where}.hunt`, 'a protected creature is never dressed: drop "hunt" or "protected" (HUNTING 10)');
    const h = k.hunt;
    if (!h) continue;
    const shares = h.drops.reduce((n, d) => n + d.share_pct, 0);
    if (shares !== 100) err(mapFile, `${where}.hunt.drops`, `shares sum to ${shares}, they must sum to 100`);
    const seen = new Set<string>();
    h.drops.forEach((d, i) => {
      const at = `${where}.hunt.drops.${i}.item`;
      const it = b.items[d.item];
      if (!it) return err(mapFile, at, `no item "${d.item}"`);
      if (!it.class || !goodsClasses.has(it.class)) err(mapFile, at, `${d.item} is not a good: a drop is meat, hide, bone, sinew or feather (HUNTING 6, G45)`);
      else if (seen.has(it.class)) err(mapFile, at, `${d.item} is a second ${it.class.slice('core/'.length)}: each good once (HUNTING 6)`);
      else seen.add(it.class);
      if (it.grade) err(mapFile, at, `${d.item} is a finer grade: name the plain good, the grade follows the animal (HUNTING 5)`);
      if ((it.tier ?? 1) > h.tier) err(mapFile, at, `${d.item} is tier ${it.tier}, above the animal's tier ${h.tier}`);
    });
    const cap = HUNT_CAPS[h.danger];
    if (h.spawn.cap_per_1000 > cap) {
      err(mapFile, `${where}.hunt.spawn.cap_per_1000`, `at most ${cap} per 1000 habitat tiles at danger ${h.danger} (HUNTING 8), not ${h.spawn.cap_per_1000}`);
    }
    if (h.spawn.refill_min !== undefined) {
      const [lo, hi] = h.danger > 0 ? [10, 12] : h.size === 'small' ? [3, 5] : [6, 8];
      if (h.spawn.refill_min < lo || h.spawn.refill_min > hi) {
        err(mapFile, `${where}.hunt.spawn.refill_min`, `a taken ${h.danger > 0 ? 'predator' : `${h.size} animal`} is back in ${lo} to ${hi} minutes of play (HUNTING 8), not ${h.spawn.refill_min}`);
      }
    }
    if (h.danger === 2 && h.size === 'small') err(mapFile, `${where}.hunt.danger`, 'a small animal does not hunt the player: danger 2 is medium or large (HUNTING 8)');
  }
  const grades = Object.values(b.items)
    .filter((it) => it.grade)
    .sort((x, y) => (x.id < y.id ? -1 : 1));
  for (const it of grades) {
    const g = it.grade!;
    const where = `items.${it.id}.grade`;
    const of = b.items[g.of];
    if (!of) {
      err(it.file, `${where}.of`, `no item "${g.of}"`);
      continue;
    }
    if (of.grade) err(it.file, `${where}.of`, `${g.of} is a grade itself: point at the plain good`);
    if (of.class !== it.class || of.kind !== it.kind || (of.tier ?? 1) !== (it.tier ?? 1)) {
      err(it.file, where, `a grade keeps the plain good's class, kind and tier (${g.of})`);
    }
    const twin = grades.find((x) => x !== it && x.grade!.of === g.of && x.grade!.step === g.step);
    if (twin && twin.id < it.id) err(it.file, `${where}.step`, `${twin.id} is already grade ${g.step} of ${g.of}`);
  }
  const goods = huntGoods(b);
  for (const shop of Object.values(b.shops).sort((x, y) => (x.id < y.id ? -1 : 1))) {
    shop.sells.forEach((o, i) => {
      if (goods.has(o.item)) err(origin[shop.id] ?? 'content', `shop.sells.${i}`, `${o.item} is sold: no good of the hunt carries a price (HUNTING 9)`);
    });
  }
  return issues;
}

function checkRetiredWords(): Issue[] {
  const issues: Issue[] = [];
  for (const { file, word, now } of RETIRED_WORDS) {
    const abs = join(REPO_ROOT, file);
    if (!existsSync(abs)) continue;
    readFileSync(abs, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (word.test(line)) issues.push({ file, where: `line ${i + 1}`, message: `names a retired word (${word.source}): say ${now}`, level: 'error' });
      });
  }
  return issues;
}

/** Rule R11: values may move only within the drift budget of the committed anchor. */
function checkDrift(b: Bundle): Issue[] {
  const file = toRepoPath(LOCK_FILE);
  if (!existsSync(LOCK_FILE)) {
    return [{ file, where: '', message: 'no value anchor yet: run "pnpm values" and commit content/values.lock.json', level: 'warning' }];
  }
  const lock = JSON.parse(readFileSync(LOCK_FILE, 'utf8')) as { values: Record<string, number> };
  const issues: Issue[] = [];
  const budget = b.params.drift_budget_permille;
  for (const [id, v] of Object.entries(b.values)) {
    const old = lock.values[id];
    if (old === undefined || old === 0) continue;
    const drift = Math.abs(v - old) * 1000;
    if (drift > budget * old) {
      issues.push({
        file: b.items[id]?.file ?? file,
        where: id,
        message: `value moved from ${old} to ${v} (${Math.round(drift / old) / 10}%), over the ${budget / 10}% budget. A core maintainer re-anchors with "pnpm values".`,
        level: 'error',
      });
    }
  }
  return issues;
}

/** The two grids a sprite may be drawn on: art pixels per tile side, 16 (density 1) or 64 (density 4). */
const DENSITY_SCALE: Record<number, number> = { 1: 1, 4: 4 };

/** The anim tool's one frame, read when first asked (the checks that never meet a density 4 character do not read it). */
let animFrameCache: [number, number] | undefined;
function animFrame(): [number, number] {
  if (!animFrameCache) {
    const file = join(REPO_ROOT, 'tools', 'anim', 'anim.json');
    animFrameCache = (JSON.parse(readFileSync(file, 'utf8')) as { frame: { size: [number, number] } }).frame.size;
  }
  return animFrameCache;
}

/** What a sprite of this group should measure at a density: an exact size, or a ceiling for a prop. */
function sizeRule(name: string, m: number): { w: number; h: number; exact: boolean; what: string } {
  const group = name.split('/')[0];
  if (group === 'tiles' || group === 'items') return { w: 16 * m, h: 16 * m, exact: true, what: `${group} are` };
  const work = group === 'chars' && /_work_(down|left|up|right)$/.test(name);
  // at density 4 every character frame, a walk or a work pose, is the anim tool's one frame (tools/anim/anim.json
  // `frame`), the size its clips are drawn at: one size definition for the kit and the tool
  if (group === 'chars' && m === 4) {
    const [w, h] = animFrame();
    return { w, h, exact: true, what: work ? 'work poses are' : 'character frames are' };
  }
  // on the old 16 grid a work pose is twice a walk frame so a raised tool fits; its feet stay on the same spot as the walk frames
  if (work) return { w: 32 * m, h: 32 * m, exact: true, what: 'work poses are' };
  if (group === 'chars') return { w: 16 * m, h: 24 * m, exact: true, what: 'character frames are' };
  // a prop reaches six tiles a side at density 4 (STYLE.md section 1b), four at density 1
  const top = m === 4 ? 384 : 64;
  return { w: top, h: top, exact: false, what: `${group} are at most` };
}

/**
 * A clip that needs more room than the walk's frame is drawn on a 192 px frame (DECISIONS 2026-11-23): the carry clip, a figure with a
 * stone held over its head. The 128 frame stands bottom-centred on it, so the feet keep their place; only the carry and lift verbs have one.
 */
const WIDE_FRAME = 192;
const WIDE_CLIP = /^chars\/[a-z0-9]+_(carry|lift)_(left|front|back)$/;

const GAIT_CLIP = /_(jog|slow_walk|run|sneak)_[a-z]+$/;

/**
 * A clip sheet of a figure may have a cell of its own (a drawing at another size, cut close): even sides, since its normal map is half its size, and the ground point on the
 * middle column, since the game flips a frame about its middle. No larger than the mask that keeps her colours where something stands before her (figure-mask.ts). `ownCellProblem` holds the drawing off the cell's edge. Not the walk sheets (`stride`), which are the anim tool's.
 */
function ownCell(name: string, s: { w: number; h: number; density?: number; clip?: { anchor: readonly number[] } }): boolean {
  if (s.clip === undefined || (s.density ?? 1) !== 4 || !name.startsWith('chars/') || fits(name, s.w, s.h, 4)) return false;
  return s.w % 2 === 0 && s.h % 2 === 0 && s.w <= MASK_SIDE && s.h <= MASK_SIDE && s.clip.anchor[0]! * 2 === s.w;
}

/** A sheet cut in a cell of its own keeps one clear pixel all round in every frame: a drawing that reaches the edge was cut off, or shows a line of the next frame when it is drawn between pixels. */
export function ownCellProblem(name: string, s: { w: number; h: number; frames: number; cols?: number; density?: number; clip?: { anchor: readonly number[] } }, png: { width: number; height: number; data: Uint8Array }): string | undefined {
  if (!ownCell(name, s)) return undefined;
  // the torch's pieces and their places are written in rows and columns of the 128 cell (held-torch.data.json): on another cell she would walk with her light on and no torch, or hold it off her hand
  if (torchSheetOf(name) || /_torch_[a-z]+$/.test(name)) return `the torch in her hand is laid on this sheet by the rows of a 128x128 cell (game/src/held-torch.data.json): a ${s.w}x${s.h} cell needs the torch's pieces for it first`;
  const lowest: number[] = [];
  for (let f = 0; f < s.frames; f++) {
    const at = frameRect(s, f);
    let low = -1;
    for (let y = s.h - 1; y >= 0 && low < 0; y--) for (let x = 0; x < s.w; x++) if ((png.data[((at.y + y) * png.width + at.x + x) * 4 + 3] ?? 0) > 0) low = y;
    lowest.push(low);
    for (let y = 0; y < s.h; y++) {
      const step = y === 0 || y === s.h - 1 ? 1 : s.w - 1;
      for (let x = 0; x < s.w; x += step) {
        if ((png.data[((at.y + y) * png.width + at.x + x) * 4 + 3] ?? 0) > 0) return `frame ${f} reaches the edge of its ${s.w}x${s.h} cell at ${x},${y}: leave one clear pixel all round, or give the sheet a larger cell`;
      }
    }
  }
  // the game takes the row she stands on from the first frame (kitart.ts standingRows): a gait that begins with her feet in the air would lay every frame of it too low
  const low = Math.max(...lowest);
  if (GAIT_CLIP.test(name) && lowest[0] !== low) return `the first frame's feet stand on row ${lowest[0]} and the lowest frame's on row ${low}: a gait's sheet begins on the frame that stands lowest, the game reads the ground from it`;
  return undefined;
}

function fits(name: string, w: number, h: number, m: number): boolean {
  if (m === 4 && WIDE_CLIP.test(name) && w === WIDE_FRAME && h === WIDE_FRAME) return true;
  const r = sizeRule(name, m);
  return r.exact ? w === r.w && h === r.h : w <= r.w && h <= r.h;
}

/**
 * V-1, size: a sprite measures what its group says at its density (16 or 64 art pixels per tile). A size that
 * belongs to the other density is named as such, so a 64x64 tile that forgot `density: 4` is not read as a bad one.
 */
export function spriteSizeProblem(name: string, s: { w: number; h: number; density?: number; clip?: { anchor: readonly number[] } }): string | undefined {
  const density = s.density ?? 1;
  const m = DENSITY_SCALE[density];
  if (m === undefined) return `density is ${density}, it is 1 (16 art pixels per tile) or 4 (64 per tile)`;
  if (fits(name, s.w, s.h, m) || ownCell(name, s)) return undefined;
  const other = density === 1 ? 4 : 1;
  const here = sizeRule(name, m);
  const there = sizeRule(name, DENSITY_SCALE[other]!);
  const said = (r: typeof here) => `${r.w}x${r.h}`;
  const hint = fits(name, s.w, s.h, DENSITY_SCALE[other]!)
    ? `; this size is a density ${other} size, so set "density": ${other} or draw it on the ${density === 1 ? '16' : '64'} px grid`
    : '';
  const own = m === 4 && s.clip !== undefined && name.startsWith('chars/') ? `; a clip may have a cell of its own, both sides even, ${MASK_SIDE} at most, its anchor on the middle column` : '';
  return `${here.what} ${said(here)} at density ${density} (${said(there)} at density ${other}), this one is ${s.w}x${s.h}${hint}${own}`;
}

/**
 * A distance-locked walk sheet (`stride`) is the poses of a cycle and, last, one standing pose: at least two poses,
 * and its ground point is inside the frame, at the middle of the frame's width (the sprite stands on its centre).
 */
export function strideProblem(s: { w: number; h: number; frames: number; stride?: { travel_mpx: number; anchor: number[] } }): string | undefined {
  if (!s.stride) return undefined;
  if (s.frames < 3) return `a stride sheet is at least two poses and the standing frame (3 frames), this one has ${s.frames}`;
  const [ax, ay] = s.stride.anchor as [number, number];
  if (ax * 2 !== s.w) return `the stride anchor x is ${ax}, the middle of a ${s.w} px frame is ${s.w / 2}`;
  if (ay < 1 || ay > s.h) return `the stride anchor y is ${ay}, it is a row of the ${s.h} px frame (1 to ${s.h})`;
  return undefined;
}

/** The joints file of a sheet: beside it, under its name. */
export const jointsFileOf = (sheet: string): string => sheet.replace(/\.png$/, '.joints.json');

/**
 * A sheet may hold its poses for less than two frames of the screen (`hold_ms`) only when it is a front walk, or a slow walk from the side, that `pnpm clip:gate` would let past 30 drawings a second: the same
 * two numbers, read here on the picture in the kit (tools/src/clip-gate-many.ts), so the word in the kit file can never outlive the drawings it was given for, and at most 60 drawings a
 * second at the pace of its gait (a jog's poses are laid `WALK_POSE_STRETCH` further apart, which only lowers it). A walk sheet over 30 a second that names none is refused too.
 */
export function shortHoldProblem(s: { w: number; h: number; frames: number; clip?: { view: string; verb: string; hold_ms?: number; travel_mpx?: number; fit_permille?: number } }, abs: string): string | undefined {
  if (!s.clip || (!['jog', 'slow_walk'].includes(s.clip.verb) && s.clip.hold_ms === undefined)) return undefined;
  const rate = s.clip.travel_mpx === undefined ? undefined : (s.clip.verb === 'jog' ? CLIP_LIMITS.PACE_WALK : CLIP_LIMITS.PACE_SLOW_WALK) / ((s.clip.travel_mpx * (s.clip.fit_permille ?? 1000)) / 1e6);
  if (s.clip.hold_ms === undefined) {
    if (rate === undefined || rate <= CLIP_LIMITS.POSES_PER_S_MAX) return undefined;
    return `the sheet shows ${rate.toFixed(1)} drawings a second at its gait's pace, at most ${CLIP_LIMITS.POSES_PER_S_MAX}; only a front walk or a side slow walk of close drawings may show more, and it names its hold_ms`;
  }
  if (!mayShowMany(s.clip.verb === 'jog' ? 'figure-walk' : `figure-${s.clip.verb}`, s.clip.view === 'left' ? 'side' : s.clip.view)) return `only a front walk (jog or slow_walk) or a side slow_walk may name a hold_ms, this one is a ${s.clip.view} ${s.clip.verb}`;
  if (rate === undefined) return 'a hold_ms is for a walk drawn for the distance: the clip names no travel_mpx';
  if (rate > MANY_POSES_PER_S_MAX) return `the sheet shows ${rate.toFixed(1)} drawings a second at its gait's pace, at most ${MANY_POSES_PER_S_MAX}`;
  const joints = jointsFileOf(abs);
  const bad = checkDrawings({ sheet: readFileSync(abs), cellWidth: s.w, cellHeight: s.h, ...(existsSync(joints) ? { joints: readFileSync(joints, 'utf8') } : {}) }, s.frames).filter((c) => !c.pass);
  return bad.length === 0 ? undefined : `a hold_ms under two frames of the screen is for a sheet of close drawings: ${bad.map((c) => `${c.id} ${JSON.stringify(c.value)} (${String(c.bar)})`).join('; ')}`;
}

/** The longer side a drawn item must pass: the smallest item of the core at 64 px spans 28, a drawing shrunk by mistake about 10. */
const SPECK_PX = 20;

/** An item picture at 64 px whose whole drawing is a speck, or undefined. */
export function speckProblem(name: string, s: { w: number; h: number; density?: number; frames: number }, png: PNG): string | undefined {
  if (!name.startsWith('items/') || s.density !== 4 || s.frames !== 1) return undefined;
  let left = png.width, right = -1, top = png.height, bottom = -1;
  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      if ((png.data[(y * png.width + x) * 4 + 3] ?? 0) === 0) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  const w = right - left + 1;
  const h = bottom - top + 1;
  if (right < 0 || Math.max(w, h) > SPECK_PX) return undefined;
  return `the drawing fills only ${w}x${h} pixels of its ${s.w}x${s.h} picture, so in the bag it is a speck. If "pnpm kit:import" shrank a drawing made at its own size, import it again with --blocks=1.`;
}

/**
 * V-1: every sprite exists, has the published size, and uses the core palette and its own declared ramps;
 * and it is drawn rich at 64 px per tile unless the core kit still waits to redraw it (DECISIONS.md, 2026-10-23).
 */
export function checkKits(a: Assembled): Issue[] {
  const issues: Issue[] = [];
  let normalsLock: ReturnType<typeof readNormalsLock> | undefined;
  const core = CORE_PALETTE.map((h) => h.toLowerCase());
  for (const [kitId, kit] of Object.entries(a.kits)) {
    const kitFile = `${kit.rel}/kit.json`;
    if (kit.palette && kit.palette.join(',') !== CORE_PALETTE.join(',')) {
      issues.push({ file: kitFile, where: 'kit.palette', message: 'differs from the core palette in tools/src/kit/palette.ts', level: 'error' });
    }
    // A declared ramp is held to the rule: five or six steps, each lighter than the one below, the hue moving.
    const ramps = kit.ramps ?? [];
    const rampById = new Map<string, { id: string; steps: readonly string[] }>();
    for (const [index, ramp] of ramps.entries()) {
      const where = `kit.ramps.${index}`;
      if (rampById.has(ramp.id)) issues.push({ file: kitFile, where, message: `the ramp "${ramp.id}" is declared twice`, level: 'error' });
      // A shared ramp (palette v2) is the same in every kit: a kit may repeat it, never change it.
      const shared = coreRamp(ramp.id);
      if (shared !== undefined && shared.steps.join(',') !== ramp.steps.map((s) => s.toLowerCase()).join(',')) {
        issues.push({ file: kitFile, where, message: `the ramp "${ramp.id}" is a shared ramp of palette v2 (tools/src/kit/palette.ts) and its steps differ; a kit's own ramp takes another id`, level: 'error' });
      }
      rampById.set(ramp.id, ramp);
      for (const problem of rampProblems(ramp)) {
        issues.push({ file: kitFile, where, message: `the ramp "${ramp.id}" ${problem}`, level: 'error' });
      }
    }
    for (const [name, s] of Object.entries(kit.sprites)) {
      const where = `kit.sprites.${name}`;
      const problem = spriteSizeProblem(name, s);
      if (problem) issues.push({ file: kitFile, where, message: problem, level: 'error' });
      const strideIssue = strideProblem(s);
      if (strideIssue) issues.push({ file: kitFile, where, message: strideIssue, level: 'error' });
      const rich = richProblem(kitId, name, s);
      if (rich) issues.push({ file: kitFile, where, message: rich, level: 'error' });
      // A tree on other roots is the first drawing's size as long as its crown and trunk are that drawing's (tools/src/kit/root-kinds.ts); if not, it is judged on its own
      const firstOf = kitId === 'core/base-kit' ? kit.sprites[ROOT_KINDS[name]?.first ?? ''] : undefined;
      const pair = firstOf && [firstOf.file, s.file].map((f) => join(kit.dir, f));
      const rooted = pair?.every((f) => existsSync(f)) ? { problem: rootKindProblem(name, readPng(pair[0]!), readPng(pair[1]!)) } : undefined;
      if (rooted?.problem) issues.push({ file: kitFile, where, message: rooted.problem, level: 'error' });
      const sized = rooted !== undefined && rooted.problem === undefined;
      // A declared height in characters is held to its kind's floor (NATURE section 1, STYLE 1b).
      if (!sized || s.scale === undefined) for (const message of scaleProblems(name, s.scale, s.clip !== undefined)) issues.push({ file: kitFile, where: `art.scale.${kitId}:${name}`, message, level: 'warning' });
      const abs = join(kit.dir, s.file);
      if (!existsSync(abs)) {
        issues.push({ file: kitFile, where, message: `missing file ${kit.rel}/${s.file}`, level: 'error' });
        continue;
      }
      // A sprite the normal maps cover carries a current one (tools/src/kit/normals.ts; the depth track, public #1204)
      const clash = normalsCover(kitId, name) ? mapClash(s.file, new Set(Object.values(kit.sprites).map((x) => x.file))) : undefined;
      if (clash) issues.push({ file: kitFile, where: `normals.${name}`, message: `${name} ${clash}`, level: 'error' });
      else if (normalsCover(kitId, name)) {
        // the lock is the repository's, wherever the content was read from (a test reads a copy of it)
        normalsLock ??= readNormalsLock(REPO_ROOT);
        const nf = normalFileOf(s.file);
        const partner = partnerOf(name);
        const partnerAbs = partner && kit.sprites[partner.name] ? join(kit.dir, kit.sprites[partner.name]!.file) : undefined;
        const problem = normalProblem(normalsLock, `${kitId}:${name}`, abs, join(kit.dir, nf), `${kit.rel}/${nf}`, readPng(abs), partnerAbs);
        if (problem) issues.push({ file: kitFile, where: `normals.${name}`, message: `${name} ${problem}`, level: 'error' });
        else {
          const dome = domeProblem(`${kitId}:${name}`, readPng(abs), readPng(join(kit.dir, nf)));
          if (dome) issues.push({ file: kitFile, where: `normals.${name}`, message: `${name} ${dome}`, level: 'error' });
        }
      }
      let png: PNG;
      try {
        png = readPng(abs);
      } catch {
        issues.push({ file: `${kit.rel}/${s.file}`, where: '', message: 'not a readable PNG', level: 'error' });
        continue;
      }
      const grid = sheetGrid(s);
      if (png.width !== grid.width || png.height !== grid.height) {
        issues.push({
          file: `${kit.rel}/${s.file}`,
          where: '',
          message: `is ${png.width}x${png.height}, the kit says ${grid.width}x${grid.height} (${s.frames} frame${s.frames > 1 ? 's' : ''} of ${s.w}x${s.h}${grid.rows > 1 ? `, ${grid.cols} to a row` : ''})`,
          level: 'error',
        });
      } else {
        const hold = shortHoldProblem(s, abs);
        if (hold) issues.push({ file: kitFile, where: `${where}.clip.hold_ms`, message: hold, level: 'error' });
        const cut = ownCellProblem(name, s, png);
        if (cut) issues.push({ file: `${kit.rel}/${s.file}`, where: '', message: cut, level: 'error' });
      }
      // A light the picture draws lies inside its frame, and its mask is the picture's own glowing pixels (tools/src/kit/emissive.ts)
      for (const e of s.emitters ?? []) {
        const problem = emitterProblem(e, s);
        if (problem) issues.push({ file: kitFile, where, message: problem, level: 'error' });
      }
      const mask = join(kit.dir, emissiveFileOf(s.file));
      if (!Object.values(kit.sprites).some((x) => x.file === emissiveFileOf(s.file)) && existsSync(mask)) {
        const problem = maskProblem(png, readPng(mask), name, normalsCover(kitId, name));
        if (problem) issues.push({ file: `${kit.rel}/${emissiveFileOf(s.file)}`, where: '', message: problem, level: 'error' });
      }
      if (s.cols !== undefined && s.cols >= s.frames) {
        issues.push({ file: kitFile, where, message: `cols ${s.cols} wraps nothing: the sheet has ${s.frames} frames. Leave cols out for one row.`, level: 'error' });
      }
      if (grid.width > MAX_SHEET_PX || grid.height > MAX_SHEET_PX) {
        issues.push({
          file: kitFile,
          where,
          message: `the sheet is ${grid.width}x${grid.height}, wider or taller than ${MAX_SHEET_PX} px, which a phone's graphics card may refuse. Wrap it into rows with cols.`,
          level: 'error',
        });
      }
      // A sprite that names no ramps uses the core only, which is how every kit written before
      // ramps stays valid. One that names them may also use their steps.
      const named = s.ramps ?? [];
      for (const id of named) {
        if (!rampById.has(id) && coreRamp(id) === undefined) {
          issues.push({ file: kitFile, where, message: `names the ramp "${id}", which neither this kit nor the shared ramps of palette v2 declare`, level: 'error' });
        }
      }
      const allowed = allowedColors(core, [...ramps, ...named.flatMap((id) => (rampById.has(id) ? [] : [coreRamp(id)]).filter((r) => r !== undefined))], named);
      const used = new Set<string>();
      const bad = new Set<string>();
      const { colors: packed, soft } = packedColors(png.data);
      for (const value of packed) {
        const hex = hexOfPacked(value);
        used.add(hex);
        if (!allowed.has(hex)) bad.add(hex);
      }
      if (soft > 0) issues.push({ file: `${kit.rel}/${s.file}`, where: '', message: `${soft} half-transparent pixels; use fully clear or fully solid`, level: 'error' });
      if (bad.size > 0) {
        const set = named.length > 0 ? 'the core palette and its declared ramps' : 'the core palette';
        issues.push({
          file: `${kit.rel}/${s.file}`,
          where: '',
          message: `${bad.size} colors outside ${set} (${[...bad].slice(0, 4).join(', ')}${bad.size > 4 ? ', ...' : ''}). Run it through "pnpm kit:import".`,
          level: 'error',
        });
      }
      // A bag picture of a few pixels is what an import that shrank a drawing leaves behind, and every other line passes it (27.12).
      const speck = speckProblem(name, s, png);
      if (speck) issues.push({ file: `${kit.rel}/${s.file}`, where: '', message: speck, level: 'warning' });
      // A see-through speck inside the drawing at density 4 is the importer's, not the drawing's (tools/src/kit/holes.ts).
      for (const message of holeProblems(s, png, `${kit.rel}/${s.file}`)) issues.push({ file: `${kit.rel}/${s.file}`, where, message, level: 'error' });
      // A ground tile is its ramp plus at most two accents (STYLE section 9).
      const first = named[0] ? rampById.get(named[0]) : undefined;
      if (name.startsWith('tiles/') && first) {
        const accents = accentsOf(used, first);
        if (accents.size > 2) {
          issues.push({
            file: `${kit.rel}/${s.file}`,
            where,
            message: `a ground tile is its ramp "${first.id}" plus at most two accents, and this one draws ${accents.size} (${[...accents].slice(0, 4).join(', ')})`,
            level: 'error',
          });
        }
      }
    }
    // A clip that draws an object in the hands shows it at the size it has in the world (#874, DECISIONS 2026-11-26).
    for (const p of heldProblems(heldRows(kit.dir, kit.sprites), kitId === CORE_KIT ? HELD_WAIVERS : {})) {
      issues.push({ file: kitFile, where: `art.held.${kitId}:${p.clip}`, message: p.message, level: 'error' });
    }
    if (kitId === CORE_KIT) {
      // One base body for each race (DECISIONS 2026-11-28): a clip drawn from a retired walk sheet, or a new clip with no recorded base
      for (const p of clipBaseProblems(kit.sprites)) {
        issues.push(p.where === 'sprite'
          ? { file: kitFile, where: `kit.sprites.${p.name}.clip`, message: p.message, level: 'error' }
          : { file: 'tools/kit-gen/bases/bases.json', where: p.name, message: p.message, level: 'error' });
      }
      for (const name of staleLeft(kit.sprites)) {
        issues.push({ file: 'tools/src/kit/rich.ts', where: 'SIXTEEN_PX_LEFT', message: `names "${name}", which the core kit does not hold: take it off the list`, level: 'error' });
      }
    }
  }
  return issues;
}

export function formatIssues(result: CheckResult): string {
  const lines: string[] = [];
  const byFile = new Map<string, Issue[]>();
  for (const i of result.issues) byFile.set(i.file, [...(byFile.get(i.file) ?? []), i]);
  for (const [file, list] of [...byFile.entries()].sort()) {
    lines.push(`\n${file}`);
    for (const i of list) {
      lines.push(formatOtherGameIssue(i) ?? `  ${i.level === 'error' ? 'x' : '!'} ${i.where ? `${i.where}: ` : ''}${i.message}`);
    }
  }
  const errors = result.issues.filter((i) => i.level === 'error').length;
  const warnings = result.issues.length - errors;
  const extensionWarnings = result.issues.filter((i) => i.level === 'warning' && i.file.startsWith('content/extensions/')).length;
  lines.push(`\n${result.files} files checked: ${errors} error${errors === 1 ? '' : 's'}, ${warnings} warning${warnings === 1 ? '' : 's'} (${extensionWarnings} in content/extensions).`);
  if (result.otherGamesSummary) lines.push(result.otherGamesSummary);
  if (errors === 0) lines.push('Everything passes.');
  return lines.join('\n');
}

type SheetPiece = { id: string; kind?: string; sx: number; sy: number; w: number; h: number };

/** A painted land's sheet of plate pieces (the woods) carries a current normal map (tools/src/kit/normals.ts normalRects; the depth track, public #1204 step 4c). */
export function checkPaintedNormals(root = REPO_ROOT): Issue[] {
  const lock = readNormalsLock(root);
  const out: Issue[] = [];
  for (const p of paintedSheetsOf(root)) {
    const problem = paintedMapProblem(lock, p);
    if (problem) out.push({ file: toRepoPath(p.sheet), where: `normals.${p.key}`, message: `${p.key} ${problem}`, level: 'error' });
    if (problem) continue;
    const { trees, pieces } = JSON.parse(readFileSync(p.data, 'utf8')) as { trees?: SheetPiece[]; pieces?: SheetPiece[] };
    const [pic, map] = [readPng(p.sheet), readPng(p.map)];
    for (const q of trees ?? pieces ?? []) {
      const dome = domeProblem(`${p.key}#${q.kind ?? ''}`, pieceOf(pic, q), pieceOf(map, q));
      if (dome) out.push({ file: toRepoPath(p.sheet), where: `normals.${p.key}`, message: `${q.id} ${dome}`, level: 'error' });
    }
  }
  return out;
}
