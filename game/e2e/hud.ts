/**
 * Proves the HUD's toasts in a real browser, on a phone on its side and on a desktop: the first fire's
 * story box never has a toast on top of it, and its toasts go up two at a time and none
 * dropped; a bad line goes up ahead of a pickup's calm lines; every toast goes up clear of the
 * player and of the action prompt. It also checks that health and the quest tracker appear on cue,
 * and that on the phone the chips sit on one line in the top band. Last, the level window: with the longest
 * texts its rows can hold, a small laptop shows the whole of it with no scroll, and the phone scrolls less than in one column.
 * Every check waits on a condition, never on a fixed time.
 */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Browser, sleep, type Page, type Viewport } from './cdp';
import { PHONE } from './viewports';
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

const BITE = 'Bitten! Run for a safe place';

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

interface Seen {
  /** the toasts in the order they went up, by their text */
  shown: string[];
  /** the most toasts that stood at once, a fading one counted */
  most: number;
  /** the most that stood while a dialogue box was open */
  underBox: number;
  /** toasts that stood on top of the dialogue box's own rectangle */
  overBox: number;
  /** toasts that went up over the player (the feet's tile and the one above it) */
  onPlayer: number;
  /** toasts that went up over the action prompt */
  onPrompt: number;
  /** toasts that went up higher than the player's feet */
  above: number;
}

interface Clock {
  tick: number;
  wall: number;
  frames: number;
}

const IN_PAGE = `
window.__hud = (() => {
  const g = () => window.__game;
  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const inRect = (x, y, r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
  const seen = { shown: [], most: 0, underBox: 0, overBox: 0, onPlayer: 0, onPrompt: 0, above: 0 };
  const known = new Set();
  const cuts = (r, x0, y0, x1, y1) => r.right > x0 && r.left < x1 && r.bottom > y0 && r.top < y1;
  // a toast that goes up must leave the player and the action prompt in view
  const place = (t) => {
    const s = g().session, w = g().world;
    if (!s || !w) return;
    const r = t.getBoundingClientRect();
    const head = w.screenOf(s.pos[0], s.pos[1] - 1), feet = w.screenOf(s.pos[0], s.pos[1] + 1);
    const half = (feet.y - head.y) / 4;
    if (cuts(r, feet.x - half, head.y, feet.x + half, feet.y)) seen.onPlayer += 1;
    if (r.top < feet.y) seen.above += 1;
    const box = document.querySelector('.dialog');
    const br = box ? box.getBoundingClientRect() : null;
    if (br && br.height > 0 && cuts(r, br.left, br.top, br.right, br.bottom)) seen.overBox += 1;
    const p = document.querySelector('.prompt');
    const pr = p && !p.hidden ? p.getBoundingClientRect() : null;
    if (pr && pr.height > 0 && cuts(r, pr.left, pr.top, pr.right, pr.bottom)) seen.onPrompt += 1;
  };
  new MutationObserver(() => {
    const toasts = [...document.querySelectorAll('.toast')];
    seen.most = Math.max(seen.most, toasts.length);
    if (document.querySelector('.dialog')) seen.underBox = Math.max(seen.underBox, toasts.length);
    for (const t of toasts) if (!known.has(t)) { known.add(t); seen.shown.push(t.textContent); place(t); }
  }).observe(document.body, { subtree: true, childList: true });
  return {
    seen() { return seen; },
    reset() { seen.shown = []; seen.most = 0; seen.underBox = 0; seen.overBox = 0; seen.onPlayer = 0; seen.onPrompt = 0; seen.above = 0; },
    toasts() { return document.querySelectorAll('.toast').length; },
    prompt() { const p = document.querySelector('.prompt'); return p && !p.hidden ? p.textContent : ''; },
    dialog() {
      const d = document.querySelector('.dialog');
      if (!d) return null;
      const o = d.querySelector('.dialog-options');
      return {
        text: d.querySelector('.dialog-text')?.textContent ?? '',
        typed: !d.querySelector('.dialog-arrow')?.hidden,
        options: o && !o.hidden ? [...o.querySelectorAll('button')].map((b) => b.textContent ?? '') : [],
      };
    },
    moveTo(x, y, facing) {
      const s = g().session;
      s.pos = [x, y];
      s.state.player.at = [x, y];
      if (facing) s.facing = facing;
      g().world.bind(s);
    },
    /** A tile the player can stand on with a tile of the slot in front, and the way to face it. */
    besideSlot(id) {
      const s = g().session, w = g().world, r = typeof id === 'string' ? g().bundle.map.slots.find((x) => x.id === id) : id;
      for (let x = r.x; x < r.x + r.w; x++) for (let y = r.y; y < r.y + r.h; y++) {
        for (const [face, [dx, dy]] of Object.entries(DIRS)) {
          const at = [x - dx, y - dy];
          if (!inRect(at[0], at[1], r) && w.canWalk(s, at[0], at[1])) return { at, face };
        }
      }
      return null;
    },
    /** On a phone on its side the meter and the chips sit in one band along the top (style.css .touch-on.landscape .top): the chips stay on one line and inside the screen. */
    chipsRow() {
      const row = document.querySelector('.hud-row');
      const kids = [...row.children].map((c) => c.getBoundingClientRect()).filter((r) => r.height > 0);
      const first = kids[0];
      return { one: kids.length > 0 && kids.every((r) => Math.abs(r.top - first.top) <= 2), inside: row.getBoundingClientRect().right <= window.innerWidth, chips: kids.length };
    },
  };
})();
true`;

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
  // the name is cut at the bridge's stone, and this script is not about the stone: it is cut here
  await page.eval(carveIn('Tess'));
  // the west bank's axe lies on the ground by the wake: this script tests what comes later, so it is handed over
  await page.eval(TAKE_GROUND);
}

