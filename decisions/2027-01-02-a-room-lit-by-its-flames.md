## 2027-01-02 ✅ A room can be lit by its flames: one state for a flame, its light, its shades and its air
- Chosen: each flame has one set of numbers (`room-burn.ts`: light, height, lean, wood), and in the same frame they go to the flame that is drawn, its glow, every object's shade and the haze round it. The pictures of light and shade are worked out from the sheet by `tools/src/room-light` (one rule for all objects) and lie in `<sheet>.light.png`; a frame writes only how much of each shows. `lit: true` in `room-house.ts` turns it on, for now in Maru's house alone.
- Why: the glow moved about 2% and the candles had two poses, so neither was seen; only four things threw a shade, and none had a shade at its foot.
- The sun's ray is drawn in the same air, from the sun patch the room already has: a `shaft` row would show nothing in a room that has hours.
- The pot hangs before the fire by its own cut in that file, so no flame is ever drawn over it. A page that still holds an older file of light shows the room lit as the others.
- After a change to the sheet run `pnpm exec tsx tools/src/room-light/cli.ts <sheet>`; `tools/test/room-light.test.ts` refuses an old picture.
- Retry when: another house wants it. It then needs its objects' cut masks in `docs/art/reuse/rooms/<sheet>.masks.png` and a `tall` on the things seen from above.
- Model: Claude Opus 5.6. Link: the pull request of `feat/maru-house-depth`, on top of #2197.
