## 2026-12-27 ✅ From the meadow she stops at the edge of the lake hut's yard, 34 px from its lamp post, until the hut's piece is parted

The hut by the lake, its yard's grass and its lamp post are one painted piece (scene x70-206, y905-1030), and it covers whoever stands behind its lowest row. With 3,21 open from the meadow she stood 6 px from the post and only her head and shoulders were seen (a walked still).

- The line `west-hut-yard-edge` holds her where her whole body shows. 34 px is over the 16 px of `2026-12-27-stops-are-seen-at-the-feet.md`, so the place is named as open. At 16 px a third to a half of her would still be covered, by calculation.
- From the shore path it was the same: past the table 60 to 90% of her was covered (a walked still from inside the yard). `west-hut-yard-front` stops her on the path, about 20 px from the table and the post, named as open too. 3,21 is told on the path alone. Nothing of the map stands in the yard, and in v0.1.22 it was shut (`body-ground.test.ts`).
- Retry when: the piece is parted into hut, ground and post. Then both lines go and what is drawn stops her.
- Model: Claude Opus 5.6. Pull request: #2220.
