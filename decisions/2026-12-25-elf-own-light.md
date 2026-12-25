## 2026-12-25 ✅ An elf walks the night by a light of the elf's own, about a third of a torch, and the bare skin shines with it

- **Rule:** at night an elf has a steady white light on the ground and needs no torch for it. It goes out inside a lamp's or a fire's light and beside a torch in the hand. The face, the ears, the arms and the legs shine with it; hair and clothes do not, and nothing glows outside the body, so the old glow about the elf is gone.
- **Numbers:** the light adds about a third of what a torch adds at the feet (`game/src/elf-light.ts`); the skin goes 6 sixteenths of the way to its drawn colour.
- **How:** which pixels are skin is read from the sheet's own colours (`game/src/elf-skin.ts`), a little a frame after the sheet is here, and the skin is part of the body's own fill: no new layer, pass or copy.
- **Open:** the line in G31 that says an elf's torch does not light by itself (`docs/design/ELF_GLOW_PROPOSAL.md`, section 3). It is the owner's.
- **Record:** hub:elf-light-1224, hub:elf-light-2-1225. Model: Claude Opus 5.6.
