import { writeFileSync } from 'node:fs';
import type { Page } from '../../game/e2e/cdp';

export type PaintedView = { box: [number, number, number, number] };

/** The running camera's view in scene art pixels. Capture it while the camera is held for the still. */
export const PAINTED_VIEW = `(() => {
  const g = window.__game; const p = g.painted; const v = g.world.cameras.main.worldView; const art = 1 / [...p.unitImgs.values()].flat()[0].scaleX;
  const [ox, oy] = p.origin; return { box: [(v.x - ox) * art, (v.y - oy) * art, (v.x + v.width - ox) * art, (v.y + v.height - oy) * art] };
})()`;

export async function writePaintedView(page: Pick<Page, 'eval'>, file: string): Promise<PaintedView> {
  const view = await page.eval<PaintedView>(PAINTED_VIEW);
  writeFileSync(file, JSON.stringify(view));
  return view;
}
