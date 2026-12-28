## 2026-12-28 ✅ Things on the ground wear one thin edge of their own colour, made by the bundle

- **Rule:** every prop and item of every kit is drawn with one art pixel of its own colour at half its light in place of the ink line; people, animals, flames and things of the air keep what they have. Record `hub:object-lines-1227:edge`.
- **How:** `pnpm bundle` makes it on the copies in `game/public/kit` (`tools/src/kit/own-edge.ts`): no drawing changes, no light map goes stale, nothing is done at play time. The stone in the hands reads its line's colour off the ground stone's edge, since the ink it looked for is gone.
- **Checked:** `pnpm check` makes the edge on a copy and refuses a dark or thick one. The bars (`EDGE_BARS`) are read off the picked picture: one art pixel, .43 of the light inside it by noon, .50 by night. Today's bag fails with 100% ink.
- **Open:** a bag beside a post of its own colour steps 26 from what lies round it by noon (49 with the ink), 7 by night (11). The owner judges that on a still, with the bag window and the hand.
- **Retry when:** a painted piece needs the edge: `ownEdge` takes any picture that has the ink line. Model: Claude Opus 5.6. Link: #2251.
