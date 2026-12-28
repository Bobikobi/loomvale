/**
 * The flowers of a painted land a butterfly may sit on (butterflies.ts): the blossom itself, in scene px. They are part of the ground's own picture and no file names them,
 * so each was picked by looking at the plate and laid on its brightest blossom (28.12.2026, track #1307). A land without a row has its bushes and rocks alone.
 */
export const FLOWER_PERCHES: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  'valley-v1': [
    [2164, 1198], [2151, 1241], [2169, 1253], [2040, 975], [2436, 1104], [2379, 1140], [1915, 1461], [1675, 1350],
    [2276, 1442], [2313, 1550], [1994, 299], [1918, 272], [1993, 687], [2132, 774], [1939, 516], [2312, 859],
    [1728, 168], [1680, 541], [1183, 390], [1623, 527], [236, 313], [175, 481], [438, 682], [427, 868],
    [177, 191], [247, 667], [643, 482], [145, 988], [205, 1261], [724, 1010], [794, 937],
  ],
};