/** Reads every story box on screen to its end, a line at a time once it is typed. */
async function readThrough(page: Page, what: string): Promise<void> {
  const now = `(() => {
    const d = __hud.dialog();
    if (d) return d.options.length > 0 ? 'options' : d.typed ? 'typed' : '';
    return 'none';
  })()`;
  for (let presses = 0; presses < 40; presses++) {
    let open = await page.waitFor<string>(now, `${what}: a line to be typed`, 10_000);
    if (open === 'none') {
      // the next box of a beat can open a moment after the last one closed
      await sleep(300);
      open = await page.waitFor<string>(now, `${what}: a line to be typed`, 10_000);
      if (open === 'none') return;
    }
    if (open === 'options') throw new Error(`${what}: a box asks ${(await page.eval<{ options: string[] }>('__hud.dialog()')).options.join(' | ')}`);
    await page.press('Enter');
    await sleep(120);
  }
  throw new Error(`${what}: the boxes did not close`);
}

async function choose(page: Page, label: string): Promise<void> {
  for (let i = 0; i < 40; i++) {
    const d = await page.eval<{ options: string[] } | null>('__hud.dialog()');
    if (d && d.options.some((o) => o.includes(label))) {
      await page.tap('.dialog-options button', label);
      return;
    }
    if (d && d.options.length > 0) throw new Error(`the box offers ${d.options.join(' | ')}, not "${label}"`);
    if (d) await page.press('Enter');
    await sleep(100);
  }
  throw new Error(`no box offered "${label}"`);
}

