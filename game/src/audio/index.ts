/** Lazy, self-contained sound system for Loomvale's music, ambience, and cues. */
import { hashText } from '@game/kernel';
import { AmbiencePlayer } from './ambience';
import { BED_IDS, BedPlayer, Walls } from './beds';
import { FireFile, FireSound, ROOM_RUMBLE } from './fire';
import { HEARTH_AIR, type FireAir, type FireCrack } from '../fire-cracks';
import { RainSound } from './rain';
import { isPlop, PlopSound } from './plops';
import { hissBuffers, RainHiss } from './rain-hiss';
import { isRecorded, isRecordedOnly, type RecordedId, Recordings, type VoiceId } from './recorded';
import type { BedId } from './beds';
import type { AmbienceKind } from './ambience';
import { MusicPlayer, renderSong } from './player';
import { NaturePlayer } from './nature-player';
import { THUNDER_CHARGE, type NatureFrame, type SleptNight, type Spot, type ThunderStrike } from './nature-schedule';
import { rainAnswer } from '../air';
import { LightningClock } from '../lightning';
import { AUTO_SETTINGS, motionReduced, phoneAsksReducedMotion, type Settings } from '../settings';
import { jingles, songs } from './songs';
import { playSfx, SignCreak } from './sfx';
import { footfallsBetween, playStep, STEP_RECORDING, stepVoiceAt, townStepLevel, type StepVoice, type StepEmitter, type StepGround, type StepPosition } from './steps';
import { StepsAhead, stepFilesOf } from './steps-ahead';
import type { DistanceId } from './distance';
import { gapAllows, heardBy, hearing } from './heard';
import type { Heard } from './heard';
import type { PickupSound } from './pickup';
import type { SfxId, SfxOptions } from './sfx';
import { readSoundPreference, soundVolume, writeSoundPreference } from './storage';
import { PiecePlayer } from './pieces-player';
import { MUSIC_ON } from './music-on';
import { steadyOn } from './steady-on';
import { readSource, writeSource, type MusicSource } from './source';
import { SONG_OF, type MusicState } from './state';
import type { SoundStorage } from './storage';
import type { Playing } from './takes';
import { giveWay, growlOver, isGrowl } from './threat';

/** The music by state's pieces, by their song ids: the valley's tune is the routine, the chase is a fight (state.ts). */
export type SongId = 'valley' | 'night' | 'hunting' | 'chase' | 'near-death';
export type { JingleId, Heard, Owner } from './heard';
import type { JingleId } from './heard';
export type { MusicSource } from './source';
export type { MusicState } from './state';

const STATE_OF = Object.fromEntries(Object.entries(SONG_OF).map(([state, song]) => [song, state])) as Record<SongId, MusicState>;
export type { SfxId } from './sfx';
export type { BedId } from './beds';
type EffectOptions = SfxOptions & { heard?: Heard; pickup?: PickupSound };

export const UI_CUE_GAIN = 0.3;

export interface SoundState {
  unlocked: boolean;
  muted: boolean;
  volume: number;
  song: SongId | null;
  /** which instruments play the music, the player's choice, and what plays now (its source after any fallback) */
  source: MusicSource;
  playing: { state: MusicState; source: MusicSource } | null;
  /** every music file fetched so far, in order */
  fetched: string[];
  ambience: AmbienceKind | null;
  sfxCount: number;
  lastSfx: string | null;
  /** how many of each effect were asked for, and how many of those actually sounded (not muted, not locked) */
  asked: Record<string, number>;
  /** how many asks were silent by rule (SOUND.md 1.3, 1.4): another player's own cue, too far, or inside its gap */
  silenced: Record<string, number>;
  counts: Record<string, number>;
  /** Requested place and weather bed levels, 0 to 1. */
  beds: Record<BedId | 'rain' | 'wind', number>;
  /** the crackle of the burning fire the player stands near, 0 to 1 */
  crackle: number;
  /** the rain's hiss on that fire, 0 to 1 */
  hiss: number;
  /** the fire of the room the player is in, 0 to 1 */
  hearth: number;
}

interface AudioGraph {
  master: GainNode;
  music: GainNode;
  effects: GainNode;
  ambience: GainNode;
  player: MusicPlayer;
  pieces: PiecePlayer;
  ambiencePlayer: AmbiencePlayer;
  beds: BedPlayer;
  /** the valley's one fire: the nearest burning one or the camp's, the louder of the two */
  fire: FireSound;
  plops: PlopSound;
  recordings: Recordings;
  stepsAhead: StepsAhead;
  hiss: RainHiss;
  rain: RainSound;
  /** the rain's level under a growl (threat.ts) */
  rainUnder: GainNode;
  /** when the rain comes back from under the last growl, on the context's clock */
  rainBack: number;
  hearth: FireSound;
  walls: Walls;
  nature: NaturePlayer;
  analyser: AnalyserNode;
}

