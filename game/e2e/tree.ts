/**
 * Proves the Skills window in a real browser (DECISIONS 2026-10-23 "The skill tree
 * screen", "The tree is data", "Platform priority"). On a computer first: the tree fills the wide
 * window, a node's card shows while the pointer rests on it, a click chooses it with the kernel's own
 * reason when it cannot be learned, Learn works in town, the arrow keys move between nodes without
 * walking the player, L learns, a technique goes into the build, the wheel zooms, a drag pans, Shift and
 * an arrow pan, a number key shows one school and 0 the whole tree. Then a generated tree of about three hundred nodes (tests
 * only, never content) is drawn and panned within a frame's time, only what is on screen. On a phone,
 * the layout fits the sideways window and each sampled node passes four hit probes 21 px from its centre
 * at the starting zoom. A tap chooses, a long press shows the number, Learn works, a finger pans, the zoom
 * button and pinch change zoom, and the big tree draws only what is on screen.
 */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Bundle } from '@game/kernel';
import { bigTree } from '../../tools/test/helpers/bigtree';
import { Browser, sleep, type Page, type Viewport } from './cdp';
import { panFailure } from './pan-budget';
import { PHONE_3X } from './viewports';
import { TAKE_GROUND, seedQuery } from './wakes';

const GAME_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(GAME_DIR, 'dist');
const OUT = resolve(process.argv[2] ?? join(GAME_DIR, '..', '.scratch', 'e2e'));
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

function serve(): Promise<{ server: Server; url: string }> {
  return new Promise((ok) => {
    const server = createServer((req, res) => {
      const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '')).replace(/^(\.\.[/\\])+/, '');
      let file = join(DIST, path);
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
      if (!file.startsWith(DIST) || !existsSync(file)) {
        res.writeHead(404).end('not found');
        return;
      }
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      ok({ server, url: `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/` });
    });
  });
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where a node's button is on the page, or null when it is not drawn. */
const nodeBox = (page: Page, key: string) =>
  page.eval<Box | null>(`(() => {
    const el = document.querySelector('[data-node=${JSON.stringify(key)}]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  })()`);

/** Where a node's button is once it is drawn: after an action the page is drawn again on the next frame. */
const drawnBox = (page: Page, key: string) =>
  page.waitFor<Box>(`(() => {
    const el = document.querySelector('[data-node=${JSON.stringify(key)}]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  })()`, `the node ${key} drawn`);

/** The map's visible bounds within the Skills page and viewport. */
const viewBox = (page: Page) =>
  page.eval<Box>(`(() => {
    const r = document.querySelector('.tree-view').getBoundingClientRect();
    const p = document.querySelector('.tree-page').getBoundingClientRect();
    const left = Math.max(r.left, p.left, 0), top = Math.max(r.top, p.top, 0);
    const right = Math.min(r.right, p.right, window.innerWidth), bottom = Math.min(r.bottom, p.bottom, window.innerHeight);
    return { x: left, y: top, w: right - left, h: bottom - top };
  })()`);

const dataset = (page: Page) => page.eval<Record<string, string>>(`({ ...document.querySelector('.tree-view').dataset })`);

/** A key the harness has no table row for, sent to the focused element as the page would get it. */
const key = (page: Page, k: string, shift = false) =>
  page.eval(`(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, shiftKey: ${shift}, bubbles: true, cancelable: true }))`);

/** Where the camera looks, in the layout's steps. */
const camAt = async (page: Page) => (await dataset(page)).cam!.split(',').map(Number) as [number, number];

async function mouse(page: Page, type: 'mouseMoved' | 'mousePressed' | 'mouseReleased', x: number, y: number): Promise<void> {
  await page.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : type === 'mousePressed' ? 1 : 0, clickCount: 1 });
}

/** A point of the tree's view, the middle if it can be, that the chosen node's card does not cover: the card keeps the wheel for its own scroll. */
async function clearOfCard(page: Page): Promise<{ x: number; y: number }> {
  return page.eval<{ x: number; y: number }>(`(() => {
    const view = document.querySelector('.tree-view'), r = view.getBoundingClientRect();
    for (const [fx, fy] of [[0.5, 0.5], [0.35, 0.5], [0.65, 0.5], [0.5, 0.3], [0.25, 0.5], [0.75, 0.5]]) {
      const x = r.left + r.width * fx, y = r.top + r.height * fy, hit = document.elementFromPoint(x, y);
      if (hit && view.contains(hit) && !hit.closest('.tree-card')) return { x, y };
    }
    throw new Error('the card leaves no point of the tree view clear');
  })()`);
}

