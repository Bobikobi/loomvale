/**
 * What the skill tree screen paints on its canvas (public #920, the owner's picked look): thin lines with a soft outer light, each node a
 * round medallion (a dark glass disc, a fine ring; lit in its school's colour when learned, ringed when it can be learned, hairline when
 * it is dim), a round medallion for each school with an arc of its built share, trunks that fade out past the wings' tips, the three combat
 * spokes closed with a lock, and the centre as the largest medallion with a double ring.
 *
 * It is canvas work and not CSS on purpose: the windows' theme holds no gradients, scrims or rounded corners (tools/test/ui-theme.test.ts),
 * and the tree's picture is the one place that wears them, in the theme's own colours (read from its tokens, never typed here).
 * Everything takes screen pixels; the screen (ui/tree.ts) does the camera.
 */
import type { NodeLook } from '../treelook';

const TAU = Math.PI * 2;

/** The theme's colours the tree wears, read once per draw from the view's computed style. */
export interface Colours {
  ink: string;
  paper: string;
  quiet: string;
  brass: string;
  brassDark: string;
  tint: (name: string) => string;
  tintInk: (name: string) => string;
}

const memo = (m: Map<string, string>, key: string, make: () => string): string => {
  let v = m.get(key);
  if (v === undefined) {
    v = make();
    m.set(key, v);
  }
  return v;
};

export function readColours(el: Element): Colours {
  const css = getComputedStyle(el);
  // a school's colour is looked up once a read, not once a node: a big tree paints a thousand of them in a draw
  const tints = new Map<string, string>();
  const inks = new Map<string, string>();
  const get = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    ink: get('--kit-ink', '#f5f4ef'),
    paper: get('--kit-paper', '#0c0b12'),
    quiet: get('--kit-canvas-line', '#4d3c22'),
    brass: get('--kit-brass', '#c9a96a'),
    brassDark: get('--kit-brass-dark', '#7c6335'),
    tint: (n) => memo(tints, n, () => get(`--kit-tree-${n}`, '#9e6b3c')),
    tintInk: (n) => memo(inks, n, () => get(`--kit-tree-${n}-ink`, '#c99a5e')),
  };
}