export interface SoundApi {
  unlock(): void;
  installUnlock(target?: EventTarget): void;
  music(id: SongId | null, fadeMs?: number): void;
  /** How loud the music plays, a share 0..1 of its own level: it glides there in about 1.5 s. */
  musicLevel(share: number): void;
  /** Play has begun (the session started): from now on a music file may be fetched; before it the synth plays. */
  playBegan(): void;
  /** Which instruments play the music: kept on the device, and a change crossfades without a reload. */
  readonly source: MusicSource;
  setSource(source: MusicSource): void;
  jingle(id: JingleId): void;
  /** Plays an effect; `heard` says whose cause it is and how far, and the level follows (SOUND.md section 1.4). */
  sfx(id: SfxId, opts?: EffectOptions): void;
  /** A stone is thrown or a line is cast: asks for the recorded plops, so they are here when it lands. */
  plopsNear(): void;
  /** These are about to be heard: their recordings are asked for, so they are here in time. */
  near(...ids: RecordedId[]): void;
  /** Four times a second in play: once `settled` says the entry is over, the step recordings of every ground of the map are asked for, one after the other. */
  stepsAhead(ground: StepGround, settled: () => boolean): void;
  /** One call of an animal or a cat's purr from where it stands, by a row of distance.ts; silent while that voice has no recording. With `from`, its place in tiles, a long call follows her walk. What it gives back moves the call under way. */
  voice(id: VoiceId, row: DistanceId, heard: Heard, from?: readonly [number, number]): Playing | undefined;
  /** Asks for the files of voices that may soon be heard, those that have one; once each. */
  voicesNear(...ids: VoiceId[]): void;
  /** Prepares one reusable voice per placed board, when a scene builds or audio unlocks. */
  prepareSignCreaks(count: number): void;
  signCreak(board: number, gain: number, pan: number, cents: number): void;
  footsteps(ground: StepGround, restored: readonly string[], from: StepPosition, to: StepPosition, tilePx: number, running: boolean, body: StepEmitter, cycle?: number): void;
  townStep(ground: StepGround, restored: readonly string[], x: number, y: number, id: string, foot: number, heard: Heard): void;
  /** Steps on a room's boards, one for each contact of the walk, in order: the wood voice, each at its own level (room-sound.ts). */
  boards(contacts: readonly { contact: number; level: number }[], body: StepEmitter): void;
  ambience(kind: AmbienceKind | null): void;
  /** The night's bell keeps the hours from here on: no stroke by chance, only `nightBell` (the 2D world; night-bell.ts names the hours). */
  bellOnTheHours(): void;
  /** One stroke of the night bell. */
  nightBell(): void;
  /** Sets a position bed (campfire, stream, a wolf's prowl) to a level 0..1 and a stereo pan -1..1; `highs` (Hz) is what the way has left of a fire's. */
  bed(id: BedId, level: number, pan?: number, highs?: number): void;
  sleepAudio(night: SleptNight): { morning(): void; close(): void } | undefined;
  /** Sets local rain, wind and, during play, the land and hour for nature sounds. `windStrength` is the day's (air.ts): the wind bed is heard only on a strong one. */
  weather(rain: number, wind: number, sheltered: boolean, nature?: NatureFrame, windStrength?: number): void;
  readonly songbirdsRest: boolean;
  /** A thrown stone goes under at this water tile. */
  stoneSplash(spot: Spot, tick: number): void;
  /** Feeds the rain the level of the drops every frame (0..1): the sound then rises and falls with them. */
  rain(level: number, sheltered: boolean): void;
  /** Ends the feed: the day's level (`day`) drives the bed again. */
  rainOff(day: number): void;
  /** She went down into a cellar, or came up: under ground no rain is heard and only the low roll of a near strike. */
  underground(on: boolean): void;
  /** Advances the strike shared by lighting and thunder, calls `heard` on sound arrival, and returns this frame's extra light. */
  storm(seed: number, tick: number, charge: number, sheltered: boolean, settings?: Settings, heard?: (strike: ThunderStrike) => void, strikes?: readonly ThunderStrike[], night?: number): number;
  /** How many thunders `storm` has brought so far, with the sound on or off. */
  readonly thunders: number;
  /** Sets a burning fire's crackle to a level 0..1 and a pan -1..1, with its highs up to `highs` Hz; at 0 it stops and holds no node. */
  crackle(level: number, pan?: number, highs?: number): void;
  fires(camp: FireHearing, nearest: FireHearing): void;
  fireCrack(where: 'fire' | 'camp' | 'hearth', event: FireCrack): void;
  /** Sets the hiss of rain on a burning fire to a level 0..1 and a pan -1..1; at 0 it stops and holds no node. */
  hiss(level: number, pan?: number): void;
  /** Sets the fire of the room the player is in to a level 0..1 and a pan -1..1, dull under `cutoff` Hz behind iron; at 0 it stops and holds no node. */
  hearth(level: number, pan?: number, cutoff?: number): void;
  /** The loudness (RMS, 0..1) of what is leaving the speakers right now; 0 when muted or locked. */
  level(): number;
  readonly muted: boolean;
  setMuted(muted: boolean): void;
  readonly volume: number;
  setVolume(volume: number): void;
  state(): SoundState;
  measure(id: keyof typeof songs, seconds: number): Promise<{ rms: number; peak: number }>;
}

