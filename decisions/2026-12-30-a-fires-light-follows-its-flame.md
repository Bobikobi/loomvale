## 2026-12-30 ✅ A fire's light follows its flame, and its embers leave from the flame's tip

- **Rule:** an open fire has one strength. Its wood, a fed log and the rain move the flame and the pool on the ground together, and the wind that lays the flame over leans the pool up to 8 art px the same way, slower than it flickers. Embers and ash rise from the tip of the flame as it is seen, go with the wind and go out in the air: few in calm, more in wind and after a fed log, fewer in rain, none from a dead fire. Only a crack's sparks land.
- **How:** `fireBurn` (`game/src/fire-strength.ts`) goes to the pool as a live gain in steps of a twentieth, with a step of the flicker or at most once a second beside it. It is no part of the light's `share`, which lights still pieces and casts shadows again. The lean is an offset of the stamp inside the box's own fill (`BoxInputs.off`), the same on the card and the processor; the light and its shadows stay in place.
- **Replaces:** a pool whose radius grew with the wood to 176 art px in a box of 133, so two logs and more were cut square at the edge.
- **Numbers:** mean flame height over the logs (sheet px) beside the pool's strength: four logs 37.1 and 1.30, two 29.8 and 1.15, one 22.7 and 1.00, a third of one 5.4 and 0.55; one log in full rain 15.6 and 0.75, just fed 28.2 and 1.20. Box fills rise by at most 0.2 a second beside develop, one a frame at most.
- **Test:** `game/test/fire-burn.test.ts`, `game/test/flame-outline.test.ts`, and the lean in `pool-box-contact`, `pool-box-gl` and the browser's parity check.
- **Open:** the look of the embers and the lean is the owner's to judge.
- Model: Claude Opus 5.6.
