/**
 * Films the three states of the windows' motion (off, a, b) with the same steps at the same times, on a stepped clock: the page's timers
 * and every CSS and Web animation are held and moved on 1/30 s a frame, so software drawing does not touch the pace. The valley behind
 * is stopped (its loop asleep), so the three clips differ in the windows alone.
 *
 *   E2E_SOFT=1 CHROME_BIN=/opt/pw-browsers/chromium npx tsx .scratch/film/film.ts <out-dir> off|a|b
 */
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { Browser, type Page } from '../../game/e2e/cdp';
import { TAKE_GROUND, carveIn, seedQuery } from '../../game/e2e/wakes';

const DIST = resolve('game/dist');
const OUT = resolve(process.argv[2]!);
const WHICH = process.argv[3]!;
const FPS = 30, SECONDS = 14.6;
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webp': 'image/webp' };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const serve = () => new Promise<{ close: () => void; url: string }>((ok) => {
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0]!)).replace(/^(\.\.[/\\])+/, '');
    let file = join(DIST, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!file.startsWith(DIST) || !existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  server.listen(0, '127.0.0.1', () => ok({ close: () => server.close(), url: `http://127.0.0.1:${(server.address() as { port: number }).port}/` }));
});

const CLOCK = `(() => {
  let now = 0, id = 1e9; const timers = new Map(); const held = new Map();
  const real = window.setTimeout.bind(window), clear = window.clearTimeout.bind(window);
  window.setTimeout = (fn, ms = 0, ...a) => { timers.set(++id, { at: now + Number(ms), fn: () => fn(...a) }); return id; };
  window.clearTimeout = (t) => { if (!timers.delete(t)) clear(t); };
  const hold = (start) => { for (const a of document.getAnimations()) if (!held.has(a)) { a.pause(); held.set(a, start); } };
  window.__step = (ms) => {
    hold(now);
    now += ms;
    for (;;) {
      let next; for (const [k, t] of timers) if (t.at <= now && (!next || t.at < next[1].at)) next = [k, t];
      if (!next) break;
      timers.delete(next[0]); next[1].fn();
    }
    for (const [a, start] of held) a.currentTime = now - start;
    hold(now);
    return new Promise((ok) => real(ok, 0));
  };
  const cur = document.createElement('div');
  cur.id = 'film-cursor';
  cur.style.cssText = 'position:fixed;left:0;top:0;width:22px;height:30px;z-index:99;pointer-events:none;transform:translate(960px,620px);background:url("data:image/svg+xml,<svg xmlns=%27http://www.w3.org/2000/svg%27 width=%2722%27 height=%2730%27><path d=%27M1 1v23l6-5 4 10 5-2-4-9h8z%27 fill=%27white%27 stroke=%27black%27 stroke-width=%271.5%27/></svg>")';
  document.body.append(cur);
  return true;
})()`;