let context: ReturnType<typeof createContext> | null = null;
let graph: AudioGraph | null = null;
let signCreakCount = 0;
const signCreaks: SignCreak[] = [];
const lightning = new LightningClock();
let preferenceLoaded = false;
let isMuted = false;
let volume = 1;
const MASTER_GAIN = 0.8;
const MUSIC_GAIN = 0.45;
let musicShare = 1;
let wasUnlocked = false;
let visibilityInstalled = false;
let requestedSong: SongId | null = null;
let requestedFade = 1_000;
let appliedSong: SongId | null = null;
let musicSource: MusicSource = 'real';
let appliedSource: MusicSource | null = null;
/** false until the session starts: no music file is asked for on the title screen or the race cards */
let filesAllowed = false;
let requestedAmbience: AmbienceKind | null = null;
let appliedAmbience: AmbienceKind | null = null;
/** whether the night bell keeps the hours (`bellOnTheHours`), asked before or after the graph is made */
let bellByHours = false;
let playedCount = 0;
const asked: Record<string, number> = {};
const played: Record<string, number> = {};
const silenced: Record<string, number> = {};
/** when each effect last sounded, in ms of the page's clock, for the gap of a repeated cause */
const lastSounded: Partial<Record<SfxId, number>> = {};
export interface FireHearing {
  level: number;
  pan: number;
  highs?: number;
  id?: string;
  air?: FireAir;
}
const bedRequests: Record<BedId, FireHearing> = {
  fire: { level: 0, pan: 0 },
  stream: { level: 0, pan: 0 },
  prowl: { level: 0, pan: 0 },
};
let rainRequest = 0;
let windRequest = 0;
let windStrengthRequest: number | undefined;
let shelterRequest = false;
/** she is under ground, in a home's cellar (scenes/room.ts) */
let cellarRequest = false;
/** which of the two fires is the one heard, and how much louder the other must be to take its place */
let fireAtCamp = false;
const FIRE_SWAP = 1.35;
let crackleRequest: FireHearing = { level: 0, pan: 0 };
let hissRequest = { level: 0, pan: 0 };
let hearthRequest: { level: number; pan: number; cutoff?: number } = { level: 0, pan: 0 };
let lastPlayed: string | null = null;
const unlockTargets = new WeakSet<EventTarget>();

function createContext() {
  const browser = globalThis as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  const Context = browser.AudioContext ?? browser.webkitAudioContext;
  if (!Context) throw new Error('Web Audio is not supported in this browser');
  return new Context();
}

function storage(): SoundStorage | undefined {
  try {
    return (globalThis as unknown as { localStorage?: SoundStorage }).localStorage;
  } catch {
    return undefined;
  }
}

function loadPreference(): void {
  if (preferenceLoaded) return;
  const saved = storage();
  ({ muted: isMuted, volume } = readSoundPreference(saved));
  musicSource = readSource(saved);
  preferenceLoaded = true;
}

function ensureGraph(): AudioGraph {
  if (graph) return graph;
  const audio = context ?? createContext();
  context = audio;
  const master = audio.createGain();
  const compressor = audio.createDynamicsCompressor();
  const music = audio.createGain();
  const effects = audio.createGain();
  const ambience = audio.createGain();
  master.gain.value = audibleGain();
  music.gain.value = MUSIC_GAIN * musicShare;
  effects.gain.value = 0.8;
  ambience.gain.value = 0.5;
  compressor.threshold.value = -10;
  compressor.ratio.value = 4;
  music.connect(master);
  effects.connect(master);
  ambience.connect(master);
  const player = new MusicPlayer(audio, music, effects);
  const analyser = audio.createAnalyser();
  analyser.fftSize = 2048;
  master.connect(compressor).connect(audio.destination);
  compressor.connect(analyser);
  // while the player is in a house, the row of each sound made outside says whether it comes through the walls (distance.ts `inside`)
  const walls = new Walls(audio, ambience);
  const fireFile = new FireFile(audio);
  const recordings = new Recordings(audio);
  const nature = new NaturePlayer(audio, ambience, (id) => walls.way(id), recordings);
  // the rain's way passes two levels: this one gives way to a growl, the next (nature-player.ts) to a near thunder
  const rainUnder = audio.createGain();
  rainUnder.connect(nature.rainWay);
  graph = {
    master,
    music,
    effects,
    ambience,
    player,
    pieces: new PiecePlayer(audio, player.input),
    ambiencePlayer: new AmbiencePlayer(audio, walls.way('crickets'), walls.way('bell'), recordings),
    beds: new BedPlayer(audio, ambience, (id) => walls.way(id), () => (isMuted ? undefined : recordings.of('twig'))),
    fire: new FireSound(audio, walls.way('bigFire'), fireFile),
    plops: new PlopSound(audio, effects),
    recordings,
    stepsAhead: new StepsAhead((id) => recordings.of(id).fetched(), () => !isMuted && audio.state === 'running'),
    hiss: new RainHiss(audio, walls.way('smallFire'), hissBuffers, 0.5),
    hearth: new FireSound(audio, walls.way('hearth'), fireFile, undefined, ROOM_RUMBLE),
    // the rain is heard in a house too, through its walls (the owner, 26.12), and gives way under a growl and under a near blow of thunder
    rain: new RainSound(audio, rainUnder),
    rainUnder,
    rainBack: 0,
    walls,
    nature,
    analyser,
  };
  graph.ambiencePlayer.atRandom = !bellByHours;
  prepareSignCreaks(signCreakCount);
  installVisibility();
  return graph;
}

