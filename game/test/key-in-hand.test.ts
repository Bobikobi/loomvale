/** The line beside a thing names the key of the device in hand, and Esc with no window open is the menu's key and never a throw. The real page, keys and windows. */
import type { Bundle } from '@game/kernel';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { Controls } from '../src/input';
import { openGame, openPage, page } from './helpers/hunt-page';

vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));
vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));

let bundle: Bundle;
beforeAll(() => { bundle = loadBundle(); });
beforeEach(() => { vi.useFakeTimers(); openPage(); });
afterEach(() => { delete app.session; delete app.world; vi.useRealTimers(); vi.unstubAllGlobals(); });

const line = (): string => page.root.querySelector('.prompt')!.textContent;
const touch = (pointerType = 'touch'): void => void page.win.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerType }));
/** The screen is a phone's. */
const phone = (): void => { page.win.matchMedia = () => Object.assign(new EventTarget(), { matches: true }); };

describe('the line beside a thing', () => {
  it('says Space on a keyboard before any key, A on a phone before any touch', () => {
    openGame(bundle).ui.setPrompt('Pick up');
    expect(line()).toBe('Space Pick up');
    openPage();
    phone();
    openGame(bundle).ui.setPrompt('Pick up');
    expect(line()).toBe('A Pick up');
  });

  it('changes where it stands when the player goes from the keys to the screen and back', () => {
    openGame(bundle).ui.setPrompt('Pick up');
    page.key('KeyD');
    expect(line()).toBe('Space Pick up');
    touch();
    expect(line()).toBe('A Pick up');
    touch('mouse');
    expect(line(), 'a mouse goes with either').toBe('A Pick up');
    page.key('KeyD');
    expect(line()).toBe('Space Pick up');
  });

  it('is told only of a change, and not by a name typed on the phone', () => {
    phone();
    const controls = new Controls('standard');
    const heard = vi.fn();
    controls.onHandChange(heard);
    touch();
    const field = page.doc as unknown as { createElement(tag: string): HTMLElement };
    field.createElement('input').focus();
    page.key('KeyA');
    expect(controls.actKey).toBe('A');
    expect(heard).not.toHaveBeenCalled();
    page.activeElement = page.body;
    page.key('KeyA');
    page.key('Space');
    expect(controls.actKey).toBe('Space');
    expect(heard).toHaveBeenCalledTimes(1);
  });
});

describe('Esc', () => {
  /** A game with a world that counts the throws; `aimed` is a throw under way. */
  const world = async (aimed = false) => {
    const { ui } = openGame(bundle);
    await vi.advanceTimersByTimeAsync(0); // the title is closed
    const calls = { throwPress: vi.fn(), throwRelease: vi.fn(), throwCancel: vi.fn(() => aimed), dropWork: vi.fn(), screenOf: () => ({ x: 0, y: 0 }) };
    app.world = calls as unknown as typeof app.world;
    const heading = () => page.root.querySelectorAll('.layer').length;
    return { ui, calls, heading };
  };

  it('with no window open opens the menu and throws nothing; a second one closes it', async () => {
    const { calls, heading } = await world();
    page.key('Escape');
    page.key('Escape', 'keyup');
    expect(heading()).toBe(1);
    expect(page.buttons()).toContain('Settings');
    page.key('Escape');
    page.key('Escape', 'keyup');
    expect(heading()).toBe(0);
    expect(calls.throwPress).not.toHaveBeenCalled();
    expect(calls.throwRelease).not.toHaveBeenCalled();
  });

  it('while a throw is aimed takes it back, and opens nothing', async () => {
    const { calls, heading } = await world(true);
    page.key('Escape');
    expect(calls.throwCancel).toHaveBeenCalledTimes(1);
    expect(heading()).toBe(0);
  });

  it('with the pocket map open takes back a throw first, then closes the map, then opens the menu', async () => {
    const { calls, heading } = await world(true);
    const map = page.root.querySelectorAll('button').find((b) => b.getAttribute('id') === 'hud-minimap')!;
    map.hidden = false;
    page.key('Escape');
    expect([calls.throwCancel.mock.calls.length, map.hidden, heading()]).toEqual([1, false, 0]);
    calls.throwCancel.mockReturnValue(false);
    page.key('Escape');
    expect([map.hidden, heading()]).toEqual([true, 0]);
    page.key('Escape');
    expect(heading()).toBe(1);
  });

  it.each(['KeyX', 'Backspace'])('%s still throws, and still closes a window', async (code) => {
    const { ui, calls, heading } = await world();
    page.key(code);
    page.key(code, 'keyup');
    expect(calls.throwPress).toHaveBeenCalledTimes(1);
    expect(calls.throwRelease).toHaveBeenCalledTimes(1);
    ui.handle('menu');
    expect(heading()).toBe(1);
    page.key(code);
    expect(heading()).toBe(0);
    expect(calls.throwPress).toHaveBeenCalledTimes(1);
  });

  it('the arrows with no window open still open nothing', async () => {
    const { heading } = await world();
    page.key('ArrowUp');
    page.key('ArrowDown');
    expect(heading()).toBe(0);
  });
});
