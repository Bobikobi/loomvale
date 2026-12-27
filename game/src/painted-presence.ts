// What a query asks of the painted mount's presence options; no engine import, so a test can read it (painted.ts re-exports both).
import { type GroundCircleLook, circleOf } from './ground-circle';
import { PAINTED_TOP_ROWS } from './map-shift';

/** The query of the private preview: the block the private block builder made (the private preview puts its scene folder at painted/preview-block), the way out of the valley, the device's hour, the phone camera `zoom=auto` (the engine's own default stays the fixed 3 until the owner rules), (the page's own query comes first and wins: URLSearchParams.get reads the first). */
export const PREVIEW_QUERY = '?painted=preview-block&link=1&clock=device&seethrough=1&zoom=auto';

/** The presence options a query asks for. A query with no `seethrough` has it off; the game's default query (trial.ts) and the preview's query turn it on (the owner's like of 12.11), and a `seethrough=0` in the page's own query comes first and turns it off again. */
export function presenceOf(search: string): { edge: boolean; contact: boolean; circle: GroundCircleLook; seeThrough: boolean; figZoom: number; link: boolean; deviceClock: boolean; base: boolean } {
  const q = new URLSearchParams(search);
  return {
    edge: q.get('figedge') !== '0',
    contact: q.get('contact') !== '0',
    circle: circleOf(search),
    seeThrough: q.get('seethrough') === '1',
    figZoom: Math.max(0, Math.round(Number(q.get('figzoom') ?? 0)) || 0),
    link: q.get('link') === '1',
    deviceClock: q.get('clock') === 'device',
    base: q.get('base') === '1',
  };
}

/** What the query asks of the camera zoom: `zoom=N` is the camera's own zoom value, as it always was (it wins over everything), `zoom=auto` the phone camera (it follows the screen's height), else the standard's (`figzoom` or 3). The first value in the query wins. */
export function zoomOf(search: string): { auto: boolean; value: number } {
  const raw = new URLSearchParams(search).get('zoom') ?? '';
  if (raw === 'auto') return { auto: true, value: 0 };
  const n = Number(raw);
  return { auto: false, value: Number.isFinite(n) && n > 0 ? n : 0 };
}

/** The valley as the painted land (`base=1`): one ring surrounds the scene, below the reserved shut rows. A map of another size is refused. */
export function baseOf<M extends { width: number; ground: readonly string[] }>(raw: M, scene: { cols: number; rows: number }): { map: M; x0: number; y0: number } {
  if (raw.width !== scene.cols + 2 || raw.ground.length !== scene.rows + 2 + PAINTED_TOP_ROWS) throw new Error(`painted base: the map is ${raw.width} x ${raw.ground.length}, the scene ${scene.cols} x ${scene.rows} needs ${scene.cols + 2} x ${scene.rows + 2 + PAINTED_TOP_ROWS}`);
  return { map: raw, x0: 1, y0: 1 + PAINTED_TOP_ROWS };
}
