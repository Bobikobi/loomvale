## 2026-12-24 ✅ A piece's shade is read at five points of its foot and is the mean of nine game minutes

- **Fault:** one pixel of the foot decided the whole piece, so a tree went from full light to full shade in one game minute. Over the valley's day 786 tint steps were larger than a tenth, on 257 pieces.
- **Now:** five points over the middle 60% of the width, and the mean of nine minutes (`painted-foot-shade.ts`): no step over a tenth, the largest 0.085. A new game minute works out one minute.
- **Tried first:** seven minutes left 17 to 60 such steps in a simulation. Feet sorted by column met 3.3 times the pairs; sorted by row they meet half of today's.
- **Streaming:** pieces that arrive while minutes wait do not void them, or an arrival a frame would hold the shade back for good.
- **Retry when:** the shade is drawn per pixel by a shader. Model: Claude Opus 5.6. Link: #1968.
