/**
 * The foot blur (valley, public #1030 round 2, the owner's depth ruling of 30.11): far things are a little soft, near things are sharp. Two rules, one curve.
 *
 * - The ground and the painting's own mass are blurred by the SCREEN ROW of the pixel, in the top 38% of the frame only: 2.5 px at the top edge (at 1080 rows high), none from the band's lower edge down.
 * - Every standing piece (a tree, a house, a prop, an animal, a person) is blurred by ONE amount, from its FOOT's screen row by the same curve, over the whole piece: a crown is not softer than its trunk.
 *   A piece whose foot is below the band is sharp wherever it reaches into it. The figure is never blurred.
 *
 * The pieces' amount reaches the shader in a half-resolution side buffer (painted-depth-blur.ts): each piece drawn flat, R = its blur as a share of the top edge's, G = its material class (the
 * shine of the next step reads it), A = its coverage, so a piece's rim blends with the ground's rule and no edge needs a threshold. This file is the numbers and the shader text; no Phaser here.
 */

/** The band's depth as a share of the screen height, the blur at the top edge in px at 1080 rows, and the curve's exponent (the owner's mock-up, fitted). */
export const DEPTH_BAND = 0.38;
export const DEPTH_EDGE_PX = 2.5;
export const DEPTH_CURVE = 1.25;
/** The buffer is this share of the screen in each direction. */
export const DEPTH_SCALE = 0.5;

/** The blur as a share (0..1) of the top edge's, at a screen row given as a share of the screen height (0 top, 1 bottom). */
export function depthShare(rowFrac: number): number {
  if (!(rowFrac < DEPTH_BAND)) return 0;
  return Math.pow(1 - Math.max(0, rowFrac) / DEPTH_BAND, DEPTH_CURVE);
}

/** The blur radius in px at a screen `h` px high: the share times the edge, which scales with the screen (2.5 px at 1080). */
export function depthPx(rowFrac: number, h: number): number {
  return depthShare(rowFrac) * DEPTH_EDGE_PX * (h / 1080);
}

/** Material classes in the buffer's G channel (the shine step's; 0 is none). */
export const DEPTH_CLASS = { none: 0, water: 1, glass: 2, metal: 3, wetStone: 4, stone: 5 } as const;

/** The flat colour a piece is drawn with: R its blur share in 0..255 from its foot's row, G its class, B 255 on a glint (the piece cropped to the shine's rectangle), else 0. A foot below the band is R 0 (sharp). */
export function depthTint(footFrac: number, cls: number = DEPTH_CLASS.none, glint = false): number {
  const r = Math.round(255 * depthShare(footFrac));
  return (r << 16) | ((cls & 255) << 8) | (glint ? 255 : 0);
}

/** The blur radius in px the shader takes from a buffer sample (premultiplied R and A, 0..1) and the ground's own radius at the pixel. */
export function depthMix(sampleR: number, sampleA: number, groundPx: number, h: number): number {
  return groundPx * (1 - sampleA) + sampleR * DEPTH_EDGE_PX * (h / 1080);
}

/** Does a piece's box (top and bottom rows as shares of the screen height) touch the band at all? */
export function touchesBand(topFrac: number, bottomFrac: number): boolean {
  return bottomFrac > 0 && topFrac < DEPTH_BAND;
}

/**
 * The shader's part: `depthBlurSample(uv)` is the frame's colour at `uv` after the foot blur (the sample itself below the band and wherever the radius is under a twentieth of a px). A 3 x 3
 * binomial kernel whose spacing is 1.41 times the radius has the Gaussian's sigma at that radius; the taps are bilinear. `uDepth` is the side buffer, `uDepthOn` is (strength 0..1, screen
 * height in px, 1 / width, 1 / height). The grade's main reads its source through this and nothing else changes in it.
 */
export const DEPTH_BLUR_GLSL = `
uniform sampler2D uDepth;
uniform vec4 uDepthOn;
vec4 depthBlurSample (vec2 uv) {
  float rowFrac = 1.0 - uv.y;
  if (uDepthOn.x <= 0.0 || rowFrac >= ${DEPTH_BAND.toFixed(2)}) return texture2D(uMainSampler, uv);
  vec4 d = texture2D(uDepth, uv);
  float ground = pow(1.0 - rowFrac / ${DEPTH_BAND.toFixed(2)}, ${DEPTH_CURVE.toFixed(2)});
  float share = ground * (1.0 - d.a) + d.r;
  float r = share * ${DEPTH_EDGE_PX.toFixed(1)} * uDepthOn.y * ${(1 / 1080).toFixed(8)} * uDepthOn.x;
  if (r < 0.05) return texture2D(uMainSampler, uv);
  vec2 s = vec2(uDepthOn.z, uDepthOn.w) * (r * 1.41421);
  vec4 c = texture2D(uMainSampler, uv) * 4.0;
  c += (texture2D(uMainSampler, uv + vec2(s.x, 0.0)) + texture2D(uMainSampler, uv - vec2(s.x, 0.0)) + texture2D(uMainSampler, uv + vec2(0.0, s.y)) + texture2D(uMainSampler, uv - vec2(0.0, s.y))) * 2.0;
  c += texture2D(uMainSampler, uv + s) + texture2D(uMainSampler, uv - s) + texture2D(uMainSampler, uv + vec2(s.x, -s.y)) + texture2D(uMainSampler, uv + vec2(-s.x, s.y));
  return c * 0.0625;
}
`;

/** What nextView reads of a Phaser camera (a real camera fits; `_follow` is Phaser's own, private field for the follow target). */
export interface CameraLike {
  width: number;
  height: number;
  zoomX: number;
  zoomY: number;
  originX: number;
  originY: number;
  scrollX: number;
  scrollY: number;
  lerp: { x: number; y: number };
  followOffset: { x: number; y: number };
  deadzone?: unknown;
  useBounds?: boolean;
  panEffect?: { isRunning: boolean };
  worldView: View;
  _follow?: { x: number; y: number } | null;
  clampX?(x: number): number;
  clampY?(y: number): number;
}

/** The part of a camera's view the buffer needs. */
export interface View {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where the camera's view will be when this frame is drawn. The world's update runs before the camera takes its follow step (its `preRender`), so `worldView` is the last frame's: read as it is, the buffer
 * would sit one step of the walk behind the picture (about 3 px at the figure's pace). The same follow step is taken here on a copy: the follow target, its lerp and the bounds, as Camera.preRender
 * does. A camera that follows nothing, has a deadzone or is panning keeps its own view.
 */
export function nextView(cam: CameraLike): View {
  const follow = cam._follow;
  const v = cam.worldView;
  if (!follow || cam.deadzone || cam.panEffect?.isRunning) return v;
  const lerp = cam.lerp;
  const step = (from: number, to: number, t: number): number => (to - from) * t + from;
  let sx = step(cam.scrollX, follow.x - cam.followOffset.x - cam.width * cam.originX, lerp.x);
  let sy = step(cam.scrollY, follow.y - cam.followOffset.y - cam.height * cam.originY, lerp.y);
  if (cam.useBounds && cam.clampX && cam.clampY) {
    sx = cam.clampX(sx);
    sy = cam.clampY(sy);
  }
  const w = cam.width / cam.zoomX;
  const h = cam.height / cam.zoomY;
  return { x: sx + cam.width * 0.5 - w * 0.5, y: sy + cam.height * 0.5 - h * 0.5, width: w, height: h };
}