async function run(page: Page, url: string, phone: boolean): Promise<void> {
  await page.goto(`${url}?debug&rich=none${seedQuery('core/west-bank')}`);
  await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 30_000);
  await page.eval(IN_PAGE);
  await start(page);
  await readThrough(page, 'the opening');

  if (phone) {
    // re-pinned for the phone on its side (#720): the upright layout put the chips in a row under the meter, the sideways one keeps them on one line in the band
    const row = await page.eval<{ one: boolean; inside: boolean; chips: number }>('__hud.chipsRow()');
    if (!row.one || !row.inside) throw new Error(`the chips do not sit on one line inside the screen: ${JSON.stringify(row)}`);
  }

  const meter = `document.querySelector('.hud .meter')`;
  const tracker = `document.querySelector('.tracker')`;
  if (!(await page.eval<boolean>(`${meter}.hidden`))) throw new Error('full health is visible at the wake');
  await page.eval('__game.ui.meterHit(250)');
  await page.waitFor(`!${meter}.hidden`, 'health to show on a hit');
  await page.waitFor(`${meter}.hidden && ${tracker}.hidden`, 'the hit and the starting quest to fade', 10_000);
  await page.tap('.hud-quest');
  await page.waitFor(`!${tracker}.hidden && ${tracker}.querySelector('.tracker-title')?.textContent.trim().length > 0`, 'the gold counter to recall the quest');
  const hp = await page.eval<number>('__game.session.state.player.hp');
  await page.eval(`__game.session.state.player.hp = Math.floor(${hp} * __game.bundle.params.hp_low_pct / 100); __game.ui.renderHud()`);
  await page.waitFor(`!${meter}.hidden && ${meter}.classList.contains('low')`, 'health to show at the low threshold');
  await page.eval(`__game.session.state.player.hp = ${hp}; __game.ui.renderHud()`);
  if (await page.eval<boolean>(`${meter}.hidden`)) throw new Error('health hid immediately on recovery');
  await page.waitFor(`${meter}.hidden`, 'health to hide after recovery');

  // the first fire built: one action, the story box the bridge's stone opens, and the toasts it brings (the bridge itself was whole from the wake)
  await page.eval(`__game.session.state.player.bag['core/log'] = 2`);
  // the fire spot is the tile two off the camp's corner; she stands beside it and faces it, as the opening's walk does
  const spot = await page.eval<{ at: [number, number]; face: string } | null>(
    `(() => { const c = __game.bundle.map.slots.find((s) => s.id === 'core/camp'); return __hud.besideSlot({ x: c.x + 2, y: c.y + 2, w: 1, h: 1 }); })()`,
  );
  if (!spot) throw new Error('no tile beside the fire spot');
  await page.eval(`__hud.moveTo(${spot.at[0]}, ${spot.at[1]}, ${JSON.stringify(spot.face)})`);
  await page.waitFor(`__hud.prompt().includes('Build: ')`, 'the Build button by the camp', 5000);
  await page.waitFor('__hud.toasts() === 0', 'the toasts of the opening to leave', 20_000);
  await page.eval('__hud.reset()');
  await page.press('Enter');
  // the build's 3 s are game time: a wait that runs out says how far the game's clock moved against the wall's
  const clock = `({ tick: __game.session.tick, wall: performance.now(), frames: __game.world.game.loop.frame })`;
  const before = await page.eval<Clock>(clock);
  await choose(page, 'Build it');
  await page
    .waitFor(`!!__hud.dialog()`, 'the story of the first fire', 15_000)
    .catch(async (error: unknown) => {
      const after = await page.eval<Clock>(clock);
      const moved = `the game's clock moved ${after.tick - before.tick} ms in ${Math.round(after.wall - before.wall)} ms, ${after.frames - before.frames} frames`;
      throw new Error(`${error instanceof Error ? error.message : String(error)} (${moved})`);
    });
  // the box stays open while each of its lines is typed and read: long enough for the toasts to show if they would
  await readThrough(page, 'the story of the fire');
  const box = await page.eval<Seen>('__hud.seen()');
  // re-pinned for the phone on its side (#720): its toasts stand in the band beside the tracker, as on a desktop, not in the low band the
  // upright phone held back while a box was open; the rule that stays for both is that a toast never stands on the box itself
  if (box.overBox > 0) throw new Error(`a toast stood on top of the story box: ${box.shown.join(' | ')}`);
  if (box.underBox === 0) throw new Error('no toast went up beside the story box');

  // once the box is closed the fire's toasts go up, two at a time, and every one of them is read
  await page.waitFor(`__hud.toasts() === 0 && __hud.seen().shown.length >= 2`, 'the fire toasts to go up and leave', 20_000);
  const mend = await page.eval<Seen>('__hud.seen()');
  if (mend.most > 2) throw new Error(`${mend.most} toasts stood at once: ${mend.shown.join(' | ')}`);
  if (mend.onPlayer > 0 || mend.onPrompt > 0) throw new Error(`a fire toast went up over the player (${mend.onPlayer}) or the prompt (${mend.onPrompt})`);
  if (mend.overBox > 0) throw new Error(`${mend.overBox} fire toasts stood on a box`);
  if (!mend.shown.includes('+30 gold')) throw new Error(`the fire never showed "+30 gold": ${mend.shown.join(' | ')}`);
  const tasks = mend.shown.find((t) => t.includes('Task done: A fire across the river'));
  if (!tasks?.includes('New task:')) throw new Error(`the closed and the new task do not share a toast: ${mend.shown.join(' | ')}`);

  // a bad line goes ahead: a bite 100 ms behind a pickup's four lines goes up before the calm ones still waiting
  await page.eval('__hud.reset()');
  await page.eval(`(() => {
    const ui = __game.ui;
    for (const line of ['+1 Moonreed', 'New in your journal: Moonreed', 'Carry is now 3', 'The reeds sway']) ui.toast(line, 'good');
    setTimeout(() => ui.toast(${JSON.stringify(BITE)}, 'bad'), 100);
  })()`);
  await page.waitFor(`__hud.seen().shown.includes(${JSON.stringify(BITE)})`, 'the bite to go up', 10_000);
  const pickup = await page.eval<Seen>('__hud.seen()');
  const ahead = pickup.shown.slice(0, pickup.shown.indexOf(BITE));
  if (ahead.length > 2) throw new Error(`the bite waited behind the calm lines: ${ahead.join(' | ')}`);
  await page.waitFor(`__hud.toasts() === 0 && __hud.seen().shown.length === 5`, 'the pickup lines to go up and leave', 20_000);
  const after = await page.eval<Seen>('__hud.seen()');
  if (after.most > 2) throw new Error(`${after.most} toasts stood at once: ${after.shown.join(' | ')}`);
  if (after.onPlayer > 0 || after.onPrompt > 0) throw new Error(`a pickup toast went up over the player (${after.onPlayer}) or the prompt (${after.onPrompt})`);
  if (after.overBox > 0) throw new Error(`${after.overBox} pickup toasts stood on a box`);

  if (phone) await headerlessWindowsClose(page);
  await tabsKeepTheWorldBack(page);
  await levelWindowFits(page, phone);
  if (page.errors.length > 0) throw new Error(`page errors:\n${page.errors.join('\n')}`);
}

