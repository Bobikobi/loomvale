/**
 * Proves the south-bank stealth beat in a real phone-sized browser. The
 * opening has its own broad Player harness; this focused run stays small and
 * drives the same page API over CDP without changing opening.ts.
 */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Browser, sleep, type Page } from './cdp';
import { moonreedCrossingWindow } from './stealth-window';
import { PHONE } from './viewports';
import { TAKE_GROUND, carveIn, seedQuery } from './wakes';
import { FreeWalk, VEC, type Dir } from './walk';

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

interface State {
  pos: [number, number];
  moving: boolean;
  busy: boolean;
  blocking: boolean;
}
interface Plan {
  path: Dir[];
}
interface Predator {
  at: [number, number];
  heading: [number, number];
  seesPlayer: boolean;
}
interface Health {
  hp: number;
  falls: number;
  movedAt: number;
  since: number | null;
}

const IN_PAGE = `
window.__stealth = (() => {
  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const g = () => window.__game;
  return {
    state() {
      const s = g().session;
      return { pos: [...s.pos], moving: !!g().world.body.moving, busy: s.busy, blocking: g().ui.blocking };
    },
    setHour(h) {
      const s = g().session, day = g().bundle.params.day_length_ms, q = Math.floor(day / 2);
      let t = s.tick - ((s.tick + q) % day) + Math.round((h / 24) * day);
      if (t < s.tick) t += day;
      s.tick = t;
    },
    prepare() {
      const s = g().session, params = g().bundle.params;
      s.state.player.quests['core/herbs-for-pell'] = 'done';
      s.state.player.quests['core/the-night-arch'] = 'done';
      s.state.player.camp = ['core/campfire'];
      if (!s.state.player.restored.includes('core/old-bridge')) s.state.player.restored.push('core/old-bridge');
      // Health far above anything the chase leg can bite away, so the run home
      // never races a fall (nothing clamps it to the cap; eating would).
      const cap = (params.hp_cap + params.per_point.stamina * s.state.player.attrs.stamina) * 1000;
      s.state.player.hp = 10 * cap;
      s.met.add('core/trader');
      // beside Pell's stall, read from the map's slot: a task is taken from its giver's side (the kernel's accept)
      const stall = g().bundle.map.slots.find((sl) => sl.id === 'core/trader-stall');
      const ways = [[0, 1, 'up'], [-1, 0, 'right'], [1, 0, 'left'], [0, -1, 'down']];
      const [dx, dy, face] = ways.find(([dx, dy]) => g().world.canWalk(s, stall.x + dx, stall.y + dy)) ?? ways[0];
      s.pos = [stall.x + dx, stall.y + dy];
      s.state.player.at = [stall.x + dx, stall.y + dy];
      s.facing = face;
      g().world.bind(s);
      return { cap, bite: Math.floor((cap * params.hazard.predator.bite_pct) / 100) };
    },
    health() {
      const p = g().session.state.player;
      return { hp: p.hp, falls: p.falls, movedAt: p.movedAt, since: p.chase ? p.chase.since : null };
    },
    moveTo(x, y) {
      const s = g().session;
      s.pos = [x, y];
      s.state.player.at = [x, y];
      g().world.bind(s);
    },
    predator(at, tick) { return g().world.predator('core/bank-wolf', at, tick); },
    /** Whether the wolf leaves a tile unseen from \`from\` to \`to\` ms ahead of the clock, read frame by frame (its round is the clock's). */
    clear(x, y, from, to) {
      const t = g().session.tick;
      for (let k = from; k < to; k += 16) if (g().world.predator('core/bank-wolf', [x, y], t + k).seesPlayer) return false;
      return !g().world.predator('core/bank-wolf', [x, y], t + to).seesPlayer;
    },
    cover(x, y) {
      return g().bundle.map.props.some((p) => p.cover === true && x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h);
    },
    node() {
      return Object.entries(g().bundle.instances).filter(([, n]) => n.source === 'core/moon-reeds')
        .map(([id, n]) => ({ id, x: n.x, y: n.y }))[0];
    },
    plan(x0, y0) {
      const s = g().session, w = g().world;
      const start = s.pos[0] + ',' + s.pos[1], goal = x0 + ',' + y0;
      const prev = new Map([[start, null]]), queue = [[s.pos[0], s.pos[1]]];
      while (queue.length) {
        const [x, y] = queue.shift(), k = x + ',' + y;
        if (k === goal) {
          const path = [];
          for (let cur = k; prev.get(cur); cur = prev.get(cur)[0]) path.unshift(prev.get(cur)[1]);
          return { path };
        }
        for (const [d, [dx, dy]] of Object.entries(DIRS)) {
          const nx = x + dx, ny = y + dy, nk = nx + ',' + ny;
          if (prev.has(nk) || !w.canWalk(s, nx, ny, [x, y])) continue;
          prev.set(nk, [k, d]);
          queue.push([nx, ny]);
        }
      }
      return null;
    },
  };
})();
true`;

