/**
 * The sounds that go on without an end, one switch each. Every one of them is white noise through a filter, or a buzz, made by code, and the ear takes that for wind (the owner,
 * 26.12): each is silent until a real recording of it has the owner's yes, and that recording then takes its place under the same name.
 * What happens and passes (a thunder, a bell, an owl, a frog, a step, a pop of the fire) has no switch.
 */
export const STEADY_ON = {
  river: false,
  wind: false,
  rain: false,
  /** the hiss of rain on a burning fire */
  rainOnFire: false,
  /** the low hush under the fire's pops */
  fireHush: false,
  leaves: false,
  /** the bees of a warm meadow at noon */
  insects: false,
  /** the breath of a wolf that keeps near: between two breaths it fell to a sixteenth of its height, never to silence */
  wolfBreath: false,
} as const satisfies Record<string, boolean>;

export type SteadySound = keyof typeof STEADY_ON;

/** Whether a steady sound is heard at all. */
export const steadyOn = (id: SteadySound): boolean => STEADY_ON[id];
