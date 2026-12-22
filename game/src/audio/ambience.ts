/** The procedural night bed with cancellable cricket and bell timers. */
import { playSfx } from './sfx';
import { wavePeriodic } from './synth';

export type AmbienceKind = 'day' | 'night';

interface Bed {
  gain: GainNode;
  sources: AudioScheduledSourceNode[];
  timers: Array<ReturnType<typeof setTimeout>>;
  stopped: boolean;
}

export class AmbiencePlayer {
  private active: Bed | null = null;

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
      sources: [],
      timers: [],
      stopped: false,
    };
    bed.gain.gain.setValueAtTime(0, now);
    bed.gain.gain.linearRampToValueAtTime(1, now + 2);
    bed.gain.connect(this.destination);
    this.startNight(bed);
    this.active = bed;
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
      panner.connect(cricketGain).connect(bed.gain);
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
        bed.sources.push(oscillator);
      }
      this.later(bed, crickets, randomBetween(2, 6));
    };
    this.later(bed, crickets, randomBetween(2, 6));

    const ruinsBell = (): void => {
      if (bed.stopped) return;
      playSfx(this.context, bed.gain, 'bell', this.context.currentTime + 0.02, { gain: 0.4 });
      this.later(bed, ruinsBell, randomBetween(60, 120));
    };
    this.later(bed, ruinsBell, randomBetween(60, 120));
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
    for (const source of bed.sources) {
      try {
        source.stop();
      } catch {
        // One-shot wildlife often ends before its bed is replaced.
      }
    }
    bed.sources.length = 0;
    bed.gain.disconnect();
  }
}

function randomBetween(minimum: number, maximum: number): number {
  return minimum + Math.random() * (maximum - minimum);
}