/**
 * Gear and Skills have no header, so no cross of their own: on the phone on its side the strip's Close is the way out (queue key phone-bag-close), and it stands in the window's
 * top right corner like every other window's. Each window opens, the strip (five entries and the Close) stays inside the 844 px screen with no two controls overlapping, the Close is the strip's last control in focus order, and one tap on it
 * leaves no window layer standing.
 */
async function headerlessWindowsClose(page: Page): Promise<void> {
  await page.eval(`__game.ui.closeAll(); __game.ui.handle('bag')`);
  for (const window of ['Gear', 'Skills']) {
    if (window === 'Skills') await page.tap('.window-menu .window-entry', 'Skills');
    await page.waitFor(`!!document.querySelector('.panel-layer .window-menu:not([hidden]) .btn.close')`, `the ${window} window's Close`, 10_000);
    const strip = await page.eval<{ bad: string[]; lastIsClose: boolean; size: [number, number] }>(`(() => {
      const nav = document.querySelector('.panel-layer .window-menu');
      const items = [...nav.querySelectorAll('button')];
      const bad = [];
      const rects = items.map((b) => b.getBoundingClientRect());
      rects.forEach((r, i) => {
        if (r.left < 0 || r.right > innerWidth + 0.5) bad.push(items[i].textContent + ' leaves the screen: ' + Math.round(r.left) + '-' + Math.round(r.right));
        for (let j = 0; j < i; j++) if (r.left < rects[j].right - 0.5) bad.push(items[i].textContent + ' overlaps ' + items[j].textContent);
      });
      const close = nav.querySelector('.btn.close').getBoundingClientRect();
      const tabbable = items.filter((b) => !b.disabled);
      return { bad, lastIsClose: tabbable[tabbable.length - 1] === nav.querySelector('.btn.close'), size: [Math.round(close.width), Math.round(close.height)] };
    })()`);
    if (strip.bad.length > 0) throw new Error(`${window}: the window strip is not whole at 844 px: ${strip.bad.join('; ')}`);
    if (!strip.lastIsClose) throw new Error(`${window}: the Close is not the strip's last control in focus order`);
    const inside = await page.eval<boolean>(`(() => {
      const panel = document.querySelector('.panel-layer > .panel').getBoundingClientRect();
      const r = document.querySelector('.panel-layer .window-menu .btn.close').getBoundingClientRect();
      return r.left >= panel.left && r.right <= panel.right + 0.5 && r.top >= panel.top && r.bottom <= panel.bottom;
    })()`);
    if (!inside) throw new Error(`${window}: the Close is not inside the window`);
    const under = await page.eval<string[]>(`(() => {
      const close = document.querySelector('.panel-layer .window-menu .btn.close');
      const r = close.getBoundingClientRect();
      return [...document.querySelectorAll('.panel-layer > .panel button, .panel-layer > .panel input')]
        .filter((el) => !el.closest('.window-menu'))
        .filter((el) => { const o = el.getBoundingClientRect(); return o.width > 0 && o.left < r.right - 0.5 && o.right > r.left + 0.5 && o.top < r.bottom - 0.5 && o.bottom > r.top + 0.5; })
        .map((el) => el.getAttribute('aria-label') || el.textContent);
    })()`);
    if (under.length > 0 && window === 'Gear') throw new Error(`${window}: the Close covers ${under.join(', ')}`);
    const [width, height] = strip.size;
    if (width < 48 || height < 48) throw new Error(`${window}: the Close is ${strip.size.join(' x ')} px, under the 48 px touch size`);
    await page.tap('.window-menu .btn.close', 'Close');
    await page.waitFor(`document.querySelectorAll('.panel-layer').length === 0`, `the ${window} window to close on a tap of its Close`, 10_000);
    if (window === 'Gear') await page.eval(`__game.ui.handle('bag')`);
  }
}

