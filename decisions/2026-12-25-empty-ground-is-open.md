## 2026-12-25 ✅ Three shut tiles that look empty are open; a shut tile opens only when nothing but the walk changes

- What was wrong: the map shuts whole tiles where the picture shows bare ground or a thing smaller than a tile. 22 such tiles were found and opened together; what broke was traced back to its tile.
- The rule: a tile opens only when no fight, quest, gather point, creature's spot or road past the wolf changes with it. Three pass: 35,3, 19,9 and 26,12.
- ❌ Twelve stay shut for what they moved: 12,16 lets a player round the camp wolf by night; 11,9 brings the old berry bush two steps nearer; 14,15 is beside the campfire; 14,6 shortens two legs of the opening; 17,1 is the old shop door; 16,20, 17,18, 30,15 and 30,17 are crows' spots; 24,14 dealt a dig of the ruins' gate anew (it opens in a change of its own, with that slot's tiles named); 18,6 and 28,10 hold things that need a line first.
- ⏸ Six wait for a ruling (13,9 was the seventh, open since 2026-12-26): 28,9, 25,9, 31,18, 33,18 and 34,19 seem to change the walk alone, but a test of the whole land holds today's list or count; against 20,2 nothing was found, and it was not tried alone.
- Evidence: the ground reached grows by these three tiles and no other, before and after the bridge is mended; all 77 gather points stand where they stood; the opening's legs keep their lengths.
- New test: with the arch shut, the threshold of the night ruins is not stood on, landed on or flown over from any place round it (`painted-landing.test.ts`).
- Retry when: the ground is drawn anew, or one of the seven is ruled open.
- Model: Claude Opus 5.6. Pull request #2089.
