import type { Area } from './areas';
import { seeded } from '../flicker';
import { INDOOR_CUTOFF, INDOOR_THUNDER } from './beds';
import { DISTANCES, carried, type DistanceId } from './distance';
import { BIRDS, HUSH_FADE, NightHush, OWL_CALLS, RETURN_FADE, birdSchedule, frogLevel, heardFrom, livesIn, insectLevel, leafLevel, owlAt } from './nature-schedule';
import type { Bird, NatureFrame, Spot, ThunderStrike } from './nature-schedule';
import { steadyOn } from './steady-on';
import { renderNatureVoice } from './nature-voices';
import type { NatureVoice } from './nature-voices';
import { VOICES, type Recordings, type VoiceId } from './recorded';
import { OWLS, SONGBIRDS, Singers, type Singer } from './singers';
import type { Playing } from './takes';
import { ThunderSound } from './thunder';

class CallClock {
  private remaining: number | undefined;

  due(elapsed: number, draw: () => number, min: number, max: number): boolean {
    if (this.remaining === undefined) this.remaining = min + draw() * (max - min);
    this.remaining -= elapsed;
    if (this.remaining > 0) return false;
    this.remaining = min + draw() * (max - min);
    return true;
  }

  /** The next call comes in this many seconds. */
  in(seconds: number): void {
    this.remaining = seconds;
  }

  reset(): void {
    this.remaining = undefined;
  }
}

interface PlayingVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  pan: StereoPannerNode;
}

const MADE: readonly string[] = ['owl', 'frog'] satisfies NatureVoice[];
/** Whether code can make this voice, for as long as its recording is on its way. */
const isMade = (voice: VoiceId): voice is VoiceId & NatureVoice => MADE.includes(voice);
/** The birds of the day that have a recording, by where they live. */
const RECORDED_BIRDS = (Object.keys(BIRDS) as Bird[]).filter((bird) => VOICES[bird]);
const LIVING = new Map<Area | undefined, readonly Bird[]>();
const birdsOf = (area: Area | undefined): readonly Bird[] => {
  let own = LIVING.get(area);
  if (!own) LIVING.set(area, (own = RECORDED_BIRDS.filter((bird) => livesIn(BIRDS[bird].row, area))));
  return own;
};
/** Which bird sings from this tree in this spell: one of those that live in the tree's own area. */
const birdIn = ({ tree, kind }: Singer): Bird => {
  const own = birdsOf(tree.area);
  return own[Math.floor(kind * own.length)]!;
};
/** How a call under way is heard now, from where she stands. */
type Hears = (frame: NatureFrame) => { level: number; pan: number; highs?: number };
const FADE = 0.05;
/** The first frog after a silence calls within this many seconds, not after a whole wait. */
const FIRST_FROG_S = 2;
const FRAME_GAP_MS = 1_000;

export class NaturePlayer {
  private readonly outdoors: GainNode;
  /** the frogs, which a wolf near silences */
  private readonly nightVoices: GainNode;
  /** the owl, which a wolf silences too */
  private readonly owlVoice: GainNode;
  /** the frogs, which a step beside the water silences too */
  private readonly frogVoices: GainNode;
  private readonly hush = new NightHush();
  private hushed = { frogs: false, wolf: false };
  /** the way the rain takes into the mix, and into a house: it gives way under a near blow (thunder.ts) */
  readonly rainWay: GainNode;
  private readonly thunder: GainNode;
  /** the walls between the thunder and a player inside a house: open to the top outside */
  private readonly thunderWalls: BiquadFilterNode;
  private readonly buffers = new Map<NatureVoice, AudioBuffer>();
  private readonly loops = new Map<'insects' | 'leaves', PlayingVoice>();
  private readonly birds = new Singers(SONGBIRDS, undefined, ({ area }) => birdsOf(area).length > 0);
  private readonly owls = new Singers(OWLS, undefined, ({ area }) => livesIn('owl', area));
  private readonly frogs = new CallClock();
  /** the calls under way that follow her walk */
  private calling: { playing: Playing; hears: Hears }[] = [];
  private previous: NatureFrame | undefined;
  private readonly thunderTakes: ThunderSound;
  private frogDraw = seeded(0);
  private sheltered = false;
  private thunderSheltered: boolean | undefined;
  private active = false;

  /** `roof`: the rain's way into a house (beds.ts `Walls`). No voice has one. */
  constructor(private readonly context: AudioContext, destination: AudioNode, roof: AudioNode = destination, private readonly recordings?: Recordings) {
    this.outdoors = context.createGain();
    this.thunder = context.createGain();
    this.outdoors.gain.value = 0;
    this.thunder.gain.value = 0;
    this.outdoors.connect(destination);
    this.nightVoices = context.createGain();
    this.owlVoice = context.createGain();
    this.owlVoice.connect(this.outdoors);
    this.frogVoices = context.createGain();
    this.frogVoices.connect(this.nightVoices).connect(this.outdoors);
    this.thunderWalls = context.createBiquadFilter();
    this.thunderWalls.type = 'lowpass';
    this.thunderWalls.frequency.value = context.sampleRate / 2;
    this.thunder.connect(this.thunderWalls).connect(destination);
    this.rainWay = context.createGain();
    this.rainWay.connect(roof);
    this.thunderTakes = new ThunderSound(context, this.thunder, undefined, undefined, this.rainWay.gain);
  }

