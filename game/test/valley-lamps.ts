/** Audit the placed pictures again when the scene's cut changes. Lamp pictures have several different scene kinds. */
export const LAMP_SCENE_SHA = '4e6f40f8a5d0f16f19b2e95864a4fb62d1099b8857dc134ef52359705edd5e2b';
export const LAMP_PICTURES: { i: number; id: string; x0: number; y0: number; darkReason?: string }[] = [
  { i: 8, id: 'dc65d22681c3', x0: 1293, y0: 6 },
  { i: 11, id: '767dc5367b80', x0: 997, y0: 10 },
  { i: 12, id: 'e3422b0d04a8', x0: 1092, y0: 11 },
  { i: 60, id: '0ccd8a2b1d14', x0: 1494, y0: 83 },
  { i: 73, id: 'd1e3ebbde67a', x0: 762, y0: 117 },
  { i: 93, id: '8156151fc07c', x0: 1332, y0: 167 },
  { i: 94, id: '21d514131160', x0: 1523, y0: 168 },
  { i: 100, id: '89005ef206a7', x0: 991, y0: 212 },
  { i: 101, id: 'a7400decf582', x0: 1096, y0: 213 },
  { i: 359, id: '9d202702e029', x0: 69, y0: 902, darkReason: 'the lamp shares the house cut and needs its own piece for bounded self-light' },
  { i: 652, id: '1a9f7ab146fa', x0: 2061, y0: 1071 },
];
export const PLACED = LAMP_PICTURES.filter((piece) => !piece.darkReason);
/** Glass point and pool row in scene pixels, preserving the original sheen order and appending the wood hut lamp. */
export const TYPED: [number, number, number][] = [[779, 135, 170], [1099, 27, 70], [1010, 232, 269], [1102, 232, 269], [1320, 20, 62], [1502, 100, 140], [1340, 184, 250], [1533, 185, 250], [1008, 27, 71], [2084, 1111, 1138]];

/** The 6 houses of the valley that carry a glass pane, as the same scene.json places them: scene number, the piece's corner (the 9 panes are theirs: painted-openings.test.ts). */
export const PLACED_HOUSES = [
  { i: 0, x0: 907, y0: 0 }, { i: 3, x0: 1332, y0: 0 }, { i: 18, x0: 1112, y0: 0 }, { i: 24, x0: 763, y0: 0 }, { i: 67, x0: 1518, y0: 0 }, { i: 85, x0: 808, y0: 144 },
];
/** the valley's 9 glass panes as painted-shine.json held them before the openings took them (x, y, w, h in scene px), in the sheen's order. */
export const TYPED_PANES: [number, number, number, number][] = [[806, 30, 12, 11], [940, 3, 13, 11], [828, 197, 14, 11], [856, 198, 13, 10], [1151, 24, 13, 11], [1170, 56, 13, 12], [1447, 25, 17, 11], [1570, 74, 10, 11], [1590, 114, 13, 14]];
