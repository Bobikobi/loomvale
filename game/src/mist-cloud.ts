/**
 * The faint dark cloud in the valley's mist round a wolf (the owner, 23.12.2026), pure half: which wolves have one, how strong it is and where its middle lies. The mist's own program draws it
 * (mist-form.ts CLOUD); world.ts tells where the wolves stand.
 *
 * It follows the rule of the drawn eye and never touches it: a wolf whose eye shows has a cloud, one whose eye is behind a trunk or a wall, or that is seen from behind, loses it slowly. It gathers
 * from the eye's own first frame, so it warns of nothing the eye does not. Its middle is the eye, not the body's middle and not behind it: a cloud that came after the wolf left the eyes in light
 * mist and read as a smudge that follows (24.12). A wolf outside the view keeps its cloud, so what comes into the view first is the cloud's edge.
 */

/** wolves whose clouds one frame can draw */
export const CLOUDS = 3;
export const CLOUD_WAY = {
  /** ms it takes to gather, and to fade once the eye is covered */
  gather: 1000,
  fade: 1600,
  /** how late its middle goes over to where the eye is on the body when the wolf turns or its head bobs, ms, and the farthest from the eye it ever is, scene px (0.3 tile is 19) */
  late: 150,
  off: 16,
} as const;

/** One wolf's cloud. */
export class WolfCloud {
  /** its middle, scene px */
  x = 0;
  y = 0;
  /** the middle from the wolf's feet: with the feet it walks at once, and only the turn of the head is eased */
  private dx = 0;
  private dy = 0;
  /** 0 to 1, evenly in time; drawn eased (`strength`) */
  private k = 0;

  /** A frame of `ms`: the wolf's feet, its eye from them, and whether the eye shows; while it does not, the cloud keeps its place on the body. */
  step(ms: number, x: number, y: number, ex: number, ey: number, shown: boolean): void {
    if (shown) {
      const left = this.k === 0 ? 0 : Math.exp(-ms / CLOUD_WAY.late);
      const ox = (this.dx - ex) * left;
      const oy = (this.dy - ey) * left;
      const near = Math.min(1, CLOUD_WAY.off / Math.max(1e-6, Math.hypot(ox, oy)));
      this.dx = ex + ox * near;
      this.dy = ey + oy * near;
    }
    this.x = x + this.dx;
    this.y = y + this.dy;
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
