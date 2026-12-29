import type * as Phaser from 'phaser';
import { WIND_TEXTURE_SIDE, type WindGrid } from './wind-field';

type Renderer = Phaser.Renderer.WebGL.WebGLRenderer;

const PLAIN: Phaser.Types.Renderer.WebGL.WebGLGlobalParameters = { texturing: { flipY: false, premultiplyAlpha: false } };

/** One nearest RGBA8 texture shared by the existing draw paths. */
export class WindTexture {
  readonly texture: Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper;
  private readonly uploadUnit: number;
  private readonly uploadBinding: Phaser.Types.Renderer.WebGL.WebGLGlobalParameters;
  private ready = false;
  private calm = false;
  private width = 0;
  private height = 0;

  constructor(private readonly renderer: Renderer, readonly grid: WindGrid) {
    const gl = renderer.gl;
    this.uploadUnit = renderer.glTextureUnits.units.length - 1;
    this.uploadBinding = { bindings: { activeTexture: this.uploadUnit } };
    this.texture = renderer.createTexture2D(0, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, gl.RGBA,
      undefined, WIND_TEXTURE_SIDE, WIND_TEXTURE_SIDE, false, true, false);
  }

  upload(): void {
    if (this.renderer.contextLost) {
      this.ready = false;
      return;
    }
    const { grid, renderer } = this;
    if (this.ready && this.calm && !grid.active && grid.width <= this.width && grid.height <= this.height) return;
    const gl = renderer.gl;
    renderer.glTextureUnits.bind(this.texture, this.uploadUnit, false, false);
    renderer.glWrapper.updateBindingsActiveTexture(this.uploadBinding);
    // the numbers go up as they are: the flip and the multiply a picture leaves on would turn the rows over and break every number
    renderer.glWrapper.updateTexturing(PLAIN);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, grid.width, grid.height, gl.RGBA, gl.UNSIGNED_BYTE, grid.rgba);
    this.width = grid.width;
    this.height = grid.height;
    this.ready = true;
    this.calm = !grid.active;
  }

  bind(unit: number): void {
    this.renderer.glTextureUnits.bind(this.texture, unit, false, false);
  }

  destroy(): void {
    // through the renderer, so its list of textures to make again after a lost context forgets this one too
    this.renderer.deleteTexture(this.texture);
  }
}
