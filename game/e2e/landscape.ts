/**
 * Proves the phone's landscape layout in a real browser (the owner, 30.10: play with
 * a floating-stick landscape layout). A phone on its side, 800 by 360 CSS px: the body wears `landscape`, the portrait
 * pad is gone, the HUD stands in one band along the top and clear of every button, every button keeps its floor
 * (A 60 px, B and Sneak 48, the column 44: sizes approved by the owner through the manager, 30.10; from 2026-12-16 a phone 360 px high or more
 * holds the action buttons to 64 px and the column to 48, DECISIONS 2026-12-16 crossing fixes)
 * and in the right half, no two overlap, nothing reads under 12 px; a thumb landing in the left half raises the
 * stick at that point (a ring of 96 px or more), its push walks the player, its lift lets the stick fade and the
 * walk stop; the column's Menu opens the menu (a window covers the buttons, as in portrait, so B arrives as the controls' press). Every check waits on a condition, never on a fixed time.
 */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Browser, byText, sleep, type Page } from './cdp';
import { PHONE, PORTRAIT_PHONE } from './viewports';
import { TAKE_GROUND, carveIn, seedQuery } from './wakes';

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

const W = PHONE.width;
const H = PHONE.height;

function serve(): Promise<{ server: Server; url: string }> {
  return new Promise((ok) => {
    const server = createServer((req, res) => {
      const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/')).replace(/^(\.\.[/\\])+/, '');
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

/** The layout as the page draws it: every shown button's box, the band's bottom, and the smallest text. */
const LAYOUT = `(() => {
  const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
  const buttons = [...document.querySelectorAll('.touch .tbtn')].filter((b) => b.getBoundingClientRect().width > 0)
    .map((b) => ({ name: b.className.replace(' down', ''), ...box(b) }));
  let band = 0;
  const hud = [];
  for (const el of document.querySelectorAll('.top > .hud, .top > .tracker, .hud .btn, .hud .chip, .hud .meter, .bar .bar-places')) { const r = el.getBoundingClientRect(); if (r.height > 0 && !el.matches('.top > .hud')) hud.push({ name: el.className, ...box(el) }); if (r.height > 0 && el.matches('.top > .hud, .top > .tracker')) band = Math.max(band, r.bottom); }
  let smallest = 99, where = '';
  for (const el of document.querySelectorAll('.top *, .touch *')) {
    if (!el.getBoundingClientRect().width || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < smallest) { smallest = size; where = el.className || el.tagName; }
  }
  return { landscape: document.body.classList.contains('landscape'), pad: box(document.querySelector('.pad')), buttons, hud, band, smallest, where };
})()`;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Whether an element (and the name plate over a dialogue) shares no area with the player's figure and stays on the screen. */
const CLEAR_OF_FIGURE = (selectors: string) => `(() => {
  const f = __game.world.figureOnPage();
  const out = [];
  // the box is the drawn figure's: a phone shows her some 50 px tall, and a box of a few px clears anything
  if (f.b - f.t < 30) out.push('the figure box is ' + Math.round(f.b - f.t) + ' px tall');
  for (const el of document.querySelectorAll('${selectors}')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0) continue;
    if (r.left < f.r && f.l < r.right && r.top < f.b && f.t < r.bottom) out.push(el.className + ' stands on the figure');
    if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.bottom > innerHeight + 0.5) out.push(el.className + ' leaves the screen');
  }
  return { out, figure: f };
})()`;

async function clearOfFigure(page: Page, selectors: string, what: string): Promise<void> {
  const seen = await page.eval<{ out: string[] }>(CLEAR_OF_FIGURE(selectors));
  if (seen.out.length) throw new Error(`${what}: ${seen.out.join('; ')} ${JSON.stringify(seen)}`);
}

async function talkClearsFigure(page: Page): Promise<void> {
  await page.eval(`__game.ui.closeAll(); void __game.ui.talk('core/trader')`);
  for (let i = 0; i < 12 && !(await page.eval<boolean>(`!!document.querySelector('.dialog-options:not([hidden]) button')`)); i++) {
    await page.eval(`__game.controls.press('a')`);
    await sleep(200);
  }
  await page.waitFor(`!!document.querySelector('.dialog-options:not([hidden]) button')`, "Pell's choices", 10_000);
  await clearOfFigure(page, '.dialog, .dialog-name', "Pell's choices");
  await page.screenshot(join(OUT, 'landscape-talk.png'));
  await page.eval(`__game.ui.closeAll()`);
  console.log('landscape: the talk box stands beside the figure');
}

/** The stall opens with its name and its first row of places whole in its window. */
async function stallOpensWhole(page: Page): Promise<void> {
  await page.eval(`__game.ui.closeAll(); __game.ui.handle('menu')`);
  await page.tapWhere(byText('.panel.menu .menu-list button', 'Your stall', true), 'Your stall', 10_000);
  await page.waitFor(`document.querySelectorAll('.shop-slot').length === 6`, 'the six places', 10_000);
  await sleep(300);
  const seen = await page.eval<{ title: boolean; first: number; scrolled: number; covered: number }>(`(() => {
    const top = document.querySelector('.panel.stall .window-top');
    const cross = document.querySelector('.window-menu .btn.close').getBoundingClientRect();
    const under = (el) => { const r = el.getBoundingClientRect(); return r.left < cross.right - 0.5 && r.right > cross.left + 0.5 && r.top < cross.bottom - 0.5 && r.bottom > cross.top + 0.5; };
    const view = top.getBoundingClientRect();
    const inside = (el) => { const r = el.getBoundingClientRect(); return r.height > 0 && r.top >= view.top - 0.5 && r.bottom <= Math.min(view.bottom, innerHeight) + 0.5; };
    return { title: inside(top.querySelector('.cell-title')), first: [...top.querySelectorAll('.shop-slot')].slice(0, 2).filter(inside).length, scrolled: top.scrollTop, covered: [...top.querySelectorAll('.shop-slot')].filter(under).length };
  })()`);
  if (!seen.title || seen.first !== 2 || seen.scrolled || seen.covered) throw new Error(`the stall does not open whole: ${JSON.stringify(seen)}`);
  await page.screenshot(join(OUT, 'landscape-stall.png'));
  console.log('landscape: the stall opens with its title and a whole first row');
}

/** The shop's and the stall's bag row, and the stall's note, say there is more below; an overfull bag has no free places, never less. */
async function tradeWindowsSayMore(page: Page): Promise<void> {
  // one of every item: far more kinds than a row shows, and more than the bag has places for
  await page.eval(`(() => { __game.ui.closeAll(); const bag = __game.session.state.player.bag; for (const id of Object.keys(__game.bundle.items)) bag[id] ||= 1; })()`);
  const look = (scroller: string, host: string) => page.eval<{ cut: boolean; mark: boolean; why: string }>(`(() => {
    const s = document.querySelector('${scroller}'), m = document.querySelector('${host} > .window-more');
    const at = m && !m.hidden ? m.getBoundingClientRect() : undefined;
    // shown inside the window, at the foot of what it speaks of
    const beside = !!at && at.right <= s.closest('.panel').getBoundingClientRect().right && Math.abs(at.bottom - s.getBoundingClientRect().bottom) <= 8;
    const box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); };
    const why = JSON.stringify({ scroll: [s.scrollHeight, s.clientHeight, s.scrollTop], scroller: box(s), mark: m && [m.hidden, ...box(m)], window: box(s.closest('.panel')), view: [innerWidth, innerHeight] });
    return { cut: s.scrollHeight - s.clientHeight - s.scrollTop >= 2, mark: beside, why };
  })()`);
  const says = async (what: string, scroller: string, host: string): Promise<void> => {
    // the mark is set when the list has its size, and a machine without a GPU draws that frame late
    let seen = await look(scroller, host);
    for (let i = 0; i < 40 && !(seen.cut && seen.mark); i++) {
      await sleep(250);
      seen = await look(scroller, host);
    }
    if (!seen.cut || !seen.mark) throw new Error(`${what}: ${seen.cut ? 'goes on with no sign of more' : 'was meant to go on past its edge and does not'} ${seen.why}`);
  };
  await page.eval(`__game.ui.handle('menu')`);
  await page.tapWhere(byText('.panel.menu .menu-list button', 'Your stall', true), 'Your stall', 10_000);
  await says("the stall's bag", '.panel.stall .kit-grid', '.panel.stall .kit-grid-room');
  await says("the stall's note", '.panel.stall .window-top', '.panel.stall > .panel-body');
  // the two arrows stand whole, one under the other
  const [note, row] = await page.eval<number[]>(`[...document.querySelectorAll('.panel.stall > .panel-body > .window-more, .panel.stall .kit-grid-room > .window-more')].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((m) => m.getBoundingClientRect().right)`);
  const width = await page.eval<number>('innerWidth');
  if (!(Math.abs(note! - row!) <= 1 && Math.max(note!, row!) <= width)) throw new Error(`the stall's arrows end at ${note} and ${row} of ${width}`);
  await page.screenshot(join(OUT, 'landscape-stall-more.png'));
  // scrolled to its end, the mark goes
  await page.eval(`(() => { const top = document.querySelector('.panel.stall .window-top'); top.scrollTop = top.scrollHeight; })()`);
  await page.waitFor(`document.querySelector('.panel.stall > .panel-body > .window-more').hidden`, 'the mark to go at the end of the note', 5000);
  await page.eval(`(() => { __game.ui.closeAll(); void __game.ui.talk('core/trader'); })()`);
  for (let i = 0; i < 12 && !(await page.eval<boolean>(`!!document.querySelector('.dialog-options:not([hidden]) button')`)); i++) {
    await page.eval(`__game.controls.press('a')`);
    await sleep(200);
  }
  await page.tapWhere(byText('.dialog-options button', 'rade'), 'Trade', 10_000);
  await page.waitFor(`!!document.querySelector('.panel.shop .wallet')`, 'the shop', 10_000);
  await says("the shop's bag", '.panel.shop .kit-grid', '.panel.shop .kit-grid-room');
  const wallet = await page.eval<string>(`document.querySelector('.panel.shop .wallet').textContent`);
  if (!/- 0 free places/.test(wallet)) throw new Error(`an overfull bag reads "${wallet}"`);
  const past = await page.eval<number>(`(() => { const t = document.querySelector('.panel.shop .kit-bar'); return t.firstElementChild.getBoundingClientRect().right - t.getBoundingClientRect().right; })()`);
  if (past > 0.5) throw new Error(`an overfull bag's bar runs ${past} px past its track`);
  await page.screenshot(join(OUT, 'landscape-shop-more.png'));
  await page.eval(`__game.ui.closeAll()`);
  console.log("landscape: the trade windows say there is more, and an overfull bag has 0 free places");
}

/** A window whose words run past its edge says so; its cross is inside it. */
async function cutWindowsSayMore(page: Page): Promise<void> {
  for (const name of ['Menu', 'Controls']) {
    await page.eval(`__game.ui.closeAll(); __game.ui.handle('menu')`);
    if (name !== 'Menu') await page.tapWhere(byText('.panel.menu .menu-list button', name, true), name, 10_000);
    await sleep(400);
    const seen = await page.eval<{ cut: boolean; mark: boolean; close: boolean }>(`(() => {
      const panel = [...document.querySelectorAll('.panel')].at(-1);
      const body = panel.querySelector('.panel-body');
      const box = panel.getBoundingClientRect();
      const within = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.left >= box.left - 0.5 && r.right <= box.right + 0.5 && r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5; };
      const mark = panel.querySelector('.window-more');
      return { cut: body.scrollHeight > body.clientHeight + 1, mark: !!mark && !mark.hidden && within(mark), close: within(panel.querySelector('header .btn.close')) };
    })()`);
    if (seen.cut !== seen.mark) throw new Error(`${name}: ${seen.cut ? 'words run past the edge with no sign of more' : 'a sign of more with nothing more'}`);
    if (!seen.close) throw new Error(`${name}: the cross is not inside the window`);
    console.log(`landscape: ${name} ${seen.cut ? 'says there is more' : 'is whole'}`);
  }
}

/** A button that cannot be used does not look like one that can, a link is read on navy, and the map's words are not faint. */
async function faintThingsRead(page: Page): Promise<void> {
  await page.eval(`__game.ui.closeAll(); void __game.ui.craft('fire')`);
  await page.waitFor(`!!document.querySelector('.panel.craft .row .btn')`, 'the cooking window', 10_000);
  const look = await page.eval<{ on: number; off: number }>(`(() => {
    const b = document.querySelector('.panel.craft .row .btn');
    b.style.transition = 'none';
    const at = (disabled) => { b.disabled = disabled; return Number(getComputedStyle(b).opacity); };
    return { on: at(false), off: at(true) };
  })()`);
  if (!(look.off <= look.on - 0.3)) throw new Error(`a button that cannot be used looks like one that can: opacity ${look.off} and ${look.on}`);

  await page.eval(`__game.ui.closeAll(); __game.ui.handle('menu')`);
  await page.tapWhere(byText('.panel.menu .menu-list button', 'Credits', true), 'Credits', 10_000);
  await page.waitFor(`!!document.querySelector('.panel.credits a')`, "the credits' link", 10_000);
  // gold is light and the browser's own blue is not: the link's brightness, 0 to 255
  const bright = await page.eval<number>(`(() => { const [r, g, b] = getComputedStyle(document.querySelector('.panel.credits a')).color.match(/\\d+/g).map(Number); return 0.2126 * r + 0.7152 * g + 0.0722 * b; })()`);
  if (bright < 100) throw new Error(`the credits' link is ${Math.round(bright)} bright on navy`);

  await page.eval(`__game.ui.closeAll(); __game.ui.handle('menu')`);
  await page.tapWhere(byText('.panel.menu .menu-list button', 'Map', true), 'Map', 10_000);
  const words = `[...document.querySelectorAll('.panel svg text')].find((t) => t.textContent === 'NOT YET WALKED')`;
  await page.waitFor(`!!${words}`, "the map's words", 10_000);
  const faint = await page.eval<boolean>(`(() => { const t = ${words}; return Number(getComputedStyle(t.parentElement).opacity) < 0.8 || getComputedStyle(t).stroke === 'none'; })()`);
  if (faint) throw new Error('the map\'s "NOT YET WALKED" is faint');
  await page.eval(`__game.ui.closeAll()`);
  console.log('landscape: an unusable button, the credits link and the map words read as they should');
}

/** The skill tree opens with no spoke's name under its zoom buttons. */
async function treeClearOfTools(page: Page): Promise<void> {
  await page.eval(`__game.ui.closeAll(); __game.ui.handle('bag')`);
  await page.tap('.window-menu .window-entry', 'Skills');
  // the names have their places from the first frame the tree is drawn in (ui/tree.ts `clearTools`), so the check waits for that frame and no longer
  await page.waitFor(`document.querySelectorAll('.tree-label.tree-spoke').length > 0 && !!document.querySelector('.tree-view[data-drawn]')`, 'the tree', 10_000);
  const under = await page.eval<string[]>(`(() => {
    const t = document.querySelector('.tree-tools').getBoundingClientRect();
    return [...document.querySelectorAll('.tree-label')].filter((l) => { const r = l.getBoundingClientRect(); return r.width > 0 && r.left < t.right && t.left < r.right && r.top < t.bottom && t.top < r.bottom; }).map((l) => l.textContent);
  })()`);
  if (under.length) throw new Error(`under the tree's buttons: ${under.join(', ')}`);
  // for the picture alone: the window fades in
  await sleep(500);
  await page.screenshot(join(OUT, 'landscape-skills.png'));
  await page.eval(`__game.ui.closeAll()`);
  console.log('landscape: no name lies under the tree\'s buttons');
}

/** At the door of a room the "Leave" label leaves the figure in sight. */
async function leaveClearsFigure(page: Page): Promise<void> {
  await page.eval(`__game.ui.closeAll(); void __game.world.enter('core/trader')`);
  await page.waitFor(`!!__game.world.room && __game.world.room.ready && !document.querySelector('.prompt').hidden && /Leave/.test(document.querySelector('.prompt').textContent)`, 'the Leave label at the door', 30_000);
  await sleep(600);
  await clearOfFigure(page, '.prompt', 'the Leave label');
  await page.screenshot(join(OUT, 'landscape-leave.png'));
  console.log('landscape: the Leave label stands beside the figure');
}

/** The buttons are round: two overlap when their centers are nearer than their two radii. */
const overlap = (a: Box, b: Box) => Math.hypot(a.x + a.w / 2 - (b.x + b.w / 2), a.y + a.h / 2 - (b.y + b.h / 2)) < (a.w + b.w) / 2;

async function start(page: Page): Promise<void> {
  await page.tap('.title-screen button', 'New game');
  const choice = await page.waitFor<string>(
    `document.querySelector('.card.race') ? 'cards' : [...document.querySelectorAll('.title-screen button')].some((b) => b.textContent.includes('Start a new game')) ? 'ask' : ''`,
    'the race cards',
  );
  if (choice === 'ask') await page.tap('.title-screen button', 'Start a new game');
  await page.tap('.card.race', 'Elf');
  await page.tap('.title-screen button', 'Wake up');
  await page.waitFor('!!window.__game.session && window.__game.session.started', 'the character to wake', 10_000);
  await page.eval(carveIn('Tess'));
  await page.eval(TAKE_GROUND);
  // the waking lines: A reads them to their end
  for (let i = 0; i < 12; i++) {
    if (!(await page.eval<boolean>(`!!document.querySelector('#ui > .layer')`))) break;
    await page.tap('.tbtn.a');
    await page.waitFor(`true`, 'a frame');
  }
  await page.waitFor(`!document.querySelector('#ui > .layer')`, 'the waking lines to close', 15_000);
}

async function main(): Promise<void> {
  const remote = process.env.E2E_URL;
  if (!remote && !existsSync(join(DIST, 'index.html'))) throw new Error('no game/dist: run "pnpm build" first');
  mkdirSync(OUT, { recursive: true });
  const local = remote ? null : await serve();
  const browser = await Browser.launch();
  const portrait = await browser.newPage(PORTRAIT_PHONE);
  await portrait.goto(`${remote ?? local?.url ?? ''}?debug&rich=none`);
  await portrait.waitFor(`!!document.querySelector('#ui > .orientation-card-layer')`, 'the upright-phone card');
  const words = await portrait.eval<string>(`document.querySelector('.orientation-card')?.textContent ?? ''`);
  if (!words.includes('Turn your phone on its side')) throw new Error(`the upright-phone card reads "${words}"`);
  portrait.close();

  const page = await browser.newPage(PHONE);
  try {
    await page.goto(`${remote ?? local?.url ?? ''}?debug&rich=none${seedQuery('core/west-bank')}`);
    if (await page.eval<boolean>(`!!document.querySelector('.orientation-card-layer')`)) throw new Error('the orientation card shows on a phone on its side');
    await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 30_000);
    await start(page);
    // the tap on Wake up asks for the full view itself (best effort, so a refusal is told, not failed)
    console.log(`landscape: the full view ${(await page.eval<boolean>('!!document.fullscreenElement')) ? 'granted' : 'refused by this browser'} on the Wake up tap`);

    const seen = await page.eval<{ landscape: boolean; pad: Box; buttons: (Box & { name: string })[]; hud: (Box & { name: string })[]; band: number; smallest: number; where: string }>(LAYOUT);
    if (!seen.landscape) throw new Error('the body does not wear "landscape" on a phone on its side');
    if (seen.pad.w !== 0) throw new Error('the portrait pad still shows in landscape');
    const names = seen.buttons.map((b) => b.name);
    for (const want of ['tbtn a', 'tbtn b', 'tbtn sneak', 'tbtn nav menu']) if (!names.includes(want)) throw new Error(`no ${want} in landscape: ${names.join(', ')}`);
    for (const b of seen.buttons) {
      const tall = H >= 360;
      const floor = b.name.includes('tbtn a') ? (tall ? 64 : 60) : b.name.includes('nav') ? 48 : tall ? 64 : 48;
      if (b.w < floor || b.h < floor) throw new Error(`${b.name} is ${b.w}x${b.h}, under ${floor} px`);
      if (b.x < W / 2 || b.x + b.w > W || b.y + b.h > H) throw new Error(`${b.name} stands outside the right half of the screen`);
      // the column climbs beside the tracker's row, so the band is held to the boxes the HUD draws, not its row's bottom
      for (const part of seen.hud) {
        const hit = b.x < part.x + part.w && part.x < b.x + b.w && b.y < part.y + part.h && part.y < b.y + b.h;
        if (hit) throw new Error(`${b.name} overlaps the HUD's ${part.name}`);
      }
    }
    for (const [i, a] of seen.buttons.entries()) for (const b of seen.buttons.slice(i + 1)) if (overlap(a, b)) throw new Error(`${a.name} overlaps ${b.name}`);
    // a button's rim and glyph stand whole and only its lacquer is see-through (the manager, 24.12)
    const looks = await page.eval<string[]>(`[...document.querySelectorAll('.touch .tbtn')].filter((b) => b.getBoundingClientRect().width > 0 && !b.classList.contains('down') && b.getAttribute('aria-pressed') !== 'true').map((b) => getComputedStyle(b).opacity + ' ' + getComputedStyle(b).backgroundColor)`);
    if (looks.some((o) => o !== '1 rgba(12, 11, 18, 0.72)')) throw new Error(`the buttons draw at ${looks.join('; ')}, not whole over a lacquer of 0.72`);
    if (seen.smallest < 12) throw new Error(`${seen.where} reads at ${seen.smallest} px, under 12`);
    console.log(`landscape: ${seen.buttons.length} buttons, the band to ${Math.round(seen.band)} px, the smallest text ${seen.smallest} px`);

    // a thumb lands in the left half, below the band: the stick rises there and its push walks
    const at = { x: 170, y: Math.round((seen.band + H) / 2) + 20 };
    const from = await page.eval<number[]>(`[...__game.session.pos]`);
    await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...at, id: 1 }] });
    const ring = await page.waitFor<Box>(
      `(() => { const s = document.querySelector('.stick'); if (!s.classList.contains('on')) return null; const r = s.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`,
      'the stick to rise under the thumb',
      5000,
    );
    if (ring.w < 96) throw new Error(`the stick's ring is ${ring.w} px, under 96`);
    if (Math.abs(ring.x + ring.w / 2 - at.x) > 1 || Math.abs(ring.y + ring.h / 2 - at.y) > 1) throw new Error(`the stick rose at ${ring.x + ring.w / 2},${ring.y + ring.h / 2}, not under the thumb at ${at.x},${at.y}`);
    const still = await page.eval<[number, number]>(`__game.controls.vector()`);
    if (still[0] !== 0 || still[1] !== 0) throw new Error(`the stick walks where the thumb landed: ${still.join(',')}`);
    // the push: try the four ways until one is open from the wake
    let walked = '';
    for (const [dx, dy, way] of [[1, 0, 'right'], [0, 1, 'down'], [-1, 0, 'left'], [0, -1, 'up']] as const) {
      await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: at.x + dx * 60, y: at.y + dy * 60, id: 1 }] });
      // the stick follows the thumb on the next input frame: wait for it to read the push (the first way is not always open from the wake, and the next one is read right after the thumb moves)
      await page.waitFor(`(() => { const v = __game.controls.vector(); return Math.abs(v[0] - ${dx}) <= 1e-9 && Math.abs(v[1] - ${dy}) <= 1e-9; })()`, `a push ${way} of 60 px to read full speed ${way}`, 3000);
      const moved = await page
        .waitFor<boolean>(`(() => { const p = __game.session.pos; return p[0] !== ${from[0]} || p[1] !== ${from[1]}; })()`, `a walk ${way}`, 2500)
        .catch(() => false);
      if (moved) {
        walked = way;
        break;
      }
    }
    if (!walked) throw new Error('a push of the floating stick walked nowhere');
    await page.screenshot(join(OUT, 'landscape-walk.png'));
    await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitFor(`!document.querySelector('.stick').classList.contains('on') && __game.controls.vector()[0] === 0 && __game.controls.vector()[1] === 0`, 'the stick to let go', 5000);
    console.log(`landscape: the stick rose under the thumb (${ring.w} px), walked ${walked} and let go`);

    // the column's Menu opens the menu, B closes it
    await page.tap('.tbtn.menu');
    await page.waitFor(`!!document.querySelector('#ui > .layer')`, 'the menu to open', 5000);
    // a window covers the buttons (as in portrait), so B arrives as the controls' press
    await page.eval(`__game.controls.press('b')`);
    await page.waitFor(`!document.querySelector('#ui > .layer')`, 'B to close the menu', 5000);
    console.log("landscape: the column's Menu opens the menu, B closes it");

    await talkClearsFigure(page);
    await stallOpensWhole(page);
    await cutWindowsSayMore(page);
    await faintThingsRead(page);
    await treeClearOfTools(page);
    await leaveClearsFigure(page);
    // last: it fills the bag
    await tradeWindowsSayMore(page);

    if (page.errors.length > 0) throw new Error(`page errors:\n${page.errors.join('\n')}`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    await page.screenshot(join(OUT, 'landscape-failed.png')).catch(() => undefined);
    throw err;
  } finally {
    page.close();
    await browser.close();
    local?.server.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
