// one-off (rig branch, never merged): Maru at home at 21:00, faced from three sides and spoken to. pnpm exec tsx game/e2e/maru-talk.ts DIST OUTDIR
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { Browser, sleep, type Page } from './cdp';
import { closeBoxes, serve, wake } from './frame-probe';
import { DESKTOP_1080 } from './viewports';
const [dist, out] = process.argv.slice(2) as [string, string]; mkdirSync(out, { recursive: true });
const local = await serve(resolve(dist)); const browser = await Browser.launch();
const hour = (h: number) => `(() => { const s = __game.session, d = __game.bundle.params.day_length_ms, q = Math.floor(d / 2); let t = s.tick - ((s.tick + q) % d) + Math.round(${h} / 24 * d); if (t < s.tick) t += d; s.tick = t; return t; })()`;
const REPORT = `(() => { const r = __game.world.room, h = r.host, s = __game.session, d = __game.bundle.params.day_length_ms; const box = (o) => { if (!o) return null; const b = o.getBounds(); return [b.x, b.y, b.width, b.height].map((v) => +v.toFixed(1)); };
  return JSON.stringify({ hour: +((((s.tick + d / 2) % d) * 24) / d).toFixed(2), key: s.state.player.bag['core/maru-house-key'] ?? 0, painted: !!r.house, host: h ? { sheet: h.texture.key, frame: h.frame.name, at: [h.x, h.y], scale: h.scaleX, box: box(h) } : null, player: { sheet: r.player.texture.key, at: [r.player.x, r.player.y], scale: r.player.scaleX }, outside: __game.world.homes?.map((q) => [q.id, q.inside]), talk: [...r.faces].filter(([, f]) => f.act.kind === 'talk').map(([k]) => k), prompt: document.querySelector('.prompt')?.textContent ?? '' }); })()`;
const enter = async (page: Page) => { await page.eval(`(() => { __game.ui.closeAll(); void __game.world.enter('core/elder'); return 1; })()`); await page.waitFor(`!!__game.world.room && __game.world.room.ready`, 'the room', 60_000); await sleep(1500); };
const say = async (page: Page, name: string) => { console.log(name, await page.eval(REPORT)); await page.screenshot(`${out}/${name}.png`); };
try {
  const page = await browser.newPage(DESKTOP_1080);
  await wake(page, local.url, 'core/west-bank', '&sky=clear');
  await page.waitFor('window.__painted.deferredDone()', 'the land', 600_000, false); await closeBoxes(page);
  await page.eval(`(() => { const s = __game.session, p = s.state.player; p.quests['core/first-fire'] = 'done'; p.bag['core/maru-house-key'] = 1; s.met.add('core/elder'); p.hp = 100000; p.at = [13, 2]; s.pos = [13, 2]; __game.world.bind(s); return 1; })()`);
  await page.eval(`(() => { __game.session.state.player.bag['core/maru-house-key'] = 1; return 1; })()`); await page.eval(hour(21)); await sleep(1500);
  await enter(page); await say(page, 'night-21');
  // to the floor before them and at each side, a push toward them, and a word
  for (const [name, x, y, key] of [['front', 7, 7, 'ArrowUp'], ['left', 6, 6, 'ArrowRight'], ['right', 9, 6, 'ArrowLeft']] as const) {
    await page.eval(`(() => { __game.world.room.body.place([${x}, ${y}]); return 1; })()`); await sleep(300);
    await page.key(key, 'keyDown'); await sleep(500); await page.key(key, 'keyUp'); await sleep(1200); await say(page, 'night-' + name);
  }
  await page.press('Enter'); await sleep(1500); console.log('dialog', await page.eval(`document.querySelector('.dialog')?.textContent?.slice(0, 200) ?? null`)); await page.screenshot(`${out}/night-talk.png`); await closeBoxes(page);
  console.log('errors', JSON.stringify(page.errors.slice(0, 5)));
} finally { await browser.close(); local.server.close(); }
