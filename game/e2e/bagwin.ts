/**
 * Proves the Gear window's bag in a real browser, on a desktop (1920 x 1080) and on a phone on its side (844 x 390):
 *
 * - size and place: every thing lies on the cells of its own footprint, in the grid, and the empty cells shown are the cells the foot counts free;
 * - no cell, picture or count lies under a corner knot of the frame, nothing leaves the frame, no two boxes overlap, no word is cut, and the
 *   window never scrolls (every row of the bag is shown);
 * - on the phone every tap target meets its floor (48 px on a touch screen, the worn stage's short slots 44), and a slot's name keeps 4 px to its box on both sides;
 * - the same on the smaller desktops (SMALL_DESKTOPS), where the window is narrow or low;
 * - the bare bag, the satchel nearly full, and a frame pack put on and taken off while the window stays open;
 * - arrange and sort: a thing dragged to a free spot (desktop) or lifted by a tap and put down by a tap (phone) lies there and the kernel's
 *   layout says so; a refused spot leaves the layout as it was; Sort repacks and the foot's count does not change.
 *
 * The pure parts (fits, overlaps, drops) are in game/test/bagwin-fit.test.ts; the kernel's own arrange and sort are in kernel/test.
 * Every wait is on a condition. The screenshots go to the out-dir (default .scratch/e2e).
 */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clipProblems, labelProblems, overlapProblems, type Named, type Rect } from '../src/ui/bagwin-fit';
import { Browser, type Page } from './cdp';
import { PHONE } from './viewports';
import { TAKE_GROUND, carveIn, seedQuery } from './wakes';

const GAME_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(GAME_DIR, 'dist');
const OUT = resolve(process.argv[2] ?? join(GAME_DIR, '..', '.scratch', 'e2e'));
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const DESKTOP = { width: 1920, height: 1080, mobile: false, scale: 1 };
/** The desktops whose Gear window is narrow or low: the foot's line lay under the frame on the first two, and the slots on each other on the third. */
const SMALL_DESKTOPS: [number, number][] = [[1366, 768], [1440, 900], [1280, 1024], [1680, 1050], [1024, 768], [1920, 950], [1660, 961]];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The opening's fullest bag with no pack: nine things (the axe in the hand and the hammerstone at the belt take no cell). In small cells it no longer fills the bag: its small things are small. */
const FULL = { 'core/axe': 1, 'core/hammerstone': 1, 'core/log': 1, 'core/work-hammer': 1, 'core/trowel': 1, 'core/bellberry': 2, 'core/herb': 4, 'core/old-coin': 1, 'core/pottery-shard': 6, 'core/sunleaf': 1, 'core/berry': 2 };

function serve(): Promise<{ server: Server; url: string }> {
  return new Promise((ok) => {
    const server = createServer((req, res) => {
      const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/')).replace(/^(\.\.[/\\])+/, '');
      let file = join(DIST, path);
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
      if (!file.startsWith(DIST) || !existsSync(file)) { res.writeHead(404).end('not found'); return; }
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const a = server.address();
      ok({ server, url: `http://127.0.0.1:${typeof a === 'object' && a ? a.port : 0}/` });
    });
  });
}

interface Look {
  phone: boolean;
  panel: Rect;
  grid: Rect;
  cols: number;
  rows: number;
  cap: number;
  used: number;
  freeText: number;
  emptyCells: number;
  items: { item: string; at: [number, number]; size: [number, number]; rect: Rect; count: number }[];
  boxes: Named[];
  inside: Named[];
  labels: { name: string; slot: Rect; label: Rect }[];
  taps: { name: string; w: number; h: number; min: number }[];
  scroll: string[];
  words: string[];
}