class StealthPlayer {
  private shot = 0;
  /** the free walk: the input is held until the feet stand on a tile, not pressed a tile at a time (NEXT 22 d) */
  private readonly walk: FreeWalk;

  constructor(readonly page: Page) {
    this.walk = new FreeWalk(page, false);
  }

  state(): Promise<State> {
    return this.page.eval<State>('__stealth.state()');
  }

  async snap(label: string): Promise<void> {
    this.shot++;
    await this.page.screenshot(join(OUT, `stealth-${String(this.shot).padStart(2, '0')}-${label}.png`));
  }

  async clearPlainDialog(): Promise<void> {
    for (let i = 0; i < 20; i++) {
      const dialog = await this.page.eval<{ open: boolean; options: string[] }>(`(() => {
        const d = document.querySelector('#ui .dialog');
        return { open: !!d, options: d ? [...d.querySelectorAll('#ui .dialog-options button')].map((b) => b.textContent ?? '') : [] };
      })()`);
      if (!dialog.open) return;
      if (dialog.options.length > 0) throw new Error(`unexpected dialogue choice: ${dialog.options.join(' | ')}`);
      await this.page.press('Enter');
      await sleep(80);
    }
    throw new Error('plain dialogue did not close');
  }

  async choose(label: string): Promise<void> {
    for (let i = 0; i < 40; i++) {
      const options = await this.page.eval<string[]>(`(() => {
        const d = document.querySelector('#ui .dialog');
        return d ? [...d.querySelectorAll('#ui .dialog-options button')].map((b) => b.textContent ?? '') : [];
      })()`);
      const found = options.find((option) => option.includes(label));
      if (found) {
        await this.page.tap('#ui .dialog-options button', label);
        return;
      }
      if (await this.page.eval<boolean>('!!document.querySelector("#ui .dialog")')) await this.page.press('Enter');
      await sleep(100);
    }
    throw new Error(`dialogue never offered "${label}"`);
  }

  /** One tile in a direction, holding the input until the feet stand on it and letting go there (NEXT 22 d). */
  async step(dir: Dir): Promise<State['pos']> {
    await this.page.waitFor('!__stealth.state().busy && !__stealth.state().moving', 'the player to stand still', 10_000);
    if (await this.page.eval<boolean>('!!document.querySelector("#ui .dialog")')) await this.clearPlainDialog();
    const before = await this.state();
    const want = [before.pos[0] + VEC[dir][0], before.pos[1] + VEC[dir][1]];
    // a box can open by itself under a walk here (a task done): it holds the body where it stands, so it is
    // tapped away and the step is taken again, twice at most
    for (let attempt = 0; attempt < 3; attempt++) {
      await this.walk.holdTo(want, `the ${dir} tile from ${before.pos.join(',')}`);
      const after = await this.state();
      if (after.pos[0] !== before.pos[0] || after.pos[1] !== before.pos[1]) return after.pos;
      if (await this.walk.closeBox()) continue;
      break;
    }
    const why = await this.page.eval(`(() => { const g = window.__game, b = g.world.body, s = g.session;
      return { feet: [b.x, b.y], tile: b.tile(), open: g.world.canWalk(s, ${want[0]}, ${want[1]}), paused: s.pauses, busy: s.busy, blocking: g.ui.blocking,
        layers: [...document.querySelectorAll('#ui > .layer')].map((e) => e.className) }; })()`);
    throw new Error(`${dir} step was blocked at ${before.pos.join(',')}: ${JSON.stringify(why)}`);
  }

