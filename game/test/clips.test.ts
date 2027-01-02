import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLIP_VERBS, CLIP_VIEWS } from '@game/schema';
import type { ExtensionFile } from '@game/schema';
import { beforeAll, describe, expect, test } from 'vitest';
import { assemble } from '../../tools/src/assemble';
import { readBoard } from '../../tools/src/board';
import { withoutClips } from '../../tools/test/fixtures/clips/without-clips';
import { REPO_ROOT, loadAll } from '../../tools/src/load';
import { MAX_SHEET_PX, sheetGrid } from '@game/kernel';
import { ClipPlayer, DEFERRED_CLIPS, VERB_OF_AUTO, bootSprites, clipFor, kitClipFor, raceClips, runFrame, clipFrame, gaitPose, handWorld, holdPose, MIN_POSE_HOLD_MS, toolHandAt, toolPlacement, verbOfOutcome, viewOf, WALK_POSE_STRETCH, type ClipSprites } from '../src/clips';
import type { Dir } from '../src/input';
import { spriteStyle } from '../src/ui/dom';

/**
 * #742 stage 1: the figure finds a clip by verb + race + view and plays it at the clip's own frame time. The fixture kit
 * (tools/test/fixtures/clips/kit.json, tests only, never content) has one sheet per verb and view for the human, with a
 * frame time of its own on each, and one for the elf. It goes through the real schema and the real assembler.
 */
const FIXTURE = join(REPO_ROOT, 'tools', 'test', 'fixtures', 'clips', 'kit.json');
const HUMAN = 'core/human';
const KIT = 'core/clip-fixture';
/** The facing that draws each view: left is the sheet itself, front is facing down, back is facing up. */
const FACING: Record<(typeof CLIP_VIEWS)[number], Dir> = { left: 'left', front: 'down', back: 'up' };
const FIXTURE_VERBS = CLIP_VERBS.filter((verb) => verb !== 'jog' && verb !== 'slow_walk');

let sprites: ClipSprites;
let fixture: { sprites: Record<string, { clip: { verb: string; view: string; race: string; frame_ms: number; anchor: [number, number] }; frames: number }> };

beforeAll(() => {
  const data = JSON.parse(readFileSync(FIXTURE, 'utf8')) as ExtensionFile & { kit: typeof fixture };
  fixture = data.kit;
  const a = assemble([...withoutClips(loadAll().files), { rel: 'kit/core/clip-fixture.json', abs: FIXTURE, data }], readBoard());
  expect(a.issues.filter((i) => i.level === 'error')).toEqual([]);
  sprites = a.bundle!.sprites as ClipSprites;
});