/** A colour at an alpha, from a `#rrggbb` token. */
const alphas = new Map<string, string>();
export function withAlpha(hex: string, a: number): string {
  const key = `${hex}|${a}`;
  let v = alphas.get(key);
  if (v === undefined) {
    const m = /^#([0-9a-f]{6})$/i.exec(hex);
    if (m) {
      const n = parseInt(m[1]!, 16);
      v = `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
    } else v = hex;
    // the few tokens and alphas the painters use; a theme change adds a few more
    if (alphas.size > 4000) alphas.clear();
    alphas.set(key, v);
  }
  return v;
}

/** A line with a soft outer light: a wide faint stroke under a crisp one. `fadeTo` makes it fade out along its length. */
export function paintLine(ctx: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, colour: string, opts: { glow?: number; width?: number; dashed?: boolean; alpha?: number; fadeTo?: number } = {}): void {
  const width = opts.width ?? 1;
  const alpha = opts.alpha ?? 1;
  // no save and restore (a big tree paints a thousand lines a draw): what is set here is put back below
  ctx.lineCap = 'round';
  if (opts.dashed) ctx.setLineDash([width * 4, width * 4]);
  const stroke = (w: number, a: number) => {
    if (opts.fadeTo !== undefined) {
      const g = ctx.createLinearGradient(ax, ay, bx, by);
      g.addColorStop(0, withAlpha(colour, a));
      g.addColorStop(1, withAlpha(colour, a * opts.fadeTo));
      ctx.strokeStyle = g;
    } else {
      ctx.strokeStyle = withAlpha(colour, a);
    }
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  };
  if ((opts.glow ?? 0) > 0) stroke(width + opts.glow!, 0.14 * alpha);
  stroke(width, alpha);
  if (opts.dashed) ctx.setLineDash([]);
}

const ring = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string, width: number) => {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.stroke();
};

export interface MedallionOpts {
  size: 'small' | 'major' | 'corner' | 'keystone';
  look: NodeLook;
  tint: string;
  touched: boolean;
  inBuild: boolean;
}

/** One node: a dark glass disc and a fine ring, lit, ringed or dim by its look; a corner has a double ring, a keystone a wide one. */
export function paintMedallion(ctx: CanvasRenderingContext2D, c: Colours, x: number, y: number, r: number, o: MedallionOpts): void {
  const tint = c.tint(o.tint);
  const tintInk = c.tintInk(o.tint);
  if (o.look === 'lit') {
    ctx.shadowColor = tint;
    ctx.shadowBlur = Math.max(6, r * 0.9);
  }
  ctx.fillStyle = withAlpha(c.paper, o.look === 'dim' ? 0.55 : 0.86);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.shadowBlur = 0;
  if (o.look === 'lit') {
    ctx.fillStyle = withAlpha(tint, 0.3);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  const heavy = o.size === 'major' || o.size === 'keystone' ? 1 : 0;
  const colour = o.look === 'lit' ? tintInk : o.look === 'open' ? tint : withAlpha(c.ink, 0.3);
  const width = o.look === 'dim' ? 1 : o.look === 'open' ? 1.5 + heavy * 0.5 : 2 + heavy * 0.5;
  ring(ctx, x, y, r - width / 2, colour, width);
  if (o.size === 'corner' || o.size === 'keystone') ring(ctx, x, y, r + 3, o.look === 'dim' ? withAlpha(c.ink, 0.18) : withAlpha(o.look === 'lit' ? tintInk : tint, 0.6), 1);
  if (o.touched) ring(ctx, x, y, r + (o.size === 'corner' || o.size === 'keystone' ? 7 : 5), c.brass, 2);
  if (o.inBuild) {
    ctx.setLineDash([3, 3]);
    ring(ctx, x, y, r + (o.size === 'corner' || o.size === 'keystone' ? 11 : 9), c.ink, 1.5);
    ctx.setLineDash([]);
  }
}

/**
 * A school's medallion with the arc of its built share round it: the share lit in the school's colour, the rest a hairline. `lit`: the
 * player has learned something in it.
 */
export function paintHub(ctx: CanvasRenderingContext2D, c: Colours, x: number, y: number, r: number, tint: string, share: number, lit: boolean): void {
  const colour = c.tint(tint);
  const ink = c.tintInk(tint);
  ctx.save();
  if (lit) {
    ctx.shadowColor = colour;
    ctx.shadowBlur = Math.max(6, r * 0.8);
  }
  ctx.fillStyle = withAlpha(c.paper, 0.86);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.shadowBlur = 0;
  ring(ctx, x, y, r - 0.5, lit ? ink : withAlpha(c.ink, 0.45), 1.5);
  // the mark inside: a filled diamond once the school has been touched, a hollow one before
  const d = r * 0.42;
  ctx.beginPath();
  ctx.moveTo(x, y - d);
  ctx.lineTo(x + d, y);
  ctx.lineTo(x, y + d);
  ctx.lineTo(x - d, y);
  ctx.closePath();
  if (lit) {
    ctx.fillStyle = ink;
    ctx.fill();
  } else {
    ctx.strokeStyle = withAlpha(c.ink, 0.4);
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  const arc = r + Math.max(3, r * 0.3);
  ring(ctx, x, y, arc, withAlpha(c.ink, 0.22), 1);
  if (share > 0) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(x, y, arc, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, share));
    ctx.stroke();
  }
  ctx.restore();
}

/** The centre: the largest medallion, a double ring and a soft halo. */
export function paintCentre(ctx: CanvasRenderingContext2D, c: Colours, x: number, y: number, r: number): void {
  ctx.save();
  const halo = ctx.createRadialGradient(x, y, r * 0.8, x, y, r * 2.1);
  halo.addColorStop(0, withAlpha(c.brass, 0.28));
  halo.addColorStop(1, withAlpha(c.brass, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.1, 0, TAU);
  ctx.fill();
  ctx.fillStyle = withAlpha(c.paper, 0.9);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ring(ctx, x, y, r - 1, c.brass, 2);
  ring(ctx, x, y, r + 4, withAlpha(c.brass, 0.55), 1);
  ctx.restore();
}

/** A faint ring on a trunk that fades out: a place the tree has not been built to yet. */
export function paintGhost(ctx: CanvasRenderingContext2D, c: Colours, x: number, y: number, r: number, tint: string, alpha: number): void {
  ctx.save();
  ring(ctx, x, y, r, withAlpha(c.tint(tint), alpha), 1);
  ctx.restore();
}

/** A closed lock: a body and a shackle, in one line weight. */
export function paintLock(ctx: CanvasRenderingContext2D, c: Colours, x: number, y: number, s: number): void {
  ctx.save();
  ctx.fillStyle = withAlpha(c.paper, 0.9);
  ctx.strokeStyle = c.brass;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.rect(x - s, y - s * 0.2, s * 2, s * 1.5);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y - s * 0.2, s * 0.62, Math.PI, 0);
  ctx.stroke();
  ctx.restore();
}
