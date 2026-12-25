/**
 * Where the leading star stands on its way to a find that lies in the mist, frame by frame (mist.ts `moteAt` draws the line). It keeps
 * `LEAD.reach` from her, inside the view, and goes farther out only while something lies under its spot. Its picture never moves in one
 * frame more than she did and `LEAD.glideArt` art pixels. Pure: the world gives her place, the view and what lies under a point.
 */
import { moteAt } from './mist';
import { ART_PX } from './walking';

export const LEAD = {
  /** tiles from her, and the step of the places tried beyond it */
  reach: 1.8,
  out: 0.3,
  /** never nearer the edge of the view than this, tiles */
  margin: 0.8,
  /** art pixels the picture may move in a frame beyond her own step */
  glideArt: 3,
  /** what lies under it is asked again when she has moved this far, tiles, and after this long at the longest */
  moved: 0.25,
  askMs: 500,
  /** places asked in one frame at the most */
  tries: 2,
  /** a tool's star this far outside the view, tiles, was still on the screen a frame ago */
  left: 0.25,
} as const;

/** The points of the star's picture that are asked for something under them, art px from its middle: the middle and its four arms. */
export const LEAD_POINTS: readonly (readonly [number, number])[] = [[0, 0], [-6, 0], [6, 0], [0, -6], [0, 6]];

type Point = readonly [number, number];
/** Tiles, a tile's centre at +0.5, as `moteAt` answers. */
export interface LeadView { x: number; y: number; right: number; bottom: number }

export interface LeadInput {
  /** her drawn place and the find, as tile indexes (a tile's centre is at +0.5) */
  from: Point;
  find: Point;
  /** where the star stands from the find's middle once it has settled beside it */
  beside: Point;
  view: LeadView;
  now: number;
  /** changes when the find or what stands on the land does */
  key: string;
  /** a find she can see in the clear has its star beside it from any distance */
  clear?: boolean;
  /** whether something lies under the point, in tiles */
  covered?: (x: number, y: number) => boolean;
}

export class LeadStar {
  private shown: { x: number; y: number } | undefined;
  private last: Point | undefined;
  private reach: number = LEAD.reach;
  private asked: { from: Point; key: string; at: number } | undefined;
  /** the next place a search under way asks, its number from `LEAD.reach` outward */
  private next: number | undefined;
  /** the most points asked in one frame since the star was made: the speed bar is 10 */
  peakAsks = 0;

  /** Off the screen: the next step starts afresh. */
  hide(): void {
    this.shown = this.last = this.asked = this.next = undefined;
    this.reach = LEAD.reach;
  }

  /**
   * Starts from a place already on the screen (a tool's own star, just taken), so the one star does not jump. A place that
   * has left the view since is forgotten: a glide from there would leave the screen with no star for seconds.
   */
  startAt(at: { x: number; y: number }, view: LeadView): void {
    if (at.x < view.x - LEAD.left || at.x > view.right + LEAD.left || at.y < view.y - LEAD.left || at.y > view.bottom + LEAD.left) return;
    this.shown ??= { x: at.x, y: at.y };
  }

  step(o: LeadInput): { x: number; y: number } {
    const want = this.wanted(o);
    const herStep = this.last ? Math.hypot(o.from[0] - this.last[0], o.from[1] - this.last[1]) : 0;
    this.last = o.from;
    const at = this.shown;
    if (!at) return (this.shown = want);
    const dx = want.x - at.x;
    const dy = want.y - at.y;
    const far = Math.hypot(dx, dy);
    const most = herStep + LEAD.glideArt / ART_PX;
    return (this.shown = far <= most ? want : { x: at.x + (dx * most) / far, y: at.y + (dy * most) / far });
  }

  private wanted(o: LeadInput): { x: number; y: number } {
    if (o.clear) return moteAt(o.from, o.find, Infinity, o.beside);
    const distance = Math.hypot(o.find[0] - o.from[0], o.find[1] - o.from[1]);
    const limit = viewReach(o.from, o.find, o.view);
    const spot = (reach: number): { x: number; y: number } => moteAt(o.from, o.find, Math.min(reach, limit), o.beside);
    // once the find is as near as the star stands, the star settles beside it
    if (!o.covered || distance <= LEAD.reach) {
      this.reach = LEAD.reach;
      this.next = this.asked = undefined;
    } else this.search(o, o.covered, spot, Math.min(distance, limit));
    return spot(this.reach);
  }

  /**
   * At `LEAD.reach` it asks only what lies under that place, and goes outward when it is covered. Farther out it asks from
   * `LEAD.reach` again, so it comes back as soon as a nearer place is clear. A few places a frame; it stays until one is found.
   */
  private search(o: LeadInput, covered: NonNullable<LeadInput['covered']>, spot: (reach: number) => { x: number; y: number }, end: number): void {
    let asks = 0;
    const isClear = (reach: number): boolean => {
      const p = spot(reach);
      for (const [dx, dy] of LEAD_POINTS) {
        asks++;
        if (covered(p.x + dx / ART_PX, p.y + dy / ART_PX)) return false;
      }
      return true;
    };
    let tries = 0;
    if (this.next === undefined) {
      const a = this.asked;
      const stale = !a || a.key !== o.key || o.now - a.at >= LEAD.askMs || Math.hypot(o.from[0] - a.from[0], o.from[1] - a.from[1]) >= LEAD.moved;
      if (!stale) return;
      this.asked = { from: o.from, key: o.key, at: o.now };
      if (this.reach > LEAD.reach) this.next = 0;
      else {
        tries++;
        if (!isClear(this.reach)) this.next = 1;
      }
    }
    while (this.next !== undefined && tries < LEAD.tries) {
      const reach = LEAD.reach + this.next * LEAD.out;
      if (this.next > 0 && reach >= end) {
        // nothing clear on the way: it stands where it would with nothing asked
        this.reach = LEAD.reach;
        this.next = undefined;
        break;
      }
      tries++;
      if (isClear(reach)) {
        this.reach = reach;
        this.next = undefined;
      } else this.next++;
    }
    this.peakAsks = Math.max(this.peakAsks, asks);
  }
}

/** The farthest the star may stand from her on the way to the find and still be `LEAD.margin` inside the view. */
export function viewReach(from: Point, find: Point, view: LeadView): number {
  const d = Math.hypot(find[0] - from[0], find[1] - from[1]);
  if (d === 0) return 0;
  let most = Infinity;
  for (const [i, low, high] of [[0, view.x, view.right], [1, view.y, view.bottom]] as const) {
    const way = (find[i] - from[i]) / d;
    const mid = from[i] + 0.5;
    if (way > 0) most = Math.min(most, (high - LEAD.margin - mid) / way);
    else if (way < 0) most = Math.min(most, (low + LEAD.margin - mid) / way);
  }
  return Math.max(0, most);
}