describe('B2: a clip is found by verb, race and view', () => {
  test('all 23 verbs x 3 views are 69 lookups, each returning that sheet and its own frame time', () => {
    expect(FIXTURE_VERBS).toHaveLength(23);
    expect(CLIP_VIEWS).toHaveLength(3);
    let looked = 0;
    const times = new Set<number>();
    for (const verb of FIXTURE_VERBS) {
      for (const view of CLIP_VIEWS) {
        const name = `chars/human_${verb}_${view}`;
        const found = kitClipFor(sprites, verb, HUMAN, FACING[view]);
        expect(found, `${verb} ${view}`).toBeDefined();
        expect(found!.key).toBe(`${KIT}:${name}`);
        expect(found!.frame_ms).toBe(fixture.sprites[name]!.clip.frame_ms);
        expect(found!.frames).toBe(fixture.sprites[name]!.frames);
        expect(found!.anchor).toEqual(fixture.sprites[name]!.clip.anchor);
        expect(found!.flip).toBe(false);
        times.add(found!.frame_ms);
        looked += 1;
      }
    }
    expect(looked).toBe(69);
    // every sheet is told apart by its own time: a lookup that ignored the verb or the view would show up as a repeat
    expect(times.size).toBe(69);
  });

  test('the clip\'s display fit (permille) rides through the schema and the assembler to the bundle, and a clip with none has none', () => {
    expect(sprites['core/clip-fixture:chars/human_strike_left']?.clip?.fit_permille).toBe(700);
    expect(sprites['core/clip-fixture:chars/human_strike_front']?.clip?.fit_permille).toBeUndefined();
  });

  test('the right side is the left sheet, flipped', () => {
    for (const verb of FIXTURE_VERBS) {
      const right = kitClipFor(sprites, verb, HUMAN, 'right')!;
      const left = kitClipFor(sprites, verb, HUMAN, 'left')!;
      expect(right.key).toBe(left.key);
      expect(right.flip).toBe(true);
      expect(viewOf('right')).toEqual({ view: 'left', flip: true });
    }
  });

  test('the race is part of the lookup, and a clip that is not in the kit is the fallback', () => {
    // the elf has only a dig, in the front view
    expect(clipFor(sprites, 'dig', 'core/elf', 'down')?.frame_ms).toBe(333);
    expect(clipFor(sprites, 'dig', 'core/elf', 'left')).toBeUndefined();
    expect(clipFor(sprites, 'strike', 'core/elf', 'down')).toBeUndefined();
    expect(clipFor(sprites, 'strike', 'core/skeleton', 'down')).toBeUndefined();
    // one sheet taken out: that lookup alone falls back (a new table is a new index)
    const key = `${KIT}:chars/human_guard_back`;
    const without = Object.fromEntries(Object.entries(sprites).filter(([k]) => k !== key));
    expect(clipFor(without, 'guard', HUMAN, 'up')).toBeUndefined();
    expect(clipFor(without, 'guard', HUMAN, 'down')).toBeDefined();
    expect(clipFor(without, 'strike', HUMAN, 'up')).toBeDefined();
  });

  test('a kit with no clip sheets has nothing for any verb, race or facing (B1)', () => {
    const plain = assemble(withoutClips(loadAll().files), readBoard()).bundle!.sprites as ClipSprites;
    expect(Object.values(plain).some((s) => s.clip)).toBe(false);
    for (const race of ['core/human', 'core/elf', 'core/skeleton']) {
      for (const verb of CLIP_VERBS) for (const dir of ['left', 'right', 'up', 'down'] as const) expect(kitClipFor(plain, verb, race, dir)).toBeUndefined();
    }
  });

  test('a deferred verb throws before looking for a texture or even a kit entry', () => {
    for (const verb of DEFERRED_CLIPS.keys()) {
      expect(() => clipFor({}, verb, HUMAN, 'down')).toThrow(`Cannot play deferred figure clip "${verb}"`);
    }
  });
});

describe('takes: a clip drawn more than once is played at random among its takes', () => {
  test('a roll picks among the takes of a verb, race and view; the default is the first take', () => {
    const first = `${KIT}:chars/human_hit_left`;
    const second = `${KIT}:chars/human_hit_left_v2`;
    const third = `${KIT}:chars/human_hit_left_v3`;
    expect(clipFor(sprites, 'hit', HUMAN, 'left')!.key).toBe(first);
    expect(clipFor(sprites, 'hit', HUMAN, 'left', 0)!.key).toBe(first);
    expect(clipFor(sprites, 'hit', HUMAN, 'left', 0.34)!.key).toBe(second);
    expect(clipFor(sprites, 'hit', HUMAN, 'left', 0.99)!.key).toBe(third);
    // a roll of exactly 1 (out of its range) still names a take, never one past the end
    expect(clipFor(sprites, 'hit', HUMAN, 'left', 1)!.key).toBe(third);
    // each take is its own sheet with its own frame time
    expect(new Set([0, 0.4, 0.9].map((r) => clipFor(sprites, 'hit', HUMAN, 'left', r)!.frame_ms)).size).toBe(3);
  });

  test('a clip with one take is the same whatever the roll, and the other views keep their one take', () => {
    for (const r of [0, 0.5, 0.99]) {
      expect(clipFor(sprites, 'hit', HUMAN, 'down', r)!.key).toBe(`${KIT}:chars/human_hit_front`);
      expect(clipFor(sprites, 'hit', HUMAN, 'right', r)!.flip).toBe(true);
    }
  });

  test('two sheets of the same take keep the later one, never a coin toss between them', () => {
    const twice = { ...sprites, 'extra:hit_front': { ...sprites[`${KIT}:chars/human_hit_front`]!, frame_ms: 777 } } as typeof sprites;
    for (const r of [0, 0.5, 0.99]) expect(clipFor(twice, 'hit', HUMAN, 'down', r)!.key).toBe('extra:hit_front');
  });

  test('the player hands back the take that began, so what reads its numbers later reads the same take', () => {
    const player = new ClipPlayer();
    expect(player.current).toBeUndefined();
    const found = clipFor(sprites, 'hit', HUMAN, 'left', 0.5)!;
    player.start(found, 0);
    expect(player.current).toBe(found);
    player.stop();
    expect(player.current).toBeUndefined();
  });
});