/** In the page: where everything of the open Gear window lies. */
const LOOK = `(() => {
  const r = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
  const vis = (e) => { const cs = getComputedStyle(e); const b = e.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && b.width > 0 && b.height > 0; };
  const panel = document.querySelector('.panel.bagwin');
  const grid = panel.querySelector('.bw-grid');
  const bag = panel.querySelector('.bw-bag');
  const phone = window.innerWidth < 900;
  // a touch screen's floor is 48 px (DECISIONS 2026-12-16); the worn stage's short slots keep their approved 44
  const touch = !!document.querySelector('.touch-on');
  const named = (e, name) => ({ name, rect: r(e) });
  const slots = [...panel.querySelectorAll('.worn-stage .kit-slot')].filter(vis);
  const boxes = [];
  const inside = [];
  for (const e of slots) boxes.push(named(e, 'slot:' + e.dataset.slot));
  if (phone) for (const e of slots) { const l = e.querySelector('.lab'); if (l) boxes.push(named(l, 'label:' + e.dataset.slot)); }
  for (const e of panel.querySelectorAll('.bw-hwrap, .bw-sort, .bw-filter, .bw-foot > *, .worn-stage .kit-toggle')) if (vis(e)) boxes.push(named(e, e.className.toString().split(' ')[0] + ':' + (e.dataset.filter || e.textContent.trim().slice(0, 12))));
  const P = r(panel);
  // a short desktop wears the frame once at its own pixels, a tall one twice
  const short = !phone && window.innerHeight <= 960;
  const kw = phone ? 28 : short ? 44 : 88, kt = phone ? 24 : short ? 40 : 80, kb = phone ? 24 : short ? 38 : 76;
  const G = r(grid);
  boxes.push({ name: 'grid', rect: G });
  for (const [n, x, y, h] of [['tl', P.x, P.y, kt], ['tr', P.x + P.w - kw, P.y, kt], ['bl', P.x, P.y + P.h - kb, kb], ['br', P.x + P.w - kw, P.y + P.h - kb, kb]]) boxes.push({ name: 'knot:' + n, rect: { x, y, w: kw, h } });
  for (const e of panel.querySelectorAll('.worn-stage .kit-slot, .bw-hwrap, .bw-foot > *, .bw-grid, .bw-item, .bw-sort, .bw-filter')) if (vis(e)) inside.push(named(e, e.className.toString().split(' ')[0] + ':' + (e.dataset.item || e.dataset.slot || e.dataset.filter || e.textContent.trim().slice(0, 10))));
  // a thing in a small cell (about 31 px on the phone) is under the 48 px floor on purpose: the phone's reach (bagwin-fit REACH_PX) takes a tap that lands within 24 px of it
  const taps = [...panel.querySelectorAll('.bw-filter, .bw-sort, .kit-slot, .kit-toggle button')].filter(vis).map((e) => ({ name: e.className.toString().split(' ')[0] + ':' + (e.dataset.item || e.dataset.slot || e.dataset.filter || e.textContent.trim()), w: r(e).w, h: r(e).h, min: e.matches('.kit-slot') ? 44 : touch ? 48 : 44 }));
  const fi = phone ? 6 : short ? 12 : 24;
  return {
    phone, panel: P, grid: G, frame: { x: P.x + fi, y: P.y + fi, w: P.w - 2 * fi, h: P.h - 2 * fi },
    cols: Number(getComputedStyle(grid).getPropertyValue('--cols')), rows: Number(getComputedStyle(grid).getPropertyValue('--rows')),
    cap: Number(bag.dataset.cap), used: Number(bag.dataset.used), freeText: Number(panel.querySelector('.bw-free').dataset.free),
    emptyCells: grid.querySelectorAll('.bw-cell.empty').length,
    items: [...grid.querySelectorAll('.bw-item')].map((e) => ({ item: e.dataset.item, at: e.dataset.at.split(',').map(Number), size: e.dataset.size.split('x').map(Number), rect: r(e), count: Number(e.querySelector('.count')?.textContent ?? 1) })),
    boxes, inside,
    labels: slots.filter((e) => e.querySelector('.lab')).map((e) => ({ name: e.dataset.slot, slot: r(e), label: r(e.querySelector('.lab')) })),
    taps,
    scroll: [...panel.querySelectorAll('.panel-body, .bw-foot')].filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1).map((e) => {
      // named with what sticks out the farthest: "it scrolls" alone does not say what to mend
      const box = e.getBoundingClientRect();
      const out = [...e.querySelectorAll('*')].filter(vis).map((x) => { const b = x.getBoundingClientRect(); return { x, by: Math.round(Math.max(b.right - box.right, b.bottom - box.bottom)) }; }).sort((a, b) => b.by - a.by)[0];
      return e.className.toString().split(' ')[0] + ' (' + [e.scrollWidth, e.scrollHeight] + ' in ' + [e.clientWidth, e.clientHeight] + (out ? ', ' + (out.x.className || out.x.tagName) + ' by ' + out.by + ' px' : '') + ')';
    }),
    words: [...panel.querySelectorAll('.lab, .bw-hlab, .bw-filter, .bw-sort, .bw-free')].filter((e) => vis(e) && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim()),
  };
})()`;

