/**
 * The echo of a cellar. It belongs to the room: a short, dark tail (a file, sounds/cellar-tail.wav) that is laid under what sounds in the room, whoever makes it, and leaves the sound itself as it is.
 * Which sounds take it is said by name here. Outside a cellar nothing of it is connected, and until its file has come the room is simply dry.
 */
import type { JingleId } from './heard';
import type { NO_PLACE } from './distance';
import type { RecordedId } from './recorded';
import type { SfxId } from './sfx';
import type { BedId } from './beds';

/** `echo`: it sounds in the room and takes the room's tail. `dry`: it does not, and why. */
export type InCellar = 'echo' | { dry: string };
/** Every sound of the game: each effect and recording by its id, and one name for a whole family that has no way to the room's echo. */
export type CellarSound = SfxId | RecordedId | JingleId | BedId | keyof typeof NO_PLACE | 'voices';

const SCREEN = { dry: 'a sound of the screen, in no room' };
const OUTSIDE = { dry: 'made outside, and comes through the house\'s walls' };
const VALLEY = { dry: 'work of the valley, never done in a cellar' };
const BODY = { dry: 'at her own hands, nearer than the walls; not yet heard with an echo' };
const STOOD_IN = { dry: 'the made step of a caller with no walk: a room\'s steps are step-wood' };

export const IN_CELLAR: Readonly<Record<CellarSound, InCellar>> = {
  // what the room itself is heard by
  'step-wood': 'echo', 'board-creak': 'echo', 'bone-click': 'echo', bed: 'echo', papers: 'echo', drawer: 'echo', latch: 'echo',
  stairs: { dry: 'its recording carries the same tail already: it would ring twice' },
  // her things
  'lamp-light': BODY, 'lamp-out': BODY, 'eat-soft': BODY, 'eat-crisp': BODY, drop: BODY, pluck: BODY, gather: BODY, 'tool-break': BODY, swing: BODY, step: STOOD_IN,
  // the screen
  coin: SCREEN, pickup: SCREEN, ui: SCREEN, back: SCREEN, miss: SCREEN, good: SCREEN, perfect: SCREEN, click: SCREEN, voice: SCREEN, safe: SCREEN, journal: SCREEN, map: SCREEN, bag: SCREEN,
  level: SCREEN, quest: SCREEN, found: SCREEN, music: SCREEN,
  // the valley
  strike: VALLEY, crack: VALLEY, dig: VALLEY, axe: VALLEY, branch: VALLEY, shovel: VALLEY, treebreak: VALLEY, treehit: VALLEY, hammer: VALLEY, 'hammer-light': VALLEY, mallet: VALLEY, pick: VALLEY,
  'stone-split': VALLEY, 'log-drop': VALLEY, 'fire-lit': VALLEY, douse: VALLEY, sizzle: VALLEY, tug: VALLEY, fishout: VALLEY, floatplop: VALLEY, stoneplop: VALLEY, boulderplop: VALLEY, blow: VALLEY,
  'step-stone': VALLEY, 'step-earth': VALLEY, 'step-grass': VALLEY, 'step-leaves': VALLEY, 'step-water': VALLEY, 'sign-creak': VALLEY,
  thud: OUTSIDE, whisper: OUTSIDE, bell: OUTSIDE, growl: OUTSIDE, plop: OUTSIDE, howl: OUTSIDE, snarl: OUTSIDE, fishrise: OUTSIDE, wings: OUTSIDE, snap: OUTSIDE, twig: OUTSIDE,
  fire: OUTSIDE, stream: OUTSIDE, prowl: OUTSIDE, rain: OUTSIDE, thunder: OUTSIDE, wind: OUTSIDE, leaves: OUTSIDE,
  hearth: { dry: 'the fire of the house above; a cellar has none' },
  voices: { dry: 'the animals of the land, and a cat in a shop: none is in a cellar' },
};

export const TAIL = {
  file: 'sounds/cellar-tail.wav',
  /** its send at 44100 samples a second, so that a step on boards has its tail 9 dB under it, as each step of the approved stairs has */
  send: 0.0076,
  /** its length, s: it is cut off only once it is over */
  seconds: 1.1,
} as const;
/** After the last sound sent has ended, or she has left, the later of the two, s. */
const CLOSE_S = TAIL.seconds + 0.1;

export class CellarEcho {
  private buffer: AudioBuffer | undefined;
  private asked = false;
  private inside = false;
  private nodes: { room: GainNode; send: GainNode; tail: ConvolverNode } | undefined;
  /** Whether the tail is connected: its nodes work only then. */
  open = false;
  private lastEnd = 0;
  private closing: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly context: BaseAudioContext, private readonly out: AudioNode, private readonly fetcher: typeof fetch = (input, init) => fetch(input, init)) {}

  /** She stands at the stairs: the tail's file is asked for, once. */
  near(): void {
    if (this.asked) return;
    this.asked = true;
    this.load().catch(() => { this.asked = false; });
  }

  private async load(): Promise<void> {
    const answer = await this.fetcher(TAIL.file);
    if (!answer.ok) throw new Error(`${TAIL.file}: ${answer.status}`);
    this.buffer = await this.context.decodeAudioData(await answer.arrayBuffer());
    if (this.inside) this.connect();
  }

  /** She is in a cellar now: called behind the fade, where the tail is made ready. */
  enter(): void {
    this.inside = true;
    clearTimeout(this.closing);
    this.near();
    this.connect();
  }

  leave(): void {
    if (!this.inside) return;
    this.inside = false;
    this.closeLater(Math.max(this.context.currentTime, this.lastEnd) + CLOSE_S);
  }

  /** Where a sound of the room goes, one that ends within so many seconds: through here it is as loud as without, and its tail is added. */
  way(seconds: number): AudioNode {
    if (!this.inside || !this.nodes || !this.open) return this.out;
    this.lastEnd = Math.max(this.lastEnd, this.context.currentTime + seconds);
    return this.nodes.room;
  }

  private connect(): void {
    if (!this.buffer || this.open) return;
    if (!this.nodes) {
      const room = this.context.createGain();
      const send = this.context.createGain();
      const tail = this.context.createConvolver();
      room.connect(this.out);
      // a tail works in samples: at a higher rate it adds up more of them
      send.gain.value = TAIL.send * (44_100 / this.context.sampleRate);
      tail.normalize = false;
      tail.channelCount = 1;
      tail.channelCountMode = 'explicit';
      tail.buffer = this.buffer;
      this.nodes = { room, send, tail };
    }
    const { room, send, tail } = this.nodes;
    room.connect(send).connect(tail).connect(this.out);
    this.open = true;
  }

  private closeLater(at: number): void {
    const left = at - this.context.currentTime;
    this.closing = setTimeout(() => {
      // the sound's clock stands while the page is hidden
      if (this.context.currentTime < at - 0.05) return this.closeLater(at);
      const { room, send, tail } = this.nodes ?? {};
      if (!this.open || !room || !send || !tail) return;
      room.disconnect(send);
      send.disconnect();
      tail.disconnect();
      this.open = false;
    }, left * 1_000);
  }
}

/** How often a board gives under a foot: once in 5, 6 or 7 steps, near 4 in 23, as the owner heard it. */
export class BoardCreaks {
  private left: number;

  constructor(private readonly draw: () => number = Math.random) {
    this.left = this.next();
  }

  /** One step on bare boards: whether this one creaks. */
  step(): boolean {
    this.left -= 1;
    if (this.left > 0) return false;
    this.left = this.next();
    return true;
  }

  private next(): number {
    return 5 + Math.floor(this.draw() * 2.5);
  }
}
