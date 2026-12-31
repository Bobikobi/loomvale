/**
 * The world's cues (docs/design/REACTIONS.md, section 5): every cue the schema names has a shape and
 * a sound, and a cue far off is heard softer but never lost.
 */
import { fileURLToPath } from 'node:url';
import { type Bundle, type GameEvent, newState, OWN_FIRE } from '@game/kernel';
import { CUES } from '@game/schema';
import ts from 'typescript';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { sound } from '../src/audio';
import type { Cue } from '../src/audio/heard';
import { BIRDS, CUE_LOOK } from '../src/cues';
import type { GameSession } from '../src/session-surface';
import * as text from '../src/text';
import { eventToasts } from '../src/toasts';
import { say } from '../src/ui/dialog';
import { EVENT_SOUNDS, feedback } from '../src/ui/feedback';
import { UI } from '../src/ui/ui';

vi.mock('../src/ui/dialog', () => ({ say: vi.fn().mockResolvedValue(null) }));
vi.mock('../src/ui/dom', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/ui/dom')>(),
  h: vi.fn(),
}));

const G24_EXCEPTIONS = {
  place: 'G63 quiet plaque; open for the owner',
} satisfies Partial<Record<GameEvent['e'], string>>;

const G24_KNOWN_GAPS = {} satisfies Partial<Record<GameEvent['e'], string>>;

type EventSounds = Partial<Record<GameEvent['e'], Cue>>;

let bundle: Bundle;
let state: ReturnType<typeof newState>;
let previousBundle: PropertyDescriptor | undefined;

beforeAll(() => {
  bundle = loadBundle();
  state = newState(bundle, 1);
  previousBundle = Object.getOwnPropertyDescriptor(app, 'bundle');
  app.bundle = bundle;
  app.session = { state } as unknown as GameSession;
});

afterAll(() => {
  delete app.session;
  if (previousBundle) Object.defineProperty(app, 'bundle', previousBundle);
  else Reflect.deleteProperty(app, 'bundle');
});

async function storyLines(ui: UI, event: GameEvent): Promise<string[]> {
  vi.mocked(say).mockClear();
  await ui['storyBeats']([event]);
  return vi.mocked(say).mock.calls.flatMap((call) => call[2]);
}

/** Read the discriminant of the kernel's public union, including imported event types. */
function kernelEventKinds(): string[] {
  const entry = fileURLToPath(new URL('../../kernel/src/index.ts', import.meta.url));
  const program = ts.createProgram([entry], {
    module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, noLib: true, types: [],
  });
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(entry)!;
  const module = checker.getSymbolAtLocation(source)!;
  const exported = checker.getExportsOfModule(module).find((symbol) => symbol.name === 'GameEvent');
  if (!exported) throw new Error('The kernel does not export GameEvent');
  const event = exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
  const discriminant = checker.getPropertyOfType(checker.getDeclaredTypeOfSymbol(event), 'e');
  const type = discriminant && checker.getTypeOfSymbolAtLocation(discriminant, source);
  if (!type?.isUnion()) throw new Error('The kernel GameEvent export has no event-kind union');
  return type.types.map((kind) => {
    if (!kind.isStringLiteral()) throw new Error('GameEvent.e must name each kind as a string literal');
    return kind.value;
  });
}

function assertG24(
  visible: readonly string[],
  sounds: EventSounds,
  knownGaps: Readonly<Partial<Record<GameEvent['e'], string>>> = G24_KNOWN_GAPS,
): void {
  const newGaps = visible.filter((kind) =>
    !Object.hasOwn(sounds, kind) && !Object.hasOwn(G24_EXCEPTIONS, kind) && !Object.hasOwn(knownGaps, kind));
  expect(newGaps.sort(), 'G24 visible HUD event kinds without sound rows').toEqual([]);

  const resolvedGaps = Object.keys(knownGaps).filter((kind) => Object.hasOwn(sounds, kind));
  expect(resolvedGaps.sort(), 'G24 a known gap has a sound row; remove it from G24_KNOWN_GAPS').toEqual([]);
}