describe('the frame rule: one for every verb, the clip\'s own time', () => {
  test('a clip plays frame by frame at its own frame time', () => {
    const at = (ms: number) => clipFrame(ms, 4, 140);
    expect([0, 139, 140, 279, 280, 419].map(at)).toEqual([0, 0, 1, 1, 2, 2]);
    expect(at(420)).toBe(3);
    expect(at(559)).toBe(3);
  });

  test('changing one clip\'s frame time changes that clip only', () => {
    // the same moment, two clips: doubling the first's time halves how far it has got, the second does not move
    expect(clipFrame(560, 8, 140)).toBe(4);
    expect(clipFrame(560, 8, 280)).toBe(2);
    expect(clipFrame(560, 8, 100)).toBe(5);
  });

  test('a stretched clip (the lift) plays once across the action\'s time: its last frame is the last of it', () => {
    const at = (ms: number) => clipFrame(ms, 9, 67, 600, true);
    expect(at(0)).toBe(0);
    expect(at(599)).toBe(8);
    expect(at(600)).toBeUndefined();
    expect(Array.from({ length: 600 }, (_, t) => at(t)!).every((f, i, a) => i === 0 || f >= a[i - 1]!)).toBe(true);
    // a longer lift (the kernel's number moved) spreads the same nine frames over more time
    expect(clipFrame(599, 9, 67, 1200, true)).toBe(4);
  });

  test('an action with no length plays the clip once, then it is over', () => {
    expect(clipFrame(419, 4, 140)).toBe(2);
    expect(clipFrame(559, 4, 140)).toBe(3);
    expect(clipFrame(560, 4, 140)).toBeUndefined();
  });

  test('an action with a length loops the clip and is cut where the action ends: the clip never sets the length', () => {
    const lasts = 1000;
    // a clip of 4 x 140 = 560 ms is shorter than the action: it repeats
    expect(clipFrame(560, 4, 140, lasts)).toBe(0);
    expect(clipFrame(700, 4, 140, lasts)).toBe(1);
    // a clip of 16 x 140 = 2240 ms is longer than the action: it is cut at 1000 ms, mid-clip
    expect(clipFrame(999, 16, 140, lasts)).toBe(7);
    expect(clipFrame(1000, 16, 140, lasts)).toBeUndefined();
  });

  test('a clip with no frames or no time shows nothing rather than looping on nothing', () => {
    expect(clipFrame(0, 0, 100)).toBeUndefined();
    expect(clipFrame(0, 4, 0)).toBeUndefined();
    expect(clipFrame(-1, 4, 100)).toBeUndefined();
  });

  test('the player runs a clip from its start, restarts on a new one, and is over when the rule says', () => {
    const found = clipFor(sprites, 'dig', HUMAN, 'down')!;
    const player = new ClipPlayer();
    expect(player.frameAt(0)).toBeUndefined();
    player.start(found, 1000);
    expect(player.active).toBe(true);
    expect(player.frameAt(1000)?.frame).toBe(0);
    expect(player.frameAt(1000 + found.frame_ms)?.frame).toBe(1);
    expect(player.frameAt(1000 + found.frame_ms * found.frames - 1)?.frame).toBe(found.frames - 1);
    expect(player.frameAt(1000 + found.frame_ms * found.frames)).toBeUndefined();
    expect(player.active).toBe(false);
    player.start(found, 5000, 2000);
    expect(player.frameAt(5000 + found.frame_ms * found.frames)?.frame).toBe(0);
    expect(player.frameAt(7000)).toBeUndefined();
    player.start(found, 0);
    player.stop();
    expect(player.frameAt(10)).toBeUndefined();
  });

  test('its record, when a test turns it on, holds the start, each frame once as it changes, and the end; off, it holds nothing', () => {
    const found = clipFor(sprites, 'dig', HUMAN, 'down')!;
    const player = new ClipPlayer();
    player.start(found, 0);
    player.frameAt(0);
    expect(player.trace).toBeUndefined();
    player.trace = [];
    player.start(found, 1000, 600, true);
    // drawn twice inside frame 0, then a slow frame that jumps over the frames between (4 frames across 600 ms: 450 ms is the last), then the end
    for (const at of [1000, 1010, 1450, 1600]) player.frameAt(at);
    expect(player.trace).toEqual([
      { e: 'start', key: found.key, at: 1000, frames: found.frames, frameMs: found.frame_ms, lasts: 600, stretch: true },
      { e: 'frame', frame: 0, at: 1000 },
      { e: 'frame', frame: found.frames - 1, at: 1450 },
      { e: 'end', at: 1600 },
    ]);
  });
});

