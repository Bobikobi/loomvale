import { type Action, type Bundle } from '@game/kernel';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { Controls, WALK_TOGGLE_KEY } from '../src/input';
import { Session } from '../src/session';
import { UI } from '../src/ui/ui';
import { MiniElement, MiniNode } from './helpers/mini-dom';

vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));
vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));

let bundle: Bundle;
beforeAll(() => { bundle = loadBundle(); });

afterEach(() => {
  delete app.session;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function setup() {
  vi.useFakeTimers();
  const root = new MiniElement();
  const body = new MiniElement();
  const win = Object.assign(new EventTarget(), { innerHeight: 900, setTimeout, clearTimeout, setInterval, clearInterval });
  vi.stubGlobal('Node', MiniNode);
  vi.stubGlobal('HTMLElement', MiniElement);
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', {
    body,
    createElement: () => new MiniElement(),
    createTextNode: (text: string) => new MiniNode(text),
  });
  app.bundle = bundle;
  app.controls = new Controls('standard');
  const ui = new UI(root as unknown as HTMLElement);
  ui.worldReady();
  await Promise.resolve();
  const session = Session.fresh(bundle, 0);
  const start = session.act({ t: 'start', race: 'core/elf', name: '' });
  if (!start.ok) throw new Error(start.error);
  ui.begin(session);

  const levelUp = (level: number) => {
    const profession = 'core/foraging';
    session.state.player.xp[profession] = bundle.professions[profession]!.xp_levels[level - 2]! * 1000;
    session['emit']('events', [{ e: 'level', profession, level }]);
  };
  const notices = () => root.elements().filter((el) => el.classList.contains('levelup-notice') && !el.hidden);
  const dialogs = () => root.elements().filter((el) => el.attributes.role === 'dialog');
  const key = (code: string) => win.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { code }));
  return { root, ui, session, levelUp, notices, dialogs, key };
}

it('B1 shows a level and one point without pushing a dialog or holding the world', async () => {
  const game = await setup();
  game.levelUp(2);
  await vi.advanceTimersByTimeAsync(1000);

  expect(game.dialogs()).toHaveLength(0);
  expect(game.root.querySelector('.panel-layer')).toBeUndefined();
  expect(game.ui.blocking).toBe(false);
  expect(game.session.paused).toBe(false);
  expect(game.notices()).toHaveLength(1);
  expect(game.notices()[0]?.textContent).toContain('Level 2. 1 skill point available.');

  const tick = game.session.tick;
  game.session.advance(16);
  expect(game.session.tick).toBeGreaterThan(tick);
  game.key('ArrowRight');
  expect(app.controls.vector()).toEqual([1, 0]);
});

it.each(['click', 'P'])('B2 opens the existing window on %s', async (input) => {
  const game = await setup();
  game.levelUp(2);
  if (input === 'click') game.notices()[0]!.click();
  else game.key('KeyP');

  expect(game.notices()).toHaveLength(0);
  expect(game.dialogs()).toHaveLength(1);
  expect(game.dialogs()[0]?.attributes['aria-label']).toBe('Level up');
  expect(game.dialogs()[0]?.textContent).toContain('Decide later');
  expect(game.root.querySelector('.panel-layer')).toBeDefined();
  expect(game.ui.blocking).toBe(true);
});

it('B3 updates the same notice when another level arrives and when a point is spent', async () => {
  const game = await setup();
  game.levelUp(2);
  const first = game.notices()[0];
  game.levelUp(3);

  expect(first).toBeDefined();
  expect(game.notices()).toHaveLength(1);
  expect(game.notices()[0]).toBe(first);
  expect(first?.textContent).toContain('Level 3. 2 skill points available.');

  expect(game.session.act({ t: 'spend', attr: 'might' }).ok).toBe(true);
  expect(first?.textContent).toContain('Level 3. 1 skill point available.');
  expect(game.session.act({ t: 'spend', attr: 'senses' }).ok).toBe(true);
  expect(game.notices()).toHaveLength(0);
});

it('shows the slow walk HUD chip only while the keyboard toggle is on', async () => {
  const game = await setup();
  const cue = game.root.querySelector('.hud-slow-walk')!;
  expect(cue.hidden).toBe(true);
  game.key(`Key${WALK_TOGGLE_KEY}`);
  expect(cue.textContent).toBe('Slow walk');
  expect(cue.hidden).toBe(false);
  app.controls.setPaused(true);
  game.key(`Key${WALK_TOGGLE_KEY}`);
  expect(cue.hidden).toBe(false);
  app.controls.setPaused(false);
  game.key(`Key${WALK_TOGGLE_KEY}`);
  expect(cue.hidden).toBe(true);
});

it('in the calm way the walk key and its chip give the brisk walk, and a new pace ends both', async () => {
  const game = await setup();
  const cue = game.root.querySelector('.hud-slow-walk')!;
  app.controls.setWalkPace('calm');
  expect(cue.hidden).toBe(true);
  game.key(`Key${WALK_TOGGLE_KEY}`);
  expect(cue.hidden).toBe(false);
  expect(cue.textContent).toBe('Brisk walk');
  app.controls.setCalmDrawn(false);
  expect(cue.textContent).toBe('Slow walk');
  app.controls.setCalmDrawn(true);
  app.controls.setWalkPace('brisk');
  expect(cue.hidden).toBe(true);
});

