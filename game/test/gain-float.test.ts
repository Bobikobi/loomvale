import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Bundle, GameEvent } from '@game/kernel';
import { GAIN_FLOAT, GAIN_LIFT, GainFloatLayer, gainFloatAt, gainLift, type GainAt } from '../src/gain-float';
import { loadBundle } from '../../tools/test/helpers/world';
import { MiniElement, MiniNode } from './helpers/mini-dom';

const AT: GainAt = { x: 4, y: 6, lift: 1 };
const gain = (item: string, qty = 1): GameEvent => ({ e: 'gain', item, qty });
let bundle: Bundle;
let labels: MiniElement;
let camera: number;
let layer: GainFloatLayer;

beforeAll(() => { bundle = loadBundle(); });
beforeEach(() => {
  vi.stubGlobal('Node', MiniNode);
  vi.stubGlobal('document', { createElement: () => new MiniElement(), createTextNode: (text: string) => new MiniNode(text) });
  labels = new MiniElement();
  camera = 0;
  layer = new GainFloatLayer(bundle, labels as unknown as HTMLElement, (at) => ({ x: at.x * 100 - camera, y: (at.y - at.lift) * 100 }));
});
afterEach(() => { vi.unstubAllGlobals(); });

const floats = (): MiniElement[] => labels.elements().filter((el) => el.classList.contains('gain-float'));
const flying = (): MiniElement[] => floats().filter((el) => !el.hidden);
/** One unit from its beginning to its gain. */
const work = (events: GameEvent[], now: number): void => { layer.begin(AT); layer.play(events, now); };
const styleOf = (el: MiniElement): { transform: string; opacity: string } => el.style as never;

describe('the float of one unit of work (G14)', () => {
  test('it rises all the way, stands at full strength first, fades to nothing and ends', () => {
    expect(gainFloatAt(-1, 0, false)).toBeUndefined();
    expect(gainFloatAt(0, 0, false)).toEqual({ up: 0, alpha: 1 });
    let last = gainFloatAt(0, 0, false)!;
    for (let t = 20; t < GAIN_FLOAT.ms; t += 20) {
      const now = gainFloatAt(t, 0, false)!;
      expect(now.up).toBeGreaterThan(last.up);
      expect(now.alpha).toBeLessThanOrEqual(last.alpha);
      last = now;
    }
    expect(last.up).toBeGreaterThan(GAIN_FLOAT.rise * 0.99);
    expect(last.alpha).toBeLessThan(0.05);
    expect(gainFloatAt(GAIN_FLOAT.ms, 0, false)).toBeUndefined();
  });

  test('with reduced motion it stands where it began and only fades (G29)', () => {
    for (const t of [0, 300, 900]) expect(gainFloatAt(t, 0, true)!.up).toBe(0);
    expect(gainFloatAt(900, 0, true)!.alpha).toBeLessThan(0.5);
  });

  test('it leaves from over a low thing, and beside a tall trunk rather than from its crown', () => {
    expect(gainLift(0)).toBe(GAIN_LIFT.least);
    expect(gainLift(1)).toBe(1);
    expect(gainLift(9)).toBe(GAIN_LIFT.most);
  });
});

describe('the floats on the page', () => {
  test('one float a gain, with its number and the item\'s own picture, held to the world as the camera moves', () => {
    work([gain('core/log'), { e: 'discover', item: 'core/log' }], 1000);
    layer.update(1000, false);
    expect(flying()).toHaveLength(1);
    expect(flying()[0]!.textContent).toBe('+1');
    expect(flying()[0]!.elements()[0]!.attributes.style).toContain(bundle.sprites[bundle.items['core/log']!.sprite]!.url);
    expect(styleOf(flying()[0]!).transform).toBe('translate(400px, 500px)');
    camera = 30;
    layer.update(1000, false);
    expect(styleOf(flying()[0]!).transform).toBe('translate(370px, 500px)');
    layer.update(1000 + GAIN_FLOAT.ms, false);
    expect(flying()).toHaveLength(0);
    expect(layer.active).toBe(false);
  });

  test('two things in one unit stand apart, and a long day of work makes no more labels than fly at once', () => {
    work([gain('core/log'), gain('core/stone', 2)], 0);
    layer.update(0, false);
    expect(flying().map((el) => styleOf(el).transform).sort()).toEqual(['translate(400px, 472px)', 'translate(400px, 500px)']);
    const seen = new Set(floats().flatMap((el) => el.elements()));
    for (let unit = 1; unit < 40; unit++) {
      layer.update(unit * 2000, false);
      work([gain(unit % 2 ? 'core/stone' : 'core/log')], unit * 2000);
      layer.update(unit * 2000, false);
      expect(flying()).toHaveLength(1);
    }
    expect(floats()).toHaveLength(2);
    // a label that wears the item's picture already is taken: none is drawn again
    expect(floats().flatMap((el) => el.elements()).every((el) => seen.has(el))).toBe(true);
  });

  test('it knows the batch it floated, and no other, so the band leaves out only that', () => {
    const batch = [gain('core/log')];
    expect(layer.has(batch)).toBe(false);
    work(batch, 0);
    expect(layer.has(batch)).toBe(true);
    expect(layer.has([gain('core/log')])).toBe(false);
    layer.clear();
    expect(layer.active).toBe(false);
    expect(flying()).toHaveLength(0);
  });

  test('a unit lands though the player walked on, once; one taken back does not, and a gain that no work gave stays the band\'s', () => {
    layer.begin(AT);
    layer.play([{ e: 'discover', item: 'core/log' }], 0); // another batch in between uses nothing up
    layer.play([gain('core/log')], 10);
    layer.update(10, false);
    expect(flying()).toHaveLength(1);
    const found = [gain('core/stone')];
    layer.play(found, 20);
    expect(layer.has(found)).toBe(false);
    layer.begin(AT);
    layer.drop();
    layer.play(found, 30);
    layer.update(30, false);
    expect(flying()).toHaveLength(1);
  });

  test.each([
    ['a dig that found nothing', { e: 'nothing', verb: 'dig' }],
    ['a find that lies on the ground', { e: 'drop', item: 'core/stone', qty: 1, at: [4, 6] }],
    ['a fall', { e: 'fall', at: [4, 6] }],
  ])('%s ends its unit: the next gain is not that work\'s', (_case, end) => {
    layer.begin(AT);
    layer.play([end as unknown as GameEvent], 0);
    const made = [gain('core/stone')];
    layer.play(made, 10);
    expect(layer.has(made)).toBe(false);
    expect(layer.active).toBe(false);
  });
});
