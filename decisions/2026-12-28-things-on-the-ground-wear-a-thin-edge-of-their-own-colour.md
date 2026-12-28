## 2026-12-28 ✅ Things on the ground wear one thin edge of their own colour, made by the bundle

- **Rule:** every prop and item of every kit is drawn with one art pixel of its own colour at half its light in place of the ink line. People, animals, flames and things of the air keep what they have. Record `hub:object-lines-1227:edge`.
- **How:** `pnpm bundle` makes it on the copies in `game/public/kit` (`tools/src/kit/own-edge.ts`), before the atlas is packed. No drawing changes, so no light map goes stale, and nothing is done at play time. A new drawing gets it by itself.
- **Checked:** `pnpm check` makes the edge on a copy and refuses it over 5% ink on the edge, over 5% ink just inside it, or under .40 of the light inside it. Measured on the picked picture: .43 by noon, .50 by night, one art pixel; today's bag fails with 100% ink.
- **Carried stone:** its outline's colour was found by the exact ink on the ground's stone; without ink it is read off that stone's edge.
- **Open:** a bag beside a post of its own colour. At noon its edge steps 26 from what lies round it (49 with the ink line), by night 7 (11). The owner judges it on a still, with the bag window and the hand.
- **Retry when:** a painted piece (not a kit drawing) needs the edge: `ownEdge` takes any picture, the ink has to be drawn first.
- **Model:** Opus 5.6. **Link:** `feat/own-edge`.
