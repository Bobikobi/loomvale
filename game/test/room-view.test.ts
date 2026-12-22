import { describe, expect, test } from 'vitest';
import { roomCentreY, roomZoom } from '../src/room-view';
import { cameraZoom } from '../src/view';

/** the room of scenes/room.ts: 7 x 9 tiles of 16 units and its rim of 4 on each side */
const W = 7 * 16 + 8;
const H = 9 * 16 + 8;
/** what the room was drawn at before: the largest step that shows all of it */
const whole = (w: number, h: number): number => 4 * Math.max(1, Math.floor(Math.min(w / (W * 4), h / (H * 4))));

describe('the size of a room (the owner, 22.12: twice the size)', () => {
  test('on a 1920 x 1080 screen it is twice what it was, the valley\'s own step', () => {
    expect(whole(1920, 1080)).toBe(4);
    expect(roomZoom(1920, 1080, W, H)).toBe(8);
    expect(roomZoom(1920, 1080, W, H)).toBe(cameraZoom(1080));
  });

  test.each([[1280, 720], [1280, 800], [2560, 1440], [3840, 2160], [1170, 2532], [2532, 1170], [1080, 2340], [780, 1688], [360, 640], [320, 480]])(
    'on %i x %i: a whole step, never smaller than it was, never past the valley\'s own unless the whole room fits so, and the width shows wherever it did',
    (w, h) => {
      const zoom = roomZoom(w, h, W, H);
      expect(zoom % 4).toBe(0);
      expect(zoom).toBeGreaterThanOrEqual(whole(w, h));
      expect(zoom).toBeLessThanOrEqual(Math.max(whole(w, h), cameraZoom(Math.min(w, h))));
      if (w >= W * 4) expect(zoom * W).toBeLessThanOrEqual(w);
    },
  );
});

describe('the view follows the player up and down, and looks ahead', () => {
  const top = -4;
  const bottom = 148;
  const view = 1080 / 8;
  /** the feet at the foot of the row before Pell's counter, the farthest from the wall one can stand and still talk to Pell; at the door */
  const COUNTER = 6 * 16;
  const DOOR = 9 * 16 - 8;

  test('on 1920 x 1080 the back wall shows to its top from the counter, the room\'s foot at the door, and nothing past either', () => {
    expect(roomCentreY(COUNTER - 0.25, view, top, bottom) - view / 2).toBe(top);
    expect(roomCentreY(3 * 16, view, top, bottom) - view / 2).toBe(top);
    expect(roomCentreY(DOOR, view, top, bottom) + view / 2).toBe(bottom);
  });

  test.each([[844, 390], [812, 375], [667, 375], [640, 360]])('on %i x %i the feet at the counter stay clear of the "Talk to" button', (w, h) => {
    const zoom = roomZoom(w, h, W, H);
    const feet = h / 2 + (COUNTER - roomCentreY(COUNTER, h / zoom, top, bottom)) * zoom;
    // the button's top edge is 56 px above the screen's foot (the still of 22.12 at 844 x 390)
    expect(h - 56 - feet).toBeGreaterThanOrEqual(24);
  });

  test.each([1080 / 8, 390 / 4, 360 / 4])('the view moves with the walk and never jumps (a view %d units high)', (viewH) => {
    for (let y = 3 * 16; y < 9 * 16; y += 0.25) {
      const step = roomCentreY(y + 0.25, viewH, top, bottom) - roomCentreY(y, viewH, top, bottom);
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThanOrEqual(0.25);
    }
  });

  test('a room that shows whole stands still in the middle, wherever the player is', () => {
    for (const y of [40, 72, 140]) expect(roomCentreY(y, 200, top, bottom)).toBe(72);
  });
});