describe('which verb answers what', () => {
  const side = (striker: 'player' | 'foe', struck: 'player' | 'foe', kind: 'attack' | 'critical' | 'miss' | 'guard' | 'dodge') => ({ kind, striker: { side: striker }, struck: { side: struck } });

  test('the fight\'s outcomes (kernel/src/events.ts) give the player strike, hit, guard or dodge', () => {
    expect(verbOfOutcome(side('player', 'foe', 'attack'))).toBe('strike');
    expect(verbOfOutcome(side('player', 'foe', 'critical'))).toBe('strike');
    expect(verbOfOutcome(side('player', 'foe', 'miss'))).toBe('strike');
    expect(verbOfOutcome(side('foe', 'player', 'attack'))).toBe('hit');
    expect(verbOfOutcome(side('foe', 'player', 'critical'))).toBe('hit');
    expect(verbOfOutcome(side('foe', 'player', 'guard'))).toBe('guard');
    expect(verbOfOutcome(side('foe', 'player', 'dodge'))).toBe('dodge');
    // a blow that missed the player asks nothing of him, and a fight between foes is not his figure's
    expect(verbOfOutcome(side('foe', 'player', 'miss'))).toBeUndefined();
    expect(verbOfOutcome(side('foe', 'foe', 'attack'))).toBeUndefined();
  });

  test('no blow and no work starts a pose whose sheet is left out, so a guard or a dodge never falls back to the standing pose', () => {
    const started = new Set(Object.values(VERB_OF_AUTO));
    for (const kind of ['attack', 'critical', 'miss', 'guard', 'dodge'] as const) {
      for (const [striker, struck] of [['player', 'foe'], ['foe', 'player']] as const) {
        const verb = verbOfOutcome(side(striker, struck, kind));
        if (verb) started.add(verb);
      }
    }
    for (const verb of ['strike', 'hit', 'guard', 'dodge'] as const) expect(started).toContain(verb);
    for (const verb of started) expect(DEFERRED_CLIPS.has(verb), verb).toBe(false);
  });

  test('every work kind the game has names a verb the kit may hold, and the five work verbs are all reachable', () => {
    const verbs = new Set<string>(CLIP_VERBS);
    for (const v of Object.values(VERB_OF_AUTO)) expect(verbs.has(v)).toBe(true);
    expect(new Set(Object.values(VERB_OF_AUTO))).toEqual(new Set(['fell', 'quarry', 'fish', 'pickup', 'dig']));
    expect(Object.keys(VERB_OF_AUTO).sort()).toEqual(['dig', 'fell', 'fish', 'mine', 'pick']);
  });
});

/**
 * #742 stage 2: the kit the game ships holds the approved clips. Every race, view and verb of the 15.11 set resolves to its
 * packed sheet, in both facings of the left view; the one parked cell (the human's fish from behind) resolves to nothing, so the
 * engine falls back as before.
 */
