/** The procedural night bed with its cancellable cricket timers, and the night bell over it. */
import { HUSH_FADE, RETURN_FADE } from './nature-schedule';
import { playSfx } from './sfx';
import { wavePeriodic } from './synth';

export type AmbienceKind = 'day' | 'night';

interface Bed {
  gain: GainNode;
  /** the crickets alone: they fall silent for a wolf or the bell while the drone goes on */
  crickets: GainNode;
  /** what sounds until the bed is replaced; a cricket ends by itself and is not held */
  sources: AudioScheduledSourceNode[];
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

  constructor(
    private readonly context: AudioContext,
    private readonly destination: AudioNode,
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
      sources: [],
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
    playSfx(this.context, this.destination, 'bell', this.context.currentTime + 0.02, { gain: 0.4 });
    this.bellUntil = this.context.currentTime + BELL_BREATH;
    this.hush(this.hushed);
  }

  /** Silences the crickets while a wolf is near or the bell rings, and lets them back after it; four looks a second ask this. */
  hush(wolf: boolean): void {
    const on = wolf || this.context.currentTime < this.bellUntil;
    if (on === this.hushed) return;
    this.hushed = on;
    this.active?.crickets.gain.setTargetAtTime(on ? 0 : 1, this.context.currentTime, on ? HUSH_FADE : RETURN_FADE);
  }

  private startNight(bed: Bed): void {
    const now = this.context.currentTime;
    const droneGain = this.context.createGain();
    droneGain.gain.value = 0.25;
    droneGain.connect(bed.gain);
    for (const frequency of [55, 55.4]) {
      const oscillator = this.context.createOscillator();
      oscillator.setPeriodicWave(wavePeriodic(this.context));
      oscillator.frequency.value = frequency;
      oscillator.connect(droneGain);
      oscillator.start(now);
      bed.sources.push(oscillator);
    }

    const crickets = (): void => {
      if (bed.stopped) return;
      const at = this.context.currentTime + 0.02;
      const panner = this.context.createStereoPanner();
      const cricketGain = this.context.createGain();
      panner.pan.value = Math.random() * 1.8 - 0.9;
      cricketGain.gain.value = 0.06;
      panner.connect(cricketGain).connect(bed.crickets);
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
      this.later(bed, crickets, randomBetween(2, 6));
    };
    this.later(bed, crickets, randomBetween(2, 6));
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
    for (const source of bed.sources) source.stop();
    bed.sources.length = 0;
    bed.crickets.disconnect();
    bed.gain.disconnect();
  }
}

function randomBetween(minimum: number, maximum: number): number {
  return minimum + Math.random() * (maximum - minimum);
}
