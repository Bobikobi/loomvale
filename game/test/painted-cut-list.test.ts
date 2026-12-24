/**
 * No effect vanishes silently on the painted page. The painted page hides every top-level object whose texture key says "effect" (`cutFromPainted`,
 * idle-air.ts), and CI's browser run builds with the painted ground off, so an effect that works there can be hidden on the live page with every
 * check green (the rain, the mist, the wound's edge, the hearth's flame).
 *
 * Here every such key the game's source names is read from the code, and each one the cut hides must stand in `CUT` below with what becomes of it on
 * a painted land and why. A new effect fails until its author has answered that. A key used by two effects has one line: the list holds keys, not
 * places, so an effect that borrows a listed key is not caught.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as ts from 'typescript';
import { describe, expect, test } from 'vitest';

import { EFFECTS } from '../src/effects';
import { cutFromPainted } from '../src/idle-air';

const SRC = join(__dirname, '..', 'src');
const PREFIXES = ['fx-', 'senses-'];

type Fate =
  /** its sprite is in `keptInPainted`, put there by the file named */
  | { how: 'kept'; by: string; why: string }
  /** its owner shows it again every frame after the cut has run, so the cut does not hold */
  | { how: 'shown'; why: string }
  /** never a top-level object of the world scene, so the cut does not reach it */
  | { how: 'out of reach'; why: string }
  /** hidden, and meant to be */
  | { how: 'hidden'; why: string }
  /** hidden, and nobody has said it should be: an open loss, to be ruled on */
  | { how: 'open'; why: string };

const PIXEL_AIR = '16 px air, squares at the painted camera (DECISIONS 2026-11-29, #999)';
const kept = (by: string, why: string): Fate => ({ how: 'kept', by, why });
const shown = (why: string): Fate => ({ how: 'shown', why });
const apart = (why: string): Fate => ({ how: 'out of reach', why });
const hidden = (why: string): Fate => ({ how: 'hidden', why });
const open = (why: string): Fate => ({ how: 'open', why });

/** Every effect key the painted page's cut hides. `*` stands for the part of a key the code fills in. */
const CUT: Record<string, Fate> = {
  // drawn at the screen's or the rich pixel size, and kept by hand
  'fx-hurt-edge': kept('scenes/world.ts', 'the wound at the screen edge, a gradient at the screen resolution'),
  'fx-pvfx-campfire': kept('effect-layer.ts', 'a tended fire\'s flame loop, rich pixels (`make`)'),
  'fx-bowl-wet': kept('effect-layer.ts', 'a stone bowl\'s flame pressed by rain (bowl-flames.ts): the same kept sprite, on another sheet'),
  'fx-pvfx-hit-spark': kept('scenes/world.ts', 'a landed hit, rich pixels'),
  'fx-pvfx-crit-hit': kept('scenes/world.ts', 'a critical hit and a bite, rich pixels'),
  'fx-glow': hidden('the stepped light of a moment: a new level and a thing just made have their own smooth light (made-light.ts), a finished quest and a safe place have none on a painted land (decisions/2026-12-23-light-at-a-new-level.md), and the lantern and lamps have the pool'),
  'fx-pvfx-landing-dust': kept('scenes/world.ts', 'the dust of a landing, the wolf\'s and the player\'s, rich pixels'),
  'fx-ring-*-through*-*x*': kept('target-ring.ts', 'the target ring\'s line over plants'),
  'fx-ring-*-*-*': kept('target-ring.ts', 'the target ring'),
  // shown again each frame
  'fx-pool-map': shown('the night pool sets its passes visible in its own update'),
  'fx-bang': shown('the alarm over a hunting wolf: `markOver` sets it each frame'),
  'fx-wolf-eye1': shown('the drawn wolf\'s red point: `placePredators` sets it each frame'),
  'fx-wolf-**': shown('the same point, by view and by whether the wolf sees the player'),
  'senses-glint': shown('the explorer\'s mote off a painted land; the glints of `Senses` stay cut'),
  'senses-mote': shown('the explorer\'s mote on a painted land: `placeMote` sets it each frame'),
  // no object of the world scene's own list wears it
  'fx-pool-box': apart('a canvas the pool draws from'),
  'fx-pool-caster': apart('a canvas the pool draws from'),
  'fx-pool-contact': apart('a canvas the pool draws from'),
  'fx-pool-her': apart('a canvas the pool draws from'),
  'fx-room-contact': apart('in the room\'s own scene, under the figure\'s feet'),
  'fx-dark': apart('inside the container of the dark outside the lantern'),
  'fx-mist': apart('inside the veil, which the painted page hides as a whole; the painted fog stands for it'),
  'fx-slotfog': apart('inside the veil, as the mist'),
  'fx-bank-high': apart('inside the veil, as the mist'),
  'fx-bank-thin': apart('inside the veil, as the mist'),
  'fx-bank-low': apart('inside the veil, as the mist'),
  // the painted page draws its own in their place
  'fx-mote': hidden('the painted air\'s MOTE and DUST, and its bursts (painted-bursts.ts)'),
  'fx-fly': hidden('the painted air\'s FLY'),
  'fx-smoke': hidden('the painted air\'s SMOKE, and its bursts (painted-bursts.ts)'),
  'fx-butterfly': hidden('the painted air\'s BUTTERFLY'),
  'fx-leaf-fall': hidden('the painted air\'s LEAF'),
  'fx-rain': hidden('the painted rain (`stepRain`)'),
  'fx-land-*': hidden('the painted rain (`stepRain`)'),
  'fx-cloud-*': hidden('the painted cloud shade'),
  'fx-flame': hidden('the flame loop `fx-pvfx-campfire`'),
  'fx-firelight': hidden('the night pool lights the ground of every fire'),
  'fx-smoke-mark': hidden('the chimney marker is not placed on a painted land (#1656)'),
  'fx-spark': hidden('the painted air\'s EMBER, POP and GLINT, and its bursts (painted-bursts.ts)'),
  // 16 px bits with no painted twin
  'fx-dust': hidden('the painted air throws it (painted-bursts.ts): a smooth grey dust'),
  'fx-leaf': hidden('the painted air throws it (painted-bursts.ts): the leaf in art px'),
  'fx-chip': hidden('the painted air throws it (painted-bursts.ts): a splinter in art px'),
  'fx-dirt': hidden('the painted air throws it (painted-bursts.ts): a clod in art px'),
  'fx-drop': hidden('the painted air throws it (painted-bursts.ts): a smooth drop'),
  'fx-puff': hidden('the painted air throws it (painted-bursts.ts): a smooth puff'),
  'fx-grit': hidden('the painted air throws it (painted-bursts.ts): small stones in art px'),
  'fx-dapple': hidden(PIXEL_AIR),
  'fx-wolf-eyes': hidden(`only a wolf with no drawn sheets wears it; ${PIXEL_AIR}`),
  'fx-wolf-halo': hidden('only a wolf with no drawn sheets wears it'),
  'fx-wolf-flare': hidden('only a wolf with no drawn sheets wears it'),
  'fx-wolf-seen': hidden('the name two of the drawn wolf\'s points are built from, no texture of its own'),
  'fx-wolf-eye': hidden('the name two of the drawn wolf\'s points are built from, no texture of its own'),
  'senses-glow': hidden(PIXEL_AIR),
  'fx-pack-halo': hidden('switched off in the game (`setHalos` has no caller); it must be kept by hand the day it is switched on'),
  'fx-drift': hidden('a trial behind `?drift=sheet`'),
  'fx-frame': hidden('the classic dark frame; hold-levers.ts records that it reads zero on a painted land'),
  // hidden, and no ruling says so
  // 16 px drawings, not particles: they would show as squares, but the ruling on the air does not name them and nothing stands in their place
  'fx-bird-0': open('the birds that lift from a find (the cue `birds_lift`)'),
  'fx-bird-1': open('the birds that lift from a find (the cue `birds_lift`)'),
  'fx-birds': open('the same cue with motion off'),
  'fx-ripple': hidden('the ring where a fish rises: the painted air lays its own smooth ring (painted-bursts.ts `WATER_RINGS`)'),
  'fx-den': open('the wolf\'s den, which marks its ground by day'),
  'fx-paw': open('the wolf\'s tracks round its den'),
  'fx-eye': open('the eyes at the forest\'s edge at night'),
  'fx-cross': open('the crossed eyes of a fall'),
};

