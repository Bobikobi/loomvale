import { seeded } from '../flicker';
import { AREA_BIRD_IDS, AREA_BIRDS, AREA_SINGERS, type AreaBirdId, Chorus, gapOf, levelOf, singsAt } from './area-birds';
import { intoHouse, rowInto, type DistanceId, type SoundId } from './distance';
import { heardBy } from './heard';
import { HUSH_FADE, NightHush, OWL_CALLS, RETURN_FADE, STRIKE_DISTANCE, birdSchedule, frogLevel, insectLevel, leafLevel, livesIn, owlAt } from './nature-schedule';
import type { NatureFrame, Spot, ThunderStrike } from './nature-schedule';
import { steadyOn } from './steady-on';
import { renderNatureVoice } from './nature-voices';
import type { NatureVoice } from './nature-voices';
import { VOICES, type Recordings, type VoiceId } from './recorded';
import { OWLS, SONGBIRDS, Singers } from './singers';
import type { Playing } from './takes';
import { ThunderSound, throughWalls } from './thunder';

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
  tone?: BiquadFilterNode;
}

const MADE: readonly string[] = ['owl', 'frog'] satisfies NatureVoice[];
/** Whether code can make this voice, for as long as its recording is on its way. */
const isMade = (voice: VoiceId): voice is VoiceId & NatureVoice => MADE.includes(voice);
/** The seconds of a bird's longest take, at its slowest. */
const longest = (id: AreaBirdId): number => {
  const { takes, pace } = VOICES[id]!;
  return Math.max(...takes.map(([, seconds]) => seconds)) / (1 - pace);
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
  private readonly birds = new Singers(SONGBIRDS, undefined, ({ area }) => livesIn('songbird', area));
  /** the birds that belong to one area, each kind on its own */
  private readonly areaBirds = AREA_BIRD_IDS.map((id) => ({ id, longest: longest(id), singers: new Singers(AREA_SINGERS, undefined, ({ area }) => area === AREA_BIRDS[id].area) }));
  private readonly chorus = new Chorus();
  private readonly owls = new Singers(OWLS, undefined, ({ area }) => livesIn('owl', area));
  private readonly frogs = new CallClock();
  /** the calls under way that follow her walk */
  private calling: { playing: Playing; hears: Hears }[] = [];
  private previous: NatureFrame | undefined;
  private readonly thunderTakes: ThunderSound;
  private frogDraw = seeded(0);
  private sheltered = false;
  private thunderSheltered: boolean | undefined;
  /** how far off the last strike was: it says what the walls leave of its thunder */
  private strikeMetres: number = STRIKE_DISTANCE[1];
  private active = false;

  /** `way`: the way into a house of what lasts outside (beds.ts `Walls`): the rain's and the loops'. A call finds its own by where it comes from (`hears`), so one lasts across a door. */
  constructor(private readonly context: AudioContext, destination: AudioNode, private readonly way: (id: SoundId) => AudioNode = () => destination, private readonly recordings?: Recordings) {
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
    this.rainWay.connect(way('rain'));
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
    this.sheltered = sheltered;
    if (!this.active) {
      this.active = true;
      this.glide(this.outdoors.gain, 1);
    }
    this.follow(frame);
    this.playWildlife(frame, continued ? elapsedMs / 1_000 : 0, rain, wind);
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
    for (const { singers } of this.areaBirds) singers.reset();
    this.owls.reset();
    this.frogs.reset();
  }

  private playWildlife(frame: NatureFrame, seconds: number, rain: number, wind: number): void {
    const { trees, at, seed, tick } = frame;
    const bird = birdSchedule(frame.minute, frame.sunrise, rain);
    const now = this.context.currentTime;
    if (bird.level <= 0) this.birds.reset();
    else {
      this.recordings?.voice('songbird')?.near();
      for (const { tree } of this.birds.look({ trees, at, seed, tick, seconds, row: rowInto('songbird', this.sheltered), room: this.chorus.room('songbird', now), ...bird })) {
        this.callFrom(tree, 'songbird', 'songbird', bird.level, frame, this.outdoors);
      }
    }

    if (!owlAt(frame.minute, frame.sunrise)) this.owls.reset();
    else {
      this.recordings?.voice('owl')?.near();
      for (const { tree } of this.owls.look({ trees, at, seed, tick, seconds, row: rowInto('owl', this.sheltered), ...room: this.chorus.room('owl', now), ...OWL_CALLS })) {
        if (!this.hushed.wolf) this.callFrom(tree, 'owl', 'owl', OWL_CALLS.level, frame, this.owlVoice);
      }
    }
    this.playAreaBirds(frame, seconds, rain, now);

    const frogs = this.enters('frogs', frame.water.distance) ? frogLevel(frame.minute, frame.water.distance) : 0;
    if (frogs > 0) this.recordings?.voice('frog')?.near();
    if (frogs <= 0) this.frogs.reset();
    else if (!this.hushed.frogs && !this.hushed.wolf && this.frogs.due(seconds, this.frogDraw, 4, 9)) {
      this.play('frog', ({ water }) => ({ ...this.hears('frogs', water.distance), pan: water.pan }), frame, this.frogVoices, 0.88 + this.frogDraw() * 0.24);
    }

    this.loop('insects', steadyOn('insects') && this.enters('insects', frame.meadow.distance) ? insectLevel(frame.minute, frame.meadow.distance, rain, frame.cover) : 0, frame.meadow.pan);
    this.loop('leaves', steadyOn('leaves') && this.enters('leaves', frame.grove.distance) ? leafLevel(wind, frame.grove.distance) : 0, frame.grove.pan);
  }

  /** The birds of the areas, each kind in its hours and from its own ground, taking turns with every other unseen bird. */
  private playAreaBirds(frame: NatureFrame, seconds: number, rain: number, now: number): void {
    const { trees, perches = [], at, seed, tick, minute, sunrise } = frame;
    for (const [n, { id, longest: call, singers }] of this.areaBirds.entries()) {
      if (!singsAt(id, minute, sunrise)) {
        singers.reset();
        continue;
      }
      const { area, row } = AREA_BIRDS[id];
      const night = id === 'nightingale';
      const room = night && this.hushed.wolf ? 0 : this.chorus.room(id, now);
      // two kinds of one area keep their own trees and their own turns of the clock
      const heard = singers.look({ trees: area === 'wood' ? trees : perches, at, seed: seed ^ Math.imul(n + 1, 0x2545f491), tick, seconds, row: rowInto(row, this.sheltered), share: 1, gap: gapOf(id, call, rain), room });
      if (singers.inReach) this.recordings?.voice(id)?.near();
      for (const { tree } of heard) this.callFrom(tree, id, row, levelOf(id, minute, sunrise, rain), frame, night ? this.owlVoice : this.outdoors);
    }
  }

  /** One call of the bird in `tree`; as long as it sounds, its level and its side follow her walk. */
  private callFrom(tree: Spot, voice: AreaBirdId | 'songbird' | 'owl', id: DistanceId, level: number, frame: NatureFrame, destination: AudioNode): void {
    const hears: Hears = ({ at }) => {
      const dx = tree.x + 0.5 - at[0];
      const heard = this.hears(id, Math.hypot(dx, tree.y + 0.5 - at[1]), dx);
      return { ...heard, level: level * heard.level };
    };
    // a far bird is not heard in a house: its call is not begun there
    if (hears(frame).level <= 0) return;
    const until = this.play(voice, hears, frame, destination);
    if (until !== undefined) this.chorus.begun(voice, until, this.context.currentTime);
  }

  /** How a voice of the land is heard from so far, through the walls while she is in a house. */
  private hears(id: DistanceId, tiles: number, dx?: number): ReturnType<Hears> {
    const heard = heardBy(id, { owner: 'world', tiles, dx }, this.sheltered);
    return { level: heard?.gain ?? 0, pan: heard?.pan ?? 0, highs: heard?.lowpass };
  }

  /** Whether it is heard at all where she is: always outside, and in a house as its row says. */
  private enters(id: SoundId, tiles: number): boolean {
    return !this.sheltered || intoHouse(id, tiles) !== undefined;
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
    if (strike) this.strikeMetres = strike.distanceMetres;
    if (sheltered !== this.thunderSheltered || (strike && sheltered)) {
      this.thunderSheltered = sheltered;
      const { share, cutoff } = sheltered ? throughWalls(this.strikeMetres) : { share: 1, cutoff: this.context.sampleRate / 2 };
      this.glide(this.thunder.gain, share);
      this.glide(this.thunderWalls.frequency, cutoff);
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
    return { source, gain, pan, tone };
  }

  /** The recording of a voice where it has one; the owl and the frogs are made by code until their file has come, and any other is silent. Hands back when it ends, on the context's clock. */
  private play(voice: VoiceId, hears: Hears, frame: NatureFrame, destination: AudioNode, rate = 1): number | undefined {
    const { level, pan, highs } = hears(frame);
    const playing = this.recordings?.voice(voice)?.start(destination, { gain: level, pan, lowpass: highs }, true);
    if (playing) {
      this.followed(playing, hears);
      return playing.until;
    }
    if (!isMade(voice)) return undefined;
    // its filter stands open when nothing dulls it yet: she may step into a house while it sounds
    const open = this.context.sampleRate / 2;
    const nodes = this.makeVoice(voice, destination, highs ?? open);
    nodes.gain.gain.value = level;
    nodes.pan.pan.value = pan;
    nodes.source.playbackRate.value = rate;
    nodes.source.start();
    const until = this.context.currentTime + nodes.source.buffer!.length / this.context.sampleRate / rate;
    this.followed({
      until,
      move: (now) => {
        this.glide(nodes.gain.gain, now.level);
        this.glide(nodes.pan.pan, now.pan);
        if (nodes.tone) this.glide(nodes.tone.frequency, now.highs ?? open);
      },
    }, hears);
    return until;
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
      nodes = this.makeVoice(voice, this.way(voice));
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