describe('G24: visible HUD beats have sound rows', () => {
  beforeAll(() => {
    vi.stubGlobal('document', { querySelector: () => null });
    vi.stubGlobal('window', { setTimeout: () => 0 });
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  // Use shipped IDs and values that reach conditional toasts, plaques and story boxes.
  function sample(kind: string): GameEvent {
    return {
      e: kind,
      id: kind === 'fire' || kind === 'fire_out' ? OWN_FIRE : 'core/town-square',
      item: 'core/berry', qty: 1, pack: 1, items: [], delta: 1000,
      profession: 'core/foraging', level: 2, attr: 'might', value: 2,
      quest: 'core/first-fire', state: 'active', recipe: 'core/herb-tea',
      restore: 'core/arch-way', camp: 'core/campfire', hp: 1, until: state.tick + 1000,
      verb: 'dig', by: 'predator', lost: [], day: 2, renewed: 1, slot: 'core/town-square',
      passage: 'core/bay-crossing', event: 'core/drifting-crate', outcome: 'met', back: false,
      node: `${Object.keys(bundle.schools)[0]}/${Object.values(bundle.schools)[0]!.nodes[0]!.id}`, cost: 1,
    } as unknown as GameEvent;
  }

  async function visibleHudKinds(kinds: readonly string[]): Promise<string[]> {
    const visible: string[] = [];
    const ui = Object.create(UI.prototype) as UI;
    for (const kind of kinds) {
      const event = sample(kind);
      const toast = eventToasts(bundle, state, [event]).flatMap((entry) => entry.lines);
      const root = { append: vi.fn(), querySelector: () => null };
      feedback(root as unknown as HTMLElement, [event]);
      const story = await storyLines(ui, event);
      if (root.append.mock.calls.length || [...toast, ...story].some((line) => line.trim())) visible.push(kind);
    }
    return visible;
  }

  test('learning a node of the tree sounds as learning a recipe does', () => {
    expect(EVENT_SOUNDS.node).toEqual(EVENT_SOUNDS.learn);
  });

  test('every visible kernel event kind has a sound row or a listed reason', async () => {
    const kinds = kernelEventKinds();
    const visible = await visibleHudKinds(kinds);
    const outsideScope = kinds.filter((kind) => !visible.includes(kind)).sort();
    console.info(`G24 outside the HUD scope: ${outsideScope.join(', ')}`);
    assertG24(visible, EVENT_SOUNDS);
  });

  test('a new toast with no sound row fails the gate', async () => {
    const render = vi.spyOn(text, 'describe').mockReturnValue({ text: 'A fixture toast' });
    try {
      const visible = await visibleHudKinds(['fixture_toast']);
      expect(() => assertG24(visible, EVENT_SOUNDS)).toThrow(/G24 visible HUD event kinds without sound rows.*fixture_toast/);
    } finally {
      render.mockRestore();
    }
  });

  test('a known gap that gains a sound row fails the gate', () => {
    const sounds = { ...EVENT_SOUNDS, drop: { sfx: 'pickup' } } satisfies EventSounds;
    expect(() => assertG24(['drop'], sounds, { drop: 'fixture gap' })).toThrow(/remove it from G24_KNOWN_GAPS.*drop/);
  });

  test('a visit does not sound when its toast gives way to the quiet place plaque', () => {
    const event = { e: 'visit', slot: 'core/town-square' } satisfies GameEvent;
    const root = {} as HTMLElement;
    const timeout = vi.spyOn(window, 'setTimeout');
    const previousSeen = state.player.seen;
    try {
      feedback(root, [event]);
      expect(timeout).toHaveBeenCalledOnce();
      timeout.mockClear();

      state.player.seen = [...(previousSeen ?? []), event.slot];
      feedback(root, [event]);
      expect(timeout).not.toHaveBeenCalled();
    } finally {
      state.player.seen = previousSeen;
      timeout.mockRestore();
    }
  });

  test.each([['drop', 'drop'], ['lay', 'log-drop']] as const)('a log action %s beside an existing pile sounds %s', (source, cue) => {
    const at: [number, number] = [8, 6];
    const item = 'core/log';
    const session = app.session!;
    const before = state.player.pile;
    state.player.pile = { at, logs: [item] };
    session.tail = [{ a: source === 'lay' ? { t: 'lay', item, tile: at, at } : { t: 'drop', item, qty: 1, at }, tick: state.tick }];
    const timer = vi.spyOn(window, 'setTimeout');
    const sfx = vi.spyOn(sound, 'sfx').mockImplementation(() => undefined);
    try {
      feedback({} as HTMLElement, [{ e: 'drop', item, qty: 1, at }]);
      for (const [run] of timer.mock.calls) if (typeof run === 'function') run();
      expect(sfx.mock.calls.map(([id]) => id)).toEqual([cue]);
    } finally {
      state.player.pile = before;
      session.tail = [];
      timer.mockRestore();
      sfx.mockRestore();
    }
  });
});

describe('cues', () => {
  test('every cue the schema names is drawn and heard', () => {
    for (const cue of CUES) {
      expect(CUE_LOOK[cue].sfx).toBeTruthy();
      expect(CUE_LOOK[cue].ms).toBeGreaterThan(0);
    }
    expect(BIRDS.length).toBeGreaterThan(1);
  });
});
