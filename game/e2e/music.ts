/**
 * Proves the music by state in a real browser (audio/state.ts, audio/pieces-player.ts): no music file is fetched
 * on the title screen or the race cards (the synth plays the routine there, after the first tap); once the session
 * starts the routine's file is fetched and takes over; the Settings window's switch flips the music to the synth
 * and back without a reload; after dark outside the town the night piece comes, and its file only then. No page
 * error on the way. Every check waits on a condition. While the music is switched off (audio/music-on.ts) it proves
 * the switch instead: awake and after dark no piece plays, no file is fetched and the Settings window has no Music row.
 */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MUSIC_ON } from '../src/audio/music-on';
import { Browser, sleep, type Page } from './cdp';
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
  '.ogg': 'audio/ogg',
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

/** The music files the page has asked the network for, by name. */
const MUSIC_FETCHED = `performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.includes('/music/')).map((n) => n.split('/').pop())`;
const SOUND = '__game.sound.state()';

interface Sound {
  song: string | null;
  source: 'real' | 'synth';
  playing: { state: string; source: string } | null;
  fetched: string[];
}

/** The switch is off: awake and after dark no piece plays and no file is fetched, and the Settings window has no Music row. */
async function silent(page: Page): Promise<void> {
  const quiet = async (when: string): Promise<void> => {
    await sleep(2000);
    const now = await page.eval<Sound>(SOUND);
    const files = await page.eval<string[]>(MUSIC_FETCHED);
    if (now.playing !== null || now.fetched.length > 0 || files.length > 0) throw new Error(`music ${when} with the switch off: ${JSON.stringify({ playing: now.playing, fetched: now.fetched, files })}`);
    console.log(`music: off, nothing playing or fetched ${when}`);
  };
  await page.tap('.title-screen button', 'Wake up');
  await page.waitFor('!!window.__game.session && window.__game.session.started', 'the character to wake', 10_000);
  await page.eval(carveIn('Tess'));
  await page.eval(TAKE_GROUND);
  await page.waitFor(`${SOUND}.song === 'valley'`, 'the valley to ask for its routine', 10_000);
  await quiet('awake');
  await readBoxes(page);
  await page.eval(`__game.ui.handle('menu')`);
  await page.tap('.menu-list button', 'Settings');
  await page.waitFor(`!!document.querySelector('.set-seg')`, 'the Settings window', 5_000);
  if (await page.eval<boolean>(`!!document.querySelector('.set-seg[aria-label="Music"]')`)) throw new Error('the Settings window has a Music row with the switch off');
  await page.press('Escape');
  console.log('music: off, no Music row in Settings');
  await toNight(page);
  await quiet('after dark');
}

/** The opening's boxes are read through: the menu opens over an empty screen. */
async function readBoxes(page: Page): Promise<void> {
  for (let presses = 0; ; presses++) {
    if (await page.eval<boolean>('__game.ui.layers.length === 0')) return;
    if (presses > 80) throw new Error('the opening\'s boxes did not close');
    await page.press('Enter');
    await sleep(150);
  }
}

/** Sets the clock to 22:00, outside the town, and waits for the night piece to be asked for. */
async function toNight(page: Page): Promise<void> {
  if (await page.eval<boolean>(`__game.bundle.map.ground[__game.session.state.player.at[1]][__game.session.state.player.at[0]] === '='`)) {
    throw new Error('the wake is in town: this script needs it outside');
  }
  await page.eval(`(() => {
    const s = __game.session, day = __game.bundle.params.day_length_ms, q = Math.floor(day / 2);
    let t = s.tick - ((s.tick + q) % day) + Math.round((22 / 24) * day);
    if (t < s.tick) t += day;
    s.tick = t;
  })()`);
  await page.waitFor(`${SOUND}.song === 'night'`, 'the night to ask for its piece', 10_000);
}

