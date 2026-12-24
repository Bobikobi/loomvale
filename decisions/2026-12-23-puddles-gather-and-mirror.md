## 2026-12-23 ✅ A puddle gathers in the painting's low joints and mirrors the sky, what stands by it and the figure (`?wet=1`, look not picked yet)

- **Rule:** the ground's height is read from the painting's light: dark joints fill first, raised stones stay dry, and the water leaves the same way. A drop makes a ring, a step a ring, a splash and then wet prints that fade. The mirror shows the hour's sky, up to eight standing pieces, their lit windows and the figure.
- **Failed, a mirrored piece with its full drawing:** the arch, dark outline and all, read as stones lying in the pool. It now has half its contrast, no outline, level ripples, and each part hangs from the row it stands on.
- **Failed, the height read at single points:** the shore broke into loose brown bits (55 dry ones under 12 px at the arch). A soft reading over 41 points leaves 2 (measured on a prototype).
- **Failed, a lit window at its full light:** its mirror was brighter than the window (224 against 205). A picture in the water is never brighter than what it shows; it is now 158.
- **Chosen:** no low spot drawn from the seed lies before a lit house, so one is set by hand, as a marked row of data (`SET_SPOTS`) under the same rule as the others.
- **Not measured:** the cost on a GPU, and the counts of draws and uploads.
- **Retry when:** the look is picked from stills: how strong, how blue, how long the prints last (`LOOK` in `game/src/painted-wet.ts`, `PRINTS` in `game/src/puddle-core.ts`).
- Record: #1850. Model: Claude Opus 5.6.