function installVisibility(): void {
  if (visibilityInstalled) return;
  const page = typeof document === 'undefined' ? undefined : document;
  if (!page) return;
  visibilityInstalled = true;
  page.defaultView?.addEventListener('pagehide', () => closeSleep?.());
  page.addEventListener('visibilitychange', () => {
    if (page.hidden) { closeSleep?.(); lightning.reset(); }
    if (!context) return;
    if (page.hidden) {
      graph?.nature.reset();
      if (graph) silenceFires(graph);
      void context.suspend();
    } else if (wasUnlocked) void context.resume().then(syncRequests).catch(() => undefined);
  });
}

/**
 * The music is asked for (and its file fetched) once the first gesture made the graph, even while the context is
 * still waking. A muted game plays no piece, so it fetches none. Nor does a tab in the background: what it asks
 * for is played when it comes to the front.
 */
function syncMusic(): void {
  if (globalThis.document?.hidden) return;
  const source: MusicSource = filesAllowed ? musicSource : 'synth';
  const song = !MUSIC_ON || isMuted ? null : requestedSong;
  if (!graph || (appliedSong === song && appliedSource === source)) return;
  appliedSong = song;
  appliedSource = source;
  try {
    graph.pieces.play(song ? STATE_OF[song] : null, source, requestedFade);
  } catch (error) {
    // the music is never worth a frame: a browser that refuses it plays on without it (G27)
    console.warn('the music could not start', error);
  }
}

function syncRequests(): void {
  syncMusic();
  if (!context || context.state !== 'running') return;
  const audio = ensureGraph();
  if (appliedAmbience !== requestedAmbience) {
    audio.ambiencePlayer.play(requestedAmbience);
    appliedAmbience = requestedAmbience;
  }
  for (const id of BED_IDS) audio.beds.set(id, bedRequests[id].level, bedRequests[id].pan);
  audio.beds.setWind(windRequest, shelterRequest, windStrengthRequest);
  audio.rain.day(rainPlayed());
  setFire(audio);
  audio.hiss.set(hissHeard(), hissRequest.pan);
  setHearth(audio);
  audio.walls.set(shelterRequest);
}

function unlock(): void {
  loadPreference();
  ensureGraph();
  wasUnlocked = true;
  syncMusic();
  const page = typeof document === 'undefined' ? undefined : document;
  if (page?.hidden) {
    if (context?.state === 'running') void context.suspend();
    return;
  }
  if (context?.state === 'running') {
    syncRequests();
    return;
  }
  void context?.resume().then(syncRequests).catch(() => undefined);
}

function installUnlock(target?: EventTarget): void {
  installVisibility();
  const actual = target ?? (typeof document === 'undefined' ? undefined : document);
  if (!actual || unlockTargets.has(actual)) return;
  unlockTargets.add(actual);
  actual.addEventListener('pointerdown', unlock, { once: true });
  // A touch can grant activation on release.
  actual.addEventListener('pointerup', unlock, { once: true });
  actual.addEventListener('keydown', unlock, { once: true });
}

function playBegan(): void {
  if (filesAllowed) return;
  filesAllowed = true;
  // the synth that played behind the title gives way to the player's own instruments, over a full crossfade
  requestedFade = 2_000;
  syncRequests();
}

function setSource(source: MusicSource): void {
  loadPreference();
  musicSource = source;
  writeSource(storage(), source);
  // the same piece from the other instruments, crossfaded over the longest a change of music takes
  requestedFade = 2_000;
  syncRequests();
}

function music(id: SongId | null, fadeMs = 1_000): void {
  loadPreference();
  if (requestedSong === id) return;
  requestedSong = id;
  requestedFade = Math.max(0, fadeMs);
  syncRequests();
}

function musicLevel(share: number): void {
  const next = Math.max(0, Math.min(1, share));
  if (next === musicShare) return;
  musicShare = next;
  if (graph && context) graph.music.gain.setTargetAtTime(MUSIC_GAIN * next, context.currentTime, 0.5);
}

