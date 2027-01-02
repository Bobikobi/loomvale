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

  function hearPickup(events: GameEvent[]) {
    const timer = vi.spyOn(window, 'setTimeout');
    const sfx = vi.spyOn(sound, 'sfx').mockImplementation(() => undefined);
    try {
      feedback({} as HTMLElement, events);
      for (const [run] of timer.mock.calls) if (typeof run === 'function') run();
      return sfx.mock.calls.map(([id, options]) => [id, options]);
    } finally {
      timer.mockRestore();
      sfx.mockRestore();
    }
  }

  test.each([
    ['axe', 'pickup-tool'], ['weapon', 'pickup-tool'], ['torch', 'pickup-tool'],
    ['work-clothes', 'pickup-tool'], ['stone', 'pickup'], ['log', 'pickup'], ['herb', 'pickup'],
  ])('gain, unpack and journal choose the recording for %s', (name, id) => {
    const item = `core/${name}`;
    if (name === 'weapon') {
      bundle.items[item] = { ...bundle.items['core/stone']!, id: item, weapon: { tempo: 'quick', windup_ms: 200, reach: 1, harm: 1 } };
    }
    try {
      const gain = { e: 'gain', item, qty: 1 } as const;
      // Soft assertions run every route against the old wiring before any production changes.
      expect.soft(hearPickup([gain]).map(([cue]) => cue)).toEqual([id]);
      expect.soft(hearPickup([{ e: 'unpack', pack: 1, items: [{ item, qty: 1 }] }]).map(([cue]) => cue)).toEqual([id]);
      expect.soft(hearPickup([gain, { e: 'discover', item }])).toEqual([['journal', expect.objectContaining({ pickup: id })]]);
    } finally {
      if (name === 'weapon') delete bundle.items[item];
    }
  });

  test('one tool pickup speaks for a mixed batch', () => {
    const stone = { item: 'core/stone', qty: 1 };
    const axe = { item: 'core/axe', qty: 1 };
    expect.soft(hearPickup([{ e: 'gain', ...stone }, { e: 'gain', ...axe }]).map(([id]) => id)).toEqual(['pickup-tool']);
    expect.soft(hearPickup([{ e: 'unpack', pack: 1, items: [axe, stone] }]).map(([id]) => id)).toEqual(['pickup-tool']);
    expect.soft(hearPickup([
      { e: 'gain', ...stone }, { e: 'discover', item: stone.item }, { e: 'gain', ...axe },
    ]).map(([id]) => id)).toEqual(['pickup-tool']);
    expect.soft(hearPickup([
      { e: 'gain', ...stone }, { e: 'discover', item: stone.item },
      { e: 'gain', ...axe }, { e: 'discover', item: axe.item },
    ])).toEqual([['journal', expect.objectContaining({ pickup: 'pickup-tool' })]]);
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

async function eventsWithoutVisibleCue(sounds: EventSounds): Promise<string[]> {
  const item = 'core/berry';
  const quest = 'core/first-fire';
  const passage = 'core/bay-crossing';
  const crossingEvent = 'core/drifting-crate';
  const samples = {
    gain: { e: 'gain', item, qty: 1 },
    gold: { e: 'gold', delta: 1 },
    bound: { e: 'bound', delta: 1 },
    level: { e: 'level', profession: 'core/foraging', level: 2 },
    attr: { e: 'attr', attr: 'might', value: 2 },
    quest: { e: 'quest', quest, state: 'active' },
    discover: { e: 'discover', item },
    riddle: { e: 'riddle', quest: 'core/a-coin-for-maru' },
    learn: { e: 'learn', recipe: 'core/herb-tea' },
    node: { e: 'node', node: `${Object.keys(bundle.schools)[0]}/${Object.values(bundle.schools)[0]!.nodes[0]!.id}`, cost: 1 },
    restore: { e: 'restore', restore: 'core/arch-way' },
    build: { e: 'build', camp: 'core/campfire' },
    eat: { e: 'eat', item, hp: 1 },
    fire: { e: 'fire', id: OWN_FIRE, until: state.tick + 1000 },
    fire_out: { e: 'fire_out', id: OWN_FIRE },
    torch_lit: { e: 'torch_lit', item: 'core/torch' },
    torch_out: { e: 'torch_out', item: 'core/torch' },
    nothing: { e: 'nothing', verb: 'dig' },
    miss: { e: 'miss', recipe: 'core/herb-tea' },
    tool_broke: { e: 'tool_broke', item: 'core/axe' },
    hurt: { e: 'hurt', by: 'predator', hp: 1 },
    fall: { e: 'fall', from: [1, 1], at: [2, 2], lost: [] },
    seen: { e: 'seen', id: 'core/camp-wolf' },
    safe: { e: 'safe', id: 'core/camp-wolf', bitten: false },
    bag_full: { e: 'bag_full', item, qty: 1 },
    unpack: { e: 'unpack', pack: 1, items: [{ item, qty: 1 }] },
    drop: { e: 'drop', item, qty: 1, at: [1, 1] },
    spoil: { e: 'spoil', item, qty: 1 },
    take_prey: { e: 'take_prey' },
    wear: { e: 'wear', item: 'core/work-clothes', slot: 'top', look: false },
    unwear: { e: 'unwear', item: 'core/work-clothes', slot: 'top', look: false },
    dawn: { e: 'dawn', day: 2, renewed: 1 },
    visit: { e: 'visit', slot: 'core/town-square' },
    board: { e: 'board', passage, event: crossingEvent },
    sea: { e: 'sea', passage, event: crossingEvent, outcome: 'met' },
    land: { e: 'land', passage, at: [1, 1], back: false },
    spend: { e: 'spend', item, qty: 1 },
  } satisfies { [K in keyof typeof EVENT_SOUNDS | 'spend']: Extract<GameEvent, { e: K }> };
  const events: Partial<Record<GameEvent['e'], GameEvent>> = samples;
  const missing: string[] = [];
  const ui = Object.create(UI.prototype) as UI;
  for (const kind of Object.keys(sounds) as GameEvent['e'][]) {
    const event = events[kind];
    if (!event) throw new Error(`G27 needs a sample event for ${kind}`);
    const toast = eventToasts(bundle, state, [event]).flatMap((entry) => entry.lines);
    if (toast.some((line) => line.trim())) continue;
    const story = await storyLines(ui, event);
    if (!story.some((line) => line.trim())) missing.push(kind);
  }
  return missing;
}

describe('G27: sounds have a visible twin', () => {
  test('a fixture that plays a sound for spending an item fails', async () => {
    expect(await eventsWithoutVisibleCue({ ...EVENT_SOUNDS, spend: { sfx: 'pickup' } }), 'G27 sound without a visible cue').toEqual(['spend']);
  });

  test('every HUD sound has a toast or a story box', async () => {
    expect(await eventsWithoutVisibleCue(EVENT_SOUNDS)).toEqual([]);
  });
});
