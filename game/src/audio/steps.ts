/** Quiet contacts for the surfaces the valley walker crosses: real footsteps (recorded.ts), silent until their file has come; for a caller that names no walk, contacts made by code. */
import { findSlot, inRect, type Bundle } from '@game/kernel';
import { heardBy, type Heard } from './heard';
import type { RecordedId } from './recorded';
import type { TakePlayer } from './takes';

export const STEP_VOICES = {
  stone: { gain: 0.062, seconds: 0.048, pitch: 310, cutoff: 3200, texture: 0.52, flutter: 0 },
  earth: { gain: 0.058, seconds: 0.075, pitch: 125, cutoff: 720, texture: 0.68, flutter: 0 },
  grass: { gain: 0.052, seconds: 0.087, pitch: 100, cutoff: 1700, texture: 0.87, flutter: 0, soft: true },
  litter: { gain: 0.054, seconds: 0.105, pitch: 180, cutoff: 3600, texture: 0.92, flutter: 35, soft: true },
  wood: { gain: 0.060, seconds: 0.066, pitch: 205, cutoff: 1150, texture: 0.35, flutter: 0 },
  water: { gain: 0.027, seconds: 0.115, pitch: 215, cutoff: 2150, texture: 0.82, flutter: 22, soft: true },
} as const;

export type StepVoice = keyof typeof STEP_VOICES;
type GroundTag = Bundle['map']['legend'][string]['tag'];
export type StepGround = Pick<Bundle, 'map' | 'restores'>;
export interface StepPosition { x: number; y: number; walked: number }

export interface StepEmitter {
  id: string;
  race: string;
  /** Listener-relative gain (0..1) and stereo pan (-1..1), by the `body` row of distance.ts. */
  level?: number;
  pan?: number;
  lowpass?: number;
}

/** A townsperson's foot beside the player's own: 6 dB under it (the owner heard and approved it, 28.12). */
const TOWN_STEP_LEVEL = 0.5;

export function townStepLevel(heard: Heard): Pick<StepEmitter, 'level' | 'pan' | 'lowpass'> | undefined {
  const how = heardBy('body', heard);
  if (how) return { level: how.gain * TOWN_STEP_LEVEL, pan: how.pan, lowpass: how.lowpass };
}

interface StepBody {
  gain: number;
  softGain: number;
  duration: number;
  pitch: number;
  attack: number;
  attackCurve: number;
  heel: number;
  click?: { pitch: number; hardMix: number; softMix: number; settleAfter: number; settleGain: number };
}

export const STEP_BODIES: Readonly<Record<string, StepBody>> = {
  'core/human': { gain: 1, softGain: 1, duration: 1, pitch: 1, attack: 0.004, attackCurve: 1, heel: 1 },
  'core/elf': { gain: 0.41, softGain: 0.21, duration: 0.72, pitch: 1.15, attack: 0.008, attackCurve: 2, heel: 0.55 },
  'core/skeleton': {
    gain: 0.76, softGain: 0.68, duration: 0.90, pitch: 1, attack: 0.006, attackCurve: 1, heel: 0,
    click: { pitch: 1050, hardMix: 0.82, softMix: 0.22, settleAfter: 0.032, settleGain: 0.30 },
  },
};

const HUMAN = 'core/human';

function stepBody(race: string): StepBody {
  return Object.hasOwn(STEP_BODIES, race) ? STEP_BODIES[race]! : STEP_BODIES[HUMAN]!;
}

export function stepSeconds(voice: StepVoice, race = HUMAN): number {
  return STEP_VOICES[voice].seconds * stepBody(race).duration;
}

export const STEP_VOICE: Readonly<Record<GroundTag, StepVoice | 'none'>> = {
  town: 'stone', ruin: 'stone', path: 'earth', riverbank: 'earth',
  meadow: 'grass', grove: 'litter', water: 'water', interior: 'none',
};

/** The recording a step is heard by. */
export const STEP_RECORDING: Readonly<Record<StepVoice, RecordedId>> = {
  stone: 'step-stone', earth: 'step-earth', grass: 'step-grass', litter: 'step-leaves', wood: 'step-wood', water: 'step-water',
};

export const BRIDGE_SPRITE = 'core/base-kit:tiles/bridge';

export function stepVoiceAt({ map, restores }: StepGround, restored: readonly string[], x: number, y: number): StepVoice | 'none' {
  const ground = map.legend[map.ground[y]?.[x] ?? ''];
  if (ground?.sprite === BRIDGE_SPRITE) return 'wood';
  // A restored bridge lays a deck over river and bank tiles without changing their tags.
  for (const id of restored) {
    const restore = restores[id];
    if (!restore?.passable || restore.after !== BRIDGE_SPRITE) continue;
    const slot = findSlot(map, restore.place.slot);
    if (slot && inRect(x, y, slot)) return 'wood';
  }
  return ground ? STEP_VOICE[ground.tag] ?? 'none' : 'none';
}

/** Contact distances in (prevWalked, walked], with two contacts per stride. */
export function footfallsBetween(prevWalked: number, walked: number, stridePx: number): number[] {
  if (!(stridePx > 0) || !Number.isFinite(walked) || walked <= prevWalked) return [];
  const spacing = stridePx / 2;
  const contacts: number[] = [];
  const last = Math.floor(walked / spacing);
  for (let foot = Math.floor(prevWalked / spacing) + 1; foot <= last; foot += 1) {
    contacts.push(foot * spacing);
  }
  return contacts;
}

const UINT32 = 0x1_0000_0000;

function nextRandom(state: number): number {
  return (Math.imul(state, 1664525) + 1013904223) >>> 0;
}

