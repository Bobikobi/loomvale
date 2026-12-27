/**
 * The room seen through an open door (public #1521): the finished room's own view for a house that has one (`houseView`), else ONE drawn picture per floor kind, 15 x 29 art px, the size of the opening of Pell's door; a door of another box takes it by
 * nearest pixel (door-leaf.ts `fitRoom`). Nothing here was drawn by hand or by code: `pnpm kit:gen --drawer codex` drew each as a 45 x 87 room seen straight through a doorway (a back wall
 * above its skirting, a floor, a shelf with three jars as the one thing of a house; no door, no lamp light), the drafts are kept in the drafts store, and the take was brought down to the
 * opening by area average and snapped to the shared ramps (the tiles: rust, bark, linen, wood; the boards: wood, bark, linen), and the plaster of the wall, whose shades the snap had scattered, is set back to one tone of the shared ramps, chosen so the day light lands it at 0.7 of the house's own plaster. Draft ids: tiles 490dc92af350e9b7 (take 4 of the tiles), boards 0d7a7a291becfc24 (take 3 of the boards); the top and bottom 5 percent of the take are cut off (the outline's margin). The picture carries no light: the day shade and the lamp are laid over it in door-leaf.ts.
 * The pixels are RGB, row by row, base64.
 */
import type { DoorFloor, RoomPicture } from './door-leaf';
import { HOUSES } from './room-house';

interface Baked {
  w: number;
  h: number;
  /** the rows from the top that are the back wall and its skirting */
  wall: number;
  rgb: string;
}

