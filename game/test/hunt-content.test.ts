/** A save met by a world that lost one of its things: a creator's extension was taken out while its item lay on the ground. */
import { groundKey, type Bundle } from '@game/kernel';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { Session } from '../src/session';
import { openBag } from '../src/ui/panels';
import { openGame, openPage, page } from './helpers/hunt-page';

vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));
vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));

const GONE = 'maker/lost-charm';
let bundle: Bundle;
beforeAll(() => { bundle = loadBundle(); });
beforeEach(() => { vi.useFakeTimers(); openPage(); });
afterEach(() => { delete app.session; vi.useRealTimers(); vi.unstubAllGlobals(); });

it('an item that left the content while it lay on the ground or in a pack cannot be picked up and break the bag', () => {
  const { ui, session } = openGame(bundle);
  const p = session.state.player;
  p.ground = { [groundKey(p.at)]: { [GONE]: 1, 'core/berry': 2 }, '1,1': { [GONE]: 1 } };
  p.packs = [
    { id: 1, at: [p.at[0], p.at[1]], items: { [GONE]: 1, 'core/berry': 1 }, drops: [GONE, 'core/berry'], until: 1e9 },
    { id: 2, at: [1, 1], items: { [GONE]: 1 }, until: 1e9 },
  ];
  (session.state as { content: string }).content = 'the world with the charm';
  session.save();
  const back = Session.restore(bundle)!;
  app.session = back;
  back.act({ t: 'pickup', item: GONE, at: back.pos });
  back.act({ t: 'takepack', pack: 1, at: back.pos });
  expect(back.act({ t: 'pickup', item: 'core/berry', at: back.pos }).ok).toBe(true);
  expect(() => openBag(ui)).not.toThrow();
  expect(page.root.querySelector('.panel')).not.toBeNull();
  expect(JSON.stringify(back.state.player)).not.toContain(GONE);
});