  update(frame: NatureFrame | undefined, rain: number, wind: number, sheltered: boolean): void {
    if (!frame) {
      this.reset();
      return;
    }
    const previous = this.previous;
    const elapsedMs = previous?.seed === frame.seed ? frame.tick - previous.tick : -1;
    const continued = elapsedMs >= 0 && elapsedMs <= FRAME_GAP_MS;
    if (!continued) {
      this.clearSchedule();
      this.hush.reset();
      const seed = (frame.seed ^ Math.floor(frame.tick / 60_000)) >>> 0;
      this.frogDraw = seeded(seed ^ 0x9c67fe17);
    }
    this.previous = frame;
    this.setHush(this.hush.look(frame));
    if (!this.active || sheltered !== this.sheltered) {
      this.active = true;
      this.sheltered = sheltered;
      this.glide(this.outdoors.gain, sheltered ? 0 : 1);
    }
    this.follow(frame);
    this.playWildlife(frame, continued ? elapsedMs / 1_000 : 0, rain, wind, sheltered);
  }

  /** Whether a wolf near holds the night silent: the night bed's crickets follow it. */
  get wolfNear(): boolean {
    return this.hushed.wolf;
  }

  private setHush(next: { frogs: boolean; wolf: boolean }): void {
    const was = this.hushed;
    this.hushed = next;
    if (next.wolf !== was.wolf) for (const voice of [this.nightVoices, this.owlVoice]) this.glide(voice.gain, next.wolf ? 0 : 1, next.wolf ? HUSH_FADE : RETURN_FADE);
    if (next.frogs !== was.frogs) this.glide(this.frogVoices.gain, next.frogs ? 0 : 1, next.frogs ? HUSH_FADE : RETURN_FADE);
    if ((was.frogs || was.wolf) && !next.frogs && !next.wolf) this.frogs.in(this.frogDraw() * FIRST_FROG_S);
  }

  reset(): void {
    this.thunderSheltered = undefined;
    this.thunderTakes.drop();
    this.glide(this.thunder.gain, 0);
    if (!this.active) return;
    this.active = false;
    this.previous = undefined;
    this.hush.reset();
    this.setHush({ frogs: false, wolf: false });
    this.clearSchedule();
    this.glide(this.outdoors.gain, 0);
    this.loop('insects', 0, 0);
    this.loop('leaves', 0, 0);
  }

  private clearSchedule(): void {
    this.birds.reset();
    this.owls.reset();
    this.frogs.reset();
  }

  private playWildlife(frame: NatureFrame, seconds: number, rain: number, wind: number, sheltered: boolean): void {
    const { trees, at, seed, tick } = frame;
    const bird = birdSchedule(frame.minute, frame.sunrise, rain, sheltered);
    if (bird.level <= 0) this.birds.reset();
    else {
      // the songbird's row carries every one of them far enough to be chosen; a kind is then heard by its own
      for (const singer of this.birds.look({ trees, at, seed, tick, seconds, row: DISTANCES.songbird, ...bird })) {
        const voice = birdIn(singer);
        const { row, hours: [from, to] } = BIRDS[voice];
        if (frame.minute >= from && frame.minute < to) this.callFrom(singer.tree, voice, row, bird.level, frame, this.outdoors);
      }
      // only the kinds within hearing are asked for, not every bird of the land
      for (const singer of this.birds.near) this.recordings?.voice(birdIn(singer))?.near();
    }

    if (sheltered || !owlAt(frame.minute, frame.sunrise)) this.owls.reset();
    else {
      this.recordings?.voice('owl')?.near();
      for (const { tree } of this.owls.look({ trees, at, seed, tick, seconds, row: DISTANCES.owl, ...OWL_CALLS })) {
        if (!this.hushed.wolf) this.callFrom(tree, 'owl', 'owl', OWL_CALLS.level, frame, this.owlVoice);
      }
    }

    const frogs = frogLevel(frame.minute, frame.water.distance, sheltered);
    if (frogs > 0) this.recordings?.voice('frog')?.near();
    if (frogs <= 0) this.frogs.reset();
    else if (!this.hushed.frogs && !this.hushed.wolf && this.frogs.due(seconds, this.frogDraw, 4, 9)) {
      this.play('frog', ({ water }) => ({ ...carried(DISTANCES.frogs, water.distance), pan: water.pan }), frame, this.frogVoices, 0.88 + this.frogDraw() * 0.24);
    }

    this.loop('insects', steadyOn('insects') ? insectLevel(frame.minute, frame.meadow.distance, rain, frame.cover, sheltered) : 0, frame.meadow.pan);
    this.loop('leaves', steadyOn('leaves') ? leafLevel(wind, frame.grove.distance, sheltered) : 0, frame.grove.pan);
  }

