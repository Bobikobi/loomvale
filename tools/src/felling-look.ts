// What a felling looks like in the page, for the two rigs of #2013 (axe-noise-film.mts and the stills' `felling` scenes): a trial, never merged.
import { PNG } from 'pngjs';
import type { Page } from '../../game/e2e/cdp';

export type Beast = { spot: number; kind: string; at: [number, number]; state: string; verb?: string; seen?: number; box?: number[]; under?: boolean };

/** In the page: what a frame holds, and an animal taken out of the picture for one look. */
export const IN_PAGE = `window.__film = (() => {
  const g = window.__game;
  const beast = (a) => ({ spot: a.spot, kind: a.kind.replace('core/', ''), at: [a.c.at[0], a.c.at[1]], state: a.c.state });
  const box = (spr) => { const c = g.world.cameras.main, b = spr.getBounds(), z = c.zoom, x = (b.x - c.worldView.x) * z, y = (b.y - c.worldView.y) * z; return [x, y, b.width * z, b.height * z].map(Math.round); };
  // the opaque pixels of the drawn cell, on the screen
  const own = (spr) => { const f = spr.frame, cv = document.createElement('canvas'); cv.width = f.cutWidth; cv.height = f.cutHeight; const x = cv.getContext('2d');
    try { x.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight); } catch { return 0; }
    const d = x.getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 127) n++;
    const z = g.world.cameras.main.zoom; return Math.round(n * Math.abs(spr.scaleX * spr.scaleY) * z * z); };
  return {
    /** The animals in earshot of the tree's blows (6 tiles, and 2 more for a deer or a hare). */
    near(tx, ty) {
      return g.world.wild.state.animals.filter((a) => a.stepped && !a.c.under).map(beast).filter((a) => { const r = a.kind === 'roe' || a.kind === 'hare' ? 8 : 6; return (a.at[0] - tx) ** 2 + (a.at[1] - ty) ** 2 <= r * r; });
    },
    row(spots) {
      const w = g.world, s = g.session, d = w.wild.drawn;
      return { tick: s.tick, her: [Math.round(w.body.x), Math.round(w.body.y)], hits: w.auto ? w.auto.unit + ':' + w.auto.hits : null, working: w.working, blocking: g.ui.blocking,
        beasts: w.wild.state.animals.filter((a) => spots.includes(a.spot)).map((a) => { const p = d.get(a.spot); return { ...beast(a), under: !!a.c.under, verb: p && p.verb, dir: p && p.dir, drawn: !!(p && p.spr.visible), box: p && box(p.spr) }; }) };
    },
    // she: out of the picture by the camera's own mask, so nothing the game sets on her each frame puts her back
    hideHer(off) { const p = g.world.player, c = g.world.cameras.main; p.cameraFilter = off ? p.cameraFilter | c.id : p.cameraFilter & ~c.id; return 1; },
    ownHer() { const p = g.world.player; return { spot: -1, box: box(p), own: own(p) || 1 }; },
    hide(spots, off) { const d = g.world.wild.drawn; for (const n of spots) { const p = d.get(n); if (p) p.spr.setAlpha(off ? 0 : 1); } },
    own(spots) { const d = g.world.wild.drawn; return spots.map((n) => { const p = d.get(n); if (!p || !p.spr.visible) return { spot: n, box: null, own: 0 }; const q = box(p.spr); return { spot: n, box: q, own: own(p.spr) || Math.round(q[2] * q[3] * 0.35) }; }); },
  };
})(); 1`;

/** The same moment drawn once more. The engine evens a step's length out over the last ten: off for this one, or a step of 0 would move the world a little and slow the frames after it. */
export const redraw = (page: Page) => page.eval(`(() => { const l = __game.world.game.loop, was = l.smoothStep; l.smoothStep = false; window.__step(0); l.smoothStep = was; return 1; })()`);
const raw = (page: Page) => page as unknown as { send<T>(m: string, p?: object): Promise<T> };

/** The share of each animal's own pixels that shows in the frame that stands: the frame with the animals and without them, the clock not moved; a pixel that moves by itself between two such frames is left out. With `her`, the player's own share too, at -1. */
export async function seen(page: Page, spots: number[], her = false): Promise<Map<number, number>> {
  const shot = async () => PNG.sync.read(Buffer.from((await raw(page).send<{ data: string }>('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const own = await page.eval<{ spot: number; box: number[] | null; own: number }[]>(`[...__film.own(${JSON.stringify(spots)}), ...(${her} ? [__film.ownHer()] : [])]`);
  await redraw(page); const a = await shot();
  await redraw(page); const again = await shot();
  await page.eval(`(__film.hide(${JSON.stringify(spots)}, true), ${her} && __film.hideHer(true), 1)`);
  await redraw(page); const without = await shot();
  await page.eval(`(__film.hide(${JSON.stringify(spots)}, false), ${her} && __film.hideHer(false), 1)`);
  await redraw(page);
  const far = (p: PNG, q: PNG, i: number) => Math.max(Math.abs(p.data[i]! - q.data[i]!), Math.abs(p.data[i + 1]! - q.data[i + 1]!), Math.abs(p.data[i + 2]! - q.data[i + 2]!));
  return new Map(own.map(({ spot, box, own: all }) => {
    let n = 0;
    if (box) for (let y = Math.max(0, box[1]!); y < Math.min(a.height, box[1]! + box[3]!); y++) for (let x = Math.max(0, box[0]!); x < Math.min(a.width, box[0]! + box[2]!); x++) {
      const i = (y * a.width + x) * 4;
      if (far(a, without, i) > 16 && far(a, again, i) < 8) n++;
    }
    return [spot, all ? Math.min(1, Math.round((n / all) * 100) / 100) : 0];
  }));
}
