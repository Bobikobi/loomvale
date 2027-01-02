/** The night's own calls, the crickets and the ruins' bell, on cancellable timers. Nothing sounds between them: the night has no tone under it (the owner, 26.12). */
import { DISTANCES, carried } from './distance';
import { HUSH_FADE, RETURN_FADE, type NearbyGround } from './nature-schedule';
import type { Recordings } from './recorded';
import { playSfx } from './sfx';

export type AmbienceKind = 'day' | 'night';

interface Bed {
  gain: GainNode;
  /** the crickets alone: they fall silent for a wolf or a stroke of the bell */
  crickets: GainNode;
  timers: Array<ReturnType<typeof setTimeout>>;
  stopped: boolean;
}

/** Seconds the crickets hold their breath from a stroke of the bell: as long as it rings. */
export const BELL_BREATH = 3;

export class AmbiencePlayer {
  private active: Bed | null = null;
  private hushed = false;
  /** the context's second until which the crickets listen to the bell */
  private bellUntil = 0;
  /** the night rings the bell by chance, every 60 to 120 seconds; a game that keeps its hours turns this off and calls `bell` */
  atRandom = true;
  /** the nearest meadow, where the crickets sit */
  private meadow: NearbyGround = { distance: 0, pan: 0 };

  constructor(
    private readonly context: AudioContext,
    private readonly destination: AudioNode,
    /** where the bell goes, which is heard in a house too (beds.ts `Walls`) */
    private readonly calls: AudioNode = destination,
    private readonly recordings?: Recordings,
  ) {}

  play(kind: AmbienceKind | null): void {
    const now = this.context.currentTime;
    const old = this.active;
    if (old) {
      old.stopped = true;
      old.timers.forEach(clearTimeout);
      old.gain.gain.cancelScheduledValues(now);
      old.gain.gain.setValueAtTime(old.gain.gain.value, now);
      old.gain.gain.linearRampToValueAtTime(0, now + 2);
      setTimeout(() => this.dispose(old), 2_050);
      this.active = null;
    }
    if (kind !== 'night') return;
    const bed: Bed = {
      gain: this.context.createGain(),
      crickets: this.context.createGain(),
      timers: [],
      stopped: false,
    };
    bed.gain.gain.setValueAtTime(0, now);
    bed.gain.gain.linearRampToValueAtTime(1, now + 2);
    bed.gain.connect(this.destination);
    bed.crickets.gain.value = this.hushed ? 0 : 1;
    bed.crickets.connect(bed.gain);
    this.startNight(bed);
    this.active = bed;
  }

  /** One stroke of the far bell, and the crickets hold their breath. It does not go through the bed, which may only be fading in at that hour. */
  bell(): void {
    this.ring();
    this.bellUntil = this.context.currentTime + BELL_BREATH;
    this.hush(this.hushed);
  }

  /** Silences the crickets while a wolf is near or the hour's stroke rings, and lets them back after it; four looks a second ask this. */
  hush(wolf: boolean): void {
    const on = wolf || this.context.currentTime < this.bellUntil;
    if (on === this.hushed) return;
    this.hushed = on;
    this.active?.crickets.gain.setTargetAtTime(on ? 0 : 1, this.context.currentTime, on ? HUSH_FADE : RETURN_FADE);
  }

  /** Where the nearest meadow lies: the next chirp comes from there, softer the farther it is. */
  crickets(meadow: NearbyGround): void {
    this.meadow = meadow;
  }

  private startNight(bed: Bed): void {
    const crickets = (): void => {
      if (bed.stopped) return;
      const { level, highs } = carried(DISTANCES.crickets, this.meadow.distance);
      // in the grass they are all around her; from beside it they keep to its side
      const around = 0.9 - Math.abs(this.meadow.pan);
      const side = this.meadow.pan + (Math.random() * 2 - 1) * around;
      const own = level > 0 && this.recordings?.voice('cricket')?.play(bed.crickets, { gain: level, pan: side, lowpass: highs });
      // a recorded chirp goes on for three seconds, and silence stands between two
      this.later(bed, crickets, own ? randomBetween(5, 14) : randomBetween(2, 6));
      if (level <= 0 || own) return;
      const at = this.context.currentTime + 0.02;
      const panner = this.context.createStereoPanner();
      const cricketGain = this.context.createGain();
      panner.pan.value = side;
      cricketGain.gain.value = 0.06 * level;
      if (highs === undefined) panner.connect(cricketGain);
      else {
        const air = this.context.createBiquadFilter();
        air.type = 'lowpass';
        air.frequency.value = highs;
        panner.connect(air).connect(cricketGain);
      }
      cricketGain.connect(bed.crickets);
      const count = 3 + Math.floor(Math.random() * 4);
      for (let index = 0; index < count; index += 1) {
        const oscillator = this.context.createOscillator();
        const envelope = this.context.createGain();
        const start = at + index * 0.045;
        oscillator.type = 'square';
        oscillator.frequency.value = 4_600;
        envelope.gain.setValueAtTime(0.7, start);
        envelope.gain.linearRampToValueAtTime(0, start + 0.02);
        oscillator.connect(envelope).connect(panner);
        oscillator.start(start);
        oscillator.stop(start + 0.02);
      }
    };
    this.later(bed, crickets, randomBetween(2, 6));

    const ruinsBell = (): void => {
      if (bed.stopped || !this.atRandom) return;
      this.ring();
      this.later(bed, ruinsBell, randomBetween(60, 120));
    };
    this.later(bed, ruinsBell, randomBetween(60, 120));
  }

  private ring(): void {
    playSfx(this.context, this.calls, 'bell', this.context.currentTime + 0.02, { gain: 0.4 });
  }

  private later(bed: Bed, callback: () => void, seconds: number): void {
    const timer = setTimeout(() => {
      const index = bed.timers.indexOf(timer);
      if (index >= 0) bed.timers.splice(index, 1);
      // a hidden page's context stands still: what started in it would all sound at once on the return
      if (this.context.state === 'running') callback();
      else this.later(bed, callback, seconds);
    }, seconds * 1_000);
    bed.timers.push(timer);
  }

  private dispose(bed: Bed): void {
    bed.crickets.disconnect();
    bed.gain.disconnect();
  }
}

function randomBetween(minimum: number, maximum: number): number {
  return minimum + Math.random() * (maximum - minimum);
}
