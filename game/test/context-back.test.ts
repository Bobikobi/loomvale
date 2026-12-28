/** The graphics context comes back empty: the game is saved, then the page is loaded again (context-back.ts). */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { reloadOnContextBack } from '../src/context-back';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

interface Case {
  hidden?: boolean;
  game?: { unsaved?: boolean; full?: boolean; walk?: () => Promise<void> };
  whenWritten?: (go: () => void) => void;
  age?: number;
}

/** What happened, in order, once the context went and came back on a page; the list goes on filling. */
async function told({ hidden = false, game, whenWritten = (go) => go(), age = 60_000 }: Case): Promise<string[]> {
  const seen: string[] = [];
  const start = Date.now();
  const canvas = new EventTarget();
  const session = game && {
    unsaved: game.unsaved ?? false,
    save() {
      seen.push('save');
      session!.unsaved = game.full ?? false;
    },
    ...(game.walk && { flushMoves: game.walk }),
  };
  reloadOnContextBack(canvas, { hidden }, () => session, whenWritten, () => seen.push('reload'), () => { seen.push('cover'); return () => seen.push('uncover'); }, () => age + Date.now() - start);
  canvas.dispatchEvent(new Event('webglcontextlost'));
  expect(seen).toEqual([]);
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  await vi.advanceTimersByTimeAsync(0);
  return seen;
}

test('the save is written before the page is loaded again', async () => {
  expect(await told({ game: {} })).toEqual(['save', 'reload']);
});

test('at the title, with no game under way, the page is just loaded again', async () => {
  expect(await told({})).toEqual(['reload']);
});

test('a hidden page writes nothing over what another tab may have saved since', async () => {
  expect(await told({ hidden: true, game: {} })).toEqual(['reload']);
});

test('a game this browser could not save is not thrown away', async () => {
  expect(await told({ game: { full: true } })).toEqual(['save']);
  expect(await told({ hidden: true, game: { unsaved: true } })).toEqual([]);
});

test('a save that failed once and works now lets the page load again', async () => {
  expect(await told({ game: { unsaved: true } })).toEqual(['save', 'reload']);
});

test('words the player is typing are finished first, and the game is saved after them', async () => {
  let go = (): void => undefined;
  const seen = await told({ game: {}, whenWritten: (then) => { go = then; } });
  expect(seen).toEqual([]);
  go();
  await vi.advanceTimersByTimeAsync(0);
  expect(seen).toEqual(['save', 'reload']);
});

test('the walk owed to the server goes first, and a server that does not answer holds the page for a moment only', async () => {
  let sent = (): void => undefined;
  const answered = await told({ game: { walk: () => new Promise((done) => { sent = () => done(); }) } });
  expect(answered).toEqual(['save']);
  sent();
  await vi.advanceTimersByTimeAsync(0);
  expect(answered).toEqual(['save', 'reload']);

  const silent = await told({ game: { walk: () => new Promise(() => undefined) } });
  await vi.advanceTimersByTimeAsync(1_400);
  expect(silent).toEqual(['save']);
  await vi.advanceTimersByTimeAsync(200);
  expect(silent).toEqual(['save', 'reload']);

  expect(await told({ game: { walk: () => Promise.reject(new Error('gone')) } })).toEqual(['save', 'reload']);
});

test('a page just loaded is covered until it is 30 s old, then saved and loaded again once', async () => {
  const seen = await told({ game: {}, age: 5_000 });
  expect(seen).toEqual(['cover']);
  await vi.advanceTimersByTimeAsync(24_900);
  expect(seen).toEqual(['cover']);
  await vi.advanceTimersByTimeAsync(200);
  expect(seen).toEqual(['cover', 'save', 'reload']);
});

test('graphics that go again while the page waits do not load it twice', async () => {
  const canvas = new EventTarget();
  const seen: string[] = [];
  const start = Date.now();
  reloadOnContextBack(canvas, { hidden: false }, () => undefined, (go) => go(), () => seen.push('reload'), () => { seen.push('cover'); return () => undefined; }, () => Date.now() - start);
  for (let i = 0; i < 3; i++) {
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    await vi.advanceTimersByTimeAsync(5_000);
  }
  await vi.advanceTimersByTimeAsync(60_000);
  expect(seen).toEqual(['cover', 'reload']);
});

test('a young page whose game cannot be saved gets its view and its clock back', async () => {
  const seen = await told({ game: { full: true }, age: 5_000 });
  await vi.advanceTimersByTimeAsync(26_000);
  expect(seen).toEqual(['cover', 'save', 'uncover']);
});

test('the cover waits for the words being typed, and the page still goes at 30 s', async () => {
  let go = (): void => undefined;
  const seen = await told({ game: {}, age: 5_000, whenWritten: (then) => { go = then; } });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(seen).toEqual([]);
  go();
  expect(seen).toEqual(['cover']);
  await vi.advanceTimersByTimeAsync(15_100);
  expect(seen).toEqual(['cover', 'save', 'reload']);
});
