import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ BlendModes: { NORMAL: 0, MULTIPLY: 'MULTIPLY', ADD: 'ADD', ERASE: 'ERASE' }, Textures: { FilterMode: { NEAREST: 1, LINEAR: 0 } } }));

import { smallBird } from '../src/cast-layer';

describe('the contact line under a small bird (?birdcontact=1)', () => {
  it('is for a sparrow and a crow, whatever the view, and for no other creature or prop', () => {
    for (const view of ['front', 'back', 'left', 'right']) {
      expect(smallBird(`core/base-kit:creatures/sparrow_idle_${view}`)).toBe(true);
      expect(smallBird(`core/base-kit:creatures/crow_idle_${view}`)).toBe(true);
    }
    for (const key of ['core/base-kit:creatures/hare_alert_left', 'core/base-kit:creatures/wolf_idle_front', 'core/base-kit:props/rock_small', 'figure']) expect(smallBird(key)).toBe(false);
  });
});
