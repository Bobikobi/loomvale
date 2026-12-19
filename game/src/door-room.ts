/**
 * The room seen through an open door (public #1521): ONE drawn picture per floor kind, 15 x 29 art px, the size of the opening of Pell's door; a door of another box takes it by
 * nearest pixel (door-leaf.ts `fitRoom`). Nothing here was drawn by hand or by code: `pnpm kit:gen --drawer codex` drew each as a 45 x 87 room seen straight through a doorway (a back wall
 * above its skirting, a floor, a shelf with three jars as the one thing of a house; no door, no lamp light), the drafts are kept in the drafts store, and the take was brought down to the
 * opening by area average and snapped to the shared ramps (the tiles: rust, bark, linen, wood; the boards: wood, bark, linen). Draft ids: tiles 9f6d86236fc6a396 (take 3, the top
 * 12 percent, a ceiling beam, cut off), boards 04a788b046fae7b7 (take 2). The picture carries no light: the day shade and the lamp are laid over it in door-leaf.ts.
 * The pixels are RGB, row by row, base64.
 */
import type { DoorFloor, RoomPicture } from './door-leaf';

interface Baked {
  w: number;
  h: number;
  /** the rows from the top that are the back wall and its skirting */
  wall: number;
  rgb: string;
}

const BAKED: Record<DoorFloor, Baked> = {
  tiles: { w: 15, h: 29, wall: 11, rgb: '88eg69Oi69Oi69Oi69Oi69Oi69Oi69Oi69Oi88eg88eg69Oi69Oi69Oi88eg88eg69Oi69Oi69Oi69Oi69Oi69Oi69Oi1q5iei8USh0Q1q5iyZpe1q5iXhwo88eg69Oi69Oi69Oi69Oi69Oi69Oi69OiqINP6ZA6qUgaRDAfz2ojPx4X4lM/88eg69Oi69Oi69Oi69Oi69Oi69Oi88egbkImqUgaei8UbkImz2ojPx4Xei8U88eg69Oi69Oi69Oi69Oi69Oi69Oi88egqUgaei8Uei8Uf0Uqei8Uei8Uei8U88eg69Oi69Oi69Oi69Oi69Oi69Oi88egZEouHxIQf0UqbkImbkImbkImbkIm88eg69Oi69Oi69Oi69Oi69Oi69Oi69Oi88egPx4X88eg88eg88eg88eg88eg88eg69Oi69Oi69Oi69Oi69Oi69Oi69Oi69Oi88eg69Oi69Oi69Oi69Oi88eg88eg69Oi69Oi69Oi69Oi69Oi69Oi69Oi69Oi69Oi69Oi69Oi69Oi69Oi88egqINPqINPqINPqINPqINPqINPqINPqINPqINPqINPqINPqINPqINPqINPqINPKhgQSh0QSh0QKhgQKhgQSh0QKhgQSh0QSh0QSh0QSh0QKhgQSh0QKhgQSh0Qfl08uGYfuGYfuGYffl08fl08fl08nms8uGYfuGYfz2ojfl08fl08fl08fl08qINPzI5VzI5V04xmqINPqINPqINP04xmzI5VzI5VzI5VqINPqINPqINPqINPqINPfl08fl08qINP6ZA66ZA66ZA6qINPfl08fl08fl08zI5Vz2ojz2ojzI5Vnms8fl08fl08qINP6ZA66ZA66ZA6qINPfl08fl08fl08zI5V6ZA6z2ojzI5VqINPqINPqINP04xmzI5VzI5VzI5V04xmqINPqINPqINP04xmzI5VzI5VzI5V6ZA66ZA66ZA6zI5Vfl08fl08fl08qINP6ZA66ZA6z2ojqINPfl08fl08fl086ZA66ZA66ZA6qINPfl08fl08fl08qINP6ZA66ZA6z2ojqINPfl08fl08fl086ZA66ZA66ZA6qINPnms8nms8nms8qINP6ZA6zI5V6ZA6zI5Vnms8nms8nms8qINPqINPqINP04xmzI5VzI5VzI5V04xmqINPqINPqINPqINPzI5VzI5VzI5Vfl08fl08fl08zI5V6ZA66ZA66ZA6qINPfl08fl08fl08qINPz2oj6ZA66ZA6fl08fl08fl08zI5V6ZA66ZA66ZA6qINPfl08fl08fl08qINPz2oj6ZA66ZA6fl08fl08fl08zI5V6ZA66ZA66ZA6qINPfl08fl08fl08qINP6ZA66ZA66ZA604xm04xm04xmqINPqINPqINPqINP04xmzI5VzI5VzI5V04xmqINPqINPqINP6ZA66ZA6zI5Vnms8fl08fl08fl08qINPz2ojz2ojz2oj6ZA6nms8fl08fl086ZA66ZA6zI5Vfl08fl08fl08fl08qINPz2ojz2ojz2ojz2ojqINPfl08fl086ZA66ZA6zI5Vfl08fl08fl08fl08qINPz2oj6ZA6z2oj6ZA6qINPfl08fl08zI5VzI5V04xmnms8nms8nms8nms804xmzI5VzI5VzI5VzI5VqINPnms8nms8nms8qINPqINPzI5VzI5VzI5VzI5V04xmnms8nms8qINPqINP04xmzI5VzI5V' },
  boards: { w: 15, h: 29, wall: 12, rgb: 'zI5VzI5VzI5VzI5V1q5i7ag61q5i9qB/7ag69qB/7ag6zI5V7ag6zI5VzI5VzI5V7ag688eg1q5i9qB/9qB/9qB/9qB/qINPnms8zI5V9qB/9qB/9qB/7ag67ag69qB/+N5i9qB/9qB/9qB/9qB/yZpeqDAvqDAvXi4gnms8fl08zI5VqINPzI5V+N5i9qB/9qB/9qB/9qB/9qB/nms84lM/qDAvXhwozI5VzI5VXi4gqDAv7ag6+N5i9qB/9qB/88eg+N5izI5Vf0Uqf0UqXi4gXi4gf0Uqf0UqXi4gf0Uq1q5i+N5i1q5i88eg88eg9qB/zI5VXi4gXi4gbkImbkImbkImbkImbkImbkIm7ag69qB/9qB/88eg+N5i+N5i9qB/nms8bkImzI5VzI5VzI5VzI5VzI5VzI5V7ag69qB/+N5i88eg1q5i88eg9qB/9qB/1q5i9qB/9qB/+N5i1q5i1q5i7ag6zI5V7ag69qB/9qB/1q5i88eg9qB/9qB/9qB/1q5i+N5i1q5i7ag69qB/zI5VzI5V1q5i9qB/1q5i1q5i+N5i1q5i9qB/9qB/9qB/1q5i+N5i1q5i7ag6zI5Vf0Uqf0Uqf0Uqf0Uqf0Uqfl08f0Uqf0Uqf0Uqf0Uqf0Uqf0Uqf0Uqf0UqbkImPx4XXi4gXi4gXi4gXi4gXi4gXi4gXi4gPSYYXi4gXi4gXi4gXi4gXi4gPx4Xf0UquGYfuGYfo2M6uGYfuGYfo2M6uGYff0UquGYfuGYff0UquGYfuGYff0Uqo2M6uGYfuGYfuGYfuGYfuGYfo2M6uGYfuGYfuGYfuGYfuGYfuGYfuGYff0UquGYfuGYff0UquGYfuGYfuGYfo2M6uGYfuGYfuGYfuGYfuGYfo2M6uGYfuGYfuGYfuGYff0UqzI5VuGYfo2M6o2M6uGYfuGYfo2M6uGYfuGYfo2M6uGYfuGYfuGYfuGYfo2M6uGYfuGYff0UquGYfuGYfuGYfo2M6uGYfuGYfo2M6uGYfuGYfuGYfuGYfo2M6uGYfuGYff0UquGYfuGYfuGYfo2M6uGYfuGYff0UquGYfuGYfuGYfuGYfo2M6uGYfuGYff0UqzI5VuGYfuGYfo2M6o2M6uGYff0UquGYfuGYfuGYfuGYfnms8o2M6f0Uqf0UqzI5VuGYfuGYfo2M6uGYfuGYfuGYfo2M6uGYfuGYfo2M6qINPuGYfuGYfo2M6zI5VuGYfuGYfo2M6uGYfuGYfuGYfo2M6uGYfo2M6f0UquGYfuGYfuGYff0UqzI5VuGYfuGYff0UqzI5VuGYfuGYff0UquGYfuGYff0UqzI5VuGYfuGYff0UqzI5VuGYfuGYff0UqzI5VuGYfuGYff0UquGYfuGYfo2M6uGYfuGYfuGYfo2M6zI5VuGYfuGYff0UqzI5VuGYfuGYff0UquGYfuGYfo2M6uGYfuGYfuGYfo2M6zI5VuGYfuGYff0UqzI5VuGYfuGYff0UquGYfuGYfnms8uGYfo2M6uGYfo2M6uGYfuGYfuGYff0UqzI5VuGYfuGYfuGYfo2M6uGYfnms8uGYfuGYfuGYff0UquGYfo2M6uGYff0UqzI5VuGYff0UquGYfo2M6f0UqzI5VuGYfuGYfuGYfo2M6uGYfuGYfo2M6o2M6uGYfuGYfuGYfuGYff0Uqf0UqzI5VuGYfuGYfuGYfo2M6uGYfuGYfuGYff0Uqo2M6uGYfuGYfuGYff0Uq' },
};

const decoded = new Map<DoorFloor, RoomPicture>();

/** The drawn room of a floor kind as RGBA, decoded once. */
export function roomPicture(kind: DoorFloor): RoomPicture {
  const have = decoded.get(kind);
  if (have) return have;
  const b = BAKED[kind];
  const raw = atob(b.rgb);
  const data = new Uint8ClampedArray(b.w * b.h * 4);
  for (let i = 0; i < b.w * b.h; i++) {
    data[i * 4] = raw.charCodeAt(i * 3);
    data[i * 4 + 1] = raw.charCodeAt(i * 3 + 1);
    data[i * 4 + 2] = raw.charCodeAt(i * 3 + 2);
    data[i * 4 + 3] = 255;
  }
  const p: RoomPicture = { w: b.w, h: b.h, data, wall: b.wall };
  decoded.set(kind, p);
  return p;
}