describe('the packed kit', () => {
  const RACES = ['core/human', 'core/elf', 'core/skeleton'];
  const VERBS = ['strike', 'guard', 'dodge', 'hit', 'fell', 'quarry', 'fish', 'pickup'] as const;
  const PARKED = 'core/human|fish|back';
  let real: ClipSprites;

  beforeAll(() => {
    const a = assemble(loadAll().files, readBoard());
    expect(a.issues.filter((i) => i.level === 'error')).toEqual([]);
    real = a.bundle!.sprites as ClipSprites;
  });

  test.each([['walk', 'jog', 19.75], ['slow_walk', 'jog', 19.75]] as const)(
    '%s draws the B body %s in each view and advances by distance',
    (gait, verb, rawTravel) => {
      for (const view of CLIP_VIEWS) {
        const found = gaitPose(real, gait, HUMAN, FACING[view], 0)!;
        expect(found.key).toBe(`core/base-kit:chars/human_${verb}_${view}`);
        expect(found.frame).toBe(0);
        const side = gaitPose(real, gait, HUMAN, 'left', 0)!;
        // the jog sheet's poses are laid WALK_POSE_STRETCH further apart than its measured stride (walk-feel-mends), the slow walk's too while it shows that sheet; `?walk=old` (stretch 1) lays them at the measure
        expect(side.poseTravel).toBeCloseTo(rawTravel * found.fit * WALK_POSE_STRETCH, 6);
        expect(gaitPose(real, gait, HUMAN, 'left', 0, undefined, 1)!.poseTravel).toBeCloseTo(rawTravel * found.fit, 6);
        expect(found.poseTravel! * found.frames).toBeCloseTo(side.poseTravel! * side.frames, 2);
        // a footstep is heard by the round of the poses as they are laid, the stretch in it
        expect(side.cycle).toBeCloseTo(rawTravel * found.fit * WALK_POSE_STRETCH * side.frames, 5);
        expect(gaitPose(real, gait, HUMAN, FACING[view], found.poseTravel! * 2.5)?.frame).toBe(2);
        expect(gaitPose(real, gait, HUMAN, FACING[view], found.poseTravel! * (found.frames + 0.5))?.frame).toBe(0);
      }
      // Shift changes the pace and never the pose: both are laid on one cycle
      for (const px of [0, 33, 700, 2000]) expect(gaitPose(real, gait, HUMAN, 'left', px)!.frame).toBe(gaitPose(real, 'walk', HUMAN, 'left', px)!.frame);
      const right = gaitPose(real, gait, HUMAN, 'right', 0)!;
      expect(right.key).toBe(gaitPose(real, gait, HUMAN, 'left', 0)?.key);
      expect(right.flip).toBe(true);
    },
  );

  test('the elf and the skeleton walk on the B body: the normal pace has a sheet in each view, and a gait with none of its own takes those poses by distance', () => {
    // the runs and sneaks the kit holds, by race and view; every other cell has no sheet of its own and takes the jog's
    const OWN: Record<string, readonly string[]> = {
      'core/elf|run': ['left', 'back'],
      'core/skeleton|run': ['back'],
      'core/elf|sneak': [],
      'core/skeleton|sneak': ['left'],
    };
    for (const race of ['core/elf', 'core/skeleton']) {
      for (const view of CLIP_VIEWS) {
        const jog = gaitPose(real, 'walk', race, FACING[view], 0)!;
        expect(jog.key, `${race} ${view}`).toBe(`core/base-kit:chars/${race.slice(5)}_jog_${view}`);
        expect(jog.poseTravel).toBeGreaterThan(0);
        // the slow walk has no sheet of its own for these two races: the same poses, laid by the distance walked
        const slow = gaitPose(real, 'slow_walk', race, FACING[view], jog.poseTravel! * 1.5)!;
        expect(slow.key).toBe(jog.key);
        expect(slow.frame).toBe(1);
        for (const gait of ['run', 'sneak'] as const) {
          const found = gaitPose(real, gait, race, FACING[view], 0)!;
          const own = OWN[`${race}|${gait}`]!.includes(view);
          expect(found.key, `${race} ${gait} ${view}`).toBe(own ? `core/base-kit:chars/${race.slice(5)}_${gait}_${view}` : jog.key);
        }
        // a run on the jog's poses comes at the jog's own (unstretched) rate: twice the distance, the same poses a second as the jog at its pace before the walk's stretch
        if (!OWN[`${race}|run`]!.includes(view)) {
          const at = jog.poseTravel! * 2.5;
          expect(gaitPose(real, 'run', race, FACING[view], (at * 2) / WALK_POSE_STRETCH)?.frame).toBe(gaitPose(real, 'walk', race, FACING[view], at)?.frame);
        }
      }
    }
    expect(gaitPose(real, 'sneak', 'core/skeleton', 'left', 0)!.key).toBe('core/base-kit:chars/skeleton_sneak_left');
  });

  test('71 sheets: each (race, view, verb) finds its own sheet, with a frame time, a feet anchor and a display fit', () => {
    let found = 0;
    for (const race of RACES) {
      for (const view of CLIP_VIEWS) {
        for (const verb of VERBS) {
          const hit = clipFor(real, verb, race, FACING[view]);
          if (`${race}|${verb}|${view}` === PARKED) {
            expect(hit, PARKED).toBeUndefined();
            continue;
          }
          expect(hit, `${race} ${verb} ${view}`).toBeDefined();
          expect(hit!.key).toBe(`core/base-kit:chars/${race.slice(5)}_${verb}_${view}`);
          const sprite = real[hit!.key]!;
          // a take plays about a second whatever its frame count (the 45-frame ones show each frame 14 to 33 ms, the older 9 to 16 frame ones about 100)
          expect(sprite.clip!.frame_ms).toBeGreaterThanOrEqual(10);
          expect(sprite.clip!.frame_ms).toBeLessThanOrEqual(130);
          expect(sprite.frames * sprite.clip!.frame_ms, hit!.key).toBeGreaterThanOrEqual(700);
          expect(sprite.frames * sprite.clip!.frame_ms, hit!.key).toBeLessThanOrEqual(1500);
          // no sheet is wider or taller than 4096 px, which practically every phone's graphics card takes (WebGL 2 only guarantees 2048)
          const grid = sheetGrid(sprite);
          expect(Math.max(grid.width, grid.height), hit!.key).toBeLessThanOrEqual(MAX_SHEET_PX);
          expect(sprite.clip!.fit_permille, hit!.key).toBeGreaterThan(0);
          expect(hit!.anchor[1]).toBeGreaterThan(0);
          found++;
        }
      }
    }
    expect(found).toBe(71);
    expect(Object.values(real).filter((s) => s.clip && RACES.includes(s.clip.race) && (VERBS as readonly string[]).includes(s.clip.verb))).toHaveLength(71);
  });

  test('the stones\' 27 clips (DECISIONS 2026-11-23): carry on 192 px frames, throw and push on 128 px, each about 0.7 to 0.9 s, the feet on one anchor row', () => {
    for (const race of RACES) {
      for (const verb of ['carry', 'throw', 'push'] as const) {
        for (const dir of ['left', 'down', 'up'] as const) {
          const hit = clipFor(real, verb, race, dir);
          expect(hit, `${race} ${verb} ${dir}`).toBeDefined();
          const sprite = real[hit!.key]!;
          expect(sprite.frames, hit!.key).toBe(9);
          const side = verb === 'carry' ? 192 : 128;
          expect([sprite.w, sprite.h], hit!.key).toEqual([side, side]);
          expect(sprite.frames * sprite.clip!.frame_ms, hit!.key).toBeGreaterThanOrEqual(700);
          expect(sprite.frames * sprite.clip!.frame_ms, hit!.key).toBeLessThanOrEqual(900);
          // a 192 frame is a 128 frame stood on the bottom middle of a bigger canvas: the figure's column is the middle, the feet 64 rows lower
          expect(hit!.anchor[0], hit!.key).toBe(side / 2);
          expect(hit!.anchor[1], hit!.key).toBeGreaterThan(side === 192 ? 128 : 64);
          expect(hit!.anchor[1], hit!.key).toBeLessThan(side);
        }
      }
    }
  });

  test('boot leaves out all clips and each race fetches its playable sheets', () => {
    const boot = bootSprites(real);
    expect(boot.some(([, s]) => s.clip !== undefined)).toBe(false);
    expect(boot.length + Object.values(real).filter((s) => s.clip).length).toBe(Object.keys(real).length);
    for (const race of RACES) {
      const own = Object.entries(real).filter(([, s]) => s.clip?.race === race);
      const deferred = own.filter(([, s]) => DEFERRED_CLIPS.has(s.clip!.verb)).map(([key]) => key);
      const loaded = raceClips(real, race).map(([key]) => key);
      expect(loaded, race).toEqual(own.map(([key]) => key).filter((key) => !deferred.includes(key)));
      for (const verb of ['hit', 'guard', 'dodge', 'die'] as const) {
        const found = clipFor(real, verb, race, 'down');
        expect(found, `${race} ${verb}`).toBeDefined();
        expect(loaded, `${race} ${verb}`).toContain(found!.key);
      }
    }
    expect(Object.values(real).filter((s) => s.clip)).toHaveLength(180);
    expect(raceClips(real, 'core/dragon')).toEqual([]);
  });

  test('deferred fixture sheets are excluded for every race, even races without those sheets in the live kit', () => {
    const deferred = Object.entries(sprites).filter(([, s]) => s.clip && DEFERRED_CLIPS.has(s.clip.verb));
    expect(deferred).toHaveLength(CLIP_VIEWS.length * DEFERRED_CLIPS.size);
    for (const race of RACES) {
      const sheets = Object.fromEntries(deferred.map(([key, s]) => [key, { ...s, clip: { ...s.clip!, race } }]));
      expect(raceClips(sheets, race)).toEqual([]);
    }
  });

  test('facing right plays the left sheet flipped', () => {
    const left = clipFor(real, 'fell', 'core/elf', 'left')!;
    const right = clipFor(real, 'fell', 'core/elf', 'right')!;
    expect(right.key).toBe(left.key);
    expect([left.flip, right.flip]).toEqual([false, true]);
  });

  test('every packed clip keeps its four-way result without diagonal sheets', () => {
    for (const { clip } of Object.values(real)) {
      if (!clip) continue;
      const { verb, race, look_sprite } = clip;
      for (const [dir, look] of [
        ['down', 'down'], ['up', 'up'], ['left', 'left'], ['right', 'right'],
        ['down', 'down_left'], ['right', 'down_right'], ['left', 'up_left'], ['up', 'up_right'],
        ['right', 'down_left'], ['left', 'up_right'],
      ] as const) {
        expect(kitClipFor(real, verb, race, dir, 0, look_sprite, look)).toEqual(kitClipFor(real, verb, race, dir, 0, look_sprite));
      }
    }
  });

  test('a diagonal work sheet uses the ordinary hand and tool mirror', () => {
    const key = 'trial:pick_down_left';
    const sheet = real['core/base-kit:chars/human_quarry_left']!;
    const withPick: ClipSprites = { ...real, [key]: { ...sheet, frames: 1, clip: {
      ...sheet.clip!, view: 'down_left', look_sprite: undefined, hand: [[10, 20]], hand_tool: [[40, 'behind']],
    } } };
    const left = clipFor(withPick, 'quarry', HUMAN, 'down', 0, undefined, 'down_left')!;
    const right = clipFor(withPick, 'quarry', HUMAN, 'down', 0, undefined, 'down_right')!;
    expect(left).toMatchObject({ key, flip: false });
    expect(right).toMatchObject({ key, flip: true });
    expect(clipFor(withPick, 'quarry', HUMAN, 'right', 0, undefined, 'down_left')).toEqual(clipFor(real, 'quarry', HUMAN, 'right'));
    const point = [10, 20] as const;
    const body = { x: 100, y: 100, originX: 0.5, originY: 1, scaleX: 2, scaleY: 2, w: 32, h: 32 };
    const tool = { ...body, frame: { realWidth: 32, realHeight: 32 }, depth: 10 };
    expect(handWorld({ ...body, flip: left.flip }, point)).toEqual({ x: 88, y: 76 });
    expect(handWorld({ ...body, flip: right.flip }, point)).toEqual({ x: 112, y: 76 });
    expect(toolPlacement({ ...tool, flipX: left.flip }, toolHandAt(left, 0, false)!, 10)).toMatchObject({ x: 88, angle: 30, mirror: 1 });
    expect(toolPlacement({ ...tool, flipX: right.flip }, toolHandAt(right, 0, false)!, 10)).toMatchObject({ x: 112, angle: -30, mirror: -1 });
  });
});

