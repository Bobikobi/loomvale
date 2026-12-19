/**
 * `hold=halffog`, off by default: the lit fog (painted.ts fogLitQuad) worked out once per art pixel instead of once per screen pixel. Its quads are drawn into a texture of the view at one texel an
 * art pixel, and that texture is laid over the view in their place, with their blend and at their depth. On a 1920 x 1080 screen an art pixel is 2 x 2 screen pixels, so the fog's fifteen texture
 * reads run on about a quarter of the pixels; what is added is one read and the blend over the view.
 *
 * Where the picture moves: the fog's noise stands in blocks of 4 art px whose edges lie a third of an art px off the art grid (FOG_LIT_FS, the 1.333), so a block's edge moves to the nearest art px, and the
 * fog is rounded to 8 bits before its blend, not after. Pieces, walls and the ground's own colour are read per art px already.
 *
 * The quads stay visible and on the scene's list; only the main camera leaves them out. It is a trial: the look is judged on stills, then the night timing decides.
 */
import * as Phaser from 'phaser';

export const HALF_FOG_LEVER = 'halffog';
const KEY = 'painted:fog-half';
/** art px beyond the view on each side: the view is the last frame's when this is drawn (the camera follows her inside its own preRender), and she runs about 6 art px a frame */
export const HALF_FOG_SPARE = 16;

/** The texture's corner in world units and its size in texels for a view in world units at `art` art px a unit: whole art px, the view and the spare inside it. The size is the same wherever the view stands. */
export function halfFogBox(view: { x: number; y: number; width: number; height: number }, art: number): { x: number; y: number; w: number; h: number } {
  const size = (v: number): number => {
    const n = Math.ceil(v * art - 1e-6) + 1 + 2 * HALF_FOG_SPARE;
    return n + (n % 2);
  };
  const at = (v: number): number => (Math.floor(v * art) - HALF_FOG_SPARE) / art;
  return { x: at(view.x), y: at(view.y), w: size(view.width), h: size(view.height) };
}

export class HalfFog {
  private tex?: Phaser.Textures.DynamicTexture;
  private img?: Phaser.GameObjects.Image;

  constructor(private readonly scene: Phaser.Scene, private readonly art: number, private readonly depth: number) {}

  /** Before the frame is drawn: this frame's fog into the texture, and the texture over the view. `visit` gives the fog's quads. */
  step(visit: (each: (q: Phaser.GameObjects.Shader) => void) => void): void {
    const cam = this.scene.cameras.main;
    const quads: Phaser.GameObjects.Shader[] = [];
    visit((q) => {
      q.cameraFilter |= cam.id;
      if (q.visible) quads.push(q);
    });
    this.img?.setVisible(quads.length > 0);
    if (!quads.length) return;
    const box = halfFogBox(cam.worldView, this.art);
    const tex = this.sized(box.w, box.h);
    if (!tex) {
      for (const q of quads) q.cameraFilter &= ~cam.id;
      this.img?.setVisible(false);
      return;
    }
    // a camera zooms about its middle: the scroll that puts the box's corner on the texture's first texel
    const { camera } = tex;
    camera.setZoom(this.art);
    camera.setScroll(box.x - (box.w / 2) * (1 - 1 / this.art), box.y - (box.h / 2) * (1 - 1 / this.art));
    tex.clear();
    tex.draw(quads);
    tex.render();
    this.img!.setPosition(box.x, box.y).setBlendMode(quads[0]!.blendMode);
  }

  private sized(w: number, h: number): Phaser.Textures.DynamicTexture | undefined {
    if (!this.tex) {
      this.tex = this.scene.textures.addDynamicTexture(KEY, w, h, false) ?? undefined;
      if (!this.tex) return undefined;
      this.tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
      this.img = this.scene.add.image(0, 0, KEY).setOrigin(0).setScale(1 / this.art).setDepth(this.depth);
    } else if (this.tex.width !== w || this.tex.height !== h) {
      this.tex.setSize(w, h, false);
      this.tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
      this.img!.setTexture(KEY);
    }
    return this.tex;
  }

  destroy(): void {
    this.img?.destroy();
    this.tex?.destroy();
    this.img = this.tex = undefined;
  }
}