async function drag(page: Page, mobile: boolean, from: { x: number; y: number }, by: { x: number; y: number }, steps = 12): Promise<void> {
  if (mobile) {
    await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let i = 1; i <= steps; i++) await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (by.x * i) / steps, y: from.y + (by.y * i) / steps }] });
    await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return;
  }
  await mouse(page, 'mouseMoved', from.x, from.y);
  await mouse(page, 'mousePressed', from.x, from.y);
  for (let i = 1; i <= steps; i++) {
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x + (by.x * i) / steps, y: from.y + (by.y * i) / steps, button: 'left', buttons: 1 });
  }
  await mouse(page, 'mouseReleased', from.x + by.x, from.y + by.y);
}

async function tapNode(page: Page, k: string): Promise<void> {
  const find = `(() => {
    const el = document.querySelector('[data-node=${JSON.stringify(k)}]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    return document.elementFromPoint(x, y)?.closest('[data-node]') === el ? { x, y } : null;
  })()`;
  let box = await page.eval<Pick<Box, 'x' | 'y'> | null>(find);
  if (!box) {
    // Clear the old plaque, then use the school shortcuts to bring offscreen nodes into view.
    await page.eval(`document.querySelector('.tree-view').click(); document.querySelector('.tree-view').focus()`);
    for (let i = 1; i <= 9 && !box; i++) {
      await key(page, String(i));
      await page.eval(`new Promise((resolve) => requestAnimationFrame(() => resolve()))`);
      box = await page.eval<Pick<Box, 'x' | 'y'> | null>(find);
    }
  }
  if (!box) throw new Error(`the node ${k} is outside the map after trying the schools`);
  await page.tapAt(box.x, box.y);
  await page.waitFor(`document.querySelector('.tree-card')?.dataset.card === ${JSON.stringify(k)}`, `the card of ${k}`);
}

async function openTree(page: Page): Promise<void> {
  await page.eval(`window.__game.ui.closeAll(); window.__game.ui.handle('bag')`);
  await page.waitFor(`!!document.querySelector('.window-menu:not([hidden])')`, 'the window menu');
  await page.tap('.window-menu .window-entry', 'Skills');
  await page.waitFor(`document.querySelector('.tree-view')?.dataset.drawn > 0`, 'the tree drawn');
}

async function continueGame(page: Page, url: string): Promise<void> {
  await page.goto(`${url}?debug`);
  await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 30_000);
  await page.tap('.title-screen button', 'Continue');
  await page.waitFor(`!!window.__game?.session?.started`, 'the game', 30_000);
  await sleep(300);
}

/** A new game of a race, with four skill points from one profession's levels, saved. */
async function newGame(page: Page, url: string, viewport: Viewport, race: string): Promise<void> {
  await page.goto(`${url}?debug`);
  await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 30_000);
  await page.eval(`localStorage.clear()`);
  await page.goto(`${url}?debug${seedQuery(viewport.mobile ? 'core/west-bank' : 'core/north-meadow')}`);
  await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 30_000);
  await page.tap('.title-screen button', 'New game');
  const ask = await page.waitFor<string>(
    `document.querySelector('.card.race') ? 'cards' : [...document.querySelectorAll('.title-screen button')].some((b) => b.textContent.includes('Start a new game')) ? 'ask' : ''`,
    'the race cards',
  );
  if (ask === 'ask') await page.tap('.title-screen button', 'Start a new game');
  await page.waitFor(`!!document.querySelector('.card.race')`, 'the race cards');
  await page.tap('.card.race', race);
  // the title has no name field: the name is cut on the stone after the bridge (DECISIONS 2026-10-25)
  await page.tap('.title-screen button', 'Wake up');
  await page.waitFor(`!!window.__game?.session?.started`, 'the game', 30_000);
  await page.eval(TAKE_GROUND);
  for (let i = 0; i < 40; i++) {
    if (!(await page.eval<boolean>(`!!document.querySelector('.dialog')`))) break;
    if (viewport.mobile) await page.tap('.tbtn.a');
    else await page.press('Enter');
    await sleep(220);
  }
  await page.eval(`(() => {
    const s = window.__game.session, b = window.__game.bundle;
    const prof = Object.keys(b.professions).sort()[0];
    s.state.player.xp[prof] = b.professions[prof].xp_levels[3] * 1000;
    s.save();
  })()`);
  await continueGame(page, url);
  if (await page.eval<boolean>('!!document.querySelector(".levelup-notice:not([hidden])")')) throw new Error('saved skill points showed a new level-up notice');
}