/** The odd multipliers permute the 32-bit seeds, so adjacent contact seeds give distinct draws. */
export function stepParams(seed: number): { pitch: number; level: number; filter: number } {
  const pitch = nextRandom(Math.imul(seed, 0x9e3779b9));
  const level = nextRandom(pitch);
  const filter = nextRandom(level);
  return { pitch: 0.9 + 0.2 * pitch / UINT32, level: 0.8 + 0.2 * level / UINT32, filter: 0.8 + 0.4 * filter / UINT32 };
}

export const RUN_STEP_GAIN = 1.18;
/** A sneaking step's share of the same body's walking step: almost silent. */
export const SNEAK_STEP_LEVEL = 0.2;

/** A short, damped pair of partials for the dry bone contact. */
function boneClick(time: number, pitch: number): number {
  const progress = time / 0.009;
  if (progress <= 0 || progress >= 1) return 0;
  const phase = 2 * Math.PI * pitch * time;
  const envelope = Math.min(1, time / 0.001) * (1 - progress) ** 3;
  return envelope * (0.7 * Math.sin(phase) + 0.3 * Math.sin(2.3 * phase));
}

/** A falling impact against filtered scuff, with a smooth attack and a tail that reaches zero. */
export function renderStep(samples: Float32Array, rate: number, voice: StepVoice, seed: number, running: boolean, race = HUMAN): void {
  const surface = STEP_VOICES[voice];
  const soft = 'soft' in surface;
  const body = stepBody(race);
  const { click } = body;
  const params = stepParams(seed);
  const gain = surface.gain * params.level * (running ? RUN_STEP_GAIN : 1) * (soft ? body.softGain : body.gain);
  const pitch = surface.pitch * params.pitch * (running ? 0.94 : 1) * body.pitch;
  const clickPitch = (click?.pitch ?? 0) * params.pitch * (running ? 0.94 : 1) + 2 * pitch;
  const clickMix = (soft ? click?.softMix : click?.hardMix) ?? 0;
  const filter = 1 - Math.exp(-2 * Math.PI * surface.cutoff * params.filter / rate);
  const last = samples.length - 1;
  const span = Math.max(1, last);
  let noise = seed;
  let scuff = 0;
  for (let i = 0; i < samples.length; i += 1) {
    noise = nextRandom(noise);
    scuff += filter * (2 * noise / UINT32 - 1 - scuff);
    const time = i / rate;
    const progress = i / span;
    const attack = Math.min(1, time / body.attack);
    const envelope = attack ** body.attackCurve * (1 - progress) ** 3;
    const impact = Math.sin(2 * Math.PI * pitch * time * (1 - 0.28 * progress));
    const texture = scuff * (0.7 + 0.3 * Math.cos(2 * Math.PI * surface.flutter * time));
    const ground = (1 - surface.texture) * impact * body.heel + surface.texture * texture;
    if (!click) {
      samples[i] = gain * envelope * ground;
      continue;
    }
    const contact = boneClick(time, clickPitch);
    const settle = soft ? 0 : click.settleGain * boneClick(time - click.settleAfter, 0.83 * clickPitch);
    const release = Math.min(1, (last - i) / (rate * 0.001));
    samples[i] = gain * (envelope * (1 - clickMix) * ground + clickMix * (contact + settle) * release);
  }
}

/** What a race's body makes of a recorded step: an elf's is softer, shorter and higher, a skeleton's gives way to the click of its bones. */
export function recordedStep(voice: StepVoice, running: boolean, race = HUMAN): { gain: number; rate: number; share: number } {
  const body = stepBody(race);
  const soft = 'soft' in STEP_VOICES[voice];
  const mix = (soft ? body.click?.softMix : body.click?.hardMix) ?? 0;
  return { gain: (soft ? body.softGain : body.gain) * (1 - mix) * (running ? RUN_STEP_GAIN : 1), rate: body.pitch * (running ? 0.94 : 1), share: body.duration };
}

export function playStep(
  context: BaseAudioContext, destination: AudioNode, voice: StepVoice, seed: number, running: boolean, at: number, body: StepEmitter, recording?: TakePlayer, bones?: TakePlayer,
): void {
  const level = Math.max(0, Math.min(1, body.level ?? 1));
  if (!(level > 0)) return;
  const own = recordedStep(voice, running, body.race);
  // a step whose recording has not come yet is silent: the made step is another sound, and a walk that opened on it was heard to change
  if (recording) {
    const heard = recording.play(destination, { ...own, gain: own.gain * level, pan: body.pan, lowpass: body.lowpass, at });
    // the click of a skeleton's bones is a recording too, over the ground's
    if (heard && stepBody(body.race).click) bones?.play(destination, { gain: level * (running ? RUN_STEP_GAIN : 1), pan: body.pan, at });
    return;
  }
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(stepSeconds(voice, body.race) * rate), rate);
  const samples = buffer.getChannelData(0);
  renderStep(samples, rate, voice, seed, running, body.race);
  if (level < 1) {
    for (let i = 0; i < samples.length; i += 1) samples[i] = samples[i]! * level;
  }

  const source = context.createBufferSource();
  source.buffer = buffer;
  const pan = Math.max(-1, Math.min(1, body.pan ?? 0));
  const panner = pan ? context.createStereoPanner() : undefined;
  if (panner) {
    panner.pan.value = pan;
    source.connect(panner).connect(destination);
  } else {
    source.connect(destination);
  }
  source.onended = () => {
    source.disconnect();
    panner?.disconnect();
  };
  source.start(at);
}
