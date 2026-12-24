## 2026-12-24 ✅ The frogs fall silent for a step beside the water, and the night falls silent for a wolf near

- The rule: a step within 4 tiles of the water silences the frogs until the player has stood still for 3 seconds. A wolf that is out within 6 tiles silences the frogs, the owl and the crickets until it has been farther than that for 4 seconds. Before, the frogs only grew louder toward the water and nothing answered the wolf.
- How it sounds: out in about 1 second, back in about 2.5, never cut; the first frog after a silence calls within 2 seconds. These numbers are a builder's choice and wait for the owner's ear (`FROG_SHY`, `STILL_MS`, `WOLF_NEAR`, `WOLF_GONE_MS`, `HUSH_FADE`, `RETURN_FADE` in `game/src/audio/nature-schedule.ts`).
- Nothing important lives in it (G27): the wolf's eyes show from farther than 6 tiles, and the prowl layer starts at 10. The night bed's drone and the ruins' bell go on.
- A loaded save has taken no step yet: beside the water the frogs sing, beside a wolf the night is silent from the first look.
- What follows from the map: the camp's own wolf stands at its edge, so while that wolf is out the camp's nights have no crickets.
- Both doors: the 3D game hands its wolves to the same rule.
- Retry when: the owner's ear asks for other numbers, or a camp's night should keep its crickets; then a wolf that cannot reach safe ground is left out of `nearestHunter`.
- Model: Claude Opus 5.6. Link: the pull request of `feat/night-falls-silent`, issue #2009 (items 3 and 4).
