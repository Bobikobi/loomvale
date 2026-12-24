import * as Phaser from 'phaser';
import { FIELD_SLACK, type FieldCells, cellsOf, serves } from './mist-field';
import { MIST_FIELD, mistFieldShader } from './mist-form';
import { type CamLook, cameraView, type PxView } from './water-rects';
import { DEFAULT_WIND } from './wind';

/**
 * The valley's three mists before the hole and the cut, worked out once a frame into one small target over the view (mist-form.ts MIST_FIELD): the drift moves them in every frame, so they are not
 * kept longer. One pass with one draw, a cell for every 16 screen px at the game's zoom. The target is made for the mist's first frame and again only when the window asks for a larger one or a
 * much smaller one.
 * Only the main camera's view is covered: the one other camera of the scene (scenes/peek.ts) leaves the air out.
 */
export class MistField {
  /** the land the target covers now, as its programs read it: x, y of its top left and its size, scene px */
  readonly box: [number, number, number, number] = [0, 0, 1, 1];
  private target?: { tex: Phaser.Textures.DynamicTexture; w: number; h: number };
  private n = 0;
  private readonly maker: Phaser.GameObjects.Shader;
  private readonly cells: FieldCells = { x: 0, y: 0, w: 0, h: 0 };
  private readonly look: CamLook = { scrollX: 0, scrollY: 0, width: 0, height: 0, zoom: 1 };

  /**
   * @param at the land's origin in world px, `art` its scene px a world px
   * @param noise the noise tile's key and `texels` its side; `time` the mists' clock, seconds
   * @param shown whether the mist is drawn at all this frame
   * @param made told the key of each target made, before the frame that draws from it
   */
  constructor(
    private readonly world: Phaser.Scene,
    private readonly at: readonly [number, number],
    private readonly art: number,
    noise: string,
    texels: number,
    time: () => number,
    private readonly shown: () => boolean,
    private readonly made: (key: string) => void,
  ) {
    this.maker = new Phaser.GameObjects.Shader(
      world,
      {
        name: 'painted-mist-field',
        fragmentSource: mistFieldShader(DEFAULT_WIND, texels),
        setupUniforms: (set: (name: string, value: unknown) => void) => {
          set('uNoise', 0);
          set('uBox', this.box);
          set('uTime', time());
        },
      } as unknown as Phaser.Types.GameObjects.Shader.ShaderQuadConfig,
      0,
      0,
      1,
      1,
      [noise],
    ).setOrigin(0);
    // a camera that follows moves in its own pre-render, after the scene's: its view is read there, and before the scene draws otherwise (as the still water's, waterstill-layers.ts)
    const cam = world.cameras.main;
    const { FOLLOW_UPDATE } = Phaser.Cameras.Scene2D.Events;
    const { PRE_RENDER, SHUTDOWN } = Phaser.Scenes.Events;
    const still = (): void => {
      if (!(cam as unknown as { _follow?: unknown })._follow || cam.panEffect.isRunning) this.draw();
    };
    cam.on(FOLLOW_UPDATE, this.draw, this);
    world.events.on(PRE_RENDER, still);
    world.events.once(SHUTDOWN, () => {
      cam.off(FOLLOW_UPDATE, this.draw, this);
      world.events.off(PRE_RENDER, still);
      this.maker.destroy();
      if (this.target) world.textures.remove(this.target.tex);
      this.target = undefined;
    });
  }

  /** The target, made where there is none or the one there does not serve the need. */
  private targetFor(need: { w: number; h: number }): NonNullable<MistField['target']> {
    const old = this.target;
    if (old && serves(old, need)) return old;
    const tex = this.world.textures.addDynamicTexture(`painted:mist-field-${++this.n}`, need.w + FIELD_SLACK, need.h + FIELD_SLACK)!;
    // the game reads its textures hard-edged; the fields are read smooth between their cells
    tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
    this.target = { tex, w: tex.width, h: tex.height };
    this.maker.setSize(tex.width, tex.height);
    this.made(tex.key);
    if (old) this.world.textures.remove(old.tex);
    return this.target;
  }

  /** What the main camera will draw this frame, scene px, with a margin for the rounding of its scroll and for a running shake. */
  private view(): PxView {
    const cam = this.world.cameras.main;
    const sh = cam.shakeEffect;
    const shake = sh.isRunning ? Math.max(sh.intensity.x * cam.width, sh.intensity.y * cam.height) * cam.zoom * this.art : 0;
    const { look } = this;
    look.scrollX = cam.useBounds ? cam.clampX(cam.scrollX) : cam.scrollX;
    look.scrollY = cam.useBounds ? cam.clampY(cam.scrollY) : cam.scrollY;
    look.width = cam.width;
    look.height = cam.height;
    look.zoom = cam.zoom;
    return cameraView(look, this.at, this.art, 1 + Math.ceil(shake));
  }

  /** Before the camera draws: the fields over its view. Nothing while the mist is hidden or the page has lost its GPU context; the first frame after either draws them whole. */
  private draw(): void {
    if (!this.shown() || (this.world.renderer as Phaser.Renderer.WebGL.WebGLRenderer).contextLost) return;
    const need = cellsOf(this.view(), this.cells);
    const { tex, w, h } = this.targetFor(need);
    this.box[0] = need.x;
    this.box[1] = need.y;
    this.box[2] = w * MIST_FIELD.cell;
    this.box[3] = h * MIST_FIELD.cell;
    tex.clear();
    tex.draw(this.maker);
    tex.render();
  }
}