const BAKED: Record<DoorFloor, Baked> = {
  tiles: { w: 15, h: 29, wall: 12, rgb: '88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg1q5iqINPyZpe88eg1q5ij5SoyZpe88eg1q5iqINPyZpe88eg88eg88eg88ego2M6qDAvei8U88egXWF3XWF3OjVU88egnms8fl08ZEou88eg88eg88eg88egqDAvqDAvXhwo1q5iXWF3J1qZFypS1q5iZEouZEouRDAf88eg88eg88egf0Uqei8Uei8Uei8UqUgabkImRDAfXi4gqUgabkImXi4gbkImf0Uq88eg88egbkImSh0QXi4gf0Uqf0Uqf0Uqf0Uqf0Uqf0Uqf0UqXi4gSh0QbkIm88eg88eg88egXi4g9bhm88eg88eg88eg88eg88eg88eg88eg88egRDAf88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88egfl08fl08fl08fl08fl08fl08fl08fl08fl08fl08fl08fl08fl08fl08f0UqSh0QXi4gXi4gSh0QSh0QSh0QSh0QSh0QXi4gSh0QSh0QSh0QSh0QSh0QSh0QzI5Vz2oj6ZA6nms8fl08nms86ZA6z2oj6ZA6nms8fl08nms86ZA66ZA6zI5VzI5VzI5VzI5Vnms8nms8qINPzI5VzI5VzI5VqINPnms8nms8zI5VzI5VzI5Vfl08fl08qINPz2ojz2ojzI5Vfl08fl08fl08zI5Vz2ojz2ojqINPfl08fl08fl08fl08qINPz2oj6ZA6zI5Vfl08fl08fl08zI5V6ZA6z2ojqINPfl08fl08qINPqINPqINPqINPqINPzI5VqINPqINPqINPqINPqINPqINPqINPqINPqINP6ZA66ZA6qINPfl08nms8qINPz2oj6ZA66ZA6qINPfl08fl08qINPz2oj6ZA66ZA6z2ojnms8fl08nms8qINPz2ojz2ojz2ojqINPfl08fl08nms8z2oj6ZA6zI5VzI5Vnms8nms8qINPqINPzI5VzI5VzI5VqINPnms8nms8nms8zI5VzI5Vnms8qINP6ZA6z2oj6ZA6qINPnms8nms8nms8qINPz2ojz2ojz2ojqINPnms8nms8qINPz2oj6ZA66ZA6qINPfl08fl08fl08qINPz2ojz2ojz2ojqINPfl08nms8qINPz2ojz2oj6ZA6qINPfl08fl08fl08qINPz2ojz2ojz2ojqINPfl08qINPqINPzI5VzI5VzI5VqINPnms8nms8nms8qINPzI5VzI5VzI5VqINPnms86ZA6qINPnms8nms8nms8qINP6ZA6z2oj6ZA6qINPnms8nms8nms8qINP6ZA6z2ojqINPnms8fl08fl08qINPz2ojz2ojz2ojqINPfl08fl08fl08nms8z2ojz2ojnms8fl08fl08fl08qINPz2ojz2ojz2ojqINPfl08fl08fl08nms8zI5VzI5Vfl08fl08fl08fl08zI5Vz2ojz2ojz2ojzI5Vfl08fl08fl08fl08zI5VzI5Vfl08fl08fl08fl08zI5Vz2ojz2ojz2ojzI5Vfl08fl08fl08fl08zI5V' },
  boards: { w: 15, h: 29, wall: 13, rgb: '88eg88egqINPnms888eg88egyZpenms8yZpe88eg88egXWF3qINP88eg88eg88eg88ego2M6qDAvnms888egnms8nms8fl0888egqINPXWF3OjVU88eg88eg88egzI5V04xm4lM/f0Uq1q5izI5VzI5Vfl081q5iXWF3j5SoXWF3qINP88eg88egnms8XhwoXhwoXi4gqINPXi4gbkImRDAfqINPZEouOjVUHz0rfl0888eg1q5if0Uqf0Uqf0Uqf0Uqf0Uqf0Uqf0Uqf0Uqf0Uqf0Uqf0Uqf0Uqf0UqyZpe88egyZpePx4X1q5i1q5i1q5i1q5i1q5i1q5i1q5i1q5i1q5iPx4XyZpe88eg88eg88egyZpe88eg88eg88eg88eg88eg88eg88eg88eg88egyZpe88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88eg88egqINPqINPqINPqINPqINPqINPqINPqINPqINPqINPqINPqINPqINPqINPqINPKhgQKhgQKhgQKhgQKhgQKhgQKhgQKhgQKhgQKhgQKhgQKhgQKhgQKhgQKhgQXi4guGYff0Uqf0UquGYff0Uqf0UquGYff0UquGYff0UqbkImuGYfuGYfXi4gf0Uqo2M6uGYfo2M6uGYfuGYfuGYff0Uqf0UquGYfuGYff0UquGYff0Uqf0UquGYfuGYff0UquGYfuGYff0UquGYfuGYfuGYfuGYff0UquGYfo2M6uGYfuGYfuGYfuGYff0UquGYfuGYff0UquGYfuGYfuGYfo2M6uGYfuGYfo2M6uGYfuGYff0UquGYfo2M6uGYfuGYff0UquGYfuGYfuGYfo2M6uGYfuGYff0UquGYfuGYfuGYfuGYfuGYfuGYfuGYff0UquGYfuGYfuGYfo2M6uGYfuGYff0UquGYfuGYfuGYff0UquGYfuGYfuGYfo2M6uGYfuGYfuGYfo2M6uGYfuGYfuGYfo2M6uGYfuGYff0UquGYfuGYfuGYfo2M6uGYfuGYff0Uqo2M6uGYfuGYfuGYfo2M6uGYfuGYfo2M6uGYfuGYfuGYfo2M6uGYfuGYfuGYfo2M6uGYfuGYfuGYff0UquGYfuGYfo2M6uGYfuGYfuGYfo2M6uGYfuGYfuGYff0UquGYfuGYfuGYff0UquGYff0UquGYfuGYfuGYfuGYfuGYfuGYfuGYfuGYff0UquGYfuGYff0UquGYfuGYff0UquGYfuGYfuGYff0UquGYfuGYfuGYfuGYff0UquGYfuGYfuGYfuGYfo2M6o2M6uGYff0UquGYff0UquGYfuGYfuGYfuGYff0UquGYfuGYfuGYfuGYff0UquGYfuGYfuGYfuGYff0UquGYfuGYff0UquGYfuGYfuGYfuGYfuGYfuGYff0UquGYfuGYfuGYfuGYff0UquGYfuGYfuGYfuGYfuGYfo2M6uGYfuGYfuGYfuGYfuGYfuGYfuGYfuGYff0UquGYfuGYfuGYfuGYfuGYfo2M6uGYfuGYfuGYfuGYf' },
};

/**
 * What the open door of a finished house shows: its own room, cut from the room's painting at the door's own column (docs/art/reuse/rooms/door-view.py; 28 colours). By the painting's name,
 * as `room-house.ts` names it (`sheet`).
 */
