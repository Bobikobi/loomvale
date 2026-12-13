/**
 * The valley's 9 lamp posts as the land's scene.json (sha256 c78778b1..., painted-store-1) places them: scene number, the piece's corner. A new cut renumbers them; the
 * emitters file names them by piece id, so what this pins is the arithmetic, not the numbers: the lamp list written from the emitters is the list the land's shine file held
 * (#1204, #1265).
 */
export const PLACED = [
  { i: 8, x0: 1293, y0: 6 }, { i: 11, x0: 997, y0: 10 }, { i: 12, x0: 1092, y0: 12 }, { i: 60, x0: 1494, y0: 83 }, { i: 73, x0: 762, y0: 117 },
  { i: 93, x0: 1332, y0: 167 }, { i: 94, x0: 1523, y0: 168 }, { i: 100, x0: 996, y0: 212 }, { i: 101, x0: 1098, y0: 213 },
];
/** the shine file's `lamps` as they stood on develop before the emitters took them (x, y of the lit glass, the post's foot row), in scene px. */
export const TYPED: [number, number, number][] = [[779, 135, 170], [1099, 27, 70], [1010, 232, 269], [1102, 232, 269], [1320, 20, 62], [1502, 100, 140], [1340, 184, 250], [1533, 185, 250], [1008, 27, 71]];

/** The 6 houses of the valley that carry a glass pane, as the same scene.json places them: scene number, the piece's corner (the 9 panes are theirs: painted-openings.test.ts). */
export const PLACED_HOUSES = [
  { i: 0, x0: 908, y0: 1 }, { i: 3, x0: 1352, y0: 1 }, { i: 18, x0: 1113, y0: 1 }, { i: 24, x0: 771, y0: 1 }, { i: 67, x0: 1521, y0: 1 }, { i: 85, x0: 809, y0: 144 },
];
/** the valley's 9 glass panes as painted-shine.json held them before the openings took them (x, y, w, h in scene px), in the sheen's order. */
export const TYPED_PANES: [number, number, number, number][] = [[806, 30, 12, 11], [940, 3, 13, 11], [828, 197, 14, 11], [856, 198, 13, 10], [1151, 24, 13, 11], [1170, 56, 13, 12], [1447, 25, 17, 11], [1570, 74, 10, 11], [1590, 114, 13, 14]];
