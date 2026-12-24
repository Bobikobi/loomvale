## 2026-12-24 ✅ A piece's shade is read at five points of its foot and is the mean of nine game minutes

- **Fault:** one pixel of the foot decided the whole piece, so a tree went from full light to full shade in one game minute (piece 409 at 18:12). Over the valley's day 786 tint steps were larger than a tenth, on 257 pieces.
- **Now:** five points over the middle 60% of the piece's width, each dark or not, and the mean of the minutes from four before to four after (`painted-foot-shade.ts`). No step over a tenth is left, the largest is 0.085. A game minute works out one new minute; after a jump of the clock its own minute is shown at once and the other eight come one a frame.
- **Tried first:** a spread of seven minutes left 17 to 60 steps over a tenth. Feet sorted by column met 3.3 times the pairs once a foot had a width; sorted by row they meet half of today's.
- **A land that streams in:** pieces that arrive while minutes wait do not void them, or an arrival a frame would hold the shade back for good. The round is finished and shown, then a new one begins.
- **Retry when:** the shade of a piece is drawn by a shader per pixel; then no share is needed. Model: Claude Opus 5.6. Link: branch `fix/tree-shade-share`.
