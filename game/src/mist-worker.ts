/**
 * The mist's heights, made off the main thread (public #1307): a tile is ten to twenty passes over 128 x 128 px, 1 to 3 ms, and a unit that streams in brings a hundred of them. Here the frame pays
 * nothing for them, and at the land's opening the trees have their heights as soon as their pictures are read, however slow the frames are. The page falls back to slices of its own (mist-map.ts).
 */
import { HeightMaker, type MapAsk } from './mist-map';

const maker = new HeightMaker();

self.onmessage = (e: MessageEvent<MapAsk>): void => {
  const made = maker.take(e.data);
  if (made) self.postMessage(made, { transfer: made.px ? [made.px.buffer] : [] });
};
