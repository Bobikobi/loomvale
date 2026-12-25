## 2026-12-24 ✅ In the client's fight a wolf's unseen bite takes no blow away: the private copy holds her in mercy

- **Rule:** the fight the screen runs on a copy of her state (`game/src/fight-on.ts`) holds her in the kernel's mercy, so the wolf's own attacks pass her by there. The bite that costs health is the hazard's, unchanged. The kernel's stagger stays for a real fight.
- **Was broken:** each unseen bite staggered her on the copy and ended the blow under way; her stagger was cleared only after the tick. 60 of 320 single presses beside a wolf gave no blow, and 60 again with a wolf that hunts her on its round; now 0 of both.
- **With it:** a frame that caught up several pulses ran each of them from the frame's first world, so a press taken by an earlier one was forgotten.
- **Retry when:** the fight's blows are decided by the server, and a foe's hit on her has to show. Tests: `game/test/fight-on.test.ts`. Model: Claude Sonnet 5.6.
