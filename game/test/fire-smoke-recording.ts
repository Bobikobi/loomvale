import { newFireSmoke, stepFireSmoke } from '../src/fire-smoke';
import calm from './fire-smoke-calm.txt?raw';
import wind from './fire-smoke-wind.txt?raw';

export type SmokeScene = 'calm' | 'wind';

const fields = ['x', 'y', 'seenTall', 'seenWide', 'heat', 'flame', 'sink', 'lean', 'aloft', 'tipRise', 'dark'] as const;

// The two 60 Hz captures store millesimal samples as little-endian signed words.
// Positions are relative to the hearth. Constants are stored once here.
const tracks = {
  calm: { time: 30613.466666739212, bytes: calm },
  wind: { time: 29314.26666669141, bytes: wind },
};
export const RECORDED_FRAMES = 720;
export const SMOKE_ZOOM = 12;

export function recordedSmoke(scene: SmokeScene, cap: number, hz = 60) {
  const track = tracks[scene];
  const data = new DataView(Uint8Array.from(atob(track.bytes), c => c.charCodeAt(0)).buffer);
  const smoke = newFireSmoke(() => 0);
  smoke.air = { ...smoke.air };
  smoke.phase = 0.9384497852646746;
  smoke.pace = 1.1508746156841516;
  smoke.pigment = -0.08389838286675513;
  smoke.sinceFeed = 1e9;
  smoke.hearthX = 520;
  smoke.hearthY = 192;
  let aloft = 0;
  smoke.windAtHeight = () => aloft;

  return {
    smoke,
    step(frame: number, storm = false) {
      const at = frame * 60 / hz;
      const lo = Math.floor(at), hi = Math.min(lo + 1, RECORDED_FRAMES - 1);
      for (const [i, field] of fields.entries()) {
        const a = data.getInt16((lo * fields.length + i) * 2, true);
        const b = data.getInt16((hi * fields.length + i) * 2, true);
        const n = (a + (b - a) * (at - lo)) / 1000;
        if (field === 'aloft') aloft = n;
        else if (field === 'dark') smoke.air.dark = n;
        else smoke[field] = n;
      }
      smoke.x += smoke.hearthX;
      smoke.y += smoke.hearthY;
      smoke.rain = storm ? 0.95 : 0;
      if (storm) smoke.lean = aloft = 2.25;
      stepFireSmoke(smoke, track.time + frame * 1000 / hz, cap);
      return smoke;
    },
  };
}