/** What a window of the strip lets through of the world's light at rest, and how: a docked one dims the canvas, a centred one shades all round itself. */
const LIGHT_AT_REST: Record<string, { canvas: string; shade: number }> = {
  Gear: { canvas: 'brightness(0.45) saturate(0.4)', shade: 0 },
  Journal: { canvas: 'brightness(0.45) saturate(0.4)', shade: 0 },
  Map: { canvas: 'none', shade: 0.82 },
  Settings: { canvas: 'none', shade: 0.82 },
  // it covers the whole screen: nothing of the world is left to shade
  Skills: { canvas: 'none', shade: 0 },
  Menu: { canvas: 'none', shade: 0.82 },
};

/**
 * From tab to tab the world stays back: how much of its light comes through, round the window and where the window comes in, is read at every 10 ms of the
 * change, the page's animations held and set by hand, and it never passes what the two windows let through at rest. At rest each window has its own strength.
 * The new window stands whole from the first moment. The film of 27.12 showed full daylight for 100 ms at each change, the next one a picture with no window.
 */
async function tabsKeepTheWorldBack(page: Page): Promise<void> {
  await page.eval(`__game.ui.closeAll(); __game.ui.handle('bag')`);
  await page.waitFor(`!!document.querySelector('#ui .window-menu .window-entry')`, 'the window strip', 10_000);
  await sleep(500);
  // the first window has come to rest: below, a fade of the opening still running would be set back to its start, full daylight, and read as the change's
  await page.waitFor(
    `getComputedStyle(document.querySelector('#game canvas')).filter === '${LIGHT_AT_REST.Gear!.canvas}' && !document.getAnimations().some((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity)`,
    'the first window to come to rest', 15_000);
  // by the strip, then by a key, then by the menu's own list
  const ways = ['Journal', 'Map', 'Settings', 'Gear', 'Skills', 'Journal', 'Skills', 'Map', 'Gear', 'Settings', 'Journal'].map((tab) => [tab, 'strip']);
  ways.push(['Menu', 'menu'], ['Gear', 'bag'], ['Journal', 'journal'], ['Menu', 'menu'], ['Map', 'list'], ['Journal', 'journal'], ['Skills', 'strip'], ['Gear', 'bag']);
  for (const [tab, way] of ways as [string, string][]) {
    const seen = await page.eval<{ before: number; after: number; most: number; at: number; least: number; leastAt: number }>(`(async () => {
      const castBy = (box) => / 0px 0px 0px \\d{3,}/.test(getComputedStyle(box).boxShadow) ? 0.82 : 0;
      const opacity = (e) => Number(getComputedStyle(e).opacity);
      // the share of the world's light that comes through round the window, and in the place the window takes
      const light = () => {
        const dim = /brightness\\(([\\d.]+)\\)/.exec(getComputedStyle(document.querySelector('#game canvas')).filter);
        const through = dim ? Number(dim[1]) : 1;
        const box = [...document.querySelectorAll('#ui > .panel-layer > .ui-window')].pop();
        if (!box) return [through, through];
        const r = box.getBoundingClientRect();
        const full = r.width >= innerWidth - 1 && r.height >= innerHeight - 80;
        let round = through * (1 - opacity(box) * (full ? 1 : castBy(box)));
        let inside = through * (1 - opacity(box));
        for (const s of document.querySelectorAll('#ui > .panel-layer > .wm-shade')) {
          const left = 1 - 0.82 * opacity(s);
          round *= left;
          if (s.classList.contains('wm-shade-out')) inside *= left;
        }
        return [round, full ? round : inside];
      };
      const [before] = light();
      const way = ${JSON.stringify(way)};
      if (way === 'strip' || way === 'list') {
        const entry = [...document.querySelectorAll(way === 'strip' ? '#ui .window-menu:not([hidden]) .window-entry' : '#ui .menu-list button')].find((b) => b.textContent === ${JSON.stringify(tab)});
        if (!entry || entry.disabled) throw new Error('no entry ${tab}');
        entry.click();
      } else __game.ui.handle(way);
      await Promise.resolve();
      light();
      const moving = document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
      for (const a of moving) a.pause();
      let most = 0, at = 0, after = 0, least = 1, leastAt = 0;
      for (let t = 0; t <= 400; t += 10) {
        for (const a of moving) a.currentTime = t;
        const now = light();
        after = now[0];
        const box = [...document.querySelectorAll('#ui > .panel-layer > .ui-window')].pop();
        const there = box && box.getBoundingClientRect().width > 0 ? opacity(box) : 0;
        if (there < least) { least = there; leastAt = t; }
        if (Math.max(...now) > most) { most = Math.max(...now); at = t; }
      }
      for (const a of moving) a.finish();
      return { before, after, most, at, least, leastAt };
    })()`);
    const share = (v: number): string => `${(100 * v).toFixed(0)}%`;
    if (seen.most > Math.max(seen.before, seen.after) + 0.01) {
      throw new Error(`to ${tab} by ${way}: ${share(seen.most)} of the world's light comes through ${seen.at} ms into the change, ${share(seen.before)} before it and ${share(seen.after)} after`);
    }
    if (seen.least < 1) throw new Error(`to ${tab} by ${way}: the new window stands at ${share(seen.least)} ${seen.leastAt} ms into the change, and the old one is gone`);
    // taken off by a timer, which a slow machine runs late
    await page.waitFor(`document.querySelectorAll('.wm-shade').length === 0`, `the shade of the change to ${tab} to go`, 10_000);
    await sleep(400);
    const rest = await page.eval<{ canvas: string; shade: number; left: number }>(`(() => {
      const box = [...document.querySelectorAll('#ui > .panel-layer > .ui-window')].pop();
      const cast = / ([\\d.]+)\\) 0px 0px 0px \\d{3,}/.exec(getComputedStyle(box).boxShadow);
      return { canvas: getComputedStyle(document.querySelector('#game canvas')).filter, shade: cast ? Number(cast[1]) : 0, left: document.querySelectorAll('.wm-shade').length };
    })()`);
    const own = LIGHT_AT_REST[tab]!;
    if (rest.canvas !== own.canvas || Math.abs(rest.shade - own.shade) > 0.005 || rest.left > 0) {
      throw new Error(`${tab} at rest: the canvas wears ${rest.canvas} and the window's shade is ${rest.shade}, not ${own.canvas} and ${own.shade}; ${rest.left} shades of the change are left`);
    }
  }
  console.log('hud: the world stays back from tab to tab, and each window holds it back as much as it always did');
  await page.eval('__game.ui.closeAll()');
  // the window fades out first, and a timer takes it off
  await page.waitFor(`getComputedStyle(document.querySelector('#game canvas')).filter === 'none'`, 'the world to stand in its own light with the last window closed', 10_000);
}