function jingle(id: JingleId): void {
  loadPreference();
  if (!context || context.state !== 'running' || isMuted || !graph) return;
  graph.player.jingle(jingles[id]);
  playedCount += 1;
  lastPlayed = id;
}

function voicesNear(...ids: VoiceId[]): void {
  if (!context || context.state !== 'running' || isMuted) return;
  for (const id of ids) graph?.recordings.voice(id)?.near();
}

function voice(id: VoiceId, row: DistanceId, heard: Heard, from?: readonly [number, number]): Playing | undefined {
  loadPreference();
  if (!context || context.state !== 'running' || isMuted || !graph) return undefined;
  const how = heardBy(row, heard, shelterRequest);
  if (!how) return undefined;
  const playing = graph.recordings.voice(id)?.start(graph.effects, how, from !== undefined);
  if (!playing || !from) return playing;
  graph.nature.followed(playing, ({ at }) => {
    const dx = from[0] - at[0];
    const now = heardBy(row, { ...heard, dx, tiles: Math.hypot(dx, from[1] - at[1]) }, shelterRequest);
    return { level: now?.gain ?? 0, pan: now?.pan ?? 0, highs: now?.lowpass };
  });
  return playing;
}

function sfx(id: SfxId, options: EffectOptions = {}): void {
  loadPreference();
  asked[id] = (asked[id] ?? 0) + 1;
  const { heard, pickup, ...rest } = options;
  const how = hearing(id, heard, shelterRequest);
  const now = typeof performance === 'undefined' ? Date.now() : performance.now();
  if (!how || !gapAllows(id, now, lastSounded[id])) {
    silenced[id] = (silenced[id] ?? 0) + 1;
    return;
  }
  lastSounded[id] = now;
  if (!context || context.state !== 'running' || isMuted || !graph) return;
  const lowpass = how.lowpass === undefined ? rest.lowpass : Math.min(how.lowpass, rest.lowpass ?? how.lowpass);
  const shaped = { ...rest, pan: how.pan ?? rest.pan, gain: (rest.gain ?? 1) * how.gain, lowpass };
  const growls = isGrowl(id);
  // only the recording was approved louder in the rain, and only under it does the rain give way
  const over = growls ? growlOver(graph.rain.strength) : 1;
  if (id === 'journal') {
    const audio = context;
    const output = graph.effects;
    graph.recordings.of(pickup ?? 'pickup').soon(output, shaped, ({ until }) => {
      playSfx(audio, output, 'journal', until, shaped);
    });
  } else if (isRecordedOnly(id)) {
    graph.recordings.of(id).soon(graph.effects, shaped);
  } else {
    const own = isPlop(id) ? graph.plops.play(id, shaped) : isRecorded(id) && graph.recordings.of(id).play(graph.effects, { ...shaped, gain: shaped.gain * over });
    if (!own) playSfx(context, graph.effects, id, context.currentTime, { ...shaped, detune: rest.detune ?? Math.random() * 80 - 40 });
    if (growls && own && isRecorded(id)) graph.rainBack = giveWay(graph.rainUnder.gain, context.currentTime, graph.recordings.of(id).lasts, graph.rainBack);
  }
  playedCount += 1;
  played[id] = (played[id] ?? 0) + 1;
  lastPlayed = id;
}

function plopsNear(): void {
  if (!isMuted && context?.state === 'running') graph?.plops.near();
}

function near(...ids: RecordedId[]): void {
  if (isMuted || context?.state !== 'running') return;
  for (const id of ids) graph?.recordings.of(id).near();
}

function stepsAhead(ground: StepGround, settled: () => boolean): void {
  if (!isMuted && context?.state === 'running') graph?.stepsAhead.look(context.currentTime, settled, () => stepFilesOf(ground));
}

function stepRecording(voice: StepVoice) {
  const id = STEP_RECORDING[voice];
  return id && graph?.recordings.of(id);
}

function prepareSignCreaks(count: number): void {
  signCreakCount = count;
  if (!context || !graph) return;
  while (signCreaks.length > count) signCreaks.pop()!.destroy();
  while (signCreaks.length < count) signCreaks.push(new SignCreak(context, graph.walls.way('sign')));
}

function signCreak(board: number, gain: number, pan: number, cents: number): void {
  if (!isMuted && context?.state === 'running' && !globalThis.document?.hidden) signCreaks[board]?.play(gain, pan, cents);
}