describe('a wrapped sheet in the interface: the sprite element shows the cell the kernel names', () => {
  const info = { url: 'x.png', w: 128, h: 128, frames: 45, cols: 16, density: 4 };
  test('frame 0 is the top left, frame 17 the second row\'s second cell, the background is the whole 2048 x 384 picture at scale', () => {
    expect(spriteStyle(info, 2, 0)).toBe('width:64px;height:64px;background-image:url("x.png");background-size:1024px 192px;background-position:0px 0px');
    expect(spriteStyle(info, 2, 17)).toBe('width:64px;height:64px;background-image:url("x.png");background-size:1024px 192px;background-position:-64px -64px');
    expect(spriteStyle(info, 2, 44)).toContain('background-position:-768px -128px'); // 44 = row 2, column 12
  });
  test('a one-row sheet reads as it always did', () => {
    const one = { url: 'y.png', w: 16, h: 16, frames: 4, density: 1 };
    expect(spriteStyle(one, 2, 3)).toBe('width:32px;height:32px;background-image:url("y.png");background-size:128px 32px;background-position:-96px 0px');
  });
});

describe('the run clip is drawn for the distance walked', () => {
  test('the frame follows the distance round the cycle, holds when the body stops, and never leaves the clip', () => {
    expect(runFrame(0, 240, 8)).toBe(0);
    expect(runFrame(29, 240, 8)).toBe(0);
    expect(runFrame(30, 240, 8)).toBe(1);
    expect(runFrame(239, 240, 8)).toBe(7);
    expect(runFrame(240, 240, 8)).toBe(0);
    expect(runFrame(3 * 240 + 95, 240, 8)).toBe(3);
    expect(runFrame(-5, 240, 8)).toBe(0);
    expect(runFrame(100, 0, 8)).toBe(0);
    expect(runFrame(100, 240, 0)).toBe(0);
  });
});

