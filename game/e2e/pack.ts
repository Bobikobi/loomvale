/**
 * Proves the scattered finds in a real browser, on a phone on its side, 844 by 390 CSS px (G33 and G81):
 *
 * - a player on an outing that carries five berries jumps off a four-level drop (death by G33; one digit of the height layer is raised
 *   in the page, as jump.ts does, and the outing is set down in the page: the e2e proves the client's part, the kernel's own tests prove
 *   the gathering);
 * - the box after the fall says "You died." and "Your pack lies where you died.", and the bag has lost the berries;
 * - the finds scatter around the tile where the body fell, and the figure walks back into reach;
 * - tapping one berry leaves the other four in place. Each remaining berry takes a tap, or a press of A where a finger cannot reach it
 *   (under the HUD bar or the stick's zone).
 *
 * Every check waits on a condition, never on a fixed time. The screenshots go to the out-dir (default .scratch/e2e).
 */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { T } from '../src/config';
import { Browser, type Page } from './cdp';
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

/** Row 6, raised in the page to level 4, so a jump left from it drops four levels onto (21, 6): death. */
const DEEP: [number, number] = [22, 6];
const BERRY = 'core/berry';
const COUNT = 5;

function serve(): Promise<{ server: Server; url: string }> {
  return new Promise((ok, reject) => {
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
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      ok({ server, url: `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/` });
    });
  });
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
  await page.eval(carveIn('Tess'));
  await page.eval(TAKE_GROUND);
  for (let i = 0; i < 12; i++) {
    if (!(await page.eval<boolean>(`!!document.querySelector('#ui > .layer')`))) break;
    await page.tap('.tbtn.a');
    await page.waitFor(`true`, 'a frame');
  }
  await page.waitFor(`!document.querySelector('#ui > .layer')`, 'the waking lines to close', 15_000);
}

/** The player set down on a tile, facing a way, the scene told (the walk's own hand-over, as the other scripts use). */
const place = (at: readonly number[], facing: string): string => `(() => { const g = window.__game, s = g.session; s.pos = [${at[0]}, ${at[1]}]; s.state.player.at = [${at[0]}, ${at[1]}]; s.facing = ${JSON.stringify(facing)}; g.world.bind(s); })()`;
const toasts = `(document.querySelector('.toasts')?.textContent ?? '')`;

