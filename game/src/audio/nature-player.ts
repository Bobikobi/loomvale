import { seeded } from '../flicker';
import type { Area } from './areas';
import { intoHouse, rowInto, type DistanceId, type SoundId } from './distance';
import { heardBy } from './heard';
import { BIRD_ROW, HUSH_FADE, NightHush, OWL_CALLS, RETURN_FADE, STRIKE_DISTANCE, birdSchedule, frogLevel, insectLevel, leafLevel, livesIn, owlAt, thunderDelayMs } from './nature-schedule';
import type { Bird, NatureFrame, Spot, ThunderStrike } from './nature-schedule';
import { steadyOn } from './steady-on';
import { renderNatureVoice } from './nature-voices';
import type { NatureVoice } from './nature-voices';
import { VOICES, type Recordings, type VoiceId } from './recorded';
import { OWLS, SONGBIRDS, Singers } from './singers';
import type { Playing } from './takes';
import { BLOW_NEAR, CELLAR, ThunderSound, throughWalls } from './thunder';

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
/** The birds of the trees that have a recording. */
const BIRDS = (Object.keys(BIRD_ROW) as Bird[]).filter((bird) => VOICES[bird]);
/** Those of them that live in an area. */
const birdsOf = (area: Area | undefined): Bird[] => BIRDS.filter((bird) => livesIn(BIRD_ROW[bird], area));
const birdOf = (tree: Spot, kind: number): Bird => {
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
  private readonly birdVoice: GainNode;
  /** the frogs, which a wolf near silences */
  private readonly nightVoices: GainNode;
  /** the owl, which a wolf silences too */
  private readonly owlVoice: GainNode;
  /** the frogs, which a step beside the water or a splash silences too */
  private readonly frogVoices: GainNode;
  private readonly hush = new NightHush();
  private hushed = { frogs: false, crickets: false, owl: false, wolf: false, birds: false };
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
  private thunderRoom: 'open' | 'house' | 'cellar' | undefined;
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
    this.birdVoice = context.createGain();
    this.birdVoice.connect(this.outdoors);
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
    this.setHush(this.hush.look(frame, rain));
    this.sheltered = sheltered;
    if (!this.active) {
      this.active = true;
      this.glide(this.outdoors.gain, 1);
    }
    this.follow(frame);
    this.playWildlife(frame, continued ? elapsedMs / 1_000 : 0, rain, wind);
  }

  splash(spot: Spot, tick: number): void {
    if (this.previous) this.hush.splash(spot, tick);
  }

  /** Whether a wolf near holds the night silent. */
  get wolfNear(): boolean {
    return this.hushed.wolf;
  }

  /** Whether the crickets are silent: the night bed's follow it. */
  get cricketsRest(): boolean {
    return this.hushed.crickets;
  }

  /** The storm cue shared with the calls of drawn birds. */
  get songbirdsRest(): boolean {
    return this.hushed.birds;
  }

  private setHush(next: NaturePlayer['hushed']): void {
    const was = this.hushed;
    this.hushed = next;
    if (next.wolf !== was.wolf) this.hushVoice(this.nightVoices, next.wolf);
    if (next.owl !== was.owl) this.hushVoice(this.owlVoice, next.owl);
    if (next.frogs !== was.frogs) this.hushVoice(this.frogVoices, next.frogs);
    if ((was.frogs || was.wolf) && !next.frogs && !next.wolf) this.frogs.in(this.frogDraw() * FIRST_FROG_S);
  }

  private hushVoice(voice: GainNode, silent: boolean): void {
    this.glide(voice.gain, silent ? 0 : 1, silent ? HUSH_FADE : RETURN_FADE);
  }

  reset(): void {
    this.thunderRoom = undefined;
    this.thunderTakes.drop();
    this.glide(this.thunder.gain, 0);
    if (!this.active) return;
    this.active = false;
    this.previous = undefined;
    this.hush.reset();
    this.setHush({ frogs: false, crickets: false, owl: false, wolf: false, birds: false });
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

  private birdsRest = false;

  private playWildlife(frame: NatureFrame, seconds: number, rain: number, wind: number): void {
    const { trees, at, seed, tick } = frame;
    const bird = birdSchedule(frame.minute, frame.sunrise, rain);
    const hush = this.songbirdsRest;
    if (hush !== this.birdsRest) {
      this.birdsRest = hush;
      this.hushVoice(this.birdVoice, hush);
    }
    if (hush || bird.level <= 0 || !BIRDS.length) this.birds.reset();
    else {
      for (const kind of BIRDS) this.recordings?.voice(kind)?.near();
      // the songbird's row carries every one of them far enough to be chosen; a kind is then heard by its own
      for (const { tree, kind } of this.birds.look({ trees, at, seed, tick, seconds, row: rowInto('songbird', this.sheltered), ...bird })) {
        const voice = birdOf(tree, kind);
        this.callFrom(tree, voice, BIRD_ROW[voice], bird.level, frame, this.birdVoice);
        if ((frame.recovery ?? 0) >= 0.1) break;
      }
    }

    if (!owlAt(frame.minute, frame.sunrise)) this.owls.reset();
    else {
      this.recordings?.voice('owl')?.near();
      for (const { tree } of this.owls.look({ trees, at, seed, tick, seconds, row: rowInto('owl', this.sheltered), ...OWL_CALLS })) {
        if (!this.hushed.owl) this.callFrom(tree, 'owl', 'owl', OWL_CALLS.level, frame, this.owlVoice);
      }
    }

    const frogs = this.enters('frogs', frame.water.distance) ? frogLevel(frame.minute, frame.water.distance) : 0;
    if (frogs > 0) this.recordings?.voice('frog')?.near();
    if (frogs <= 0) this.frogs.reset();
    else if (!this.hushed.frogs && !this.hushed.wolf && this.frogs.due(seconds, this.frogDraw, 4, 9)) {
      this.play('frog', ({ water }) => ({ ...this.hears('frogs', water.distance), pan: water.pan }), frame, this.frogVoices, 0.88 + this.frogDraw() * 0.24);
    }

    this.loop('insects', steadyOn('insects') && this.enters('insects', frame.meadow.distance) ? insectLevel(frame.minute, frame.meadow.distance, rain, frame.cover) : 0, frame.meadow.pan);
    this.loop('leaves', steadyOn('leaves') && this.enters('leaves', frame.grove.distance) ? leafLevel(wind, frame.grove.distance) : 0, frame.grove.pan);
  }

  /** One call of the bird in `tree`; as long as it sounds, its level and its side follow her walk. */
  private callFrom(tree: Spot, voice: VoiceId, id: DistanceId, level: number, frame: NatureFrame, destination: AudioNode): void {
    const hears: Hears = ({ at }) => {
      const dx = tree.x + 0.5 - at[0];
      const heard = this.hears(id, Math.hypot(dx, tree.y + 0.5 - at[1]), dx);
      return { ...heard, level: level * heard.level };
    };
    // a far bird is not heard in a house: its call is not begun there
    if (hears(frame).level > 0) this.play(voice, hears, frame, destination);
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

  /** The walls between the thunder and the player, and the strike that flashes in this frame. A cellar hears only a near one, as a low roll. */
  updateThunder(strike: ThunderStrike | undefined, sheltered: boolean, cellar = false, planned = false): void {
    if (strike && strike.distanceMetres <= BLOW_NEAR.gone && this.previous) this.hush.blow(planned ? strike.soundAtMs : this.previous.tick + strike.leadMs + thunderDelayMs(strike.distanceMetres));
    // a far strike is not heard under ground, and leaves a roll that still sounds as it is
    const heard = cellar && strike && strike.distanceMetres > CELLAR.metres ? undefined : strike;
    if (heard) this.strikeMetres = heard.distanceMetres;
    const room = cellar ? 'cellar' : sheltered ? 'house' : 'open';
    if (room !== this.thunderRoom || (heard && room !== 'open')) {
      this.thunderRoom = room;
      const { share, cutoff } = room === 'open' ? { share: 1, cutoff: this.context.sampleRate / 2 }
        : room === 'house' ? throughWalls(this.strikeMetres)
          : { share: this.strikeMetres <= CELLAR.metres ? CELLAR.share : 0, cutoff: CELLAR.cutoff };
      this.glide(this.thunder.gain, share);
      this.glide(this.thunderWalls.frequency, cutoff);
    }
    if (heard) this.thunderTakes.strike(heard);
  }

  sleepRoll(strike: ThunderStrike, destination: AudioNode, signal: AbortSignal): void {
    void this.thunderTakes.farRoll(strike, destination, signal);
  }

  /** The bird that wakes a sleeper: the first of the morning's own, a little before the sun as first birds are, so a sleep that ends in the last dark still ends by it. */
  morningBird(frame: NatureFrame, rain: number) {
    const bird = birdSchedule(Math.max(frame.minute, frame.sunrise), frame.sunrise, rain);
    if (!bird.share || new NightHush().look(frame, rain).birds) return;
    const singers = new Singers(SONGBIRDS, seeded(frame.seed ^ frame.tick), ({ area }) => birdsOf(area).length > 0);
    const first = singers.look({ ...frame, ...bird, row: rowInto('songbird', true), seconds: bird.gap[0], first: true })[0];
    if (!first) return;
    const voice = birdOf(first.tree, first.kind);
    const dx = first.tree.x + 0.5 - frame.at[0];
    const how = heardBy(BIRD_ROW[voice], { owner: 'world', dx, tiles: Math.hypot(dx, first.tree.y + 0.5 - frame.at[1]) }, true);
    const player = this.recordings?.voice(voice);
    if (how && player) return { player, options: { gain: how.gain * bird.level, pan: how.pan, lowpass: how.lowpass } };
  }

  /** The clock jumped: a thunder still on its way does not come. */
  dropThunder(): void {
    this.thunderTakes.drop();
    this.hush.dropBlows(this.previous?.tick ?? 0);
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

  /** The recording of a voice where it has one; the owl and the frogs are made by code until their file has come, and any other is silent. */
  private play(voice: VoiceId, hears: Hears, frame: NatureFrame, destination: AudioNode, rate = 1): void {
    const { level, pan, highs } = hears(frame);
    const playing = this.recordings?.voice(voice)?.start(destination, { gain: level, pan, lowpass: highs }, true);
    if (playing) {
      this.followed(playing, hears);
      return;
    }
    if (!isMade(voice)) return;
    // its filter stands open when nothing dulls it yet: she may step into a house while it sounds
    const open = this.context.sampleRate / 2;
    const nodes = this.makeVoice(voice, destination, highs ?? open);
    nodes.gain.gain.value = level;
    nodes.pan.pan.value = pan;
    nodes.source.playbackRate.value = rate;
    nodes.source.start();
    this.followed({
      until: this.context.currentTime + nodes.source.buffer!.length / this.context.sampleRate / rate,
      move: (now) => {
        this.glide(nodes.gain.gain, now.level);
        this.glide(nodes.pan.pan, now.pan);
        if (nodes.tone) this.glide(nodes.tone.frequency, now.highs ?? open);
      },
    }, hears);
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
