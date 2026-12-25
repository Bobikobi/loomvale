/** A kit piece on the painted valley is the painting's own, or was judged beside its painted twin, or waits in a list that only shrinks. */
import { describe, expect, it } from 'vitest';
import { JUDGED, WAITING, cutRefs, handIssues, heldProps, placedRefs } from '../src/painted-hand';
import { loadBundle } from './helpers/world';

const b = loadBundle();
const NEW = 'core/base-kit:props/chest';

describe('one hand on the painted valley', () => {
  it('every piece placed today is accounted for, and no name waits for nothing', () => {
    expect(handIssues(placedRefs(b, heldProps()), cutRefs())).toEqual([]);
  });

  // lower it with every piece that is drawn from the painting; it never goes up
  it('the waiting list only shrinks', () => {
    expect(Object.keys(WAITING).length).toBeLessThanOrEqual(23);
  });

  it('a prop the painting holds itself is no kit piece: the town lantern is the painted lamp', () => {
    expect([...heldProps()]).toContain('core/town-lantern');
    const { map } = b;
    const town = { map: { ...map, props: map.props.filter((p) => p.id === 'core/town-lantern'), stones: undefined }, instances: {}, resources: {} };
    expect([...placedRefs(town).keys()]).toEqual(['core/base-kit:props/lantern_post']);
    expect(placedRefs(town, heldProps()).size).toBe(0);
  });

  it('the loose stones and the spots to dig stand on the land too', () => {
    const refs = [...placedRefs(b, heldProps()).keys()];
    for (const ref of ['core/base-kit:items/stone', 'core/base-kit:items/stone_small', 'core/base-kit:props/dig_spot']) expect(refs).toContain(ref);
  });

  it('every judged row names its twin and the day', () => {
    for (const [ref, r] of Object.entries(JUDGED)) expect(r.twin.length > 10 && /^20\d\d-\d\d-\d\d$/.test(r.on), ref).toBe(true);
  });

  it('a new piece is refused until it is cut or judged', () => {
    const placed = new Map([[NEW, 'map.props.0 at (1, 1)']]);
    expect(handIssues(placed, new Set(), {}, {}).map((i) => i.where)).toEqual([NEW]);
    expect(handIssues(placed, new Set([NEW]), {}, {})).toEqual([]);
    expect(handIssues(placed, new Set(), { [NEW]: {} }, {})).toEqual([]);
  });

  it('a name whose drawing landed, was judged, or that stands nowhere comes off the list', () => {
    const waiting = { [NEW]: 'foreign' };
    const placed = new Map([[NEW, 'here']]);
    expect(handIssues(placed, new Set([NEW]), {}, waiting)[0]!.message).toMatch(/painted drawing now/);
    expect(handIssues(placed, new Set(), { [NEW]: {} }, waiting)[0]!.message).toMatch(/is judged/);
    expect(handIssues(new Map(), new Set(), {}, waiting)[0]!.message).toMatch(/stands nowhere/);
    expect(handIssues(placed, new Set(), {}, waiting)).toEqual([]);
    // a judged row goes stale the same way
    expect(handIssues(placed, new Set([NEW]), { [NEW]: {} }, {})[0]!.message).toMatch(/off JUDGED/);
    expect(handIssues(new Map(), new Set(), { [NEW]: {} }, {})[0]!.message).toMatch(/off JUDGED/);
  });
});
