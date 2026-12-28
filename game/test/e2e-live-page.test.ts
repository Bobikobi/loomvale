/** The browser tests' document passes over a window that is on its way out (game/e2e/live-page.ts). */
import { describe, expect, it } from 'vitest';
import { LIVE_PAGE, passOverLeaving } from '../e2e/live-page';

type Fake = { name: string; leaving: boolean; closest: () => object | null };
const node = (name: string, leaving: boolean): Fake => ({ name, leaving, closest: () => (leaving ? {} : null) });

function pageOf(nodes: Fake[]) {
  const doc = {
    querySelectorAll: (selector: string) => (selector.includes('.wm-') ? nodes.filter((n) => n.leaving) : nodes),
    querySelector: (selector: string) => (selector.includes('.wm-') ? nodes.filter((n) => n.leaving) : nodes)[0] ?? null,
  };
  passOverLeaving(doc as unknown as Document);
  return doc;
}

describe('a tested page', () => {
  it('does not find a window that is fading out, and finds the live one behind it', () => {
    expect(pageOf([node('gone', true)]).querySelector('.levelup-layer')).toBeNull();
    expect(pageOf([node('gone', true)]).querySelectorAll('.levelup-layer')).toHaveLength(0);
    const both = pageOf([node('gone', true), node('open', false)]);
    expect((both.querySelector('.panel') as unknown as Fake).name).toBe('open');
    expect([...both.querySelectorAll('.panel')].map((n) => (n as unknown as Fake).name)).toEqual(['open']);
  });

  it('answers as ever with nothing on its way out, and shows the copies to a selector that names them', () => {
    expect(pageOf([node('open', false)]).querySelectorAll('.panel')).toHaveLength(1);
    expect(pageOf([]).querySelector('.panel')).toBeNull();
    expect(pageOf([node('gone', true)]).querySelectorAll('.wm-leaving')).toHaveLength(1);
  });

  it('is a script a page can run', () => {
    expect(() => new Function('Document', LIVE_PAGE)({ prototype: { querySelector: () => null, querySelectorAll: () => [] } })).not.toThrow();
  });
});
