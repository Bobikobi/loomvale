/**
 * The canvas at the device's own pixels, and the camera's whole-number zoom (NEXT 15, DECISIONS 2026-10-18).
 * The world keeps 16 units per tile; the zoom is 4j canvas pixels per unit, so an art pixel at 64 px per tile
 * is j device pixels and one of the 16 px art is 4j. Everything the page lays over the world is in CSS pixels.
 * The screen's own step is k (cameraK); the world is shown at the whole step at or above 1.5 times that
 * (DECISIONS 2026-10-25, the camera comes closer).
 */
import type * as Phaser from 'phaser';
import { KIT_ART_PX } from './contact';

/** Device pixels a short side must hold per tile row of the least view: 9 tiles of 64 art pixels. */
const MIN_SIDE = 9 * 64;

/** k: whole device pixels per art pixel at 64 px per tile, from the canvas's shorter side in device pixels. */
export function cameraK(shortSide: number): number {
  return Math.max(1, Math.floor(shortSide / MIN_SIDE));
}

/**
 * The camera zoom: canvas pixels per world unit, always a multiple of 4. The picked closer view is the whole step at
 * or above 1.5 times the screen's own, 4 * ceil(1.5k): k 1 gives 8, k 2 gives 12 (6 x 13 tiles on a 390 x 844 phone at 3x).
 */
export function cameraZoom(shortSide: number): number {
  return 4 * Math.ceil((3 * cameraK(shortSide)) / 2);
}

/** How many whole steps the wheel may come closer than the default view (CR-109): up to k + 2 of the screen's own step. */
export const WHEEL_STEPS = 2;

/** The wheel's step after one notch: a negative delta (the wheel away from the player) comes in, a positive one goes out, held to 0..WHEEL_STEPS. */
export function wheelStep(step: number, deltaY: number): number {
  if (deltaY < 0) return Math.min(WHEEL_STEPS, step + 1);
  if (deltaY > 0) return Math.max(0, step - 1);
  return step;
}

/** A place's own zoom at a wheel step: 4 per step closer, so every art pixel stays a whole block of device pixels. Step 0 is the view every player has. */
export function zoomAtStep(own: number, step: number): number {
  return own + 4 * Math.min(WHEEL_STEPS, Math.max(0, Math.round(step)));
}

/** The pixel land's zoom at a wheel step. */
export function wheelZoom(shortSide: number, step: number): number {
  return zoomAtStep(cameraZoom(shortSide), step);
}

/** A world point as a CSS-pixel point on the page, for what the page lays over the world: the camera's zoom is in canvas pixels. */
export function worldToPage(view: { x: number; y: number }, zoom: number, canvasPerCss: number, x: number, y: number, out = { x: 0, y: 0 }): { x: number; y: number } {
  const k = zoom / canvasPerCss;
  out.x = (x - view.x) * k;
  out.y = (y - view.y) * k;
  return out;
}

/**
 * The frame per screen on a painted land (the owner's pick of 06.12 11:12, hub card camera-scale-0612: "B on 2K screens, D on 1080"). `p` is the device pixels the painted
 * camera gives one art pixel on this screen, as it always picked them (contact.ts phoneCameraZoom), so the world area in the frame is the one each screen showed before.
 * When this was picked the kit's native sheets were drawn at 3/4 of an art pixel a sheet pixel, whole blocks only where an art pixel is a multiple of
 * 4 device pixels (since 07.12 they are one to one, contact.ts KIT_ART_PX, and whole at every p; the rule is as picked). Where p is such a multiple the frame is drawn straight onto the canvas (B). Where it is not, the frame is drawn at the next multiple of 4 into a target
 * larger than the canvas and reduced to the canvas by area (D, frame-reduce.ts): no row is dropped, edges are a little soft. Same world area on every screen.
 */
export interface FrameRule {
  /** B: drawn onto the canvas; D: drawn larger and reduced by area */
  branch: 'B' | 'D';
  /** device pixels per art pixel the frame is drawn at */
  draw: number;
  /** the drawing's pixels per canvas pixel, along a side (1 for B) */
  scale: number;
}

/** The step the drawing's art pixel is held to: 4 device pixels (picked when a kit sheet pixel was 3/4 of an art pixel, so 3 device pixels). */
export const DRAW_STEP = 4;

/**
 * From this many device pixels per art pixel up, a screen that is not on the step draws straight at its own p, the kit at nearest (no D): the reduction from the next step
 * (x8 to x6, 5120 x 2880 onto 3840 x 2160) cost 64% over the straight frame on this laptop's GPU, past the 20% the manager allows (ruling 06.12, 3a). Such a screen has so
 * many pixels that the kit's uneven blocks (4.5 device px a sheet pixel, drawn 4 or 5) are hard to see.
 */
export const STRAIGHT_FROM = 6;

/**
 * From this device ratio up, a screen off the step draws D (the phone at 3, a high-density laptop at 2). Below it (a 1080 screen at 1, the Windows laptops at 1.25 and
 * 1.5) it draws straight at its own p with the kit nearest (S; the figures since 16.12 smooth, see figureSmoothWanted): the owner, 06.12 13:41, on the D, S and F stills at 1080 ("no visible difference in a full frame, so the
 * faster one"; S held 38-60 fps on this laptop where D held 27-49), as long as the walk clips show him none either. D stays in the code for the phone and for his answer.
 */
