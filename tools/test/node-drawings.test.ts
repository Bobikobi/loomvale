/** What the content check and the bundle say of a node that lists more drawings (`node.sprite_more`, game/src/nodedrawing.ts). The fixture lists pictures the kit already has. */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Bundle } from '@game/kernel';
import { afterAll, describe, expect, it } from 'vitest';
import { drawingAt, familyOf } from '../../game/src/nodedrawing';
import { assemble } from '../src/assemble';
import { runCheck } from '../src/check';
import { checkDeadProps } from '../src/deadprops';
import { buildCast, type CastSprite } from '../src/kit/cast-scale';
import { OBJECT_SIZES } from '../src/kit/object-sizes';
import { CONTENT_DIR, loadAll, type Issue } from '../src/load';
import { checkObjectSizes, placedProps } from '../src/object-sizes-check';
import { placedNatural, twinCount } from '../src/twins';
import { loadBundle } from './helpers/world';

const shipped = loadBundle();
const OAK = 'core/oak-trees';
const FIRST = 'core/base-kit:props/tree_oak';
const MORE = ['core/base-kit:props/totem', 'core/base-kit:props/ruin_pillar', 'core/base-kit:props/statue_head'];
const withMore = (more: string[] | undefined): Bundle => ({ ...shipped, resources: { ...shipped.resources, [OAK]: { ...shipped.resources[OAK]!, sprite_more: more } } });
/** the valley with the one oak it had before its list */
const base = withMore(undefined);

const root = mkdtempSync(join(tmpdir(), 'loomvale-drawings-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('pnpm check', () => {
  it('refuses a picture no kit has, one named twice and one that is another look; a good one passes', () => {
    cpSync(join(CONTENT_DIR, 'core'), join(root, 'core'), { recursive: true });
    cpSync(join(CONTENT_DIR, 'kit'), join(root, 'kit'), { recursive: true });
    const camp = Object.values(base.camps)[0]!;
    const mend = Object.values(base.restores)[0]!;
    const file = join(root, 'core', 'resources', 'oak-trees.json');
    const oak = JSON.parse(readFileSync(file, 'utf8')) as { node: Record<string, unknown> };
    const more = (list: string[]) => {
      oak.node.sprite_more = list;
      writeFileSync(file, JSON.stringify(oak));
    };
    const ours = (issues: Issue[]) => issues.filter((i) => i.where.startsWith('node.sprite_more'));
    more([MORE[0]!, 'core/base-kit:props/no_such_oak', FIRST, MORE[0]!, 'core/base-kit:props/stump', 'core/base-kit:props/log_fallen']);
    const said = ours(runCheck(root).issues);
    expect(said.map((i) => [i.where, i.level])).toEqual([1, 2, 3, 4, 5].map((n) => [`node.sprite_more.${n}`, 'error']));
    expect(said[0]!.message).toContain('no sprite "core/base-kit:props/no_such_oak" in any kit');
    for (const i of [1, 2]) expect(said[i]!.message).toContain('already a drawing of this node');
    expect(said[3]!.message).toContain('"core/oak-trees"');
    expect(said[4]!.message).toContain('"core/fallen-logs"');
    // a camp part, a mended thing, and a picture lit from the other side
    more([MORE[0]!, camp.sprite, mend.after, 'core/base-kit:props/rock_small']);
    const also = ours(assemble(loadAll(root).files, {}).issues);
    expect(also.map((i) => i.where)).toEqual([1, 2, 3].map((n) => `node.sprite_more.${n}`));
    for (const i of [0, 1]) expect(also[i]!.message).toContain('is already the look of');
    expect(also[2]!.message).toContain('is lit another way');
  });

  it('counts the twins by what each place wears', () => {
    const b = withMore(MORE);
    const things = placedNatural(b);
    expect(things).toHaveLength(placedNatural(base).length);
    const worn = Object.keys(b.instances).filter((id) => b.instances[id]!.source === OAK).map((id) => drawingAt(b, id));
    expect(things.filter((t) => t.name === 'tree_oak').map((t) => t.drawing)).toEqual(worn);
    expect(twinCount(placedNatural(base)).byName.tree_oak).toBe(54);
    expect(twinCount(things).byName.tree_oak).toBe(6);
    // and the valley as it ships, with its own four oaks
    expect(shipped.resources[OAK]!.sprite_more).toHaveLength(3);
    expect(twinCount(placedNatural(shipped)).byName.tree_oak).toBe(6);
  });

  it('refuses a scenery prop that wears a further drawing, as it does the first', () => {
    const prop = { sprite: MORE[0]!, x: 1, y: 1, w: 1, h: 1, solid: false };
    const at = (b: Bundle) => checkDeadProps({ ...b, map: { ...b.map, props: [...b.map.props, prop] } }, {});
    expect(at(base)).toEqual([]);
    expect(at(withMore(MORE))[0]!.message).toContain(`the look of "${OAK}"`);
  });
});

describe('the size of a further drawing', () => {
  it('is held to its family\'s row, and needs none of its own', () => {
    const b = withMore(MORE);
    for (const ref of MORE) expect(placedProps(b).has(ref)).toBe(true);
    expect(checkObjectSizes(b, {})).toEqual([]);
    const { 'props/tree_oak': _oak, ...none } = OBJECT_SIZES;
    expect(checkObjectSizes(b, {}, none).map((i) => i.where).sort()).toEqual([FIRST, ...MORE].map((r) => `art.size.${r}`).sort());
  });

  it('is drawn as tall as the first', () => {
    const b = withMore(MORE);
    const sprites = Object.fromEntries([FIRST, MORE[0]!].map((r) => [r, b.sprites[r]!])) as unknown as Record<string, CastSprite>;
    // the urls are "kit/<creator>/<kit>/..." under the published folder; the content folder holds them without the kit's name
    for (const s of Object.values(sprites)) expect(s.url).toMatch(/^kit\/core\/base-kit\//);
    const local = Object.fromEntries(Object.entries(sprites).map(([r, s]) => [r, { ...s, url: s.url.replace('/base-kit/', '/') }]));
    const { cut } = buildCast(local, CONTENT_DIR, (r) => familyOf(b, r)).report;
    const rows = (ref: string) => OBJECT_SIZES['props/tree_oak']!.art / cut[ref]!;
    expect(rows(FIRST)).toBe(104);
    expect(Number.isInteger(Math.round(rows(MORE[0]!) * 1e6) / 1e6)).toBe(true);
    expect(buildCast(local, CONTENT_DIR).report.cut[MORE[0]!]).toBeUndefined();
  });
});
