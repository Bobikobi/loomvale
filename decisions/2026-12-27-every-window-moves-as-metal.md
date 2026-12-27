## 2026-12-27 ✅ Every window opens as metal: corners, then edges, then the crest, and one light passes along the top

The owner picked B on 26.12 from a film (record hub:windows-open-b-1224:windows). It is the default for every framed window, dialogue boxes included: 300 ms to open, 170 ms to close. The trial switch and direction A are out.

In the trial the light never rested: 43 style recalculations a second on an idle bag, 60 on the skill tree (software drawing). It now passes once along the top, 300 to 1600 ms after the opening, never over the name or the close button. An open window at rest has no node, animation or watcher of `game/src/ui/window-motion.ts`.

- **Test:** `game/test/window-motion.test.ts`: nothing is left after the pass, a closing in the middle of it, or ten quick openings.
- **Retry when:** a light that never rests costs no style recalculation. Model: Claude Opus 5.6.