const word = (game: Awaited<ReturnType<typeof setup>>) => game.root.elements().filter((el) => el.classList.contains('banner') && el.classList.contains('level'));
const box = () => ({ el: new MiniElement() as unknown as HTMLElement });

it('a level\'s word never stands over a window: it steps aside when one opens and stands again when it closes', async () => {
  const game = await setup();
  game.levelUp(2);
  expect(word(game)).toHaveLength(1);
  const layer = box();
  game.ui.push(layer);
  expect(word(game)).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(5000);
  expect(word(game)).toHaveLength(0);
  game.ui.pop(layer);
  await vi.advanceTimersByTimeAsync(1);
  expect(word(game)).toHaveLength(1);
  expect(word(game)[0]?.textContent).toContain('2!');
  // it is shown once more, not for ever
  await vi.advanceTimersByTimeAsync(5000);
  expect(word(game)).toHaveLength(0);
});

it('two levels in one beat show one word, the last, and a window clears it', async () => {
  const game = await setup();
  game.levelUp(2);
  game.levelUp(3);
  expect(word(game)).toHaveLength(1);
  expect(word(game)[0]?.textContent).toContain('3!');
  game.ui.push(box());
  expect(word(game)).toHaveLength(0);
});

it('what is earned in a window waits for the last window to close, one of a kind', async () => {
  const game = await setup();
  const [first, second] = [box(), box()];
  const shown: string[] = [];
  game.ui.push(first);
  game.ui.whenClear('earned', () => shown.push('a'));
  game.ui.whenClear('earned', () => shown.push('b'));
  game.levelUp(2);
  expect(word(game)).toHaveLength(0);
  // the next box of the same beat opens at once
  game.ui.pop(first);
  game.ui.push(second);
  await vi.advanceTimersByTimeAsync(10);
  expect(shown).toEqual([]);
  game.ui.pop(second);
  await vi.advanceTimersByTimeAsync(1);
  expect(shown).toEqual(['b']);
  expect(word(game)).toHaveLength(1);
  game.ui.whenClear('earned', () => shown.push('now'));
  expect(shown).toEqual(['b', 'now']);
});

it('a level\'s word that had most of its time is not said again after the window', async () => {
  const game = await setup();
  game.levelUp(2);
  await vi.advanceTimersByTimeAsync(2000);
  const layer = box();
  game.ui.push(layer);
  expect(word(game)).toHaveLength(0);
  game.ui.pop(layer);
  await vi.advanceTimersByTimeAsync(10);
  expect(word(game)).toHaveLength(0);
});

it('the HUD shows a unit\'s level and its things once the work lands, and never takes them back', async () => {
  const { root, session } = await setup();
  const p = session.state.player;
  for (const [id, profession] of Object.entries(bundle.professions)) p.xp[id] = profession.xp_levels[0]! * 1000 - 1;
  const hud = () => [root.elements().find((el) => el.attributes.title === 'Character level')!, root.querySelector('.load-count')!].map((el) => el.textContent);
  const action = Object.entries(bundle.instances).filter(([, i]) => i.kind === 'resource').flatMap(([node, i]) => [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([dx, dy]) => ({ t: 'gather' as const, node, at: [i.x + dx!, i.y + dy!] as [number, number] })))
    .find((a) => { p.at = a.at; return session.check(a) === undefined; })!;
  session.pos = [...action.at];
  await vi.advanceTimersByTimeAsync(600); // the HUD's own clock redraws it twice a second
  const before = hud();
  expect(session.act(action).ok).toBe(true);
  await vi.advanceTimersByTimeAsync(600);
  expect(session.busy).toBe(true);
  expect(hud()).toEqual(before);
  session.cancelWork();
  expect(hud()).toEqual(before);
  expect(session.act(action).ok).toBe(true);
  while (session.busy) session.advance(100);
  session.advance(100);
  expect(hud()[0]).not.toBe(before[0]);
  expect(hud()[1]).not.toBe(before[1]);
});

it('the logs of a fire stay in the bag until it stands, for a step away takes them back; what no step takes back, a thrown stone, is gone at once', async () => {
  const { session } = await setup();
  const p = session.state.player;
  p.bag['core/log'] = 2;
  const spots = Array.from({ length: bundle.map.width * bundle.map.height }, (_, i) => [i % bundle.map.width, Math.floor(i / bundle.map.width)] as [number, number]);
  const action = spots.map(([x, y]) => ({ t: 'kindle' as const, fire: [x, y + 1] as [number, number], at: [x, y] as [number, number] }))
    .find((a) => { p.at = a.at; return session.check(a) === undefined; })!;
  session.pos = [...action.at];
  expect(session.act(action).ok).toBe(true);
  expect(session.busy).toBe(true);
  expect(session.shown.player.bag['core/log']).toBe(2);
  session.state.player.busyUntil = session.tick;
  expect(session.shown.player.bag['core/log'] ?? 0).toBe(0);
  session.state.player.bag['core/stone'] = 1;
  expect(session.act({ t: 'throw', at: [...action.at], aim: [action.at[0], action.at[1] - 3], kind: 'core/stone' } as Action).ok).toBe(true);
  expect(session.busy).toBe(true);
  expect(session.shown).toBe(session.state);
  expect(session.shown.player.bag['core/stone'] ?? 0).toBe(0);
});
