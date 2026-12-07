import type { Viewport } from './cdp';

/** The one phone play viewport: the phone lies on its side (owner, 14.11; #720). */
export const PHONE: Viewport = { width: 844, height: 390, mobile: true };

/** The desktop play viewport the openings and the frame walks use. */
export const DESKTOP: Viewport = { width: 1280, height: 800, mobile: false };

/** The 1080 desktop the frame walk measures on (the owner's "1080 runs S", DECISIONS 2026-12-06): 1920 x 1080 CSS at device ratio 1. */
export const DESKTOP_1080: Viewport = { width: 1920, height: 1080, mobile: false };

/** Portrait exists only to prove that the game asks for landscape play. */
export const PORTRAIT_PHONE: Viewport = { width: PHONE.height, height: PHONE.width, mobile: true };

/** Camera coverage uses a real high-density phone canvas. */
export const PHONE_3X: Viewport = { ...PHONE, scale: 3 };