/** Moves the player to the town square, where a node can be learned, and saves. */
async function toTown(page: Page, url: string): Promise<void> {
  await page.eval(`(() => {
    const s = window.__game.session, b = window.__game.bundle;
    const sq = b.map.slots.find((x) => x.kind === 'area' && x.tag === 'town');
    // the session walks from its own pos, so both move (as hud.ts and map.ts do)
    s.pos = [sq.x + 1, sq.y + 1];
    s.state.player.at = [sq.x + 1, sq.y + 1];
    s.save();
  })()`);
  await continueGame(page, url);
}

/** The first school's root, a node that needs it, and how many nodes this player's tree has. */
const treeFacts = (page: Page) =>
  page.eval<{ root: string; rootName: string; child: string; total: number }>(`(() => {
    const b = window.__game.bundle, race = window.__game.session.state.player.race;
    const ids = Object.keys(b.schools).sort();
    const sc = b.schools[ids[0]];
    const root = sc.nodes.find((n) => !(n.needs ?? []).length);
    const child = sc.nodes.find((n) => (n.needs ?? []).includes(root.id) && n.size !== 'corner');
    const total = ids.flatMap((id) => b.schools[id].nodes).filter((n) => n.size !== 'corner' || n.race === race).length;
    return { root: ids[0] + '/' + root.id, rootName: root.name, child: ids[0] + '/' + child.id, total };
  })()`);

/** Swaps the content's tree for a generated one of about three hundred nodes, in the page only. */
async function growBigTree(page: Page): Promise<number> {
  const part = await page.eval<string>(`(() => {
    const b = window.__game.bundle;
    return JSON.stringify({ schools: b.schools, races: b.races, items: Object.fromEntries(Object.keys(b.items).map((k) => [k, {}])), params: { growth: b.params.growth } });
  })()`);
  const big = bigTree(JSON.parse(part) as Bundle);
  return page.eval<number>(`(() => {
    const b = window.__game.bundle, big = ${JSON.stringify({ schools: big.schools, growth: big.params.growth })};
    b.schools = big.schools;
    b.params.growth = big.growth;
    const race = window.__game.session.state.player.race;
    return Object.values(b.schools).flatMap((s) => s.nodes).filter((n) => n.size !== 'corner' || n.race === race).length;
  })()`);
}

const hadNoErrors = (page: Page) => {
  if (page.errors.length > 0) throw new Error(`the page threw: ${page.errors.join(' | ')}`);
};

async function resizeDesktopTree(page: Page, width: number, height: number): Promise<void> {
  await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await page.waitFor(`(() => {
    const view = document.querySelector('.tree-view');
    const canvas = view.querySelector('canvas');
    return window.innerWidth === ${width} && window.innerHeight === ${height}
      && canvas.width === Math.round(view.clientWidth * devicePixelRatio)
      && canvas.height === Math.round(view.clientHeight * devicePixelRatio);
  })()`, `the tree redrawn at ${width} x ${height}`);
}