const HOUSE_VIEWS: Readonly<Record<string, Baked>> = {
  'maru-house': { w: 15, h: 29, wall: 15, rgb: 'RDUrRDUrWEMzTT0wWEMzWEMzRDUrTT0wMykgSicYYj8mVTAcQiYYSicYVTAcQC8kTT0wWEMzRDUrTT0wWEMzMykgRDUrTT0wQiYYYj8mVTAcJRQMLyAYYTgfMykgTT0wWEMzRDUrTT0wWEMzMykgMykgTT0wMykgckUoVTAcJRQMLyAYVTAcMykgTT0wWEMzQC8kRDUrWEMzMykgLyAYRDUrQC8kVTAcVTAcJRQMLyAYVTAcQC8kWEMzWEMzQC8kQC8kWEMzQC8kLyAYMykgQC8kSicYVTAcJRQMLyAYSicYRDUrWEMzWEMzQC8kMykgTT0wTT0wLyAYLyAYLyAYSicYVTAcJRQMJRQMSicYRDUrWEMzWEMzMykgMykgTT0wTT0wMykgLyAYQiYYVTAcVTAcJRQMJRQMUioYRDUrWEMzTT0wMykgLyAYRDUrTT0wLyAYQiYYckUockUoVTAcJRQMJRQMUioYMykgRDUrQC8kJRQMJRQMLyAYLyAYQiYYSicYYj8mYTgfVTAcJRQMJRQMSicYLyAYSicYVTAcUy4YYTgfYTgfYTgfQCETUy4YYj8mYTgfSicYJRQMJRQMQCETLyAYSicYckUoUioYckUockUoYTIfSicYVTAcYj8mYTgfSicYJRQMJRQMSicYLyAYSicYYTgfQCETYTgfYTgfUioYSicYVTAcYTgfYTgfSicYJRQMJRQMSicYYTIfYTIfYTIfYTIfYTIfYTIfYTIfYTIfYTIfYTIfYTIfUioYSicYUioYUioYSicYSicYQCETQCETQCETQCETQCETQCETQCETQCETQCETQCETQCETQCETQiYYYj8mYj8mYj8mYj8mYj8mYj8mYj8mYj8mYj8mYj8mYj8mYj8mYj8mYj8mYj8maUYtaUYtaUYtaUYtaUYtYj8mdVM2dVM2dVM2dVM2dVM2dVM2dVM2dVM2cU81aUYtYj8maUYtaUYtaUYtcU81dVM2dVM2cU81cU81cU81cU81cU81dVM2dVM2dVM2cU81aUYtYTgfYj8maUYtdVM2cU81cU81cU81cU81cU81cU81aUYtYj8mckUoaUYtaUYtcU81dVM2glczdVM2dVM2dVM2glo1glo1glo1glo1dVM2dVM2glo1glo1glo1glo1glo1glczglczglo1glo1glo1glo1glo1glo1glo1glo1Yj8mcU81dVM2cU81ckUocU81aUYtckUockUockUockUockUockUoaUYtckUoVTAcUy4YUy4YUy4YUy4YUy4YUy4YUy4YUioYUioYUy4YUy4YUy4YUy4YUy4Yo3NEo3NEo3NEnm9Co3NEo3NEo3NEo3NEo3NEo3NEo3NEo3NEo3NEnm9ConBBgFUxgFUxgFUxgFUxglczglczk2Q6k2Q6k2Q6k2Q6onBBqHVCqHVCqHVCqHVCnm9Cnm9Cnm9Co3NEnm9Cnm9ConBBonBBqHVCo3NEqHVCqHVCqHVCqHVCqHVCglczglo1k2Q6k2Q6k2Q6glo1nm9ConBBqHVCqHVCqHVCqHVCqHVCqHVCqHVCo3NEonBBonBBnm9Cnm9ConBBonBBnm9Cnm9ConBBonBBonBBqHVCqHVCqHVCk2Q6k2Q6k2Q6k2Q6k2Q6nm9ConBBonBBnm9ConBBonBBonBBonBBqHVCqHVCglczglczglczglczglczglczgFUxgFUxglczglczglczglczglczglczglcz' },
  'pell-shop': { w: 15, h: 29, wall: 15, rgb: 'LygkNSwnKCAbKCAbKCAbLCUgLCUgKCAbLCUgLygkKCAbNTEuRz02Rz02LygkPjAoNSwnKCAbLCUgLCUgLCUgLCUgLCUgLygkNSwnXDEaWD0uXDEaPjAoPjAoPjAoLygkKCAbLygkPjAoPjAoPjAoWD0uRyYUc0cplmU6kVsyhkwrhkwrhkwrNSwnQzYwLCUgLCUgNSwnNSwnPjAoXDEaXDEahkwrkVsykVsylmU6kVsyhkwrPjAoPjAoKCAbNSwnLygkQzYwNTEuNSwnRyYUc0cpjVYunGc5nGc5kVsyhkwrLCUgPjAoLCUgLCUgXkw8Rz02Xkw8Xkw8Rz02Rz02Rz02Rz02Rz02QzYwQzYwPjAoNSwnKCAbLCUgLCUgNTEuNTEuNTEuLygkLygkLygkLygkLygkLCUgLCUgKCAbLCUgKCAbPjAoLCUgRz02NTEuLygkXkw8Rz02Rz02Rz02Rz02Rz02Rz02QzYwPjAoKCAbNSwnKCAbNTEuLygkLygkQzYwRyYUXDEaqXM8jVYuhkwrnGc5Rz02PjAoKCAbNSwnKCAbQzYwLygkLygkQzYwWD0ujVYuo3E+rnpFrnpFrnpFLygkPjAoKCAbLCUgKCAbQzYwNSwnLygkQzYwNTEuQzYwNTEuNSwnNSwnQzYwNSwnNSwnLCUgPjAoLygkNTEuNTEuNTEuNTEuNSwnNSwnNSwnNSwnNTEuNTEuNSwnNSwnRz02Xkw8LygkNTEuLCUgLCUgLCUgLCUgLCUgLCUgLygkLCUgLCUgRz02d1o/d1o/Xkw8Rz02Rz02Rz02Xkw8Xkw8Xkw8Xkw8Xkw8Xkw8Rz02QzYwd1o/d1o/d1o/d1o/d1o/d1o/d1o/d1o/d1o/d1o/d1o/d1o/d1o/d1o/d1o/gVs3gVs3gVs3gVs3gVs3gVs3gVs3gVs3gVs3gVs3gVs3gVs3gVs3gVs3gVs3akMoakMoakMoakMoakMoakMoakMoakMoakMoakMoakMoakMoakMoakMoakMoTCYTTCYTTCYTTCYTTCYTTCYTTCYTTCYTTCYTTCYTTCYTTCYTTCYTTCYTTCYTnmw+nGc5nmw+nGc5nmw+nGc5nGc5nGc5nGc5nGc5nGc5lmU6lmU6lmU6lmU6lmU6qXRAqXRAqXRAqXRAqXRAqXRAqXRAqXRAqXRAqXRAqXM8qXM8qXM8o3E+nmw+kVsykVsykVsylmU6lmU6lmU6lmU6lmU6lmU6o3E+qXM8qXM8qXM8qXM8hkwrhkwrhkwrjVYunmw+jVYuo3E+qXM8qXM8qXM8qXM8qXM8qXM8qXM8qXM8qXRAqXRAqXRAo3E+nmw+nmw+nGc5nGc5o3E+o3E+nmw+o3E+o3E+qXM8qXM8nGc5kVsykVsykVsynGc5nGc5qXRAo3E+nmw+nmw+nmw+nmw+o3E+qXRAqXRAkVsykVsykVsyjVYujVYujVYujVYujVYujVYujVYujVYujVYujVYujVYujVYuXDEaXDEaXDEaXDEaXDEaXDEaXDEaXDEaXDEaXDEaXDEaXDEaXDEaXDEaXDEac0cpc0cpc0cpc0cpc0cpc0cpc0cpc0cpc0cpc0cpc0cpc0cpc0cpc0cpakMornpFrnpFrnpFrnpFrnpFrnpFrnpFrnpFlmU6gVs3gVs3gVs3jWM9jWM9gVs3nGc5nGc5lmU6lmU6nmw+qXRAqXRArnpFnmw+lmU6jWM9jWM9jWM9jWM9jWM9' },
};

