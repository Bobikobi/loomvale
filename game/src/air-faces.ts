import type { Air } from './air';

type AirNumber = {
  [K in keyof Air]: Air[K] extends number ? K : `${K}.${keyof Air[K] & string}`;
}[keyof Air];
type Face = 'seen' | 'heard' | 'light' | 'inside' | 'night' | 'answers';
type Reader = `${string}.ts` | `none, ${string}`;

/** The readers of the Valley's air. A new number needs an answer for every face. */
export const AIR_FACES = {
  sun: { seen: 'air.ts', heard: 'none, voices use their own hours', light: 'air.ts', inside: 'day-air.ts', night: 'air.ts', answers: 'air.ts' },
  moon: { seen: 'air.ts', heard: 'none, moonlight is silent', light: 'air.ts', inside: 'air.ts', night: 'air.ts', answers: 'painted.ts' },
  season: { seen: 'scenes/world.ts', heard: 'none, calls have no seasonal mix here', light: 'painted-table.ts', inside: 'day-air.ts', night: 'none, the evening grade yields to the night rows', answers: 'scenes/world.ts' },
  cloud: { seen: 'scenes/world.ts', heard: 'scenes/world.ts', light: 'air.ts', inside: 'room-window.ts', night: 'air.ts', answers: 'scenes/world.ts' },
  patches: { seen: 'painted-cloud-shade.ts', heard: 'none, passing shade is silent', light: 'painted-cloud-shade.ts', inside: 'room-window.ts', night: 'none, there is no ground patch after dusk', answers: 'scenes/world.ts' },
  rain: { seen: 'scenes/world.ts', heard: 'audio/nature-player.ts', light: 'held-torch.ts, air.ts', inside: 'room-window.ts', night: 'audio/nature-schedule.ts', answers: 'scenes/world.ts' },
  'wind.strength': { seen: 'day-air.ts', heard: 'audio/index.ts', light: 'held-torch.ts, painted-cloud-shade.ts', inside: 'none, walls shelter the room', night: 'air.ts', answers: 'scenes/world.ts' },
  'wind.direction': { seen: 'day-air.ts', heard: 'none, the current wind bed has no directional mix', light: 'held-torch.ts, painted-cloud-shade.ts', inside: 'none, walls shelter the room', night: 'day-air.ts', answers: 'scenes/world.ts' },
  'wind.gustiness': { seen: 'day-air.ts', heard: 'none, the current wind bed reads strength', light: 'held-torch.ts, day-air.ts', inside: 'none, walls shelter the room', night: 'day-air.ts', answers: 'day-air.ts' },
  mist: { seen: 'scenes/world.ts', heard: 'none, mist is silent', light: 'scenes/world.ts', inside: 'room-window.ts', night: 'scenes/world.ts', answers: 'scenes/world.ts' },
  haze: { seen: 'grade-shader.ts', heard: 'none, haze is silent', light: 'grade-shader.ts', inside: 'room-window.ts', night: 'none, morning haze only', answers: 'scenes/world.ts' },
  charge: { seen: 'none, the front gives a strike its visible time', heard: 'audio/index.ts', light: 'air.ts', inside: 'none, the pane gets the marked strike', night: 'air.ts', answers: 'audio/index.ts' },
  hush: { seen: 'scenes/world.ts', heard: 'audio/nature-player.ts', light: 'none, the deck supplies the dimming', inside: 'audio/nature-player.ts', night: 'audio/nature-schedule.ts', answers: 'scenes/world.ts' },
  recovery: { seen: 'none, the returning voice is heard', heard: 'audio/nature-player.ts', light: 'none, the deck supplies the light', inside: 'audio/nature-player.ts', night: 'audio/nature-schedule.ts', answers: 'audio/nature-schedule.ts' },
  gloom: { seen: 'scenes/world.ts', heard: 'none, there is no sound of darkness', light: 'scenes/world.ts', inside: 'room-window.ts', night: 'none, day lamps yield to their night clock', answers: 'scenes/world.ts' },
  wet: { seen: 'air.ts', heard: 'none, wetness adds no bed', light: 'air.ts', inside: 'none, glass uses the preceding hour of rain', night: 'air.ts', answers: 'air.ts' },
  warm: { seen: 'none, glass samples the preceding hour separately', heard: 'none, temperature is silent', light: 'none, light supplies warmth', inside: 'none, glass samples the preceding hour separately', night: 'none, available for temperature readers', answers: 'none, no current warmth reader' },
  light: { seen: 'painted.ts', heard: 'none, dimming is silent', light: 'painted.ts', inside: 'room-window.ts', night: 'none, the moon and clock light the night', answers: 'painted.ts' },
  dark: { seen: 'none, the renderer combines day dim and the held night curve', heard: 'none, darkness is silent', light: 'none, the renderer combines day dim and the held night curve', inside: 'none, the room uses day dim and its night level', night: 'none, the renderer keeps the approved night curve', answers: 'none, lamps read gloom and their own hours' },
  dim: { seen: 'scenes/room.ts', heard: 'none, dimming is silent', light: 'scenes/room.ts', inside: 'scenes/room.ts', night: 'scenes/room.ts', answers: 'scenes/world.ts' },
  moonLift: { seen: 'painted.ts', heard: 'none, moonlight is silent', light: 'painted.ts', inside: 'room-window.ts', night: 'painted.ts', answers: 'scenes/world.ts' },
  wash: { seen: 'scenes/world.ts', heard: 'none, the falling rain supplies sound', light: 'scenes/world.ts', inside: 'none, windows show their own rain streaks', night: 'none, the wash fades at dusk', answers: 'scenes/world.ts' },
  eveningMix: { seen: 'scenes/world.ts', heard: 'none, voices use their own hours', light: 'painted-table.ts', inside: 'none, rooms read the daylight and dusk directly', night: 'none, the evening yields to the night rows', answers: 'scenes/world.ts' },
  'evening.calm': { seen: 'air.ts', heard: 'none, the evening weights are visual', light: 'air.ts', inside: 'none, rooms do not use the evening grade', night: 'none, the evening yields to the night rows', answers: 'air.ts' },
  'evening.grey': { seen: 'air.ts', heard: 'none, the evening weights are visual', light: 'air.ts', inside: 'none, rooms do not use the evening grade', night: 'none, the evening yields to the night rows', answers: 'air.ts' },
  'evening.afterRain': { seen: 'air.ts', heard: 'none, the evening weights are visual', light: 'air.ts', inside: 'none, rooms do not use the evening grade', night: 'none, the evening yields to the night rows', answers: 'air.ts' },
  'evening.haze': { seen: 'air.ts', heard: 'none, the evening weights are visual', light: 'air.ts', inside: 'none, rooms do not use the evening grade', night: 'none, the evening yields to the night rows', answers: 'air.ts' },
} as const satisfies Record<AirNumber, Record<Face, Reader>>;
