/**
 * One standing height per race: the same figure at every view (DECISIONS 2026-12-14: the human 67 art px, the elf taller at 75.8, the
 * skeleton shorter at 54.5). `pnpm check` measures frame 0 of every idle clip and the stand frame of every walk sheet (`STAND_LAST`), x the clip's fit, at every view, and
 * refuses a sheet more than `TOLERANCE` px from its race's number.
 *
 * Not measured, and the info line says so: the action sheets (strike, lift, dig, fell, ...), carry, sneak, jog, run and slow walk, whose frame 0
 * is a pose and not a stand, and a walk sheet with no known stand frame, and every figure that is not one of the three races (the player, the trader, the elder, the woman).
 *
 * The sheets that stand off today are frozen by name and measured height in `known-off.json`. The list only shrinks (a registered ratchet):
 * a redraw that brings a sheet within tolerance takes its name off, a sheet on the list that now fits is refused until it is taken off, a
 * sheet that is off and not on the list is refused, and so is a sheet of an unknown race.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PNG } from 'pngjs';

import type { Issue } from '../load';
import { opaqueHeight } from './scale.js';
import { raceOfSheet } from '../kit/bases.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const KNOWN_OFF_FILE = 'docs/design/frames/race-height-2026-12-15/known-off.json';

/** Art px shown, one number per race for every view. */
export const RACE_HEIGHT: Readonly<Record<string, number>> = { human: 67.0, elf: 75.8, skeleton: 54.5 };
export const TOLERANCE = 2;

/**
 * The walk sheets whose last frame is a stand (feet together, upright), named by looking at every one at 1:1 on 15.12: the 30.10 `_w_` sheets end on
 * one extra stand frame after their stride cycle, the outfit sheets (5 frames) and the skeleton's on their last frame. Frame 0 of a walk sheet is often a
 * stride, so it is not read as a height. A walk sheet not listed here has no stand frame known and is not measured (the info line says so); there is no
 * tallest-frame rule.
 */
export const STAND_LAST: readonly string[] = [
  'chars/elf_reed-walker_down',
  'chars/elf_reed-walker_left',
  'chars/elf_reed-walker_up',
  'chars/elf_w_down',
  'chars/elf_w_left',
  'chars/elf_w_up',
  'chars/human_digger-leathers_down',
  'chars/human_digger-leathers_left',
  'chars/human_digger-leathers_up',
  'chars/human_down',
  'chars/human_hardened-leathers_down',
  'chars/human_hardened-leathers_left',
  'chars/human_hardened-leathers_up',
  'chars/human_left',
  'chars/human_reed-walker_down',
  'chars/human_reed-walker_left',
  'chars/human_reed-walker_up',
  'chars/human_up',
  'chars/human_w_down',
  'chars/human_w_left',
  'chars/human_w_up',
  'chars/skeleton_reed-walker_down',
  'chars/skeleton_reed-walker_left',
  'chars/skeleton_reed-walker_up',
];

const VIEW: Record<string, string> = { front: 'front', down: 'front', left: 'left', back: 'back', up: 'back' };

export interface RaceSheet {
  name: string;
  race: string;
  view: string;
  kind: 'idle' | 'walk';
  /** the frame measured: 0 for an idle clip, the last for a walk sheet */
  frame: number;
  height: number;
}

export interface RaceHeights {
  measured: RaceSheet[];
  /** sheets of `chars/` left out, by reason */
  unmeasured: Record<string, number>;
  /** a sheet of a race the table does not hold */
  unknown: string[];
}

interface Entry {
  file: string;
  w: number;
  h: number;
  cols?: number;
  frames?: number;
  stride?: unknown;
  clip?: { race?: string; view?: string; verb?: string; fit_permille?: number };
}

export function knownOff(root = ROOT): Record<string, number> {
  const file = join(root, KNOWN_OFF_FILE);
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, number>) : {};
}