  /** One call of the bird in `tree`; as long as it sounds, its level and its side follow her walk. */
  private callFrom(tree: Spot, voice: VoiceId, id: DistanceId, level: number, frame: NatureFrame, destination: AudioNode): void {
    const row = DISTANCES[id];
    this.play(voice, ({ at }) => {
      const dx = tree.x + 0.5 - at[0];
      const heard = heardFrom(row, { dx, tiles: Math.hypot(dx, tree.y + 0.5 - at[1]) });
      return { ...heard, level: level * heard.level };
    }, frame, destination);
  }

  /** A call begun elsewhere (a drawn animal's) that follows her walk too. */
  followed(playing: Playing, hears: Hears): void {
    this.calling.push({ playing, hears });
  }

  /** Four times a second: the calls under way are heard from where she stands now. */
  private follow(frame: NatureFrame): void {
    if (!this.calling.length) return;
    const now = this.context.currentTime;
    this.calling = this.calling.filter(({ playing }) => playing.until > now);
    for (const { playing, hears } of this.calling) playing.move(hears(frame));
  }

  /** The walls between the thunder and the player, and the strike that flashes in this frame. */
  updateThunder(strike: ThunderStrike | undefined, sheltered: boolean): void {
    if (sheltered !== this.thunderSheltered) {
      this.thunderSheltered = sheltered;
      this.glide(this.thunder.gain, sheltered ? INDOOR_THUNDER : 1);
      this.glide(this.thunderWalls.frequency, sheltered ? INDOOR_CUTOFF : this.context.sampleRate / 2);
    }
    if (strike) this.thunderTakes.strike(strike);
  }

  /** The clock jumped: a thunder still on its way does not come. */
  dropThunder(): void {
    this.thunderTakes.drop();
  }

  /** A storm is charged: its thunder's files are asked for before the first strike. */
  stormNear(): void {
    this.thunderTakes.near();
  }

  private makeVoice(voice: NatureVoice, destination: AudioNode, highs?: number): PlayingVoice {
    let buffer = this.buffers.get(voice);
    if (!buffer) {
      const samples = renderNatureVoice(voice, this.context.sampleRate);
      buffer = this.context.createBuffer(1, samples.length, this.context.sampleRate);
      buffer.getChannelData(0).set(samples);
      this.buffers.set(voice, buffer);
    }
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    const gain = this.context.createGain();
    const pan = this.context.createStereoPanner();
    const tone = highs === undefined ? undefined : this.context.createBiquadFilter();
    if (tone && highs !== undefined) {
      tone.type = 'lowpass';
      tone.frequency.value = highs;
      source.connect(tone).connect(gain);
    } else source.connect(gain);
    gain.connect(pan).connect(destination);
    source.onended = () => {
      tone?.disconnect();
      source.disconnect();
      gain.disconnect();
      pan.disconnect();
    };
    return { source, gain, pan };
  }

  /** The recording of a voice where it has one; the owl and the frogs are made by code until their file has come, and any other is silent. */
  private play(voice: VoiceId, hears: Hears, frame: NatureFrame, destination: AudioNode, rate = 1): void {
    const { level, pan, highs } = hears(frame);
    const playing = this.recordings?.voice(voice)?.start(destination, { gain: level, pan, lowpass: highs }, true);
    if (playing) {
      this.followed(playing, hears);
      return;
    }
    if (!isMade(voice)) return;
    const nodes = this.makeVoice(voice, destination, highs);
    nodes.gain.gain.value = level;
    nodes.pan.pan.value = pan;
    nodes.source.playbackRate.value = rate;
    nodes.source.start();
  }

  private loop(voice: 'insects' | 'leaves', level: number, pan: number): void {
    let nodes = this.loops.get(voice);
    if (level <= 0) {
      if (!nodes) return;
      const now = this.context.currentTime;
      const end = now + FADE * 4;
      nodes.gain.gain.setValueAtTime(nodes.gain.gain.value, now);
      nodes.gain.gain.linearRampToValueAtTime(0, end);
      nodes.source.stop(end);
      this.loops.delete(voice);
      return;
    }
    if (!nodes) {
      nodes = this.makeVoice(voice, this.outdoors);
      nodes.gain.gain.value = 0;
      nodes.pan.pan.value = pan;
      nodes.source.loop = true;
      nodes.source.start();
      this.loops.set(voice, nodes);
    }
    this.glide(nodes.gain.gain, level);
    this.glide(nodes.pan.pan, pan);
  }

  private glide(param: AudioParam, target: number, fade = FADE): void {
    param.setTargetAtTime(target, this.context.currentTime, fade);
  }
}
