/**
 * The kit's native sheets sampled smooth at their pixel seams (view.ts kitSmoothWanted; option F of the 1080 card, manager 06.12, the look OPEN for the owner). Where the
 * frame is drawn straight at a p whose kit sheet pixel is not whole (2.25 device px at x3), nearest draws each sheet pixel 2 or 3 px wide and the widths crawl as a sprite
 * moves. Here the kit's textures are filtered linearly with Phaser's smooth pixel art sampling: a sheet pixel's inside stays one flat colour and only the one-pixel band at
 * its seam is blended, which is what the D frame's area reduction gives, without drawing the frame larger. The painting keeps nearest. The kit's textures are the refs the
 * cast overlay names (painted-scale.ts castFactor): every kit picture drawn at its native size on a painted land; a texture added later follows the switch as it arrives.
 */
import * as Phaser from 'phaser';
import { castFactor } from './painted-scale';

const bound = new WeakSet<Phaser.Game>();
const state = new WeakMap<Phaser.Game, boolean>();

function apply(textures: Phaser.Textures.TextureManager, key: string, on: boolean): void {
  if (!castFactor.has(key) || !textures.exists(key)) return;
  const t = textures.get(key);
  t.setFilter(on ? Phaser.Textures.FilterMode.LINEAR : Phaser.Textures.FilterMode.NEAREST);
  // null: the game's own setting (off); true: the seam-smoothing sampling for this texture alone
  t.smoothPixelArt = on ? true : null;
}

/** Sets the kit's sampling for the frame now drawn: smooth at the seams, or nearest as before. */
export function smoothKit(game: Phaser.Game, on: boolean): void {
  const textures = game.textures;
  if (!bound.has(game)) {
    bound.add(game);
    textures.on(Phaser.Textures.Events.ADD, (key: string) => {
      if (state.get(game)) apply(textures, key, true);
    });
  }
  if ((state.get(game) ?? false) === on) return;
  state.set(game, on);
  for (const key of castFactor.keys()) apply(textures, key, on);
}

/** Whether the kit is sampled smooth now, for the debug door. */
export function kitSmoothNow(game: Phaser.Game): boolean {
  return state.get(game) ?? false;
}