  async walkTo(x: number, y: number, what: string): Promise<void> {
    const plan = await this.page.eval<Plan | null>(`__stealth.plan(${x}, ${y})`);
    if (!plan) throw new Error(`no route to ${what} at ${x},${y}`);
    for (const dir of plan.path) await this.step(dir);
    const at = (await this.state()).pos;
    if (at[0] !== x || at[1] !== y) throw new Error(`walk to ${what} ended at ${at.join(',')}`);
  }

  /** The moonreed is picked by itself after the press: the player only watches it come home (QUARRYING 10). */
  async watchWork(): Promise<void> {
    await this.page.waitFor('__game.world.working', 'the moonreed work to start by itself', 3000, false);
    await this.page.waitFor('!__game.world.working && !__stealth.state().busy && !__stealth.state().blocking', 'the moonreed gather to finish', 20_000, false);
  }

}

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

async function run(page: Page, url: string): Promise<void> {
  const me = new StealthPlayer(page);
  await page.goto(`${url}?debug&rich=none${seedQuery('core/west-bank')}`);
  await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 30_000);
  await page.eval(IN_PAGE);
  await start(page);
  await me.clearPlainDialog();

  // The earlier quest and camp are setup; the stealth quest itself is accepted through Pell.
  const health = await page.eval<{ cap: number; bite: number }>('__stealth.prepare()');
  await page.eval(`void __game.ui.talk('core/trader')`);
  await me.choose('The south bank');
  await me.choose('I will do it');
  await page.waitFor(`__game.session.state.player.quests['core/the-south-bank'] === 'active'`, 'Pell to give the south-bank quest');
  await page.waitFor('!__game.ui.blocking', 'Pell dialogue to close');

  // From the built camp to the reeds before dark: the bank wolf sleeps on its den by day, and the painted bank has no covered
  // road, so the approach is made while it sleeps (as the kernel flow, game/test/stealth-flow.test.ts). The deep reeds (10,32)
  // touch no tile of its ring (11,28 to 14,30): only their cover keeps the player out of its eyes. Then the night falls.
  await page.eval('__stealth.moveTo(13, 18); __stealth.setHour(19)');
  await me.walkTo(10, 32, 'the deep reeds');
  if (!(await page.eval<boolean>('__stealth.cover(10, 32)'))) throw new Error('the deep reeds at 10,32 are not cover');
  await page.eval('__stealth.setHour(21)');
  // dark out in the wild lights the torch and opens no box (ui.ts lightAtNight, G31)
  await page.waitFor('__game.world.lanternFor > __game.session.tick', 'the torch lit at dark', 5000);
  if (await page.eval<boolean>(`!!document.querySelector('#ui .dialog')`)) throw new Error('a box opened when dark came');
  await page.waitFor(`(() => { const p = __stealth.predator(); return !!p && !!p.heading && (p.heading[0] !== 0 || p.heading[1] !== 0); })()`, 'the wolf on its round', 30_000);
  if (await page.eval<boolean>('!!__game.session.state.player.chase')) throw new Error('the wolf began a chase on the approach');

  // The threat telegraph's near beat, muted (NEXT.md 12 c): near the wolf the prowl is asked for, and nothing leaves
  // the speakers; from here on every visual cue is checked with the sound off.
  await page.eval('__game.sound.setMuted(true)');
  const prowl = await page.waitFor<number>('(() => { const st = __game.sound.state(); return st.beds.prowl > 0 ? st.beds.prowl : 0; })()', 'the prowl near the wolf', 5000);
  await sleep(300);
  const level = await page.eval<number>('__game.sound.level()');
  console.log(`telegraph: prowl asked at ${prowl.toFixed(3)} beside the moon bank, muted output ${level}`);
  if (level !== 0) throw new Error(`muted, the output is ${level}, not 0`);

  await me.snap('in-cover');
  // Read the scene's current keyboard walk pace while still in the deep reeds.
  const { stepMs, gatherMs, node } = await page.eval<{ stepMs: number; gatherMs: number; node: { x: number; y: number } }>(
    `({ stepMs: __game.world.paceMs, gatherMs: __game.bundle.resources['core/moon-reeds'].active_ms, node: __stealth.node() })`,
  );
  // the scene sets its pace on the first step, so it is known here after the walk into cover
  if (!(stepMs > 0) || !(gatherMs > 0)) throw new Error(`no walk pace or gather time to plan the crossing: ${stepMs}, ${gatherMs}`);
  const { approachMs, from, to } = moonreedCrossingWindow(stepMs, gatherMs);
  // The wolf can see the near reeds when it passes next to them. Move there only when they stay clear
  // through the crossing and the open tile will be clear by the time the approach finishes.
  await page.waitFor<boolean>(
    `__stealth.clear(10, 31, 0, ${approachMs + to}) && __stealth.clear(10, 30, ${approachMs + from}, ${approachMs + to})`,
    'the wolf to pass the reeds going north', 30_000, false,
  );
  await me.step('up');
  // Use the first part of the clear interval, including the poll itself and the return into cover.
  const windowTick = await page.waitFor<number>(
    `__stealth.clear(10, 30, ${from}, ${to}) && __stealth.clear(10, 31, ${from}, ${to}) && __game.session.tick`,
    'the wolf eyes to face away', 30_000, false,
  );
  const at = await me.step('up');
  if (Math.max(Math.abs(node.x - at[0]), Math.abs(node.y - at[1])) !== 1) throw new Error(`moonreed ${node.x},${node.y} is not beside the crossing at ${at.join(',')}`);
  await page.press('Enter');
  await me.watchWork();
  // Back into the reeds the moment the gather ends, with the notice still up.
  const back = await me.step('down');
  if (back[0] !== 10 || back[1] !== 31) throw new Error(`the moonreed crossing ended outside the reeds at ${back.join(',')}`);
  const { chase, backTick } = await page.eval<{ chase: { since: number } | null; backTick: number }>(
    '({ chase: __game.session.state.player.chase, backTick: __game.session.tick })',
  );
  if (chase) {
    const wolf = await page.eval(`__stealth.predator([10, 30], ${chase.since})`);
    throw new Error(`the moonreed crossing started a chase: ${JSON.stringify({ windowTick, backTick, chase, wolfThen: wolf })}`);
  }
  if ((await page.eval<number>(`__game.session.state.player.bag['core/moonreed'] ?? 0`)) < 1) throw new Error('the moonreed is not in the bag');
  await page.waitFor('!!document.querySelector(".levelup-notice:not([hidden])") && !__stealth.state().blocking', 'the level-up notice back in cover', 3000);
  await me.snap('moonreed');

  // From cover, as soon as the same open tile enters the real sight
  // predicate, step into it and let the ordinary move report start the chase.
  await page.waitFor<Predator>(`(() => {
    const p = __stealth.predator([10, 30]);
    return p && p.seesPlayer ? p : null;
  })()`, 'the open tile to enter the wolf cone', 30_000).catch(async (error: unknown) => {
    const debug = await page.eval(`(() => { const s = __game.session; return { tick: s.tick, paused: s.paused, state: __stealth.state(), wolf: __stealth.predator(), target: __stealth.predator([10, 30]), chase: s.state.player.chase }; })()`);
    throw new Error(`${error instanceof Error ? error.message : error}: ${JSON.stringify(debug)}`);
  });
  const before = await page.eval<Health>('__stealth.health()');
  // count the predator's hurts the kernel tells, and the meter's reactions to them
  await page.eval(`(() => {
    window.__bites = { hurts: 0, hits: 0 };
    __game.session.on('events', (es) => { for (const e of es) if (e.e === 'hurt' && e.by === 'predator') window.__bites.hurts++; });
    const meter = document.querySelector('.meter');
    new MutationObserver((ms) => { for (const m of ms) if (m.attributeName === 'data-hit' && meter.hasAttribute('data-hit')) window.__bites.hits++; })
      .observe(meter, { attributes: true, attributeFilter: ['data-hit'] });
    // the "!" lasts 1.2 game s, and the clock runs fast while a script waits: it is watched every frame
    window.__bang = false;
    const watch = () => { if (__game.world.bang.visible) window.__bang = true; requestAnimationFrame(watch); };
    watch();
  })()`);
  await me.step('up');
  await page.waitFor('!!__game.session.state.player.chase', 'the wolf chase to start', 3000);
  await page.waitFor('window.__bang', 'muted, the "!" over the wolf at the chase', 3000);
  const chased = await page.eval<Health>('__stealth.health()');
  const chasedAt = Date.now();
  await me.snap('chase');

  await me.walkTo(13, 18, 'the safe camp');
  const wallMs = Date.now() - chasedAt;
  if (await page.eval<boolean>('!!__game.session.state.player.chase')) throw new Error('the chase did not end in the camp');
  const home = await page.eval<Health>('__stealth.health()');
  console.log(
    `stealth chase: camp reached ${home.movedAt - (chased.since ?? home.movedAt)} game ms after the chase began (${wallMs} ms wall), ` +
      `health ${before.hp} -> ${home.hp} (a bite takes ${health.bite}, the cap is ${health.cap})`,
  );
  if (home.falls !== before.falls) throw new Error(`the chase ended in a fall: falls ${before.falls} -> ${home.falls}`);
  if (before.hp - home.hp < health.bite) throw new Error(`the chase never bit: health ${before.hp} -> ${home.hp}`);
  // one drawn bite per hurt, and the meter shows each (the telegraph's act)
  const bites = await page.eval<{ hurts: number; hits: number; drawn: number }>('({ ...window.__bites, drawn: __game.world.bites.count })');
  console.log(`telegraph: ${bites.hurts} predator hurts, ${bites.drawn} bites drawn, ${bites.hits} meter reactions`);
  if (bites.hurts < 1 || bites.drawn !== bites.hurts || bites.hits !== bites.hurts) throw new Error(`bites drawn do not match the hurts: ${JSON.stringify(bites)}`);
  await me.snap('camp-safe');
  if (page.errors.length > 0) throw new Error(`page errors:\n${page.errors.join('\n')}`);
}

async function play(browser: Browser, url: string): Promise<void> {
  const page = await browser.newPage(PHONE);
  try {
    await run(page, url);
  } catch (error) {
    await page.screenshot(join(OUT, 'stealth-failed.png')).catch(() => undefined);
    throw error;
  } finally {
    page.close();
  }
}

async function main(): Promise<void> {
  const remote = process.env.E2E_URL;
  if (!remote && !existsSync(join(DIST, 'index.html'))) throw new Error('no game/dist: run "pnpm build" first');
  mkdirSync(OUT, { recursive: true });
  const local = remote ? null : await serve();
  try {
    const browser = await Browser.launch();
    try {
      await play(browser, remote ?? local?.url ?? '');
    } finally {
      await browser.close();
    }
  } finally {
    local?.server.close();
  }
  console.log(`stealth screenshots in ${OUT}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
