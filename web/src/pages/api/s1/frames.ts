// POST /api/s1/frames (player-frame-telemetry, CT-4): one session's frame-time counts, a coarse GPU class and a size class. Counters only.
import { s1Route } from '../../../s1/route';

export const prerender = false;
export const ALL = s1Route('frames');
