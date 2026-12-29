// The cut sheet is mono PCM at 44.1 kHz. Ranges are [first sample, sample count].
export const FIRE_RATE = 44_100;
/** The recording's calm 32 s under 450 Hz, for the roar. It is kept ten samples in one, so a tenth of the pace is its own; it plays a tenth slower than that, for a calmer fire. */
export const FIRE_ROAR = [0, 141120] as const;
export const ROAR_PACE = 0.09;
export const FIRE_TICK = [
  [141121, 1852], [142974, 1852], [144827, 1852], [146680, 1852], [148533, 1852],
  [150386, 1852], [152239, 1852], [154092, 1852], [155945, 1852], [157798, 1852],
  [159651, 1852], [161504, 1852], [163357, 1852], [165210, 1852], [167063, 1852],
  [168916, 1852], [170769, 1852], [172622, 1852], [174475, 1852], [176328, 1852],
  [178181, 1852], [180034, 1852], [181887, 1852], [183740, 1852], [185593, 1852],
] as const;
export const FIRE_SNAP = [
  [187446, 2646], [190093, 2646], [192740, 2646], [195387, 2646], [198034, 2646],
  [200681, 2646], [203328, 2646], [205975, 2646], [208622, 2646], [211269, 2646],
  [213916, 2646], [216563, 2646],
] as const;
export const FIRE_POP = [
  [219210, 3528], [222739, 3528], [226268, 3528], [229797, 3528], [233326, 3528],
  [236855, 3528],
] as const;