function footsteps(
  ground: StepGround, restored: readonly string[], from: StepPosition, to: StepPosition, tilePx: number, running: boolean, body: StepEmitter, cycle?: number,
): void {
  if (to.walked <= from.walked || !context || context.state !== 'running' || isMuted || !graph) return;
  if (typeof document !== 'undefined' && document.hidden) return;
  const contacts = footfallsBetween(from.walked, to.walked, cycle ?? tilePx);
  if (!contacts.length) return;
  // Each body has its own variation, derived from distance without keeping per-body audio state.
  const seed = Number.parseInt(hashText(body.id).slice(-8), 16);
  let at = context.currentTime;
  for (const walked of contacts) {
    const along = (walked - from.walked) / (to.walked - from.walked);
    const x = Math.floor((from.x + (to.x - from.x) * along) / tilePx);
    const y = Math.floor((from.y + (to.y - from.y) * along) / tilePx);
    const voice = stepVoiceAt(ground, restored, x, y);
    if (voice === 'none') continue;
    const contact = Math.round(walked / ((cycle ?? tilePx) / 2));
    // a recording is one drawn foot; who names no walk (the 3D door) keeps the made step, half a tile each
    playStep(context, graph.effects, voice, seed + contact, running, at, body, cycle === undefined ? undefined : stepRecording(voice), graph.recordings.of('bone-click'));
    // A slow frame can deliver two contacts together. Give each its own onset.
    at += running ? 0.03 : 0.04;
  }
}

function townStep(ground: StepGround, restored: readonly string[], x: number, y: number, id: string, foot: number, heard: Heard): void {
  if (!context || context.state !== 'running' || isMuted || !graph || globalThis.document?.hidden) return;
  const how = townStepLevel(heard);
  if (!how) return;
  const voice = stepVoiceAt(ground, restored, x, y);
  if (voice === 'none') return;
  const seed = Number.parseInt(hashText(id).slice(-8), 16) + foot;
  playStep(context, graph.effects, voice, seed, false, context.currentTime, { id, race: 'core/human', ...how }, stepRecording(voice));
}

function boards(contacts: readonly { contact: number; level: number }[], body: StepEmitter): void {
  if (!contacts.length || !context || context.state !== 'running' || isMuted || !graph || globalThis.document?.hidden) return;
  const seed = Number.parseInt(hashText(body.id).slice(-8), 16);
  let at = context.currentTime;
  for (const { contact, level } of contacts) {
    playStep(context, graph.effects, 'wood', seed + contact, false, at, { ...body, level }, stepRecording('wood'), graph.recordings.of('bone-click'));
    at += 0.04;
  }
}

function bed(id: BedId, level: number, pan = 0, highs?: number): void {
  loadPreference();
  bedRequests[id] = { level: Math.max(0, Math.min(1, level)), pan, highs };
  if (!graph || context?.state !== 'running') return;
  if (id === 'fire') setFire(graph);
  else graph.beds.set(id, bedRequests[id].level, pan);
}

function silenceFires(audio: AudioGraph): void {
  audio.fire.silence();
  audio.hearth.silence();
}

const firesSilent = (): boolean => isMuted || volume <= 0 || Boolean(globalThis.document?.hidden);

/** Choose one outdoor fire while no hearth is heard. */
function setFire(audio: AudioGraph): void {
  if (firesSilent() || hearthRequest.level > 0) return;
  // the crackle flickers with its flame: of two fires about as near, the one heard stays until the other is clearly louder, so the sound does not jump from side to side
  const [heard, other] = fireAtCamp ? [bedRequests.fire, crackleRequest] : [crackleRequest, bedRequests.fire];
  if (other.level > heard.level * FIRE_SWAP) fireAtCamp = !fireAtCamp;
  const { level, pan, highs, air, id } = fireAtCamp ? bedRequests.fire : crackleRequest;
  audio.fire.set(level, pan, highs, air, id ?? (fireAtCamp ? 'camp' : 'fire'));
}

/** A muted game plays no rain, so it fetches none; nor does a cellar, which has no roof for it to fall on. */
const rainPlayed = (): number => (isMuted || cellarRequest || closeSleep ? 0 : rainRequest);

let closeSleep: (() => void) | undefined;
function sleepAudio(night: SleptNight) {
  if (!graph || !context || context.state !== 'running' || firesSilent()) return;
  closeSleep?.();
  const audio = graph, ctx = context, life = new AbortController();
  const roof = ctx.createGain(), calls = ctx.createGain();
  roof.connect(audio.walls.way('rain'));
  calls.connect(audio.ambience);
  audio.beds.setWind(0, true);
  audio.rain.feed(0);
  audio.nature.reset();
  const bird = audio.nature.morningBird(night.dawn, rainAnswer(night.dawnRain));
  void bird?.player.fetched();
  audio.rain.cue(night.rain, roof, life.signal);
  if (night.thunder) audio.nature.sleepRoll(night.thunder, calls, life.signal);
  const close = closeSleep = () => {
    if (life.signal.aborted) return;
    life.abort(); roof.disconnect(); calls.disconnect();
    if (closeSleep === close) { audio.rain.endFeed(); closeSleep = undefined; }
  };
  return { close, morning() {
    if (life.signal.aborted) return;
    // the rain of the new hour comes up under the night's as that one goes, with no gap between them
    if (closeSleep === close) { audio.rain.endFeed(); closeSleep = undefined; }
    for (const { gain } of [roof, calls]) {
      gain.setValueAtTime(1, ctx.currentTime);
      gain.linearRampToValueAtTime(0, ctx.currentTime + 0.9);
    }
    // the bird sings its call to the end, past the night's own fade
    bird?.player.soon(audio.ambience, bird.options);
  } };
}

