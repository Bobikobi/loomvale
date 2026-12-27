/** The pieces of every painted room, held to the person who walks in it (the rule and the rows: kit/room-sizes.ts). */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Issue } from './load';
import { type RoomPieces, roomSizeProblems } from './kit/room-sizes';

export const ROOMS_DIR = 'game/painted/rooms';

export function checkRoomSizes(root: string): Issue[] {
  return readdirSync(join(root, ROOMS_DIR))
    .filter((f) => f.endsWith('.json'))
    .flatMap((f) => {
      const room = JSON.parse(readFileSync(join(root, ROOMS_DIR, f), 'utf8')) as RoomPieces;
      return roomSizeProblems(room).map((message): Issue => ({ file: `${ROOMS_DIR}/${f}`, where: 'art.size.room', message, level: 'error' }));
    });
}
