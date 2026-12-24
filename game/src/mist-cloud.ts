/**
 * The faint dark cloud in the valley's mist round a wolf (the owner, 23.12.2026), pure half: which wolves have one, how strong it is and where its middle lies. The mist's own program draws it
 * (mist-form.ts CLOUD); world.ts tells where the wolves stand.
 *
 * It follows the rule of the drawn eye and never touches it: a wolf whose eye shows has a cloud, one whose eye is behind a trunk or a wall, or that is seen from behind, loses it slowly. It gathers
 * from the eye's own first frame, so it warns of nothing the eye does not. A wolf outside the view keeps its cloud, so what comes into the view first is the cloud's edge.
 */

/** wolves whose clouds one frame can draw */
export const CLOUDS = 3;
export const CLOUD_WAY = {
  /** ms it takes to gather, and to fade once the eye is covered */
  gather: 1000,
  fade: 1600,
  /** how late its middle follows the wolf, ms, and the farthest it is left behind, scene px */
  late: 700,
  trail: 34,
} as const;

/** One wolf's cloud. */
export class WolfCloud {
  /** its middle, scene px */
  x = 0;
  y = 0;
  /** 0 to 1, evenly in time; drawn eased (`strength`) */
  private k = 0;

  /** A frame of `ms`: the wolf's middle and whether its eye shows. */
  step(ms: number, x: number, y: number, shown: boolean): void {
    if (this.k === 0) {
      this.x = x;
      this.y = y;
    } else {
      const f = 1 - Math.exp(-ms / CLOUD_WAY.late);
      this.x += (x - this.x) * f;
      this.y += (y - this.y) * f;
      const [dx, dy] = [this.x - x, this.y - y];
      const far = Math.hypot(dx, dy);
      if (far > CLOUD_WAY.trail) {
        this.x = x + (dx / far) * CLOUD_WAY.trail;
        this.y = y + (dy / far) * CLOUD_WAY.trail;
      }
    }
    this.k = shown ? Math.min(1, this.k + ms / CLOUD_WAY.gather) : Math.max(0, this.k - ms / CLOUD_WAY.fade);
  }

  get strength(): number {
    return this.k * this.k * (3 - 2 * this.k);
  }
}

/** Lays the clouds that reach the view (x, y, w, h, scene px) into `out`, three numbers each: the middle and the strength. Returns how many. `reach`: the oval's half size. */
export function cloudsInView(clouds: Iterable<WolfCloud>, view: { x: number; y: number; w: number; h: number }, reach: readonly [number, number], out: Float32Array): number {
  let n = 0;
  for (const c of clouds) {
    const { strength } = c;
    if (strength === 0 || n === CLOUDS) continue;
    if (c.x + reach[0] < view.x || c.x - reach[0] > view.x + view.w || c.y + reach[1] < view.y || c.y - reach[1] > view.y + view.h) continue;
    out[n * 3] = c.x;
    out[n * 3 + 1] = c.y;
    out[n * 3 + 2] = strength;
    n++;
  }
  return n;
}