/** The laptops whose first level window hid its sixth row and its button below the fold. */
const LAPTOPS: [number, number][] = [[1366, 768], [1280, 800]];

/** The level window as it stands, scrolled to its top. */
interface LevelLook {
  /** how far its body must scroll before each row shows whole, in the order of the rows, then the button that closes it */
  rows: number[];
  button: number;
  /** the closing button's bottom edge and the window's height, in CSS px */
  bottom: number;
  view: number;
  /** the smallest text of the window, and the smallest side of a row or a button */
  text: number;
  tap: number;
  /** rows and texts cut or wider than their box */
  cut: string[];
}

const LEVEL_LOOK = `(() => {
  const body = document.querySelector('.levelup-body');
  body.scrollTop = 0;
  const fold = Math.min(body.getBoundingClientRect().bottom, innerHeight);
  const below = (el) => Math.max(0, Math.round(el.getBoundingClientRect().bottom - fold));
  const rows = [...body.querySelectorAll('.choice')];
  const close = body.querySelector('.levelup-actions button');
  const texts = [...body.querySelectorAll('*')].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
  const boxes = [...rows, close, ...body.querySelectorAll('.choice-plus')].map((el) => el.getBoundingClientRect());
  return {
    rows: rows.map(below),
    button: below(close),
    bottom: Math.round(close.getBoundingClientRect().bottom),
    view: innerHeight,
    text: Math.min(...texts.map((el) => parseFloat(getComputedStyle(el).fontSize))),
    tap: Math.min(...boxes.flatMap((r) => [r.width, r.height])),
    cut: [body, ...rows, ...rows.flatMap((r) => [...r.children])].filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline').map((el) => el.className + ': ' + el.textContent.slice(0, 40)),
  };
})()`;