describe('a landed blow', () => {
  test('starts on its contact frame, holds there for the hit-stop and plays out', () => {
    const player = new ClipPlayer();
    const found = { key: 'chars/elf_strike_left', flip: false, frames: 9, frame_ms: 100 } as Parameters<ClipPlayer['land']>[0];
    player.land(found, 1000, 4, 50);
    expect(player.frameAt(1000)?.frame).toBe(4);
    expect(player.frameAt(1049)?.frame).toBe(4);
    expect(player.frameAt(1140)?.frame).toBe(4);
    expect(player.frameAt(1150)?.frame).toBe(5);
    expect(player.frameAt(1551)).toBeUndefined();
  });
});

describe('holdPose (walk-feel-mends)', () => {
  const A = { key: 'a', frame: 1 };
  test('a pose that has been on screen less than MIN_POSE_HOLD_MS stays; the pose for the distance shows after it', () => {
    let r = holdPose(undefined, A, 100);
    expect(r.frame).toBe(1);
    r = holdPose(r.seen, { key: 'a', frame: 3 }, 100 + 16.7);
    expect(r.frame).toBe(1);
    r = holdPose(r.seen, { key: 'a', frame: 3 }, 100 + MIN_POSE_HOLD_MS);
    expect(r.frame).toBe(3);
    expect(r.seen.at).toBe(100 + MIN_POSE_HOLD_MS);
  });
  test('the same pose keeps its first time, and another sheet shows at once', () => {
    const first = holdPose(undefined, A, 0);
    expect(holdPose(first.seen, A, 500).seen.at).toBe(0);
    expect(holdPose(first.seen, { key: 'b', frame: 0 }, 5).frame).toBe(0);
  });
  test('a sheet of close drawings that names a shorter hold changes on every frame, and its hold reaches the pose from the kit', () => {
    const sprites = (hold?: number): ClipSprites => ({ walk: { url: 'w.png', w: 128, h: 128, frames: 28, density: 4,
      clip: { race: 'core/human', view: 'front', verb: 'jog', frame_ms: 33, anchor: [64, 96], travel_mpx: 2748, ...(hold === undefined ? {} : { hold_ms: hold }) } } }) as unknown as ClipSprites;
    const poses = (hold?: number): number[] => {
      let seen: ReturnType<typeof holdPose>['seen'] | undefined;
      return Array.from({ length: 8 }, (_, i) => {
        const held = holdPose(seen, gaitPose(sprites(hold), 'walk', 'core/human', 'down', i * 2.75, undefined, 1)!, i * 16.7);
        seen = held.seen;
        return held.frame;
      });
    };
    expect(new Set(poses(12)).size).toBe(8);
    expect(new Set(poses()).size).toBe(4);
  });
  test('at the pace\'s own rate (a pose every 63 ms) it never acts', () => {
    let seen = holdPose(undefined, A, 0).seen;
    for (let i = 1; i < 20; i++) {
      const r = holdPose(seen, { key: 'a', frame: i % 5 }, i * 63);
      expect(r.frame).toBe(i % 5);
      seen = r.seen;
    }
  });
});
