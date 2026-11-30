/**
 * The sprite entries the page's own pictures (the panels' portraits, the inventory's icons, the title) keep when a painted land lays its reduced cast over the bundle
 * (painted-scale.ts): the page draws those at a size of its own, from the sheets as drawn, so they read the entry as the bundle first had it. Empty on the pixel ground.
 */
import type { SpriteInfo } from '@game/kernel';

export const uiOriginals = new Map<string, SpriteInfo>();