/** `rain`: its strength on the one scale it is drawn by, 0 to the downpour's 1 (rain-scale.ts). */
function weather(rain: number, wind: number, sheltered: boolean, nature?: NatureFrame, windStrength?: number): void {
  if (!nature) lightning.reset();
  rainRequest = Math.max(0, Math.min(1, rain));
  windRequest = Math.max(0, Math.min(1, wind));
  shelterRequest = sheltered;
  windStrengthRequest = windStrength;
  if (graph && context?.state === 'running') {
    if (closeSleep) return;
    graph.beds.setWind(windRequest, sheltered, windStrength);
    graph.rain.day(rainPlayed());
    graph.walls.set(sheltered);
    if (!isMuted && !globalThis.document?.hidden) graph.nature.update(nature, rainAnswer(rainRequest), windRequest, sheltered);
    graph.ambiencePlayer.hush(graph.nature.cricketsRest);
    if (nature) graph.ambiencePlayer.crickets(nature.meadow);
  }
}

/** The feed from the drops ends: the bed is the day's level again (`day`), for the next weather call and for a graph built before it. */
function rainOff(day: number): void {
  rainRequest = Math.max(0, Math.min(1, day));
  graph?.rain.endFeed();
}

function underground(on: boolean): void {
  cellarRequest = on;
}

function rain(level: number, sheltered: boolean): void {
  rainRequest = Math.max(0, Math.min(1, level));
  shelterRequest = sheltered;
  if (graph && context?.state === 'running') {
    graph.rain.feed(rainPlayed());
    graph.walls.set(sheltered);
  }
}

function storm(seed: number, tick: number, charge: number, sheltered: boolean, settings = AUTO_SETTINGS, heard?: (strike: ThunderStrike) => void, strikes?: readonly ThunderStrike[], night?: number): number {
  if (globalThis.document?.hidden) {
    lightning.reset();
    return 0;
  }
  const audible = !closeSleep && !isMuted && context?.state === 'running' ? graph?.nature : undefined;
  const reduced = motionReduced(settings, phoneAsksReducedMotion());
  const { lift, struck, rolled, cut } = lightning.update(seed, tick, charge, performance.now(), sheltered, reduced, strikes);
  if (cut) graph?.nature.dropThunder();
  audible?.updateThunder(struck, sheltered, cellarRequest, strikes !== undefined);
  if (charge >= THUNDER_CHARGE || (strikes?.length && lightning.nextStrike && lightning.nextStrike.atMs - tick < 20_000)) audible?.stormNear();
  if (rolled) heard?.(rolled);
  return night === undefined ? lift : lift * (0.65 + 0.35 * night);
}

function crackle(level: number, pan = 0, highs?: number): void {
  loadPreference();
  crackleRequest = { level: Math.max(0, Math.min(1, level)), pan, highs };
  if (graph && context?.state === 'running') setFire(graph);
}

function fires(camp: FireHearing, nearest: FireHearing): void {
  loadPreference();
  bedRequests.fire = camp;
  crackleRequest = nearest;
  if (graph && context?.state === 'running') setFire(graph);
}

function hiss(level: number, pan = 0): void {
  loadPreference();
  hissRequest = { level: Math.max(0, Math.min(1, level)), pan };
  if (graph && context?.state === 'running') graph.hiss.set(hissHeard(), pan);
}

/** The rain's hiss on a fire as heard: silent while its sound is code. */
function hissHeard(): number {
  return steadyOn('rainOnFire') ? hissRequest.level : 0;
}

function hearth(level: number, pan = 0, cutoff?: number): void {
  loadPreference();
  hearthRequest = { level: Math.max(0, Math.min(1, level)), pan, cutoff };
  if (graph && context?.state === 'running') setHearth(graph);
}

function setHearth(audio: AudioGraph): void {
  if (firesSilent()) return;
  if (hearthRequest.level > 0) audio.fire.silence();
  audio.hearth.set(hearthRequest.level, hearthRequest.pan, hearthRequest.cutoff, HEARTH_AIR);
}

function fireCrack(where: 'fire' | 'camp' | 'hearth', event: FireCrack): void {
  if (!graph || context?.state !== 'running' || firesSilent()) return;
  if (where === 'hearth') {
    if (hearthRequest.level > 0) graph.hearth.crack(event);
  } else if (!shelterRequest && where === (fireAtCamp ? 'camp' : 'fire')) {
    graph.fire.crack(event);
  }
}

function level(): number {
  if (!context || context.state !== 'running' || !graph) return 0;
  const samples = new Float32Array(graph.analyser.fftSize);
  graph.analyser.getFloatTimeDomainData(samples);
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.sqrt(sum / samples.length);
}