export function measureRaceSheets(root = ROOT, retired: readonly string[] = (JSON.parse(readFileSync(join(root, 'tools/kit-gen/bases/bases.json'), 'utf8')) as { retired: string[] }).retired): RaceHeights {
  const dir = join(root, 'content', 'kit', 'core');
  const kit = JSON.parse(readFileSync(join(dir, 'kit.json'), 'utf8')) as { kit: { sprites: Record<string, Entry> } };
  const out: RaceHeights = { measured: [], unmeasured: {}, unknown: [] };
  const skip = (why: string): void => {
    out.unmeasured[why] = (out.unmeasured[why] ?? 0) + 1;
  };
  for (const [name, s] of Object.entries(kit.kit.sprites)) {
    if (!name.startsWith('chars/') || retired.includes(name)) continue;
    const verb = s.clip?.verb;
    const walk = !s.clip && s.stride !== undefined;
    const idle = verb === 'idle';
    const race = s.clip?.race?.split('/').pop() ?? raceOfSheet(name) ?? name.slice('chars/'.length).split('_')[0] ?? '';
    if (walk && !STAND_LAST.includes(name)) {
      skip('walk sheets with no stand frame');
      continue;
    }
    if (!idle && !walk) {
      skip(s.clip ? (verb === 'carry' || verb === 'sneak' || verb === 'jog' || verb === 'run' || verb === 'slow_walk' ? `${verb} sheets` : 'action sheets') : 'figures that are not a race');
      continue;
    }
    if (!(race in RACE_HEIGHT)) {
      out.unknown.push(name);
      continue;
    }
    const last = name.split('_').pop() ?? '';
    const view = VIEW[s.clip?.view ?? last];
    if (!view) {
      out.unknown.push(name);
      continue;
    }
    const png = PNG.sync.read(readFileSync(join(dir, s.file)));
    const fit = (s.clip?.fit_permille ?? 1000) / 1000;
    const frame = idle ? 0 : (s.frames ?? 1) - 1;
    const height = Math.round(opaqueHeight(png, s.w, frame, s.h, s.cols ?? s.frames ?? 1) * fit * 10) / 10;
    out.measured.push({ name, race, view, kind: idle ? 'idle' : 'walk', frame, height });
  }
  return out;
}

/** The refusals, from the measure and the frozen list. */
export function raceHeightProblems(r: RaceHeights, frozen: Readonly<Record<string, number>>): { name: string; message: string }[] {
  const out: { name: string; message: string }[] = [];
  for (const name of r.unknown) out.push({ name, message: 'is an idle or walk sheet of a race (or view) with no standing height: add the race to RACE_HEIGHT in tools/src/art/race-height.ts, with the owner\'s number' });
  const seen = new Set<string>();
  for (const m of r.measured) {
    seen.add(m.name);
    const want = RACE_HEIGHT[m.race]!;
    const off = Math.abs(m.height - want);
    const listed = frozen[m.name];
    if (off <= TOLERANCE) {
      if (listed !== undefined) out.push({ name: m.name, message: `now stands at ${m.height} px (${m.race} ${want} +/- ${TOLERANCE}): take it off ${KNOWN_OFF_FILE}` });
    } else if (listed === undefined) {
      out.push({ name: m.name, message: `stands at ${m.height} px, the ${m.race} is ${want} +/- ${TOLERANCE} at every view (DECISIONS 2026-12-14): redraw it at the race's height; the known-off list does not grow` });
    } else if (off > Math.abs(listed - want) + 0.05) {
      out.push({ name: m.name, message: `stands at ${m.height} px, further from the ${m.race}'s ${want} than the ${listed} on the known-off list` });
    }
  }
  for (const name of Object.keys(frozen)) if (!seen.has(name)) out.push({ name, message: `is on ${KNOWN_OFF_FILE} but is no longer a measured sheet: take it off` });
  return out;
}

export function raceHeightIssues(root = ROOT): Issue[] {
  if (!existsSync(join(root, 'content', 'kit', 'core', 'kit.json'))) return [];
  return raceHeightProblems(measureRaceSheets(root), knownOff(root)).map((p) => ({ file: 'content/kit/core/kit.json', where: `art.raceheight.${p.name}`, message: p.message, level: 'error' as const }));
}

/** The one line `pnpm check` prints: what was measured, what was not and why, and the frozen count. Never a failure. */
export function raceHeightLine(r: RaceHeights, frozen: Readonly<Record<string, number>>): string {
  const per = new Map<string, number>();
  for (const m of r.measured) per.set(`${m.race} ${m.view}`, (per.get(`${m.race} ${m.view}`) ?? 0) + 1);
  const left = Object.entries(r.unmeasured).map(([why, n]) => `${n} ${why}`).join(', ');
  const offNow = r.measured.filter((m) => Math.abs(m.height - RACE_HEIGHT[m.race]!) > TOLERANCE).length;
  return `race heights: ${r.measured.length} idle and walk sheets measured (${[...per].map(([k, n]) => `${k} ${n}`).join(', ')}), ${offNow} off by more than ${TOLERANCE} px (${Object.keys(frozen).length} on the known-off list); not measured: ${left || 'none'}, whose frame 0 is a pose and not a stand`;
}
