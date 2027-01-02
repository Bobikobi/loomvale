/**
 * The creator guide's example (docs/creators/README.md), laid into a content tree as a first contributor would make it: a
 * townsperson from the template, a profile, one item of their own with its picture and its sound in a kit at 4x density, and a
 * dish and a bag copied from the core's. The content check and the tests then run on that tree
 * (.github/workflows/creator-example.yml): a test that takes the world for the core alone goes red before a newcomer's pull
 * request does.
 *
 *   pnpm exec tsx tools/src/creator-example.ts --into <checkout>
 *
 * Only into a checkout that is thrown away afterwards: it writes content/extensions/<handle> and content/kit/<handle>.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { PNG } from 'pngjs';

import { importSprite } from './kit/import.js';
import { inkKit } from './kit/ink.js';
import { CORE_PALETTE, hexToRgb } from './kit/palette.js';
import { REPO_ROOT } from './load.js';

/** The handle the example is made under: nobody's GitHub name in this repository. */
export const HANDLE = 'guide-example';

type Json = Record<string, unknown>;

/** What the example changes in a recipe file. */
type Recipe = { id: string; creator: string; title: string; items: { id: string; name: string; sprite: string }[]; recipe: { outputs: { item: string }[] } };

/** The kinds of JSON block the guide gives that the example is built from, one of each. */
const NEEDED = ['recipe', 'sounds', 'kit', 'creator'] as const;

/** The guide's own JSON blocks by the `type` each says it is. A block the guide loses, doubles or breaks stops the run. */
export function guideBlocks(markdown: string, handle: string): Record<(typeof NEEDED)[number], Json> {
  const found: Record<string, Json> = {};
  for (const [, body] of markdown.matchAll(/^```json\n([\s\S]*?)^```$/gm)) {
    const block = JSON.parse(body!.replaceAll('<your-handle>', handle)) as Json;
    const type = String(block['type']);
    if (found[type]) throw new Error(`The creator guide has two "${type}" blocks; the example takes one.`);
    found[type] = block;
  }
  for (const type of NEEDED) if (!found[type]) throw new Error(`The creator guide has no "${type}" block any more.`);
  return found as Record<(typeof NEEDED)[number], Json>;
}

/** A picture of the example's own: a slanted pipe in two of the core's browns on a plain white ground, 64 by 64. */
function drawing(): Buffer {
  const png = new PNG({ width: 64, height: 64 });
  png.data.fill(255);
  for (let i = 14; i < 50; i++) {
    for (let w = -4; w <= 4; w++) {
      const [r, g, b] = hexToRgb(CORE_PALETTE[w < 0 ? 12 : 13]!);
      png.data.set([r, g, b, 255], ((64 - i) * 64 + i + w) * 4);
    }
  }
  return PNG.sync.write(png);
}

/**
 * Lay the example into `content`, a copy of the content tree. The guide and the template are read from `repo`.
 */
export function writeCreatorExample(content: string, repo: string = REPO_ROOT, handle: string = HANDLE): void {
  const ext = join(content, 'extensions', handle);
  const kitDir = join(content, 'kit', handle);
  if (existsSync(ext) || existsSync(kitDir)) throw new Error(`${handle} already stands in ${content}.`);
  const write = (path: string, value: unknown): void => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
  };
  const read = (path: string): Json => JSON.parse(readFileSync(join(repo, path), 'utf8').replaceAll('your-handle', handle)) as Json;
  const blocks = guideBlocks(readFileSync(join(repo, 'docs', 'creators', 'README.md'), 'utf8'), handle);

  // "Add a townsperson": the template's townsperson alone, renamed, without the quest's item
  const npc = read('templates/extension/npcs/wren.json');
  delete npc['items'];
  npc['id'] = `${handle}/mira`;
  write(join(ext, 'npcs', 'mira.json'), npc);
  write(join(ext, 'profile.json'), blocks.creator);

  // "One item of your own": the recipe, the kit with a picture of its own, and what the drawing sounds like
  const item = blocks.recipe as unknown as Recipe;
  const slug = item.id.split('/')[1]!;
  item.items[0]!.sprite = `${handle}/kit:items/${slug}`;
  write(join(ext, 'recipes', `${slug}.json`), item);
  const kit = blocks.kit;
  delete kit['ai_tools'];
  kit['title'] = 'The guide example\'s art';
  (kit['kit'] as Json)['sprites'] = { [`items/${slug}`]: { file: `items/${slug}.png`, w: 64, h: 64, density: 4 } };
  write(join(kitDir, 'kit.json'), kit);
  write(join(kitDir, 'sounds.json'), blocks.sounds);
  mkdirSync(join(kitDir, 'items'), { recursive: true });
  writeFileSync(join(kitDir, 'items', `${slug}.png`), importSprite(drawing(), { width: 64, height: 64, palette: CORE_PALETTE }).png);
  inkKit(kitDir, repo);

  // "Start from the core file that comes closest": a dish cooked at the fire and a bag worn on the back
  for (const [from, to, name] of [['bellberry-broth', 'reed-broth', 'Reed broth'], ['satchel', 'reed-satchel', 'Reed satchel']] as const) {
    const recipe = read(`content/core/recipes/${from}.json`) as unknown as Recipe;
    recipe.id = `${handle}/${to}`;
    recipe.creator = handle;
    recipe.title = name;
    Object.assign(recipe.items[0]!, { id: `${handle}/${to}`, name });
    recipe.recipe.outputs[0]!.item = `${handle}/${to}`;
    write(join(ext, 'recipes', `${to}.json`), recipe);
  }
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  const at = process.argv.indexOf('--into');
  const into = at < 0 ? undefined : process.argv[at + 1];
  if (!into) throw new Error('usage: tsx tools/src/creator-example.ts --into <a checkout that is thrown away afterwards>');
  writeCreatorExample(join(resolve(into), 'content'));
  console.log(`The guide's example stands in ${join(resolve(into), 'content')} as ${HANDLE}.`);
}