/** The effect keys a source file names in its strings (comments do not count); a filled-in part reads `*`, a bare prefix is a test and no key. */
function keysIn(text: string): string[] {
  const out: string[] = [];
  const visit = (node: ts.Node): void => {
    let key: string | undefined;
    if (ts.isStringLiteralLike(node)) key = node.text;
    else if (ts.isTemplateExpression(node)) key = node.head.text + node.templateSpans.map((s) => `*${s.literal.text}`).join('');
    if (key !== undefined && !PREFIXES.includes(key) && PREFIXES.some((p) => key.startsWith(p))) out.push(key);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile('a.ts', text, ts.ScriptTarget.Latest, false));
  return out;
}

function keysOfTheGame(): Set<string> {
  const keys = new Set<string>();
  for (const f of readdirSync(SRC, { recursive: true, encoding: 'utf8' })) {
    if (!f.endsWith('.ts')) continue;
    const text = readFileSync(join(SRC, f), 'utf8');
    if (PREFIXES.some((p) => text.includes(p))) for (const k of keysIn(text)) keys.add(k);
  }
  // the pack's sheets are named by their ids
  if (keys.delete('fx-pvfx-*')) for (const e of Object.values(EFFECTS)) keys.add(e.texture);
  return keys;
}

describe('every effect the painted page hides is answered for', () => {
  const cut = [...keysOfTheGame()].filter(cutFromPainted).sort();

  test('a key the cut hides stands in the list: say in CUT what a painted land shows for it, or keep its sprite (`keptInPainted`)', () => {
    expect(cut.filter((k) => !(k in CUT))).toEqual([]);
  });

  test('the list holds no key the game no longer makes', () => {
    expect(Object.keys(CUT).filter((k) => !cut.includes(k))).toEqual([]);
  });

  test('a key listed as kept is kept by the file it names', () => {
    for (const [key, fate] of Object.entries(CUT)) {
      if (fate.how === 'kept') expect(readFileSync(join(SRC, fate.by), 'utf8'), key).toMatch(/keptInPainted\.add\(|litInPainted\(|glowsInPainted\(/);
    }
  });

  test('the reader sees a plain key, a built key and a key in a call, and passes over comments and bare prefixes', () => {
    const text = "// 'fx-comment'\nconst A = 'fx-new'; add.image(0, 0, `fx-made-${k}`); if (key.startsWith('fx-')) go('senses-hum', 'core/fx-no');";
    expect(keysIn(text)).toEqual(['fx-new', 'fx-made-*', 'senses-hum']);
  });
});
