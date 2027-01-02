/**
 * Proves the load in a real browser, on a phone and on a desktop (DECISIONS.md, 2026-10-23: races, weight
 * and bags): the bag button reads "N / <cells>" and one coloured word, a thing picked up off the ground turns
 * Light into Steady, a satchel on the back raises the cells to its own grid (two columns wider for a human, who packs well), a load
 * over the limit reads Heavy and says so once, and a heavy walk is slower than a light one. On the desktop
 * the same save then loads at /play3d/, whose bag button shows the same count and word.
 *
 *   pnpm build && pnpm e2e:load [out-dir]
 *
 * Serves game/dist at /play/ and, when it is built, game/dist-3d at /play3d/. Every check waits on a
 * condition, never a fixed time; the walk is timed in game time, the game's loop stepped by hand.
 */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Browser, sleep, type Page, type Viewport } from './cdp';
import { PHONE } from './viewports';
import { carveIn, seedQuery } from './wakes';

const GAME_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOTS: Record<string, string> = { '/play/': join(GAME_DIR, 'dist'), '/play3d/': join(GAME_DIR, 'dist-3d') };
const OUT = resolve(process.argv[2] ?? join(GAME_DIR, '..', '.scratch', 'e2e'));
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

function serve(): Promise<{ server: Server; url: string }> {
  return new Promise((ok) => {
    const server = createServer((req, res) => {
      const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/')).replace(/^(\.\.[/\\])+/, '');
      const prefix = Object.keys(ROOTS).find((p) => path.startsWith(p));
      const root = prefix ? ROOTS[prefix]! : undefined;
      let file = root ? join(root, path.slice(prefix!.length)) : '';
      if (file && existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
      if (!root || !file.startsWith(root) || !existsSync(file)) {
        res.writeHead(404).end('not found');
        return;
      }
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      ok({ server, url: `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}` });
    });
  });
}

/**
 * Helpers that live in the page. The load's arithmetic is the kernel's (kernel/src/load.ts), restated only
 * to choose how much to put in the bag; every check reads the bag button, which the kernel paints.
 */
const IN_PAGE = `
window.__load = (() => {
  const g = () => window.__game;
  const st = () => g().session.state;
  const b = () => g().bundle;
  const weightOf = (id) => b().items[id]?.weight ?? 1;
  const weight = () => Object.entries(st().player.bag).reduce((n, [id, q]) => n + q * weightOf(id), 0);
  const body = (effect, fallback) => b().races[st().player.race]?.body?.effects.find((e) => e.effect === effect)?.value ?? fallback;
  const bonus = () => {
    const id = st().player.worn.back;
    const w = id ? b().items[id]?.wear : undefined;
    return w && !w.look ? (w.load_bonus ?? 0) : 0;
  };
  // the wake pockets lie in the valley, which grades no race: might counts as it stands
  const limit = () => b().params.load.base + b().params.per_point.might * st().player.attrs.might + bonus();
  const band = (w) => {
    const pace = Math.floor((w * body('pace_load_permille', 1000)) / 1000);
    if (pace * 1000 <= limit() * b().params.load.light_permille) return 'light';
    return pace <= limit() ? 'steady' : 'heavy';
  };
  /**
   * One stone (3, two cells: the thing to put down later) and then branches (1 each, ten to a cell) into the bag
   * until it weighs \`target\`, so that what is added still fits the grid.
   */
  const fillTo = (target) => {
    const bag = st().player.bag;
    let need = target - weight();
    if (need < 0) throw new Error('the bag already weighs ' + weight());
    if (!bag['core/stone'] && need >= 3) {
      bag['core/stone'] = 1;
      need -= 3;
    }
    if (need > 0) bag['core/branch'] = (bag['core/branch'] ?? 0) + need;
    g().session.save();
    return weight();
  };
  const chip = () => {
    const c = document.querySelector('.hud-bag [data-load]');
    if (!c) return null;
    const r = c.getBoundingClientRect();
    return {
      count: c.querySelector('.load-count')?.textContent ?? '',
      word: c.querySelector('.load-word')?.textContent ?? '',
      band: c.dataset.band ?? '',
      title: c.title,
      shown: r.width > 0 && r.height > 0,
    };
  };
  return { weight, limit, band, fillTo, chip };
})();
`;

interface Chip {
  count: string;
  word: string;
  band: string;
  title: string;
  shown: boolean;
}

const chip = (page: Page) => page.eval<Chip | null>('window.__load.chip()');

/** Waits until the bag button reads a word (and, given, a count), and returns what it reads. */
async function chipReads(page: Page, word: string, count?: RegExp): Promise<Chip> {
  try {
    await page.waitFor(
      `(() => { const c = window.__load.chip(); return !!c && c.shown && c.word === ${JSON.stringify(word)}${count ? ` && ${count.toString()}.test(c.count)` : ''}; })()`,
      `the bag button to read ${word}${count ? ` and ${count}` : ''}`,
    );
  } catch (error) {
    throw new Error(`${error instanceof Error ? error.message : error}; it reads ${JSON.stringify(await chip(page))}`, { cause: error });
  }
  return (await chip(page))!;
}

/** A frame of game time while the walk is timed: under the light 364 ms a tile, so no frame is held to one tile. */
const WALK_FRAME_MS = 25;

/**
 * Holds an arrow key along an open straight line of at least 7 tiles and times the tiles in game time: the milliseconds a
 * tile, from the second tile to the sixth, to within a frame over four tiles. The line starts where the player stands, or,
 * when no such line runs from there (the painted valley's wakes stand among trees and banks), on the nearest tile the player
 * can walk to that has one, or failing that the nearest walkable tile anywhere on the map that has one: the player is set
 * down there, since the test times the pace and not the way to it.
 * The game's loop sleeps from before the key goes down until the key is up again, so the body moves only in the frames
 * stepped here: with the loop awake, a slow runner's own clock walked the body three or four tiles between the key and
 * the first stepped frame, and the line ran out (CI run 46121996363: 4 tiles, then 3, against the standing stone at its end).
 */
async function walkMs(page: Page): Promise<number> {
  // the player free first, so the line starts where the walk will
  await page.waitFor('!window.__game.session.busy && !window.__game.ui.blocking && !window.__game.world.move', 'the player to be free to walk');
  const dir = await page.eval<{ key: string; run: number; from: [number, number] }>(`(() => {
    const s = window.__game.session, w = window.__game.world;
    const dirs = [['ArrowRight', 1, 0], ['ArrowLeft', -1, 0], ['ArrowDown', 0, 1], ['ArrowUp', 0, -1]];
    // each step is asked with the tile it leaves: a level face between two walkable tiles stops the body (the V1 valley has them)
    // the painted valley's trunks and kit feet are discs the pixel walker goes round: a line whose centre passes one is no straight walk
    const discs = w.kitFeet?.(s, window.__painted?.trunkDiscs) ?? [];
    const onDisc = (tx, ty) => discs.some((d) => Math.abs(d.x - (tx + 0.5) * 64) < d.r + 16 && Math.abs(d.y - (ty + 0.5) * 64) < 32 + d.r);
    const lineFrom = (x, y) => {
      let best = { key: '', run: 0 };
      for (const [key, dx, dy] of dirs) {
        let run = 0;
        while (run < 12 && w.canWalk(s, x + dx * (run + 1), y + dy * (run + 1), [x + dx * run, y + dy * run]) && !onDisc(x + dx * (run + 1), y + dy * (run + 1))) run++;
        if (run > best.run) best = { key, run };
      }
      return best;
    };
    // breadth first from where the player stands, so the nearest such tile is taken
    const seen = new Set([s.pos.join(',')]);
    const queue = [[s.pos[0], s.pos[1]]];
    let best = { key: '', run: 0, from: [s.pos[0], s.pos[1]] };
    for (let k = 0; k < queue.length && k < 4000; k++) {
      const [x, y] = queue[k];
      const line = lineFrom(x, y);
      if (line.run > best.run) best = { ...line, from: [x, y] };
      if (line.run >= 7) return { ...line, from: [x, y] };
      for (const [, dx, dy] of dirs) {
        const n = (x + dx) + ',' + (y + dy);
        if (!seen.has(n) && w.canWalk(s, x + dx, y + dy, [x, y])) { seen.add(n); queue.push([x + dx, y + dy]); }
      }
    }
    // a pocket with no such line (the painted north meadow's longest is 5): the nearest walkable tile anywhere on the map
    // that has one, since the player is set down at the line's start anyway
    const m = window.__game.session.bundle?.map ?? window.__game.world.b?.map;
    const far = [];
    for (let y = 0; m && y < m.height; y++) for (let x = 0; x < m.width; x++) if (!seen.has(x + ',' + y) && w.canWalk(s, x, y)) far.push([x, y]);
    far.sort((a, b) => Math.abs(a[0] - s.pos[0]) + Math.abs(a[1] - s.pos[1]) - (Math.abs(b[0] - s.pos[0]) + Math.abs(b[1] - s.pos[1])));
    for (const [x, y] of far) {
      const line = lineFrom(x, y);
      if (line.run >= 7) return { ...line, from: [x, y] };
    }
    return best;
  })()`);
  if (dir.run < 7) throw new Error(`no straight walk of 7 tiles anywhere the player can walk to (best ${dir.run} from ${dir.from.join(',')})`);
  await page.eval(`(() => {
    const s = window.__game.session, at = ${JSON.stringify(dir.from)};
    if (s.pos[0] === at[0] && s.pos[1] === at[1]) return;
    s.pos = [at[0], at[1]];
    s.state.player.at = [at[0], at[1]];
    window.__game.world.bind(s);
  })()`);
  await page.waitFor('!window.__game.session.busy && !window.__game.ui.blocking && !window.__game.world.move', 'the player to be free to walk');
  const from = dir.from.join(',');
  await page.eval(`window.__game.world.game.loop.sleep()`);
  let walk: { times: number[]; moved?: string };
  try {
    await page.key(dir.key, 'keyDown');
    try {
      await page.waitFor('window.__game.controls.vector().some((v) => v !== 0)', 'the held arrow to reach the controls');
      // the game's own loop, stepped by hand at a frame of WALK_FRAME_MS: the wall clock cannot time the pace, since
      // a frame walks one tile at most (walking.ts), and a runner drawing a frame slower than the light 364 ms walks
      // every load at its frame rate (CI run 40279090004: 228 ms light against 229 ms heavy)
      walk = await page.eval<{ times: number[]; moved?: string }>(`(async () => {
        const loop = window.__game.world.game.loop, s = window.__game.session;
        const times = [];
        let t = loop.lastTime, last = s.pos.join(',');
        if (last !== ${JSON.stringify(from)}) return { times, moved: last };
        for (let n = 1; n <= 400 && times.length < 6; n++) {
          t += ${WALK_FRAME_MS};
          loop.step(t);
          const p = s.pos.join(',');
          if (p !== last) { last = p; times.push(n * ${WALK_FRAME_MS}); }
          // the page's events and the test's calls go on between frames
          await new Promise((ok) => setTimeout(ok, 0));
        }
        return { times };
      })()`);
    } finally {
      await page.key(dir.key, 'keyUp');
    }
  } finally {
    await page.eval(`(() => {
      const loop = window.__game.world.game.loop;
      loop.lastTime = performance.now();
      loop.wake();
    })()`);
  }
  if (walk.moved) throw new Error(`the player moved from ${from} to ${walk.moved} before the first stepped frame`);
  const times = walk.times;
  if (times.length < 6) throw new Error(`${times.length} tiles walked in 400 frames from ${from} (${dir.key}, a line of ${dir.run})`);
  await page.waitFor('!window.__game.world.move', 'the walk to stop');
  return (times[5]! - times[1]!) / 4;
}

/** With LOAD_CAPTURE set to a folder, the desktop run saves a few pictures of the load for a review page. */
const CAPTURE = process.env.LOAD_CAPTURE;
async function capture(page: Page, viewport: Viewport, name: string): Promise<void> {
  if (!CAPTURE || viewport.mobile) return;
  mkdirSync(CAPTURE, { recursive: true });
  await sleep(400);
  await page.screenshot(join(CAPTURE, `${name}.png`));
}

async function newGame(page: Page, base: string, viewport: Viewport, race: string): Promise<void> {
  await page.goto(`${base}/play/?debug`);
  await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 30_000);
  await page.eval(`localStorage.clear()`);
  await page.goto(`${base}/play/?debug${seedQuery(viewport.mobile ? 'core/west-bank' : 'core/north-meadow')}`);
  await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 30_000);
  await page.tap('.title-screen button', 'New game');
  const ask = await page.waitFor<string>(
    `document.querySelector('.card.race') ? 'cards' : [...document.querySelectorAll('.title-screen button')].some((b) => b.textContent.includes('Start a new game')) ? 'ask' : ''`,
    'the race cards',
  );
  if (ask === 'ask') await page.tap('.title-screen button', 'Start a new game');
  await page.waitFor(`!!document.querySelector('.card.race')`, 'the race cards');
  // every race card says its one body fact in words, not only on a hover
  const facts = await page.eval<{ cards: number; facts: number }>(
    `({ cards: document.querySelectorAll('.card.race').length, facts: [...document.querySelectorAll('.card.race .race-body')].filter((p) => p.getBoundingClientRect().height > 0).length })`,
  );
  if (facts.cards === 0 || facts.facts !== facts.cards) throw new Error(`${facts.facts} of ${facts.cards} race cards show the body fact`);
  await capture(page, viewport, '01-race-body-facts');
  await page.tap('.card.race', race);
  await page.tap('.title-screen button', 'Wake up');
  await page.waitFor(`!!window.__game?.session?.started`, 'the game', 30_000);
  // the name is cut at the bridge's stone, and this script is not about the stone: it is cut here
  await page.eval(carveIn('Carrier'));
  for (let i = 0; i < 40; i++) {
    if (!(await page.eval<boolean>(`!!document.querySelector('.dialog')`))) break;
    if (viewport.mobile) await page.tap('.tbtn.a');
    else await page.press('Enter');
    await sleep(220);
  }
  await page.eval(IN_PAGE);
}