export const D_FROM_RATIO = 2;

/**
 * The frame for a screen whose painted camera gives an art pixel `p` device pixels, at `deviceRatio` device pixels per CSS pixel; 0 (no painted camera, or one a measure
 * set by hand) is drawn as it always was.
 */
export function frameRule(p: number, deviceRatio: number): FrameRule {
  if (!(p > 0)) return { branch: 'B', draw: p, scale: 1 };
  if (p % DRAW_STEP !== 0 && (p >= STRAIGHT_FROM || deviceRatio < D_FROM_RATIO)) return { branch: 'B', draw: p, scale: 1 };
  const draw = DRAW_STEP * Math.max(1, Math.ceil(p / DRAW_STEP - 1e-9));
  return draw === p ? { branch: 'B', draw, scale: 1 } : { branch: 'D', draw, scale: draw / p };
}

/**
 * Whether the kit's sheets are sampled smooth at their pixel seams under a rule (kit-smooth.ts; option F of the 1080 card, manager 06.12): only where it is asked
 * (`?kitsmooth=1`; the owner chose S, the kit nearest, 13:41, and F stays as it was measured) and the frame is drawn straight at a p whose kit sheet pixel is not a whole
 * number of device pixels (x3: 2.25; x6: 4.5). Under D and at a step of 4 the sheet pixel is whole. The figures are the exception: `figureSmoothWanted` below, DECISIONS 2026-12-16 (smooth at this frame by default).
 */
export function kitSmoothWanted(rule: FrameRule, asked: boolean): boolean {
  return asked && rule.branch === 'B' && rule.draw > 0 && !Number.isInteger(rule.draw * KIT_ART_PX);
}

/**
 * Whether the figures (a person's body, a creature, the elder and the trader: contact.ts `isFigurePath`) are sampled smooth at the screen's pixels (kit-smooth.ts), the owner's pick of
 * 16.12 12:4x ("3", full resolution; DECISIONS 2026-12-16): wherever the frame is drawn straight at the screen's own p, where a figure's sheet pixel is not a whole number of device pixels
 * and nearest would show it 1 or 2 wide and a cell 3 or 4 (a grid the drawing does not have). Under D the area reduction smooths it already; the painting and the props keep nearest.
 */
export function figureSmoothWanted(rule: FrameRule): boolean {
  return rule.branch === 'B' && rule.draw > 0;
}

/** The drawing's size for a canvas of `w` x `h` device pixels: the canvas at the rule's scale, rounded to whole pixels. */
export function drawingSize(w: number, h: number, rule: FrameRule): { w: number; h: number } {
  return rule.scale === 1 ? { w, h } : { w: Math.round(w * rule.scale), h: Math.round(h * rule.scale) };
}

/** Frames the load fallback's median is taken over (two seconds at 60). */
export const LOAD_WINDOW = 120;
/** How far past the frame's budget the median may run before the fallback tries the straight frame: a quarter, so a frame now and then that misses its turn does not count. */
export const LOAD_SLACK = 1.25;
/** How much faster the straight frame's median must be for the fallback to keep it: the same 20% the D frame's cost was held to (manager, 06.12). */
export const LOAD_GAIN = 1.2;
/** Frames after a switch that are not counted: the resize itself and the first frames at the new size. */
export const LOAD_SETTLE = 10;

/** What the fallback asks of the frame: try the straight frame, keep it, or go back to D. */
export type LoadStep = 'try' | 'stay' | 'back';

/**
 * The load fallback of the D frame (the manager's ruling of 06.12 on the phone, by the owner's rule of 28.11: a cap for load only, never by device). Every screen that the
 * rule gives D draws D. If the median of the frame times over the last LOAD_WINDOW frames runs past the frame's budget (ms a frame at the rate the game aims for) by more
 * than LOAD_SLACK, the frame is tried straight at the screen's own p for one window. It stays straight for the session if that window's median is at least LOAD_GAIN
 * faster than D's was; otherwise D is drawn again and the fallback stops watching: a machine that misses the budget straight too (this laptop, 06.12: about 22 ms
 * either way) gains nothing from losing D. It decides once and is not undone. Pure, so the tests pin it.
 */
export class FrameLoad {
  private ring: number[] = [];
  private at = 0;
  private skip = 0;
  state: 'watch' | 'trial' | 'straight' | 'kept' = 'watch';
  /** the medians that decided, in ms: D's when it tripped, the straight frame's at the end of the trial */
  dMedian = 0;
  straightMedian = 0;

  constructor(readonly window = LOAD_WINDOW) {}