async function desktop(page: Page, url: string): Promise<void> {
  const log = (msg: string) => console.log(`[desktop] ${msg}`);
  await newGame(page, url, { width: 1440, height: 900, mobile: false }, 'Human');
  const facts = await treeFacts(page);
  await openTree(page);

  await resizeDesktopTree(page, 1280, 800);
  const control = await viewBox(page);
  if (control.w * control.h < 1280 * 800 * 0.85 || control.y < 54) throw new Error(`the tree frame covers ${control.w} x ${control.h} at y=${control.y}`);
  log(`1280 x 800: the map covers ${control.w} x ${control.h} below the menu`);
  await resizeDesktopTree(page, 1440, 900);

  // the wide window, the whole tree in it
  const width = await page.eval<number>(`document.querySelector('.panel.skills')?.getBoundingClientRect().width ?? 0`);
  if (width < 1300) throw new Error(`the tree's window is ${width} px wide on a 1440 px screen`);
  let d = await dataset(page);
  if (Number(d.drawn) !== facts.total) throw new Error(`the first look draws ${d.drawn} of ${facts.total} nodes, not the whole tree`);
  log(`the window is ${Math.round(width)} px wide and shows all ${facts.total} nodes`);

  // a node's card while the pointer rests on it
  const root = await nodeBox(page, facts.root);
  if (!root) throw new Error('the first root is not drawn');
  await mouse(page, 'mouseMoved', root.x, root.y);
  await page.waitFor(`(() => { const h = document.querySelector('.tree-hover'); return h && !h.hidden && h.textContent.includes(${JSON.stringify(facts.rootName)}); })()`, 'the hover card');
  log('the hover card names the node');

  // a click chooses it; away from town the card gives the kernel's reason
  await tapNode(page, facts.root);
  const reason = await page.eval<string | null>(`window.__game.session.check({ t: 'learn_node', node: ${JSON.stringify(facts.root)}, at: window.__game.session.pos }) ?? null`);
  const shown = await page.eval<string>(`document.querySelector('.tree-card .tree-why, .tree-card .tree-ok')?.textContent ?? ''`);
  if (reason !== null && shown !== reason) throw new Error(`the card says "${shown}", the kernel "${reason}"`);
  log(`away from town the card says: ${shown}`);

  // in town: Learn
  await toTown(page, url);
  const left = await page.eval<string | null>(`window.__game.session.check({ t: 'learn_node', node: ${JSON.stringify(facts.root)}, at: window.__game.session.pos }) ?? null`);
  if (left !== null) throw new Error(`in town the root still cannot be learned: ${left}`);
  await openTree(page);
  await tapNode(page, facts.root);
  await page.tap('.tree-card .tree-learn', 'Learn');
  await page.waitFor(`document.querySelector('[data-node=${JSON.stringify(facts.root)}]')?.classList.contains('learned')`, 'the root learned');
  log('Learn works in town');

  // the arrow keys move between nodes and the player stays where they stand
  const at = await page.eval<number[]>(`[...window.__game.session.pos]`);
  await tapNode(page, facts.child);
  await page.press('ArrowLeft');
  await page.waitFor(`document.activeElement?.dataset?.node && document.querySelector('.tree-card')?.dataset.card === document.activeElement.dataset.node && document.activeElement.dataset.node !== ${JSON.stringify(facts.child)}`, 'the arrow to move the focus');
  const after = await page.eval<number[]>(`[...window.__game.session.pos]`);
  if (after.join() !== at.join()) throw new Error(`an arrow key walked the player from ${at} to ${after}`);
  log('an arrow key moves between nodes, not the player');

  // L learns the chosen node, and the focus stays on it
  await tapNode(page, facts.child);
  await key(page, 'l');
  await page.waitFor(`window.__game.session.state.player.nodes.includes(${JSON.stringify(facts.child)})`, 'L to learn');
  await page.waitFor(`document.activeElement?.dataset?.node === ${JSON.stringify(facts.child)}`, 'the focus back on the node');
  log('L learns it');

  // a technique into the build
  await page.tap('.tree-card .tree-equip', 'Put in the build');
  await page.waitFor(`window.__game.session.state.player.build?.[0] === ${JSON.stringify(facts.child)}`, 'the build');
  await page.waitFor(`!!document.querySelector('.tree-slot.filled[data-slot="0"]')`, 'the filled slot');
  log('the technique sits in the first slot');

  // the wheel zooms where the pointer is; a drag pans
  const view = await viewBox(page);
  const centre = await clearOfCard(page);
  // from the whole tree, where the wheel has room to zoom in (the keys above zoomed in on a node)
  await page.eval(`document.querySelector('.tree-view').focus()`);
  await key(page, '0');
  await page.waitFor(`Number(document.querySelector('.tree-view').dataset.zoom) * 1.5 < 2.5`, 'the key 0 to show the whole tree');
  const z0 = Number((await dataset(page)).zoom);
  await page.eval(`window.__w=[];document.addEventListener('wheel',e=>window.__w.push([e.clientX,e.clientY,e.deltaY,e.target.className,e.defaultPrevented]),{capture:false})`);
  await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: centre.x, y: centre.y, deltaX: 0, deltaY: -400 });
  await sleep(1500);
  console.log('PROBE', JSON.stringify({ centre, z0, ...(await page.eval<object>(`({w:window.__w, z:document.querySelector('.tree-view').dataset.zoom, hit:document.elementFromPoint(${centre.x},${centre.y}).outerHTML.slice(0,90), card:document.querySelector('.tree-card')?.getBoundingClientRect().toJSON(), view:document.querySelector('.tree-view').getBoundingClientRect().toJSON()})`)) }));
  await page.waitFor(`Number(document.querySelector('.tree-view').dataset.zoom) > ${z0 * 1.2}`, `the wheel to zoom in from ${z0}`);
  const before = await nodeBox(page, facts.root);
  if (!before) throw new Error('the root left the view on a zoom at the middle');
  await drag(page, false, { x: view.x + 24, y: view.y + 85 }, { x: 160, y: 60 });
  await page.waitFor(`(() => { const el = document.querySelector('[data-node=${JSON.stringify(facts.root)}]'); if (!el) return false; const r = el.getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - ${before.x} - 160) < 3 && Math.abs(r.top + r.height / 2 - ${before.y} - 60) < 3; })()`, 'the drag to pan by 160, 60');
  log(`the wheel zooms ${z0} -> ${(await dataset(page)).zoom}, a drag pans`);

  // Shift and an arrow pan a quarter of the view; the chosen node stays chosen
  await page.eval(`document.querySelector('.tree-view').focus()`);
  const [cx0, cy0] = await camAt(page);
  // a quarter of the view in the layout steps (TREE_UNIT, 56 px at zoom 1)
  const step = view.w / 4 / (56 * Number((await dataset(page)).zoom));
  await key(page, 'ArrowRight', true);
  await page.waitFor(`(() => { const [x, y] = document.querySelector('.tree-view').dataset.cam.split(',').map(Number); return Math.abs(x - ${cx0} - ${step}) < ${step * 0.03} && Math.abs(y - ${cy0}) < 0.01; })()`, 'Shift and the right arrow to pan');
  await key(page, 'ArrowUp', true);
  await page.waitFor(`Number(document.querySelector('.tree-view').dataset.cam.split(',')[1]) < ${cy0} - 0.01`, 'Shift and the up arrow to pan');
  if ((await page.eval<string>(`document.querySelector('.tree-card')?.dataset.card ?? ''`)) !== facts.child) throw new Error('a pan by the keys changed the chosen node');
  log('Shift and an arrow pan the map');

  // a number key shows one school, 0 the whole tree
  await page.eval(`document.querySelector('.tree-view').focus()`);
  const z1 = (await dataset(page)).zoom;
  await key(page, '2');
  await page.waitFor(`document.querySelector('.tree-view').dataset.zoom !== ${JSON.stringify(z1)}`, 'the key 2 to show a school');
  await key(page, '0');
  await page.waitFor(`Number(document.querySelector('.tree-view').dataset.drawn) === ${facts.total}`, 'the key 0 to show the whole tree');
  log('2 shows one school, 0 the whole tree');
  hadNoErrors(page);

  // three hundred nodes: the first look within a moment, a full draw and every pan draw within a frame
  const total = await growBigTree(page);
  if (total < 290) throw new Error(`the generated tree has ${total} nodes`);
  await page.eval(`window.__game.ui.closeAll(); window.__game.ui.handle('bag')`);
  await page.waitFor(`!!document.querySelector('.window-menu:not([hidden])')`, 'the window menu');
  const t0 = Date.now();
  await page.tap('.window-menu .window-entry', 'Skills');
  await page.waitFor(`Number(document.querySelector('.tree-view')?.dataset.drawn) === ${total}`, 'the big tree drawn whole');
  const first = Date.now() - t0;
  d = await dataset(page);
  const full = Number(d.drawMs);
  if (first > 3000) throw new Error(`the big tree took ${first} ms to show`);
  if (full > 50) throw new Error(`a full draw of ${total} nodes took ${full} ms`);
  for (let i = 0; i < 4; i++) {
    const at = await clearOfCard(page);
    await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: at.x, y: at.y, deltaX: 0, deltaY: -500 });
    await sleep(60);
  }
  await page.waitFor(`Number(document.querySelector('.tree-view').dataset.zoom) >= 0.9`, 'the wheel to zoom in on the big tree');
  await page.waitFor(`Number(document.querySelector('.tree-view').dataset.drawn) < ${total}`, 'only the nodes on screen drawn');
  await page.eval(`(() => {
    window.__frames = [];
    let last = performance.now();
    const tick = (t) => {
      if (window.__stopFrames) return;
      window.__frames.push(t - last);
      last = t;
      requestAnimationFrame(tick);
    };
    window.__stopFrames = false;
    requestAnimationFrame(tick);
  })()`);
  // Record the page's frame pace at rest and during the drag. Software CI can change pace between these samples.
  await page.waitFor(`window.__frames.length > 8`, 'frames at rest', 15_000, false);
  const { rest, cam } = await page.eval<{ rest: number[]; cam: string }>(`(() => {
    const v = document.querySelector('.tree-view');
    const rest = window.__frames.slice(1);
    window.__frames = [];
    delete v.dataset.drawMax;
    return { rest, cam: v.dataset.cam };
  })()`);
  await drag(page, false, { x: view.x + 30, y: view.y + 85 }, { x: 600, y: 300 }, 40);
  // Let the last queued redraw run and record at least one complete pan interval.
  await page.eval(`(() => {
    const finish = () => {
      if (window.__frames.length < 2) requestAnimationFrame(finish);
      else window.__stopFrames = true;
    };
    requestAnimationFrame(finish);
  })()`);
  await page.waitFor(`window.__stopFrames && document.querySelector('.tree-view').dataset.cam !== ${JSON.stringify(cam)}`, 'the big tree to draw at its panned position', 15_000, false);
  const perf = await page.eval<{ frames: number[]; drawMax: number; drawn: number }>(`(() => {
    const v = document.querySelector('.tree-view');
    return { frames: window.__frames.slice(1), drawMax: Number(v.dataset.drawMax), drawn: Number(v.dataset.drawn) };
  })()`);
  const medianOf = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
  const median = medianOf(perf.frames);
  const atRest = medianOf(rest);
  log(`${total} nodes: shown in ${first} ms, a full draw ${full} ms; panning ${perf.drawn} on screen, longest draw ${perf.drawMax} ms, median frame ${median.toFixed(1)} ms (${atRest.toFixed(1)} ms at rest)`);
  const failure = panFailure(atRest, median, perf.drawMax, process.env.E2E_GPU === '1');
  if (failure) throw new Error(failure);
  hadNoErrors(page);
}

