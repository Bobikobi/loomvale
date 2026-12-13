/** Quiet, synthesized contacts for the surfaces the valley walker crosses. */
import { findSlot, inRect, type Bundle } from '@game/kernel';

export const STEP_VOICES = {
  stone: { gain: 0.062, seconds: 0.048, pitch: 310, cutoff: 3200, texture: 0.52, flutter: 0 },
  earth: { gain: 0.058, seconds: 0.075, pitch: 125, cutoff: 720, texture: 0.68, flutter: 0 },
  grass: { gain: 0.052, seconds: 0.087, pitch: 100, cutoff: 1700, texture: 0.87, flutter: 0 },
  litter: { gain: 0.054, seconds: 0.105, pitch: 180, cutoff: 3600, texture: 0.92, flutter: 35 },
  wood: { gain: 0.060, seconds: 0.066, pitch: 205, cutoff: 1150, texture: 0.35, flutter: 0 },
} as const;

type StepVoice = keyof typeof STEP_VOICES;
type GroundTag = Bundle['map']['legend'][string]['tag'];
export type StepGround = Pick<Bundle, 'map' | 'restores'>;
export interface StepPosition { x: number; y: number; walked: number }

export const STEP_VOICE: Readonly<Record<GroundTag, StepVoice | 'none'>> = {
  town: 'stone', ruin: 'stone', path: 'earth', riverbank: 'earth',
  meadow: 'grass', grove: 'litter', water: 'none', interior: 'none',
};

const BRIDGE_SPRITE = 'core/base-kit:tiles/bridge';

export function stepVoiceAt({ map, restores }: StepGround, restored: readonly string[], x: number, y: number): StepVoice | 'none' {
  const ground = map.legend[map.ground[y]?.[x] ?? ''];
  if (ground?.sprite === BRIDGE_SPRITE) return 'wood';
  // The mended bridge lays a deck over river and bank tiles without changing their tags.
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

/** A falling impact against filtered scuff, with a smooth attack and a tail that reaches zero. */
export function renderStep(samples: Float32Array, rate: number, voice: StepVoice, seed: number, running: boolean): void {
  const surface = STEP_VOICES[voice];
  const params = stepParams(seed);
  const gain = surface.gain * params.level * (running ? RUN_STEP_GAIN : 1);
  const pitch = surface.pitch * params.pitch * (running ? 0.94 : 1);
  const filter = 1 - Math.exp(-2 * Math.PI * surface.cutoff * params.filter / rate);
  let noise = seed;
  let scuff = 0;
  for (let i = 0; i < samples.length; i += 1) {
    noise = nextRandom(noise);
    scuff += filter * (2 * noise / UINT32 - 1 - scuff);
    const time = i / rate;
    const progress = i / (samples.length - 1);
    const envelope = Math.min(1, time / 0.004) * (1 - progress) ** 3;
    const impact = Math.sin(2 * Math.PI * pitch * time * (1 - 0.28 * progress));
    const texture = scuff * (0.7 + 0.3 * Math.cos(2 * Math.PI * surface.flutter * time));
    samples[i] = gain * envelope * ((1 - surface.texture) * impact + surface.texture * texture);
  }
}

export function playStep(context: BaseAudioContext, destination: AudioNode, voice: StepVoice, seed: number, running: boolean, at: number): void {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(STEP_VOICES[voice].seconds * rate), rate);
  renderStep(buffer.getChannelData(0), rate, voice, seed, running);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(destination);
  source.onended = () => source.disconnect();
  source.start(at);
}