async function run(page: Page, base: string, viewport: Viewport): Promise<void> {
  const log = (msg: string) => console.log(`[${viewport.mobile ? 'phone' : 'desktop'}] ${msg}`);
  // the phone wakes an elf, the desktop a human: the human's bag is wider by its body's bag_columns, on a bag on the back only
  const race = viewport.mobile ? 'Elf' : 'Human';
  await newGame(page, base, viewport, race);
  // the cells the chip counts, read from the bundle: bare hands hold the params' grid, a satchel its own grid plus the race's columns
  const { barePlaces, satchelPlaces } = await page.eval<{ barePlaces: number; satchelPlaces: number }>(`(() => {
    const b = window.__game.bundle, g = b.params.bag_grid, sg = b.items['core/satchel'].wear.grid;
    const extra = ${JSON.stringify(race)} === 'Human' ? b.races['core/human'].body.effects.find((e) => e.effect === 'bag_columns').value : 0;
    return { barePlaces: g.columns * g.rows, satchelPlaces: (sg[0] + extra) * sg[1] };
  })()`);

  // 1. a new character: no bag on the back, the params' grid of small cells, a light load
  let c = await chipReads(page, 'Light', new RegExp(`/ ${barePlaces}$`));
  log(`wakes reading "${c.count} ${c.word}"`);
  if (!/Load \d+ of \d+/.test(c.title)) throw new Error(`the weight is not on demand in the title: "${c.title}"`);
  const light = await walkMs(page);
  log(`a light tile takes ${light.toFixed(0)} ms`);

  // 2. a thing picked up off the ground turns Light into Steady: the bag is filled to the last light weight,
  //    then the pocket's tool is picked up through the kernel, as the "Pick up" prompt does
  const ground = await page.eval<{ spot: string; item: string; at: [number, number] } | null>(`(() => {
    const g = window.__game, b = g.bundle, s = g.session, p = s.state.player;
    const lays = (b.pockets[p.pocket]?.ground ?? []).map((k) => k.item);
    for (const [id, i] of Object.entries(b.instances)) {
      const t = i.kind === 'treasure' ? b.treasures[i.source] : undefined;
      if (!t || t.pocket !== p.pocket || t.tool || !t.finds.every((f) => lays.includes(f.item))) continue;
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const at = [i.x + dx, i.y + dy];
        if (g.world.canWalk(s, at[0], at[1])) return { spot: id, item: t.finds[0].item, at };
      }
    }
    return null;
  })()`);
  if (!ground) throw new Error('no ground spot by the wake to pick a tool up from');
  const target = await page.eval<number>(`(() => {
    const L = window.__load, each = window.__game.bundle.items[${JSON.stringify(ground.item)}].weight;
    let w = L.weight();
    while (L.band(w + 1) === 'light') w++;
    if (L.band(w + each) === 'light') throw new Error('one ' + ${JSON.stringify(ground.item)} + ' does not tip the load');
    return w;
  })()`);
  await page.eval(`window.__load.fillTo(${target})`);
  // the count is read only once the button shows the filled weight, never the count from before the fill
  await page.waitFor(`(window.__load.chip()?.title ?? '').includes('Load ${target} of')`, 'the bag button to show the filled weight');
  c = await chipReads(page, 'Light');
  const before = Number(c.count.split('/')[0]);
  // the cells as the kernel counts them: a thing that fits in 2 x 2 stacks ten to a footprint, a larger one takes its footprint
  // for each unit; worn units, a tool in the hand and one at the belt take none
  const grows = await page.eval<number>(`(() => {
    const g = window.__game, b = g.bundle, p = g.session.state.player, stack = b.params.place_stack;
    const worn = {};
    for (const layer of [p.worn, p.looks]) for (const id of Object.values(layer)) if (id) worn[id] = (worn[id] ?? 0) + 1;
    const cells = (bag) => {
      let n = 0, hanging = p.worn.hand ? 1 : 2;
      for (const id of Object.keys(bag).sort()) {
        let loose = Math.max(0, bag[id] - (worn[id] ?? 0));
        if (b.items[id]?.tool) {
          const take = Math.min(loose, hanging);
          hanging -= take;
          loose -= take;
        }
        const [w, h] = b.items[id]?.size ?? [2, 2];
        n += w * h * (w <= 2 && h <= 2 ? Math.ceil(loose / stack) : loose);
      }
      return n;
    };
    const item = ${JSON.stringify(ground.item)};
    return cells({ ...p.bag, [item]: (p.bag[item] ?? 0) + 1 }) - cells(p.bag);
  })()`);
  const after = before + grows;
  const picked = await page.eval<{ ok: boolean; error?: string }>(`(() => {
    const s = window.__game.session;
    const r = s.act({ t: 'dig', spot: ${JSON.stringify(ground.spot)}, grade: 3, at: ${JSON.stringify(ground.at)} });
    s.pos = [...s.state.player.at];
    return r;
  })()`);
  if (!picked.ok) throw new Error(`picking up ${ground.item} was refused: ${picked.error}`);
  c = await chipReads(page, 'Steady', new RegExp(`^${after} / ${barePlaces}$`));
  log(`picked up ${ground.item} at ${target} weight: "${c.count} ${c.word}"`);
  await page.waitFor('!window.__game.session.busy', 'the pick-up to end', 20_000);

  // 3. a satchel on the back: its own grid (plus the human's columns), and the satchel itself takes none
  const worn = await page.eval<{ ok: boolean; error?: string }>(`(() => {
    const s = window.__game.session;
    s.state.player.bag['core/satchel'] = 1;
    return s.act({ t: 'wear', item: 'core/satchel' });
  })()`);
  if (!worn.ok) throw new Error(`the satchel did not go on: ${worn.error}`);
  c = await chipReads(page, 'Steady', new RegExp(`^${after} / ${satchelPlaces}$`));
  log(`a satchel on the back: "${c.count} ${c.word}"`);
  await capture(page, viewport, '02-load-steady');
  if (CAPTURE && !viewport.mobile) {
    await page.eval(`document.querySelector('.hud-bag [data-load]').closest('button').click()`);
    await page.waitFor(`!!document.querySelector('.bw-bag')`, 'the bag panel');
    await capture(page, viewport, '03-bag-with-satchel');
    await page.press('Escape');
    await page.waitFor(`!document.querySelector('.bw-bag')`, 'the bag panel to close');
  }

  // 4. over the limit: Heavy, said once, and the walk slows
  await page.eval(`(() => {
    const L = window.__load;
    let w = L.weight();
    while (L.band(w) !== 'heavy') w++;
    L.fillTo(w);
  })()`);
  c = await chipReads(page, 'Heavy');
  await page.waitFor(`[...document.querySelectorAll('.toast-text')].some((t) => t.textContent.includes('Heavy going.'))`, 'the one line that says the load turned heavy');
  log(`over the limit: "${c.count} ${c.word}", and "Heavy going."`);
  await capture(page, viewport, '04-load-heavy');
  const heavy = await walkMs(page);
  log(`a heavy tile takes ${heavy.toFixed(0)} ms`);
  // 492 against 364 ms a tile in game time, whatever the runner's frame rate: the heavy walk is the slower by a margin
  if (heavy < 400 || heavy < light * 1.15) throw new Error(`a heavy tile took ${heavy.toFixed(0)} ms against ${light.toFixed(0)} ms light: the load does not slow the walk`);

  // 5. put a stone down: it leaves the weight, lies on the tile, the prompt offers it back, and a pick-up returns it
  const put = await page.eval<{ ok: boolean; error?: string; before: number; after: number; pile: number }>(`(async () => {
    const s = window.__game.session, before = window.__load.weight();
    const r = await s.act({ t: 'drop', item: 'core/stone', qty: 1, at: s.pos });
    return { ok: r.ok, error: r.error, before, after: window.__load.weight(), pile: (s.state.player.ground ?? {})[s.pos.join(',')]?.['core/stone'] ?? 0 };
  })()`);
  if (!put.ok || put.after !== put.before - 3 || put.pile !== 1) throw new Error(`putting a stone down: ${JSON.stringify(put)}`);
  await page.waitFor(`/Pick up|Lift the stone|Take a stone from the pile/.test(document.querySelector('.prompt:not([hidden])')?.textContent ?? '')`, 'the prompt to offer the stone back');
  await page.eval(`window.__game.ui.pickUp('core/stone')`);
  await page.waitFor(`window.__load.weight() === ${put.before} && !(window.__game.session.state.player.ground ?? {})[window.__game.session.pos.join(',')]`, 'the stone back in the bag');
  log('put a stone down and picked it up again');
  // a full bag says so with a small alert by the bag button that blinks for a few seconds, then goes
  // The alert lives 3.2 s on a wall timer (FULL_ALERT_MS). It failed on CI desktop runs (20.12) with the cause unread: a second raise, or the timer late. The probe
  // writes both down, so a red names its cause: every raise and removal with the wall time, which tells (a) a re-raise from (b) a removal that came late.
  await page.eval(`(() => {
    const t0 = Date.now(), log = (window.__fullProbe = { t0, raised: [], removed: [] });
    new MutationObserver((list) => {
      for (const m of list) {
        for (const n of m.addedNodes) if (n.nodeType === 1 && n.classList.contains('load-full')) log.raised.push(Date.now() - t0);
        for (const n of m.removedNodes) if (n.nodeType === 1 && n.classList.contains('load-full')) log.removed.push(Date.now() - t0);
      }
    }).observe(document.body, { childList: true, subtree: true });
  })()`);
  await page.eval(`window.__game.ui.toast('Your bag is full.', 'bad')`);
  await page.waitFor(`!!document.querySelector('.hud-bag [data-full]')`, 'the full-bag alert');
  try {
    await page.waitFor(`!document.querySelector('.hud-bag [data-full]')`, 'the full-bag alert to go', 8000);
  } catch (e) {
    const probe = await page.eval<{ now: number; raised: number[]; removed: number[]; here: boolean }>(
      `({ now: Date.now() - window.__fullProbe.t0, raised: window.__fullProbe.raised, removed: window.__fullProbe.removed, here: !!document.querySelector('.hud-bag [data-full]') })`,
    );
    const last = probe.raised.at(-1);
    // (a) more than one raise, or a last raise young at the timeout: the alert was raised again. (b) one raise and a removal late by more than the timer's 3.2 s: the timer ran late (or is still waiting).
    throw new Error(
      `${(e as Error).message}: alert raised ${probe.raised.length}x at ${JSON.stringify(probe.raised)} ms, removed ${probe.removed.length}x at ${JSON.stringify(probe.removed)} ms, ` +
        `${probe.here ? 'still there' : 'gone'} now (${probe.now} ms); age of the last raise ${last === undefined ? 'n/a' : `${probe.now - last} ms`}; ` +
        `the 3.2 s timer ${probe.removed.length > 0 && last !== undefined ? `fired ${probe.removed[0]! - probe.raised[0]! - 3200} ms late` : 'had not fired'}`,
      { cause: e },
    );
  }
  log('a full bag blinks "Full" by the bag button');

  // 6. the same save at the 3D door: the bag button reads the same
  if (!viewport.mobile && existsSync(join(ROOTS['/play3d/']!, 'index.html'))) {
    await page.eval('window.__game.session.save()');
    const want = c.count;
    await page.goto(`${base}/play3d/?debug&lite`);
    await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the 3D title screen', 60_000);
    await page.tap('.title-screen button', 'Continue');
    await page.waitFor('!!window.__game.session && window.__game.session.started', 'the 3D game', 60_000);
    await page.eval(IN_PAGE);
    c = await chipReads(page, 'Heavy', new RegExp(`^${want}$`));
    log(`/play3d/ reads "${c.count} ${c.word}"`);
  } else if (!viewport.mobile) {
    log('no game/dist-3d: the 3D door is optional, so its bag button is not checked');
  }
  if (page.errors.length > 0) throw new Error(`page errors: ${page.errors.join(' | ')}`);
}

async function main(): Promise<void> {
  if (!existsSync(join(ROOTS['/play/']!, 'index.html'))) throw new Error('no game/dist: run "pnpm build" first');
  mkdirSync(OUT, { recursive: true });
  const { server, url } = await serve();
  const browser = await Browser.launch();
  try {
    for (const [name, viewport] of [
      ['phone', PHONE],
      ['desktop', { width: 1440, height: 900, mobile: false }],
    ] as [string, Viewport][]) {
      if (process.env.E2E_ONLY && process.env.E2E_ONLY !== name) continue;
      const page = await browser.newPage(viewport);
      try {
        await run(page, url, viewport);
      } catch (error) {
        await page.screenshot(join(OUT, `load-${name}-failed.png`)).catch(() => undefined);
        throw new Error(`${name}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
      } finally {
        page.close();
        await sleep(300);
      }
      console.log(`load: ${name} passed`);
    }
  } finally {
    await browser.close().catch((error: unknown) => console.error(`load: closing Chrome: ${error instanceof Error ? error.message : error}`));
    server.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