async function run(page: Page, url: string): Promise<void> {
  await page.goto(`${url}?debug&rich=none${seedQuery('core/west-bank')}`);
  await page.waitFor(`!!document.querySelector('.title-screen button')`, 'the title screen', 30_000);
  // the title screen: nothing of the music yet
  const before = await page.eval<string[]>(MUSIC_FETCHED);
  if (before.length > 0) throw new Error(`music fetched on the title screen: ${before.join(', ')}`);
  const title = await page.eval<Sound | null>(`window.__game.sound ? ${SOUND} : null`);
  // the world behind the title may ask for the routine already; nothing plays and nothing is fetched until a tap
  if (title && (title.playing !== null || title.fetched.length > 0)) throw new Error(`music playing on the title screen: ${JSON.stringify(title)}`);
  console.log('music: nothing fetched or playing on the title screen');

  // the first taps: the routine is asked for, on the synth, and still no file until the session starts
  await page.tap('.title-screen button', 'New game');
  const choice = await page.waitFor<string>(
    `document.querySelector('.card.race') ? 'cards' : [...document.querySelectorAll('.title-screen button')].some((b) => b.textContent.includes('Start a new game')) ? 'ask' : ''`,
    'the race cards',
  );
  if (choice === 'ask') await page.tap('.title-screen button', 'Start a new game');
  await page.tap('.card.race', 'Elf');
  if (!MUSIC_ON) {
    await silent(page);
    if (page.errors.length > 0) throw new Error(`page errors:\n${page.errors.join('\n')}`);
    return;
  }
  await page.waitFor(`${SOUND}.playing?.state === 'routine' && ${SOUND}.playing?.source === 'synth'`, 'the synth to play the routine on the race cards', 10_000);
  const atWake = await page.eval<string[]>(MUSIC_FETCHED);
  const asked = await page.eval<string[]>(`${SOUND}.fetched`);
  if (atWake.length > 0 || asked.length > 0) throw new Error(`music fetched before the session started: ${[...atWake, ...asked].join(', ')}`);
  console.log('music: 0 bytes of audio fetched before the wake');
  await page.tap('.title-screen button', 'Wake up');
  await page.waitFor('!!window.__game.session && window.__game.session.started', 'the character to wake', 10_000);
  await page.eval(carveIn('Tess'));
  await page.eval(TAKE_GROUND);
  await page.waitFor(`${SOUND}.song === 'valley' && ${SOUND}.playing?.state === 'routine' && ${SOUND}.playing?.source === 'real'`, 'the sampled routine to take over', 10_000);
  await page.waitFor(`${MUSIC_FETCHED}.includes('routine.ogg')`, 'the routine file to be fetched', 10_000);
  const first = await page.eval<Sound>(SOUND);
  if (first.source !== 'real') throw new Error(`the default source is ${first.source}, not the real instruments`);
  if (first.fetched.length !== 1) throw new Error(`fetched more than the routine at the start: ${first.fetched.join(', ')}`);
  console.log(`music: the routine asked for after the taps, from ${first.playing?.source}; fetched ${first.fetched.join(', ')}`);

  await readBoxes(page);

  // the switch in the Settings window: to the synth and back, the page never reloads
  await page.eval('window.__musicMark = 1');
  await page.eval(`__game.ui.handle('menu')`);
  await page.tap('.menu-list button', 'Settings');
  const musicOpt = (label: string) => `[...document.querySelectorAll('.set-seg[aria-label="Music"] .set-opt')].find((b) => b.textContent === '${label}')`;
  await page.waitFor(`${musicOpt('Real instruments')}?.getAttribute('aria-checked') === 'true'`, 'the Music row on the real instruments', 5_000);
  await page.tap('.set-seg[aria-label="Music"] .set-opt', 'Synth');
  await page.waitFor(`${SOUND}.source === 'synth' && ${SOUND}.playing?.source === 'synth'`, 'the synth to take the routine', 5_000);
  await page.waitFor(`${musicOpt('Synth')}?.getAttribute('aria-checked') === 'true'`, 'the row to read synth', 5_000);
  const kept = await page.eval<string | null>(`localStorage.getItem('openfold.music.1')`);
  if (!kept?.includes('synth')) throw new Error(`the choice is not kept on the device: ${kept}`);
  await page.tap('.set-seg[aria-label="Music"] .set-opt', 'Real instruments');
  await page.waitFor(`${SOUND}.source === 'real' && ${SOUND}.playing?.source === 'real'`, 'the real instruments to come back', 10_000);
  if ((await page.eval<number | undefined>('window.__musicMark')) !== 1) throw new Error('the page reloaded at the switch');
  await page.press('Escape');
  console.log('music: the switch flipped to the synth and back without a reload, and is kept on the device');

  // after dark outside the town: the night piece, and its file only now
  await toNight(page);
  await page.waitFor(`${SOUND}.song === 'night' && ${SOUND}.playing?.state === 'night'`, 'the night piece outside the town after dark', 10_000);
  await page.waitFor(`${MUSIC_FETCHED}.includes('night.ogg')`, 'the night file to be fetched', 10_000);
  console.log(`music: the night piece came outside the town after dark; fetched ${(await page.eval<Sound>(SOUND)).fetched.join(', ')}`);

  const bytes = await page.eval<{ name: string; bytes: number }[]>(`performance.getEntriesByType('resource').filter((e) => e.name.includes('/music/')).map((e) => ({ name: e.name.split('/').pop(), bytes: e.encodedBodySize }))`);
  console.log(`music: fetched after play began: ${bytes.map((b) => `${b.name} ${b.bytes} B`).join(', ')}`);
  if (page.errors.length > 0) throw new Error(`page errors:\n${page.errors.join('\n')}`);
}

async function main(): Promise<void> {
  const remote = process.env.E2E_URL;
  if (!remote && !existsSync(join(DIST, 'index.html'))) throw new Error('no game/dist: run "pnpm build" first');
  mkdirSync(OUT, { recursive: true });
  const local = remote ? null : await serve();
  const browser = await Browser.launch();
  // on its side: upright, the orientation card covers the title and nothing under it takes a tap
  const page = await browser.newPage(PHONE);
  try {
    await run(page, remote ?? local?.url ?? '');
    console.log('music: passed');
  } catch (error) {
    await page.screenshot(join(OUT, 'music-failed.png')).catch(() => undefined);
    throw error;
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