async function phone(page: Page, url: string): Promise<void> {
  const log = (msg: string) => console.log(`[phone] ${msg}`);
  await newGame(page, url, PHONE_3X, 'Elf');
  await toTown(page, url);
  const facts = await treeFacts(page);
  await openTree(page);
  const d = await dataset(page);
  if (d.zoom !== '1.000') throw new Error(`the phone starts at zoom ${d.zoom}`);

  const slotWidth = 44;
  const slotHeight = 48;
  const layout = await page.eval<{ coverage: number; compact: boolean; ready: boolean; targets: number }>(`(() => {
    const map = document.querySelector('.tree-view');
    const r = map.getBoundingClientRect();
    const targets = [...document.querySelectorAll('.tree-tools button, .tree-keys summary')].filter((el) => {
      const { width, height } = el.getBoundingClientRect();
      return width < 44 || height < 44;
    }).length;
    return {
      coverage: r.width * r.height / (innerWidth * innerHeight),
      compact: !document.querySelector('.tree-build') && !document.querySelector('.tree-schools, .tree-side'),
      ready: document.querySelector('.tree-keys summary').textContent.includes('Keys'),
      targets,
    };
  })()`);
  if (layout.coverage < 0.85 || !layout.compact || !layout.ready || layout.targets) throw new Error(`the phone tree layout is ${JSON.stringify(layout)}`);
  log(`the map covers ${Math.round(layout.coverage * 100)}% of the phone, with Keys and whole-tree tools`);
  await page.screenshot(join(OUT, 'tree-phone.png'));

  // Sample nodes clear of the edges and other controls at four points 21 px from their centres.
  const misses = await page.eval<string[]>(`(() => {
    const v = document.querySelector('.tree-view').getBoundingClientRect();
    const tools = document.querySelector('.tree-tools').getBoundingClientRect();
    const keys = document.querySelector('.tree-keys').getBoundingClientRect();
    const out = [];
    let checked = 0;
    for (const el of document.querySelectorAll('.tree-node')) {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x < v.left + 30 || x > v.right - 30 || y < v.top + 30 || y > v.bottom - 30) continue;
      // Keep all four hit points inside the viewport.
      if (x < 22 || x > window.innerWidth - 22 || y < 22 || y > window.innerHeight - 22) continue;
      // Skip nodes whose centre is covered by another element.
      if (document.elementFromPoint(x, y)?.closest('[data-node]') !== el) continue;
      if (x + 30 > tools.left && y + 30 > tools.top) continue;
      if (x - 22 < keys.right && y - 22 < keys.bottom) continue;
      checked++;
      for (const [dx, dy] of [[21, 0], [-21, 0], [0, 21], [0, -21]]) {
        const top = document.elementFromPoint(x + dx, y + dy);
        const hit = top?.closest('[data-node]');
        if (hit !== el) out.push(el.dataset.node + ' at ' + dx + ',' + dy + ' (' + Math.round(r.width) + ' px) hit ' + (top ? top.tagName + '.' + top.className : 'nothing') + (hit ? ' node ' + hit.dataset.node : ''));
      }
    }
    // Require enough eligible nodes for the hit test to exercise the starting view.
    return checked >= 3 ? out : ['only ' + checked + ' nodes in view'];
  })()`);
  if (misses.length > 0) throw new Error(`taps miss: ${misses.join('; ')}`);
  log('each sampled node passes four hit probes 21 px from its centre at the starting zoom');

  // a tap chooses, a long press shows the number, Learn learns
  await tapNode(page, facts.root);
  const root = await nodeBox(page, facts.root);
  if (!root) throw new Error('the first root is not in view');
  await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: root.x, y: root.y }] });
  const held = `document.querySelector('.tree-card[data-card=${JSON.stringify(facts.root)}] .tree-number')`;
  await page.waitFor(`!!${held}`, 'the long press to show the number', 3000);
  // read while the finger is still down: the number goes when it lifts, so a read after the release races it
  const number = await page.eval<string>(`${held}?.textContent ?? ''`);
  await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  if (number === '') throw new Error('the long press showed the number, but it was gone before it could be read');
  log(`a long press shows: ${number}`);
  await page.tap('.tree-card .tree-learn', 'Learn');
  await page.waitFor(`window.__game.session.state.player.nodes.includes(${JSON.stringify(facts.root)})`, 'the root learned');
  log('a tap and Learn learn the root');

  // a finger pans; the zoom button zooms
  await page.eval(`document.querySelector('.tree-view').click()`);
  const before = await drawnBox(page, facts.root);
  const seen = await viewBox(page);
  await drag(page, true, { x: seen.x + 20, y: seen.y + 85 }, { x: 80, y: 50 });
  await page.waitFor(`(() => { const el = document.querySelector('[data-node=${JSON.stringify(facts.root)}]'); if (!el) return false; const r = el.getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - ${before.x} - 80) < 3 && Math.abs(r.top + r.height / 2 - ${before.y} - 50) < 3; })()`, 'a finger to pan');
  const zoomBefore = Number((await dataset(page)).zoom);
  await page.tap('.tree-zoom-in');
  await page.waitFor(`Number(document.querySelector('.tree-view').dataset.zoom) > ${zoomBefore} * 1.15`, `the zoom button from ${zoomBefore}`);
  log('a finger pans, the button zooms');

  // two fingers pinch: closing them to half the distance halves the zoom
  const zp = Number((await dataset(page)).zoom);
  const mid = { x: seen.x + seen.w / 2, y: seen.y + Math.min(seen.h / 2, 160) };
  const fingers = (gap: number) => [
    { x: mid.x - gap / 2, y: mid.y, id: 0 },
    { x: mid.x + gap / 2, y: mid.y, id: 1 },
  ];
  await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(160) });
  for (let i = 1; i <= 12; i++) await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(160 - (80 * i) / 12) });
  await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitFor(`(() => { const z = Number(document.querySelector('.tree-view').dataset.zoom); return z < ${zp * 0.6} && z > ${zp * 0.4}; })()`, `a pinch to zoom out from ${zp}`);
  log(`a pinch zooms ${zp} -> ${(await dataset(page)).zoom}`);
  hadNoErrors(page);

  // Equip a technique to check the slot and its visible name in the filled state.
  await tapNode(page, facts.child);
  await page.tap('.tree-card .tree-learn', 'Learn');
  await page.tap('.tree-card .tree-equip', 'Put in the build');
  const filled = await page.waitFor<{
    width: number; height: number; name: string; fontSize: number; clientWidth: number; scrollWidth: number;
  }>(`(() => {
    const slot = document.querySelector('.tree-build .tree-slot.filled[data-slot="0"]');
    if (!slot) return null;
    const label = slot.querySelector('span:last-child');
    slot.scrollIntoView({ block: 'nearest' });
    const { width, height } = slot.getBoundingClientRect();
    return {
      width, height, name: label?.textContent.trim() ?? '', fontSize: label ? parseFloat(getComputedStyle(label).fontSize) : 0,
      clientWidth: label?.clientWidth ?? 0, scrollWidth: label?.scrollWidth ?? 0,
    };
  })()`, 'the phone filled slot');
  if (filled.width < slotWidth || filled.height < slotHeight) {
    throw new Error(`the phone filled slot is ${filled.width} x ${filled.height} px, expected at least ${slotWidth} x ${slotHeight} px`);
  }
  if (!filled.name || filled.fontSize < 16 || filled.clientWidth === 0 || filled.scrollWidth > filled.clientWidth) {
    throw new Error(`the phone filled slot name "${filled.name}" is ${filled.fontSize} px with ${filled.scrollWidth}/${filled.clientWidth} px of text width`);
  }
  log(`the filled slot is ${filled.width} x ${filled.height} px and "${filled.name}" is ${filled.fontSize} px with ${filled.scrollWidth}/${filled.clientWidth} px of text width`);
  await page.screenshot(join(OUT, 'skills-844x390.png'));

  // the big tree on a phone: only what is on screen, and a tap still chooses
  const total = await growBigTree(page);
  await openTree(page);
  const drawn = Number((await dataset(page)).drawn);
  if (drawn >= total) throw new Error(`the phone draws ${drawn} of ${total} nodes at the start`);
  const some = await page.eval<string>(`(() => {
    const v = document.querySelector('.tree-view').getBoundingClientRect();
    const tools = document.querySelector('.tree-tools').getBoundingClientRect();
    for (const el of document.querySelectorAll('.tree-node')) {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x > v.left + 30 && x < v.right - 30 && y > v.top + 30 && y < tools.top - 10) return el.dataset.node;
    }
    return '';
  })()`);
  if (!some) throw new Error('no node of the big tree stands inside the view');
  await tapNode(page, some);
  log(`the big tree: ${drawn} of ${total} drawn, a tap chooses`);
  hadNoErrors(page);
}

async function main(): Promise<void> {
  const remote = process.env.E2E_URL;
  if (!remote && !existsSync(join(DIST, 'index.html'))) throw new Error('no game/dist: run "pnpm build" first');
  mkdirSync(OUT, { recursive: true });
  const local = remote ? null : await serve();
  const browser = await Browser.launch();
  try {
    for (const [name, viewport, run] of [
      ['desktop', { width: 1440, height: 900, mobile: false }, desktop],
      ['phone', PHONE_3X, phone],
    ] as [string, Viewport, (page: Page, url: string) => Promise<void>][]) {
      const page = await browser.newPage(viewport);
      try {
        await run(page, remote ?? local?.url ?? '');
      } catch (error) {
        await page.screenshot(join(OUT, `tree-${name}-failed.png`)).catch(() => undefined);
        throw new Error(`${name}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
      } finally {
        page.close();
        await sleep(300);
      }
      console.log(`tree: ${name} passed`);
    }
  } finally {
    await browser.close().catch((error: unknown) => console.error(`tree: closing Chrome: ${error instanceof Error ? error.message : error}`));
    local?.server.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