/** The problems of one look at the window: an empty list is a pass. */
function problemsOf(look: Look & { frame: Rect }): string[] {
  const out: string[] = [];
  const cellW = look.grid.w / look.cols;
  const cellH = look.grid.h / look.rows;
  // size and place: a thing lies on the cells of its footprint (the grid's rows and columns overlap by a line, so two px of slack)
  for (const it of look.items) {
    const want = { x: look.grid.x + it.at[0] * cellW, y: look.grid.y + it.at[1] * cellH, w: it.size[0] * cellW, h: it.size[1] * cellH };
    for (const k of ['x', 'y', 'w', 'h'] as const) if (Math.abs(it.rect[k] - want[k]) > 2.5) out.push(`${it.item} at ${it.at} is ${Math.round(it.rect[k])} in ${k}, its cells say ${Math.round(want[k])}`);
    if (it.at[0] + it.size[0] > look.cols || it.at[1] + it.size[1] > look.rows) out.push(`${it.item} leaves the grid`);
  }
  if (look.emptyCells !== look.freeText) out.push(`${look.emptyCells} empty cells drawn, the foot says ${look.freeText} free`);
  if (look.freeText !== Math.max(0, look.cap - look.used)) out.push(`the foot says ${look.freeText} free, the kernel's ${look.cap} less ${look.used}`);
  const own = (a: string, b: string) => a.replace(/^(slot|label):/, '') === b.replace(/^(slot|label):/, '') && a !== b;
  out.push(...overlapProblems(look.boxes.filter((b) => b.name !== 'grid' && !b.name.startsWith('knot:') && !b.name.startsWith('bw-foot'))).filter((l) => { const [a, b] = l.split(' overlaps '); return !own(a!, b!); }));
  out.push(...overlapProblems(look.boxes.filter((b) => b.name === 'grid' || b.name.startsWith('knot:'))).map((l) => `no cell under a knot: ${l}`));
  out.push(...clipProblems(look.inside, look.frame, 'the frame'));
  if (look.phone) out.push(...labelProblems(look.labels, 4));
  if (look.phone) for (const t of look.taps) if (Math.min(t.w, t.h) < t.min - 0.5) out.push(`tap target ${t.name} is ${Math.round(t.w)} x ${Math.round(t.h)}, the floor is ${t.min}`);
  out.push(...look.scroll.map((x) => `scrolls or clips: ${x}`), ...look.words.map((x) => `word cut: ${x}`));
  return out;
}

async function start(page: Page, phone: boolean, url: string): Promise<void> {
  await page.goto(`${url}?debug&rich=none${seedQuery('core/west-bank')}`);
  await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 60_000);
  await page.tap('.title-screen button', 'New game');
  const choice = await page.waitFor<string>(`document.querySelector('.card.race') ? 'cards' : [...document.querySelectorAll('.title-screen button')].some((b) => b.textContent.includes('Start a new game')) ? 'ask' : ''`, 'the race cards');
  if (choice === 'ask') await page.tap('.title-screen button', 'Start a new game');
  await page.tap('.card.race', 'Elf');
  await page.tap('.title-screen button', 'Wake up');
  await page.waitFor('!!window.__game.session && window.__game.session.started', 'the character to wake', 30_000);
  await page.eval(carveIn('Tess'));
  await page.eval(TAKE_GROUND);
  for (let i = 0; i < 14 && (await page.eval<boolean>(`!!document.querySelector('#ui > .layer')`)); i++) {
    if (phone) await page.tap('.tbtn.a'); else await page.press('Enter');
    await sleep(150);
  }
  await page.waitFor(`!document.querySelector('#ui > .layer')`, 'the waking lines to close', 30_000);
  await page.waitFor(`document.querySelectorAll('.toasts > *').length === 0`, 'the opening toasts to leave', 30_000);
  await page.eval('__game.world.game.loop.sleep()');
}

