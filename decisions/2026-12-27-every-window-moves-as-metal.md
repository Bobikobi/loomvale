## 2026-12-27 ✅ Every window opens as metal: corners, then edges, then the crest, and one light passes along the top

The owner picked B, metal, on 26.12 from a film of today's bag window beside two trials (record hub:windows-open-b-1224:windows). It is the default for every window that wears the shared frame, dialogue boxes included, and the trial switch and direction A are out of the code.

A window opens in 300 ms and closes in 170 ms. In the trial a light ran round the frame for as long as a window was open: 43 style recalculations and drawn frames a second on an idle bag, 60 on the skill tree (software drawing). It now passes once along the carved line of the top, from 300 to 1600 ms after the opening, never over the window's name or its close button, and then its nodes, animations and watcher are removed.

- **The rule:** motion belongs to a window's opening and closing. An open window at rest has no node, animation or watcher of `game/src/ui/window-motion.ts`.
- **Test:** `game/test/window-motion.test.ts`: nothing is left after the pass, after a closing in the middle of it, or after ten quick openings; reduced motion builds nothing.
- **Retry when:** a light that never rests is wanted again and can be shown to cost no style recalculation. Model: Claude Opus 5.6.