async function main(): Promise<void> {
  mkdirSync(join(OUT, `frames-${WHICH}`), { recursive: true });
  const local = await serve();
  const browser = await Browser.launch();
  try {
    const page: Page = await browser.newPage({ width: 1920, height: 1080, mobile: false, scale: 1 });
    const send = (m: string, p: Record<string, unknown>) => (page as unknown as { send(m: string, p: unknown): Promise<unknown> }).send(m, p);
    await page.goto(`${local.url}?debug&rich=none${seedQuery('core/west-bank')}${WHICH === 'off' ? '' : `&winmotion=${WHICH}`}`);
    await page.waitFor(`!!document.querySelector('.title-screen button')`, 'title', 180_000);
    await page.tap('.title-screen button', 'New game');
    const choice = await page.waitFor<string>(`document.querySelector('.card.race') ? 'cards' : [...document.querySelectorAll('.title-screen button')].some((b) => b.textContent.includes('Start a new game')) ? 'ask' : ''`, 'cards', 60_000);
    if (choice === 'ask') await page.tap('.title-screen button', 'Start a new game');
    await page.tap('.card.race', 'Elf');
    await page.tap('.title-screen button', 'Wake up');
    await page.waitFor('!!window.__game.session && window.__game.session.started', 'wake', 180_000);
    await page.eval(carveIn('Tess'));
    await page.eval(TAKE_GROUND);
    for (let i = 0; i < 20 && (await page.eval<boolean>(`!!document.querySelector('#ui > .layer')`)); i++) { await page.press('Enter'); await sleep(400); }
    await page.waitFor(`!document.querySelector('#ui > .layer')`, 'lines', 90_000);
    // a bag with things of several grades, one of them worn
    const stocked = await page.eval<string>(`(() => {
      const b = __game.bundle, p = __game.session.state.player;
      const own = Object.entries(b.items).filter(([id]) => id.startsWith('core/'));
      const pick = (r, wear) => own.filter(([, i]) => i.rarity === r && !!i.wear === wear).map(([id]) => id);
      const bag = ['core/log', 'core/trowel', 'core/herb', 'core/old-coin', ...pick('uncommon', false).slice(0, 2), ...pick('rare', false).slice(0, 2), ...pick('uncommon', true).slice(0, 1)];
      for (const k of Object.keys(p.bag)) delete p.bag[k];
      for (const id of new Set(bag)) p.bag[id] = 1;
      p.worn = {}; p.looks = {}; p.layout = undefined;
      return JSON.stringify(Object.keys(p.bag).map((id) => id + ':' + b.items[id].rarity));
    })()`);
    console.log(stocked);
    await page.waitFor(`document.querySelectorAll('.toasts > *').length === 0`, 'toasts', 90_000);
    await sleep(1500);
    await page.eval('__game.world.game.loop.sleep()');
    await page.eval(CLOCK);

    let cursor = [960, 620];
    let move: { from: number[]; to: number[]; at: number; ms: number } | undefined;
    const centre = (sel: string, n = 0) => page.eval<number[]>(`(() => { const all = [...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => !e.closest('.wm-leaving')); const r = all[${n}].getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; })()`);
    const graded = `.panel.bagwin .bw-item:not(.r-common)`;
    const goTo = async (to: number[], now: number, ms = 450) => { move = { from: [...cursor], to, at: now, ms }; };
    const click = async () => {
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: cursor[0], y: cursor[1], button: 'left', clickCount: 1 });
    };
    const steps: [number, (t: number) => Promise<unknown>][] = [
      [600, () => page.press('KeyI')],
      [2200, async (t) => goTo(await centre(graded, 0), t)],
      [3600, async (t) => goTo(await centre(graded, 1), t)],
      [5000, async (t) => goTo(await centre(graded, 2), t)],
      [6300, () => click()],
      // away from the grid, onto the frame's foot: the card stays until a press
      [8000, async (t) => goTo([cursor[0]!, 1062], t)],
      [8600, () => click()],
      [9600, async () => { await page.eval(`window.__skills = [...document.querySelectorAll('.window-menu .window-entry')].find((b) => b.textContent === 'Skills')`); await page.press('Escape'); }],
      [10600, () => page.eval('window.__skills.click()')],
      [13700, () => page.press('Escape')],
    ];
    const marks: Record<number, string> = { 45: 'opening', 210: 'card', 390: 'skills' };
    for (let f = 0; f < FPS * SECONDS; f++) {
      const t = (f * 1000) / FPS;
      while (steps.length && steps[0]![0] <= t) await steps.shift()![1](t);
      if (move) {
        const p = Math.min(1, (t - move.at) / move.ms), e = p * p * (3 - 2 * p);
        cursor = [0, 1].map((i) => Math.round(move!.from[i]! + (move!.to[i]! - move!.from[i]!) * e));
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cursor[0], y: cursor[1] });
        await page.eval(`document.getElementById('film-cursor').style.transform = 'translate(${cursor[0]}px,${cursor[1]}px)'`);
        if (p >= 1) move = undefined;
      }
      await page.eval(`window.__step(${1000 / FPS})`);
      await page.screenshot(join(OUT, `frames-${WHICH}`, `${String(f).padStart(4, '0')}.png`));
    }
  } finally {
    await browser.close();
    local.close();
  }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(OUT, `frames-${WHICH}`, '%04d.png'), '-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(OUT, `windows-${WHICH}.mp4`)]);
  writeFileSync(join(OUT, `done-${WHICH}`), '');
}
void main();