/** In the page: the bag handed over as a whole (the layout derived from the counts), the pack on the back or not. */
const stock = (bag: Record<string, number>, back?: string): string => `(() => {
  const p = __game.session.state.player;
  for (const k of Object.keys(p.bag)) delete p.bag[k];
  Object.assign(p.bag, ${JSON.stringify(bag)});
  p.worn = {}; p.looks = {}; p.layout = undefined;
  ${back ? `p.bag[${JSON.stringify(back)}] = 1; p.worn.back = ${JSON.stringify(back)};` : ''}
  return true;
})()`;

async function openGear(page: Page, phone: boolean): Promise<void> {
  if (phone) await page.tap('.tbtn.bag'); else await page.press('KeyI');
  await page.waitFor(`!!document.querySelector('.panel.bagwin .bw-grid')`, 'the gear window', 15_000);
  await sleep(700);
}

async function closeGear(page: Page, phone: boolean): Promise<void> {
  // the window closes with its own tab on the phone (the controls lie under it), with Escape on the keyboard
  if (phone) await page.tap('.window-menu .window-entry', 'Gear'); else await page.press('Escape');
  await page.waitFor(`!document.querySelector('.panel.bagwin')`, 'the gear window to close', 10_000);
}

const layoutOf = (page: Page) => page.eval<{ item: string; at: [number, number]; n: number }[]>(`(() => { const s = __game.session; const L = s.state.player.layout; return L ? JSON.parse(JSON.stringify(L)) : null; })()`);

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const local = await serve();
  const browser = await Browser.launch();
  const failures: string[] = [];
  const expect = (cond: boolean, what: string) => { if (!cond) { failures.push(what); console.error(`FAIL ${what}`); } else console.log(`ok   ${what}`); };
  try {
    for (const [view, viewport] of [['desk', DESKTOP], ['phone', PHONE]] as const) {
      const phone = view === 'phone';
      const page = await browser.newPage(viewport);
      try {
        await start(page, phone, local.url);
        const look = async (name: string) => {
          const l = await page.eval<Look & { frame: Rect }>(LOOK);
          await page.screenshot(join(OUT, `bagwin-${view}-${name}.png`));
          console.log(`     ${view} ${name}: the cells are ${Math.round((1000 * l.grid.w * l.grid.h) / (l.panel.w * l.panel.h)) / 10}% of the window, one cell ${Math.round(l.grid.w / l.cols)} px, ${l.cols} x ${l.rows}`);
          const problems = problemsOf(l);
          expect(problems.length === 0, `${view} ${name}: geometry${problems.length ? ` - ${problems.join(' | ')}` : ''}`);
          return l;
        };

        // 1. the bare bag, loaded: 8 x 6, the two tools hung
        await page.eval(stock(FULL));
        await openGear(page, phone);
        let l = await look('bare-full');
        const bareFree = l.freeText;
        expect(l.cols === 8 && l.rows === 6 && bareFree >= 0 && bareFree < 48, `${view}: bare bag is 8 x 6 (${l.cols} x ${l.rows}, ${bareFree} free)`);
        expect(l.items.length === 9, `${view}: nine things in cells, the axe and the hammerstone hung (${l.items.length})`);

        // 1a. the same bag on the smaller desktops
        if (!phone) {
          const size = (width: number, height: number) => page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
          for (const [width, height] of SMALL_DESKTOPS) {
            await closeGear(page, phone);
            await size(width, height);
            await openGear(page, phone);
            await look(`${width}x${height}`);
            // a tool with a long name: its label at the widest the style lets it be
            await page.eval(`(() => { document.querySelector('.panel.bagwin .bw-hlab').style.width = '100px'; return 1; })()`);
            await look(`${width}x${height}-long-name`);
          }
          await size(DESKTOP.width, DESKTOP.height);
        }

        // 1b. the same bag with the satchel on the back: 12 x 8, the 48 new cells free
        await closeGear(page, phone);
        await page.eval(stock(FULL, 'core/satchel'));
        await openGear(page, phone);
        l = await look('satchel');
        expect(l.cols >= 12 && l.rows === 8 && l.freeText === bareFree + 48, `${view}: the satchel opens 12 x 8 with ${bareFree + 48} free (${l.cols} x ${l.rows}, ${l.freeText} free)`);

        // 2. the satchel on the back, nearly full: 23 kinds of 4 small cells each, 92 of its 96
        const ones: string[] = await page.eval(`Object.entries(__game.bundle.items).filter(([id, i]) => !i.wear && !i.size && !id.includes('/')).map(([id]) => id)`);
        const singles: string[] = ones.length >= 23 ? ones : await page.eval(`Object.entries(__game.bundle.items).filter(([id, i]) => !i.wear && !i.size).map(([id]) => id)`);
        const near: Record<string, number> = {};
        for (const id of singles.slice(0, 23)) near[id] = 1;
        await closeGear(page, phone);
        await page.eval(stock(near, 'core/satchel'));
        await openGear(page, phone);
        l = await look('satchel-nearly-full');
        expect(l.cols >= 12 && l.rows === 8, `${view}: satchel bag is 12 x 8 or wider (${l.cols} x ${l.rows})`);
        expect(l.freeText === 4, `${view}: four small cells free (${l.freeText})`);

        // 3. a frame pack put on and taken off while the window stays open
        await closeGear(page, phone);
        // (a full 8 x 6 bag could not take the pack off: it would need a hole of its own, and the kernel refuses)
        await page.eval(stock({ 'core/axe': 1, 'core/hammerstone': 1, 'core/log': 1, 'core/berry': 2, 'core/trowel': 1 }));
        await page.eval(`__game.session.state.player.bag['core/frame-pack'] = 1`);
        await openGear(page, phone);
        await page.tap('.bw-item[data-item="core/frame-pack"]');
        await page.tap('.item-plaque button', 'Wear');
        await page.waitFor(`Number(document.querySelector('.panel.bagwin .bw-grid').style.getPropertyValue('--rows')) === 12`, 'the pack to open twelve rows');
        await sleep(500);
        l = await look('pack-on');
        expect(l.rows === 12 && l.cols >= 12 && l.items.length === 3, `${view}: the pack gives 12 rows and nothing is lost (${l.cols} x ${l.rows}, ${l.items.length} things)`);
        await page.tap('.kit-slot[data-slot="back"]');
        await page.tap('.item-plaque button', 'Take off');
        await page.waitFor(`Number(document.querySelector('.panel.bagwin .bw-grid').style.getPropertyValue('--rows')) === 6`, 'the pack to come off');
        await sleep(500);
        l = await look('pack-off');
        expect(l.rows === 6 && l.cols === 8 && l.items.length === 4, `${view}: the bag is 8 x 6 again, with the pack in it as a thing (${l.cols} x ${l.rows}, ${l.items.length} things)`);

        // 4. arrange: a thing moved to a free spot lies there; a refused spot changes nothing; Sort repacks and keeps the count
        await closeGear(page, phone);
        await page.eval(stock({ 'core/log': 1, 'core/herb': 4, 'core/berry': 2 }, 'core/satchel'));
        await openGear(page, phone);
        const before = await page.eval<{ item: string; at: [number, number] }[]>(`[...document.querySelectorAll('.bw-grid .bw-item')].map((e) => ({ item: e.dataset.item, at: e.dataset.at.split(',').map(Number) }))`);
        const logAt = before.find((x) => x.item === 'core/log')!.at;
        const to: [number, number] = [4, 2];
        const spotCentre = `(() => { const g = document.querySelector('.bw-grid').getBoundingClientRect(); const cols = Number(getComputedStyle(document.querySelector('.bw-grid')).getPropertyValue('--cols')); const rows = Number(getComputedStyle(document.querySelector('.bw-grid')).getPropertyValue('--rows')); return { x: g.left + (g.width / cols) * (${to[0]} + 0.5), y: g.top + (g.height / rows) * (${to[1]} + 0.5) }; })()`;
        if (phone) {
          await page.tap(`.bw-item[data-item="core/log"]`);
          // the phone puts a lifted thing at the legal spot nearest the finger: the finger on the middle of the footprint it should have
          const size = await page.eval<[number, number]>(`document.querySelector('.bw-item[data-item="core/log"]').dataset.size.split('x').map(Number)`);
          const mid = await page.eval<{ x: number; y: number }>(`(() => { const g = document.querySelector('.bw-grid').getBoundingClientRect(); const cols = Number(getComputedStyle(document.querySelector('.bw-grid')).getPropertyValue('--cols')); const rows = Number(getComputedStyle(document.querySelector('.bw-grid')).getPropertyValue('--rows')); return { x: g.left + (g.width / cols) * (${to[0]} + ${size[0]} / 2), y: g.top + (g.height / rows) * (${to[1]} + ${size[1]} / 2) }; })()`);
          await page.tapAt(mid.x, mid.y);
        } else {
          await page.eval(`(() => {
            const dt = new DataTransfer(); const item = document.querySelector('.bw-item[data-item="core/log"]'); const grid = document.querySelector('.bw-grid');
            const at = ${spotCentre}; const ir = item.getBoundingClientRect();
            const fire = (el, type, x, y) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
            fire(item, 'dragstart', ir.left + 5, ir.top + 5); fire(grid, 'dragover', at.x, at.y); fire(grid, 'drop', at.x, at.y); fire(item, 'dragend', at.x, at.y);
          })()`);
        }
        await page.waitFor(`!!document.querySelector('.bw-item[data-item="core/log"][data-at="${to[0]},${to[1]}"]')`, 'the log to lie at its new spot', 10_000);
        const moved = await layoutOf(page);
        expect(!!moved?.some((e) => e.item === 'core/log' && e.at[0] === to[0] && e.at[1] === to[1]), `${view}: the kernel's layout has the log at ${to} (was ${logAt})`);
        l = await look('after-arrange');

        // the phone's reach: a tap on an empty cell 10 px beside a thing (inside REACH_PX) takes that thing; the window is told so by its lift
        if (phone) {
          const edge = await page.eval<{ x: number; y: number }>(`(() => { const r = document.querySelector('.bw-item[data-item="core/log"]').getBoundingClientRect(); return { x: r.right + 10, y: r.top + r.height / 2 }; })()`);
          const hit = await page.eval<boolean>(`document.elementFromPoint(${edge.x}, ${edge.y})?.classList.contains('bw-cell') === true`);
          await page.tapAt(edge.x, edge.y);
          await sleep(300);
          const lifted = await page.eval<number>(`document.querySelectorAll('.bw-item.lifted[data-item="core/log"]').length`);
          expect(hit && lifted === 1, `${view}: a tap 10 px beside the log, on an empty cell, takes the log (on a cell: ${hit}, lifted: ${lifted})`);
          if (lifted) await page.tap(`.bw-item[data-item="core/log"]`);
        }

        // a spot another thing covers is refused, and the layout stays
        const herbAt = (await page.eval<string>(`document.querySelector('.bw-grid .bw-item[data-item="core/herb"]').dataset.at`));
        const snapshot = JSON.stringify(await layoutOf(page));
        if (phone) {
          await page.tap(`.bw-item[data-item="core/log"]`);
          await page.tap(`.bw-item[data-item="core/herb"]`);
          expect(JSON.stringify(await layoutOf(page)) === snapshot, `${view}: a thing put on another changes nothing (herb at ${herbAt})`);
        } else {
          const refused = await page.eval<string | undefined>(`__game.session.check({ t: 'arrange', from: [${to}], to: [${herbAt}] })`);
          expect(refused === 'Something is already there.' && JSON.stringify(await layoutOf(page)) === snapshot, `${view}: the kernel refuses a covered spot (${refused})`);
        }

        // the same move by the keyboard alone: focus the thing, M lifts it, the arrows move it a cell each; a refused cell is told and nothing moves
        await page.eval(`document.querySelector('.bw-item[data-item="core/log"]').focus()`);
        const logNow = (await page.eval<string>(`document.querySelector('.bw-item[data-item="core/log"]').dataset.at`)).split(',').map(Number) as [number, number];
        await page.press('KeyM');
        await page.press(logNow[0] > 0 ? 'ArrowLeft' : 'ArrowRight');
        const wantX = logNow[0] > 0 ? logNow[0] - 1 : logNow[0] + 1;
        await page.waitFor(`!!document.querySelector('.bw-item[data-item="core/log"][data-at="${wantX},${logNow[1]}"]')`, 'the log to move one cell by the keyboard', 10_000);
        await page.press(logNow[0] > 0 ? 'ArrowRight' : 'ArrowLeft');
        await page.waitFor(`!!document.querySelector('.bw-item[data-item="core/log"][data-at="${logNow[0]},${logNow[1]}"]')`, 'the log to move back by the keyboard (the focus stayed on it)', 10_000);
        expect(true, `${view}: arrange by the keyboard alone (M, then the arrows)`);
        await page.press('KeyM');

        // Sort: the same things, the same free count, a layout that is the kernel's own sort
        const freeBefore = l.freeText;
        await page.tap('.bw-sort');
        await page.waitFor(`!!document.querySelector('.bw-item[data-item="core/log"][data-at="0,0"]') || !!document.querySelector('.bw-item[data-at="0,0"]')`, 'the sort to place things', 10_000);
        await sleep(400);
        l = await look('after-sort');
        const things = l.items.map((i) => `${i.item}x${i.count}`).sort().join();
        expect(things === ['core/berryx2', 'core/herbx4', 'core/logx1'].sort().join(), `${view}: Sort keeps every thing (${things})`);
        expect(l.freeText === freeBefore, `${view}: Sort leaves the free count (${freeBefore} to ${l.freeText})`);
        expect(l.items.every((i) => i.at[1] <= 3), `${view}: Sort packs to the top rows`);

        // 5. a save that holds more than its grid fits keeps every kind: the extra ones are in the "Over" box, and still there when the window is opened again
        await closeGear(page, phone);
        const kinds: string[] = await page.eval(`Object.entries(__game.bundle.items).filter(([id, i]) => !i.wear && !i.size).map(([id]) => id).slice(0, 16)`);
        await page.eval(stock(Object.fromEntries(kinds.map((id) => [id, 6]))));
        const accounted = async () => page.eval<string[]>(`(() => { const have = new Set([...document.querySelectorAll('.panel.bagwin .bw-item')].map((e) => e.dataset.item)); return ${JSON.stringify(kinds)}.filter((id) => !have.has(id)); })()`);
        for (const round of ['first', 'second']) {
          await openGear(page, phone);
          const lost = await accounted();
          const over = await page.eval<number>(`document.querySelectorAll('.panel.bagwin .bw-hunged[data-held="Over"]').length`);
          expect(lost.length === 0 && over >= 1, `${view}: sixteen kinds in an 8 x 6 bag, ${over} in the Over box, none lost, ${round} opening (${lost.join(',')})`);
          // the word "Over" never lies on the count: what to drop is chosen by the number
          const covered = await page.eval<{ counts: number; covered: number }>(`(() => { const pairs = [...document.querySelectorAll('.panel.bagwin .bw-hwrap')].map((w) => [w.querySelector('.count'), w.querySelector('.bw-hlab')]).filter(([c, l]) => c && l); return { counts: pairs.length, covered: pairs.filter(([c, l]) => { const a = c.getBoundingClientRect(), b = l.getBoundingClientRect(); return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }).length }; })()`);
          expect(covered.counts >= 1 && covered.covered === 0, `${view}: ${covered.counts} counts in the Over box, ${covered.covered} under the word`);
          if (round === 'first') await page.screenshot(join(OUT, `bagwin-${view}-over.png`));
          await closeGear(page, phone);
        }

        // 6. a person wearing things: the worn item's own picture sits in its slot (the empty ones keep a dim picture of their kind)
        await page.eval(stock({ 'core/log': 1, 'core/herb': 4, 'core/berry': 2 }));
        const dressed = await page.eval<string[]>(`(() => {
          const p = __game.session.state.player;
          const names = [];
          for (const slot of ['top', 'feet', 'hand', 'jewelry']) {
            const hit = Object.entries(__game.bundle.items).find(([id, i]) => i.wear && i.wear.slot === slot && !id.includes('/shield'));
            if (hit) { p.worn[slot === 'jewelry' ? 'jewelry1' : slot] = hit[0]; names.push(hit[0]); }
          }
          return names;
        })()`);
        await openGear(page, phone);
        l = await look('dressed');
        const shown = await page.eval<number>(`document.querySelectorAll('.panel.bagwin .worn-stage .kit-slot:not(.empty) .sprite:not(.ghost)').length`);
        expect(dressed.length >= 3 && shown === dressed.length, `${view}: ${dressed.length} worn things (${dressed.join(',')}) each show their own picture in their slot (${shown})`);
        await closeGear(page, phone);
      } finally {
        page.close();
      }
    }
  } finally {
    await browser.close().catch(() => undefined);
    local.server.close();
  }
  if (failures.length > 0) {
    console.error(`${failures.length} check(s) failed`);
    process.exit(1);
  }
  console.log('bagwin: all checks pass');
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
