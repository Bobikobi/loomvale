/**
 * The wet ground worked out once an art pixel (painted-wet.ts has the shader): a screen shows an art pixel as 9 of its own and the shader gives them one colour, so it runs for the art pixels in
 * view into one target, and a quad of one reading lays them on the ground, unit by unit, only where wet patches reach. As the still water's cells (waterstill-layers.ts), beside them in the frame.
 */
import * as Phaser from 'phaser';
import type { WetTargets } from './painted-wet-ground';
import { type PxRect, type PxView, cellRoutePays, fitView, targetSizeOf, visiblePart } from './water-rects';
import { CELL_BLIT_FS, camView } from './waterstill-layers';

/** art px to a world px */
const ART = 4;

/** One ground unit's wet layer. */
export interface WetPart {
  unit: PxRect;
  /** where wet patches reach on it, art px: nothing outside is worked out or laid; undefined when none do, or the unit is not shown */
  box?: PxRect;
  /** the part of the unit `heavy` works out now, from its top left (art px), and its share of the target */
  part: readonly number[];
  crop: readonly number[];
  /** the wet shader, off the display list: drawn into the target */
  heavy: Phaser.GameObjects.Shader;
  blit: Phaser.GameObjects.Shader;
  /** the wet shader over the whole unit at every screen pixel, for a frame the cells do not pay or do not serve; made at the first such frame */
  screen?: Phaser.GameObjects.Shader;
}

/** The quad that lays a part of the cells' target, `crop`. */
export function blitConfig(crop: () => readonly number[]): Phaser.Types.GameObjects.Shader.ShaderQuadConfig {
  return {
    name: 'painted-water-cells',
    fragmentSource: CELL_BLIT_FS,
    setupUniforms: (set: (name: string, value: unknown) => void) => {
      set('uCells', 0);
      set('uCrop', crop());
      // a target is stored bottom row first
      set('uFlip', 1);
    },
  } as unknown as Phaser.Types.GameObjects.Shader.ShaderQuadConfig;
}

export class WetCells {
  /** the last frame's shaded art pixels and laid parts, for a counter */
  cells = 0;
  laid = 0;
  private screen = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly origin: readonly [number, number],
    private readonly targets: WetTargets,
    private readonly parts: ReadonlyMap<string, WetPart>,
  ) {
    // a camera that follows moves in its own pre-render, after the scene's: its view is read there
    scene.cameras.main.on(Phaser.Cameras.Scene2D.Events.FOLLOW_UPDATE, this.draw, this);
    scene.events.on(Phaser.Scenes.Events.PRE_RENDER, this.still, this);
  }

  /** Whether this frame takes the wet shader at every screen pixel: a second camera shows, or one draws an art pixel as less than one of the screen's (the peek's does from before it shows). */
  route(): boolean {
    const main = this.scene.cameras.main;
    this.screen = !this.targets.cells;
    for (const c of this.scene.cameras.cameras) if (!cellRoutePays([c.zoom], ART) || (c !== main && c.visible && c.alpha > 0)) this.screen = true;
    return this.screen;
  }

  /** The quads that lay the cells read another target from now on. */
  private point(): void {
    for (const p of this.parts.values()) p.blit.setTextures([this.targets.cells!.key]);
  }

  private still(): void {
    const cam = this.scene.cameras.main;
    if (!(cam as unknown as { _follow?: unknown })._follow || cam.panEffect.isRunning) this.draw();
  }

  private draw(): void {
    this.cells = 0;
    this.laid = 0;
    if (this.screen) return;
    let any = false;
    for (const p of this.parts.values()) {
      any ||= !!p.box;
      if (!p.box) p.blit.setVisible(false);
    }
    const renderer = this.scene.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
    if (!any || renderer.contextLost) return;
    const view: PxView = fitView(camView(this.scene.cameras.main, this.origin, ART), Infinity, Infinity, renderer.getMaxTextureSize());
    if (this.targets.fitCells(targetSizeOf(view))) this.point();
    const t = this.targets.cells;
    if (!t) return;
    t.clear();
    for (const p of this.parts.values()) {
      const s = p.box && visiblePart(p.box, view);
      p.blit.setVisible(!!s);
      if (!s) continue;
      const [x, y] = [s.x - view.x0, s.y - view.y0];
      p.part = [s.x - p.unit.x, s.y - p.unit.y, s.w, s.h];
      p.crop = [x / t.width, y / t.height, s.w / t.width, s.h / t.height];
      p.heavy.setPosition(x, y).setSize(s.w, s.h);
      t.draw(p.heavy);
      p.blit.setPosition(this.origin[0] + s.x / ART, this.origin[1] + s.y / ART).setSize(s.w / ART, s.h / ART);
      this.cells += s.w * s.h;
      this.laid++;
    }
    t.render();
  }

  destroy(): void {
    this.scene.cameras.main?.off(Phaser.Cameras.Scene2D.Events.FOLLOW_UPDATE, this.draw, this);
    this.scene.events.off(Phaser.Scenes.Events.PRE_RENDER, this.still, this);
  }
}