/** The view into the house whose painting outside is `piece`, once its room is painted. */
export function houseView(piece: string): RoomPicture | undefined {
  const sheet = Object.values(HOUSES).find((h) => h.outside.piece === piece)?.sheet;
  return sheet !== undefined && HOUSE_VIEWS[sheet] ? picture(sheet, HOUSE_VIEWS[sheet]) : undefined;
}

const decoded = new Map<string, RoomPicture>();

/** The drawn room of a floor kind as RGBA, decoded once. */
export function roomPicture(kind: DoorFloor): RoomPicture {
  return picture(kind, BAKED[kind]);
}

function picture(name: string, b: Baked): RoomPicture {
  const have = decoded.get(name);
  if (have) return have;
  const raw = atob(b.rgb);
  const data = new Uint8ClampedArray(b.w * b.h * 4);
  for (let i = 0; i < b.w * b.h; i++) {
    data[i * 4] = raw.charCodeAt(i * 3);
    data[i * 4 + 1] = raw.charCodeAt(i * 3 + 1);
    data[i * 4 + 2] = raw.charCodeAt(i * 3 + 2);
    data[i * 4 + 3] = 255;
  }
  const p: RoomPicture = { w: b.w, h: b.h, data, wall: b.wall };
  decoded.set(name, p);
  return p;
}
