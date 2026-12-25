## 2026-12-24 ✅ By torch she never shows a sheet before its light map: the maps of her stands and gaits are fetched ahead, a few steps a frame (fix desk #40)

- **Rule:** the sheets she stands and walks on (`litSheets`; the other look of a race has its own) have their light maps asked for at the waking (`NormalMaps.ahead`); `pump` reads them in steps, about 2 ms a frame, and gives the card one of them a frame at most, none in a frame that gave one already.
- **Found:** a map was asked for in the frame its sheet first showed, so the first step by torch showed her in her day colours for a frame or more, and each new gait did it again.
- **A map late on the line:** the lit sheet she shows stays, 100 ms at most and once a sheet; then the new one shows as it is.
- **Not covered:** the first frames of the waking itself, under the dark, and clips outside her gaits (a blow, a work clip).
- **Retry when:** a day-coloured frame shows by torch again. Model: Claude Opus 5.6. PR #1970.