async function main(): Promise<void> {
  const remote = process.env.E2E_URL;
  if (!remote && !existsSync(join(DIST, 'index.html'))) throw new Error('no game/dist: run "pnpm build" first');
  mkdirSync(OUT, { recursive: true });
  const local = remote ? null : await serve();
  const browser = await Browser.launch();
  const page = await browser.newPage(PHONE);
  const player = `window.__game.session.state.player`;
  try {
    await page.goto(`${remote ?? local?.url ?? ''}?debug&rich=none${seedQuery('core/west-bank')}`);
    await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 30_000);
    await start(page);

    // The outing brought five berries (the page's own state, as jump.ts raises the ledge).
    await page.eval(`(() => {
      const p = ${player};
      p.bag[${JSON.stringify(BERRY)}] = (p.bag[${JSON.stringify(BERRY)}] ?? 0) + ${COUNT};
      p.outing = { gained: { [${JSON.stringify(BERRY)}]: ${COUNT} }, solved: [], visited: [] };
    })()`);
    const berries0 = await page.eval<number>(`${player}.bag[${JSON.stringify(BERRY)}]`);

    // the drop of four levels, after the first minute
    await page.waitFor(`window.__game.session.tick >= 60000`, 'the first minute to pass', 60_000);
    const ledge = await page.eval<string>(`(() => {
      const rows = window.__game.bundle.map.levels;
      const y = ${DEEP[1]}, x = ${DEEP[0]};
      const was = rows[y];
      rows[y] = rows[y].slice(0, x) + '4' + rows[y].slice(x + 1);
      return was;
    })()`);
    await page.eval(place(DEEP, 'left'));
    await page.waitFor(`window.__game.session.tick >= ${player}.busyUntil`, 'the breath for a jump', 5000);
    await page.tap('.tbtn.jump');
    await page.waitFor(`window.__game.world.falling === true`, 'the fall-down to begin', 5000);
    await page.waitFor(`window.__game.world.falling === false && !window.__game.world.hop && !window.__game.world.hopAsked`, 'the fall-down to end and the player to wake', 30_000);

    // the box's words, read line by line with A as the stone's lines are
    const said: string[] = [];
    // a line is read once it is typed (its arrow shows): the box types 70 characters a second and a tap on a typing line only finishes it, so a read of half a line
    // ("Your pac") taken beside a slow tap lost the line, or the tap came after the last line was typed and closed the box (develop red, 06.12, jump-phone)
    for (let i = 0; i < 8 && (await page.eval<boolean>(`!!document.querySelector('.dialog')`)); i++) {
      await page.waitFor(`(() => { const d = document.querySelector('.dialog'); return !d || !d.querySelector('.dialog-arrow')?.hidden; })()`, 'the line to be typed', 10_000);
      said.push(await page.eval<string>(`document.querySelector('.dialog .dialog-text')?.textContent ?? ''`));
      if (i === 0) await page.screenshot(join(OUT, 'pack-box.png'));
      await page.tap('.tbtn.a');
      await page.waitFor(`true`, 'a frame');
    }
    await page.waitFor(`!document.querySelector('.dialog')`, 'the wake lines to close', 10_000);
    const all = said.join(' | ');
    if (!all.includes('You died.')) throw new Error(`the box after the fall never said "You died.": ${all}`);
    if (!all.includes('Your pack lies where you died.')) throw new Error(`the box after the fall never said "Your pack lies where you died.": ${all}`);
    console.log(`pack: the box said "You died." and "Your pack lies where you died."`);

    // the kernel holds the pack where the body fell, with the berries; the bag has lost them
    const lying = await page.eval<{ id: number; at: [number, number]; items: Record<string, number> }[]>(`${player}.packs ?? []`);
    if (lying.length !== 1) throw new Error(`the fall left ${lying.length} packs, not one`);
    const pack = lying[0]!;
    if (pack.items[BERRY] !== COUNT || Object.keys(pack.items).length !== 1) throw new Error(`the pack holds ${JSON.stringify(pack.items)}, expected ${COUNT} berries`);
    if (Math.abs(pack.at[0] - DEEP[0]) > 1 || Math.abs(pack.at[1] - DEEP[1]) > 1) throw new Error(`the pack lies at ${pack.at.join(',')}, far from where the body fell (${DEEP.join(',')})`);
    const berries1 = await page.eval<number>(`${player}.bag[${JSON.stringify(BERRY)}] ?? 0`);
    if (berries1 !== berries0 - COUNT) throw new Error(`the bag holds ${berries1} berries after the fall, expected ${berries0 - COUNT}`);
    const drops = `window.__game.world.packs.items.filter((drop) => drop.pack === ${pack.id})`;
    const burst = `window.__game.world.packs.shown.get(${pack.id})`;
    await page.waitFor(`${burst}?.burstAt !== undefined && ${drops}.length === ${COUNT}
      && [...${burst}.drops.values()].every(({ motion, image }) => !motion && image?.texture.key === window.__game.bundle.items[${JSON.stringify(BERRY)}].sprite)`,
    'the fountain to settle into five berry pictures', 5000);

    // the raised ledge was only the road to the fall: the ground is put back, so the pack is seen on the valley as it is
    await page.eval(`window.__game.bundle.map.levels[${DEEP[1]}] = ${JSON.stringify(ledge)}`);
    // The figure starts one tile west (the woken town is across the valley) and walks the rest. Two west is the founder's statue, a solid
    // prop: a figure set down on a closed tile cannot walk out of it once the round foot meets round blockers (#1406), and no player stands there.
    await page.eval(place([pack.at[0] - 1, pack.at[1]], 'right'));
    await page.waitFor(`${drops}.length === ${COUNT}`, 'the scattered finds to be drawn', 5000);
    await page.eval(`window.__game.world.veil.setVisible(false), 0`);
    // the waits that hold the walk run at the real pace (cdp.ts waitFor, `warp: false`): under E2E_WARP the body crosses tiles
    // k times faster while the key is down, and a slow frame carried it past the pack to the standing stone beyond (develop red
    // 28.11, run 46197245327: a slow frame took the figure as far as the standing stone)
    await page.key('ArrowRight', 'keyDown');
    const inReach = `window.__game.session.pos.every((v, i) => Math.abs(v - ${JSON.stringify(pack.at)}[i]) <= 1)`;
    await page.waitFor(inReach, 'the figure to reach the fall tile or its neighbour', 10_000, false);
    await page.key('ArrowRight', 'keyUp');
    await page.waitFor(`${inReach} && window.__game.controls.vector()[0] === 0 && !window.__game.session.busy`, 'the walk to stop in reach', 5000, false);
    await page.screenshot(join(OUT, 'pack-lying.png'));

    let taps = 0, prompts = 0;
    for (let remaining = COUNT; remaining > 0; remaining--) {
      // a take keeps the hands busy for a moment, and a tap on a find while they are is not taken (the scene's canControl)
      await page.waitFor(`window.__game.session.tick >= ${player}.busyUntil && !window.__game.session.busy`, 'the hands to be free for the next find', 5000);
      // The first find whose spot on the screen is the game's canvas itself: on a phone a find can lie under the HUD bar or under the stick's
      // zone (the left of the screen), where a finger presses those and not the find. Such a find is taken with the A prompt from the pack's tile.
      const screen = await page.eval<{ x: number; y: number } | null>(`(() => {
        const c = window.__game.world.cameras.main;
        const canvas = document.querySelector('canvas');
        const r = canvas.getBoundingClientRect();
        for (const drop of ${drops}) {
          const p = c.matrixCombined.transformPoint(drop.x * ${T}, drop.y * ${T});
          const x = r.left + p.x * r.width / canvas.width, y = r.top + p.y * r.height / canvas.height;
          if (x > 0 && y > 0 && x < innerWidth && y < innerHeight && document.elementFromPoint(x, y) === canvas) return { x, y };
        }
        return null;
      })()`);
      if (screen) {
        await page.tapAt(screen.x, screen.y);
        taps++;
      } else {
        // The faced tile's prompt comes first, and a searchable or the standing stone beside the fall would take the press: she faces the way
        // whose prompt is the find's.
        await page.eval(place(pack.at, 'down'));
        await page.waitFor(`(() => {
          const g = window.__game, s = g.session;
          for (const dir of ['down', 'up', 'left', 'right']) {
            s.facing = dir;
            if (g.world.target(s)?.label.startsWith('Pick up')) return true;
          }
          return false;
        })()`, 'the A prompt to offer a find', 5000);
        await page.tap('.tbtn.a');
        prompts++;
      }
      await page.waitFor(`${drops}.length === ${remaining - 1} && (${player}.packs?.[0]?.items[${JSON.stringify(BERRY)}] ?? 0) === ${remaining - 1}`,
        `one tap to leave ${remaining - 1} berries on the ground`, 5000);
    }
    await page.waitFor(`(${player}.packs ?? []).length === 0`, 'the empty pack to be removed');
    const berries2 = await page.eval<number>(`${player}.bag[${JSON.stringify(BERRY)}] ?? 0`);
    if (berries2 !== berries0) throw new Error(`the bag holds ${berries2} berries after taking the pack, not ${berries0}`);
    await page.waitFor(`${toasts}.includes('+1')`, 'the toast of taking a find', 5000);
    await page.screenshot(join(OUT, 'pack-taken.png'));
    console.log(`pack: ${taps} taps and ${prompts} presses of A picked up five berries, one each (${berries2} berries in the bag)`);

    if (page.errors.length > 0) throw new Error(`page errors:\n${page.errors.join('\n')}`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    await page.screenshot(join(OUT, 'pack-failed.png')).catch(() => undefined);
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