/** The window as it was in one column, to compare a phone against. */
const ONE_COLUMN = '.panel.levelup { width: min(100%, 460px) !important; } .levelup-body .choices { grid: none !important; }';

/**
 * The first choice the game offers shows whole: at each laptop size the button that closes the level window ends inside
 * the view with nothing scrolled, in the state that gives the six rows their longest texts (Luck held by the level's cap,
 * Spirit with its note, and points left to place). On the phone no row or button needs more scrolling than it does in
 * one column, and each that needs any there needs less.
 */
async function levelWindowFits(page: Page, phone: boolean): Promise<void> {
  await page.eval(`(() => {
    const { session: s, bundle: b, ui } = __game;
    ui.closeAll();
    const prof = Object.keys(b.professions).sort((x, y) => b.professions[y].name.length - b.professions[x].name.length)[0];
    s.state.player.xp[prof] = b.professions[prof].xp_levels[3] * 1000;
    s.state.player.attrs.luck = 9;
    void ui.afterEvents([{ e: 'level', profession: prof, level: 4 }]);
  })()`);
  await page.tap('.levelup-notice:not([hidden])');
  await page.waitFor(`document.querySelectorAll('.levelup .choice').length === 6 && document.querySelectorAll('.levelup .choice-note').length === 2`, 'the level window with both its notes');
  const look = async (): Promise<LevelLook> => {
    const l = await page.eval<LevelLook>(LEVEL_LOOK);
    if (l.text < 16 || l.tap < 44) throw new Error(`the level window has a text of ${l.text} px and a tap of ${l.tap} px`);
    if (l.cut.length > 0) throw new Error(`the level window cuts ${l.cut.join('; ')}`);
    return l;
  };

  if (phone) {
    const two = await look();
    await page.screenshot(join(OUT, 'level-window-phone.png'));
    await page.eval(`(() => { const el = document.createElement('style'); el.id = 'one-column'; el.textContent = ${JSON.stringify(ONE_COLUMN)}; document.head.append(el); })()`);
    const one = await look();
    await page.eval(`document.getElementById('one-column').remove()`);
    console.log(`the level window on the phone, scroll to each row and the button: ${[...two.rows, two.button].join(', ')} px, in one column ${[...one.rows, one.button].join(', ')} px`);
    const was = [...one.rows, one.button];
    const worse = [...two.rows, two.button].flatMap((px, i) => (px < was[i]! || (px === 0 && was[i] === 0) ? [] : [`${i < 6 ? `row ${i + 1}` : 'the button'}: ${px} px, was ${was[i]}`]));
    if (worse.length > 0) throw new Error(`the level window on the phone does not scroll less: ${worse.join('; ')}`);
  } else {
    const hidden: string[] = [];
    for (const [width, height] of LAPTOPS) {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await page.waitFor(`innerWidth === ${width} && innerHeight === ${height}`, `the page at ${width} x ${height}`);
      const l = await look();
      console.log(`the level window at ${width} x ${height}: its button ends at ${l.bottom} of ${l.view} px, ${l.button} px below the fold`);
      await page.screenshot(join(OUT, `level-window-${width}x${height}.png`));
      if (l.button > 0 || l.bottom > l.view || l.rows.some((px) => px > 0)) hidden.push(`${width} x ${height}: the button ends at ${l.bottom} px, ${l.button} px below the fold, the rows ${l.rows.join(', ')}`);
    }
    if (hidden.length > 0) throw new Error(`the level window does not fit: ${hidden.join('; ')}`);
  }
}

async function main(): Promise<void> {
  const remote = process.env.E2E_URL;
  if (!remote && !existsSync(join(DIST, 'index.html'))) throw new Error('no game/dist: run "pnpm build" first');
  mkdirSync(OUT, { recursive: true });
  const local = remote ? null : await serve();
  const browser = await Browser.launch();
  try {
    for (const [name, viewport] of [
      ['phone', PHONE],
      ['desktop', { width: 1440, height: 900, mobile: false }],
    ] as [string, Viewport][]) {
      const page = await browser.newPage(viewport);
      try {
        await run(page, remote ?? local?.url ?? '', viewport.mobile);
      } catch (error) {
        await page.screenshot(join(OUT, `hud-${name}-failed.png`)).catch(() => undefined);
        throw new Error(`${name}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
      } finally {
        page.close();
      }
      console.log(`hud: ${name} passed`);
    }
  } finally {
    await browser.close();
    local?.server.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
