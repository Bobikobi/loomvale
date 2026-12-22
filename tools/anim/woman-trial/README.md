# The woman's missing moves, on trial

Sheets of the human race's new default woman (DECISIONS 2026-12-14) that the game does not read yet: cells of 128 x 128, density 4, on her own four ramps
(`woman-top`, `woman-shorts`, `woman-hair`, `woman-skin`). The swap's pull request moves them to `content/kit/core/chars/` under the names the game reads and removes this folder.
`entries.json` holds what a sheet's kit entry must say where it differs from the entry it replaces. `die-*`, `land_hard-*` and `down-front` wait for the ink edge (`pnpm kit:ink` at the swap); the others have it.