function ambience(kind: AmbienceKind | null): void {
  loadPreference();
  if (requestedAmbience === kind) return;
  requestedAmbience = kind;
  syncRequests();
}

function bellOnTheHours(): void {
  bellByHours = true;
  if (graph) graph.ambiencePlayer.atRandom = false;
}

function nightBell(): void {
  loadPreference();
  if (graph && context?.state === 'running' && !globalThis.document?.hidden) graph.ambiencePlayer.bell();
}

function setMuted(muted: boolean): void {
  loadPreference();
  isMuted = muted;
  writeSoundPreference(storage(), { muted, volume });
  syncMusic();
  if (muted) { closeSleep?.(); graph?.nature.reset(); }
  refreshFires();
  updateMasterGain();
}

function setVolume(value: number): void {
  loadPreference();
  volume = soundVolume(value);
  if (volume === 0) closeSleep?.();
  writeSoundPreference(storage(), { muted: isMuted, volume });
  refreshFires();
  updateMasterGain();
}

function refreshFires(): void {
  if (!graph) return;
  if (firesSilent()) silenceFires(graph);
  else if (context?.state === 'running') {
    setFire(graph);
    setHearth(graph);
  }
}

function audibleGain(): number {
  return isMuted ? 0 : MASTER_GAIN * volume;
}

function updateMasterGain(): void {
  if (!context || !graph) return;
  const now = context.currentTime;
  graph.master.gain.cancelScheduledValues(now);
  graph.master.gain.setValueAtTime(graph.master.gain.value, now);
  graph.master.gain.linearRampToValueAtTime(audibleGain(), now + 0.05);
}

function state(): SoundState {
  loadPreference();
  return {
    unlocked: context?.state === 'running',
    muted: isMuted,
    volume,
    song: requestedSong,
    source: musicSource,
    playing: graph?.pieces.now() ?? null,
    fetched: graph ? [...graph.pieces.fetched] : [],
    ambience: requestedAmbience,
    sfxCount: playedCount,
    lastSfx: lastPlayed,
    asked: { ...asked },
    silenced: { ...silenced },
    counts: { ...played },
    beds: { fire: bedRequests.fire.level, stream: bedRequests.stream.level, prowl: bedRequests.prowl.level, rain: rainRequest, wind: windRequest },
    crackle: crackleRequest.level,
    hiss: hissRequest.level,
    hearth: hearthRequest.level,
  };
}

async function measure(id: keyof typeof songs, seconds: number): Promise<{ rms: number; peak: number }> {
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('seconds must be positive');
  const browser = globalThis as unknown as {
    OfflineAudioContext?: new (channels: number, length: number, sampleRate: number) => OfflineAudioContext;
    webkitOfflineAudioContext?: new (channels: number, length: number, sampleRate: number) => OfflineAudioContext;
  };
  const OfflineContext = browser.OfflineAudioContext ?? browser.webkitOfflineAudioContext;
  if (!OfflineContext) throw new Error('Offline Web Audio is not supported in this browser');
  const sampleRate = 44_100;
  const offline = new OfflineContext(1, Math.ceil(seconds * sampleRate), sampleRate);
  const master = offline.createGain();
  const musicBus = offline.createGain();
  const compressor = offline.createDynamicsCompressor();
  master.gain.value = 0.8;
  musicBus.gain.value = MUSIC_GAIN;
  compressor.threshold.value = -10;
  compressor.ratio.value = 4;
  musicBus.connect(master).connect(compressor).connect(offline.destination);
  renderSong(offline, musicBus, songs[id], seconds);
  const rendered = await offline.startRendering();
  const samples = rendered.getChannelData(0);
  let sumSquares = 0;
  let peak = 0;
  for (const sample of samples) {
    sumSquares += sample * sample;
    peak = Math.max(peak, Math.abs(sample));
  }
  return { rms: Math.sqrt(sumSquares / samples.length), peak };
}

export const sound: SoundApi = {
  unlock,
  installUnlock,
  music,
  musicLevel,
  playBegan,
  get source() {
    loadPreference();
    return musicSource;
  },
  setSource,
  jingle,
  sfx,
  voice,
  voicesNear,
  plopsNear,
  near,
  stepsAhead,
  prepareSignCreaks,
  signCreak,
  footsteps,
  townStep,
  boards,
  ambience,
  bellOnTheHours,
  nightBell,
  bed,
  sleepAudio,
  weather,
  get songbirdsRest() { return graph?.nature.songbirdsRest ?? false; },
  stoneSplash(spot, tick) {
    graph?.nature.splash(spot, tick);
  },
  rain,
  rainOff,
  underground,
  storm,
  crackle,
  fires,
  fireCrack,
  hiss,
  hearth,
  level,
  get thunders() {
    return lightning.rolls;
  },
  get muted() {
    loadPreference();
    return isMuted;
  },
  setMuted,
  get volume() {
    loadPreference();
    return volume;
  },
  setVolume,
  state,
  measure,
};
