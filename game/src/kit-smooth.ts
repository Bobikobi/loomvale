/**
 * The kit's native sheets sampled smooth at their pixel seams (view.ts kitSmoothWanted; option F of the 1080 card, manager 06.12, the look OPEN for the owner). Where the
 * frame is drawn straight at a p whose kit sheet pixel is not whole (2.25 device px at x3), nearest draws each sheet pixel 2 or 3 px wide and the widths crawl as a sprite
 * moves. Here the kit's textures are filtered linearly with Phaser's smooth pixel art sampling: a sheet pixel's seam is blended (the band is one screen pixel: at the kit's 1.56 screen px a sheet pixel on a figure at 50 that is most of it, so there the drawing reads as bilinear, the full resolution the owner picked), which is what the D frame's area reduction gives, without drawing the frame larger. The painting keeps nearest. The figures (a body, a creature, the elder and the trader) take it by default at a straight frame (the owner's pick of 16.12 12:4x, "3", full resolution). The kit's textures are the refs the
 * cast overlay names (painted-scale.ts castFactor): every kit picture drawn at its native size on a painted land; a texture added later follows the switch as it arrives.
 */
import * as Phaser from 'phaser';
import { isFigurePath } from './contact';
import { TORCH_PREFIX, untorched } from './held-torch';
import { castFactor } from './painted-scale';

const bound = new WeakSet<Phaser.Game>();
/** `all`: every kit picture (`?kitsmooth=1`); `figures`: only the figures (contact.ts isFigurePath), by default at a straight frame (view.ts figureSmoothWanted) */
const state = new WeakMap<Phaser.Game, { all: boolean; figures: boolean }>();

/** The kit key a derived texture follows: a body-light overlay `body:<kit key>:<side>` (cast-layer.ts bodyTexture) is sampled as the figure it is laid over, or it would be a hard edge on a smooth base; a torch copy `torch:<kit key>` (held-torch.ts) as the sheet it was made from */
function baseKey(key: string): string {
  const at = key.lastIndexOf(':');
  return untorched(key.startsWith('body:') && at > 5 ? key.slice(5, at) : key);
}

function apply(textures: Phaser.Textures.TextureManager, key: string, on: { all: boolean; figures: boolean }): void {
  const base = baseKey(key);
  if (!castFactor.has(base) || !textures.exists(key)) return;
  const smooth = on.all || (on.figures && isFigurePath(base.slice(base.indexOf(':') + 1)));
  const t = textures.get(key);
  t.setFilter(smooth ? Phaser.Textures.FilterMode.LINEAR : Phaser.Textures.FilterMode.NEAREST);
  // null: the game's own setting (off); true: the seam-smoothing sampling for this texture alone
  t.smoothPixelArt = smooth ? true : null;
}

/** Sets the kit's sampling for the frame now drawn: every picture smooth (`all`), only the figures (`figures`), or nearest as before. */
export function smoothKit(game: Phaser.Game, all: boolean, figures = false): void {
  const textures = game.textures;
  const next = { all, figures };
  if (!bound.has(game)) {
    bound.add(game);
    textures.on(Phaser.Textures.Events.ADD, (key: string) => {
      const now = state.get(game);
      if (now && (now.all || now.figures)) apply(textures, key, now);
    });
  }
  const was = state.get(game) ?? { all: false, figures: false };
  if (was.all === all && was.figures === figures) return;
  state.set(game, next);
  for (const key of castFactor.keys()) apply(textures, key, next);
  // the body-light overlays and torch copies already made follow their figure
  for (const key of textures.getTextureKeys()) if (key.startsWith('body:') || key.startsWith(TORCH_PREFIX)) apply(textures, key, next);
}

/** The sampling a derived texture takes now (cast-layer.ts: the body-light overlay is made after the switch, and its own ADD event comes before its filter is set). */
export function followKit(game: Phaser.Game, key: string): void {
  const now = state.get(game);
  apply(game.textures, key, now ?? { all: false, figures: false });
}

/** Whether the whole kit is sampled smooth now, for the debug door. */
export function kitSmoothNow(game: Phaser.Game): boolean {
  return state.get(game)?.all ?? false;
}

/** Whether the figures are sampled smooth now, for the debug door. */
export function figureSmoothNow(game: Phaser.Game): boolean {
  return state.get(game)?.figures ?? false;
}