  /** One frame's time in ms against the budget in ms; a step on the frame the fallback moves. */
  push(ms: number, budgetMs: number): LoadStep | undefined {
    if (this.state === 'straight' || this.state === 'kept' || !(ms > 0) || !(budgetMs > 0)) return undefined;
    if (this.skip > 0) {
      this.skip--;
      return undefined;
    }
    if (this.ring.length < this.window) this.ring.push(ms);
    else this.ring[this.at] = ms;
    this.at = (this.at + 1) % this.window;
    if (this.ring.length < this.window) return undefined;
    const median = medianOf(this.ring);
    if (this.state === 'watch') {
      if (median <= budgetMs * LOAD_SLACK) return undefined;
      this.dMedian = median;
      this.state = 'trial';
      this.ring = [];
      this.at = 0;
      this.skip = LOAD_SETTLE;
      return 'try';
    }
    this.straightMedian = median;
    this.state = median * LOAD_GAIN <= this.dMedian ? 'straight' : 'kept';
    return this.state === 'straight' ? 'stay' : 'back';
  }
}

function medianOf(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

let ratio = 1;
let device = 1;
let rule: FrameRule = frameRule(0, 1);
/** the load fallback is trying or keeping the straight frame (FrameLoad) */
let straight = false;
/** sizes the canvas again (set by bindDeviceCanvas) */
let reapply: (() => void) | undefined;

/** The load fallback's switch: the frame is drawn straight at the screen's own p (no D), or by the rule again, and the canvas is sized again. */
export function frameStraight(on: boolean): void {
  if (straight === on) return;
  straight = on;
  reapply?.();
}

/** Drawing pixels per CSS pixel, as the canvas was last sized: the canvas's own device ratio under B, the larger drawing's under D. What the camera's zoom is read against. */
export function pixelRatio(): number {
  return ratio;
}

/** The canvas's device pixels per CSS pixel (under B the same as pixelRatio()). */
export function deviceRatio(): number {
  return device;
}

/** The frame rule the canvas was last sized by. */
export function frameNow(): FrameRule {
  return rule;
}

/**
 * The canvas size for a CSS size: the browser's own device-pixel size where it gave one, else the rounded product.
 * A box more than 2 px off the product is not believed: a browser under device emulation reports the CSS size.
 */
export function deviceSize(cssW: number, cssH: number, dpr: number, box?: { w: number; h: number }): { w: number; h: number } {
  const w = Math.max(1, Math.round(cssW * dpr));
  const h = Math.max(1, Math.round(cssH * dpr));
  if (box && Math.abs(box.w - w) <= 2 && Math.abs(box.h - h) <= 2) return { w: Math.round(box.w), h: Math.round(box.h) };
  return { w, h };
}

/** The ratio a canvas of that many device pixels has over a CSS width. */
export function ratioOf(deviceW: number, cssW: number): number {
  return cssW > 0 ? deviceW / cssW : 1;
}

/** The size the first frame is made at, before the host has been measured. */
export function firstSize(): { w: number; h: number } {
  const dpr = window.devicePixelRatio || 1;
  return deviceSize(window.innerWidth, window.innerHeight, dpr);
}

/** What the canvas needs from the painted land, when one is mounted: its camera's device pixels per art pixel for a CSS height and a device ratio (0: no rule), and the stage that reduces a larger drawing onto the canvas. */
export interface FrameHost {
  artPx(cssHeight: number, deviceRatio: number): number;
  reduce(game: Phaser.Game, canvas: { w: number; h: number }, rule: FrameRule): void;
}

/**
 * Keeps the canvas at the host's device pixels: on a resize, on a change of the page's zoom, and when the
 * window moves to a screen of another density. The canvas's CSS size is the host's (style.css). Under D (frameRule) the engine's
 * own size is the larger drawing, so the camera, the pointer and the page's overlays all read the drawing, and `frame.reduce` keeps the canvas itself at the device's pixels.
 */
export function bindDeviceCanvas(game: Phaser.Game, host: HTMLElement, frame?: FrameHost): void {
  let lastBox: { w: number; h: number } | undefined;
  const apply = (box?: { w: number; h: number }) => {
    if (box) lastBox = box;
    const css = host.getBoundingClientRect();
    const canvas = deviceSize(css.width, css.height, window.devicePixelRatio || 1, box ?? lastBox);
    device = ratioOf(canvas.w, css.width);
    const p = frame ? frame.artPx(css.height, device) : 0;
    rule = straight && p > 0 ? { branch: 'B', draw: p, scale: 1 } : frameRule(p, device);
    const { w, h } = drawingSize(canvas.w, canvas.h, rule);
    ratio = ratioOf(w, css.width);
    if (game.scale.width !== w || game.scale.height !== h) game.scale.resize(w, h);
    frame?.reduce(game, canvas, rule);
  };
  reapply = () => apply(lastBox);
  const watcher = new ResizeObserver((entries) => {
    const size = entries[0]?.devicePixelContentBoxSize?.[0];
    apply(size ? { w: size.inlineSize, h: size.blockSize } : undefined);
  });
  try {
    watcher.observe(host, { box: 'device-pixel-content-box' });
  } catch {
    watcher.observe(host);
  }
  window.addEventListener('resize', () => apply());
  // a window dragged to another screen changes the ratio and nothing else
  const watchRatio = () => {
    matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`).addEventListener(
      'change',
      () => {
        apply();
        watchRatio();
      },
      { once: true },
    );
  };
  watchRatio();
  apply();
}
