## 2026-12-25 ✅ Three shut tiles that look empty are open; a shut tile opens only when nothing but the walk changes

- What was wrong: the map shuts whole tiles where the picture shows bare ground or a thing smaller than a tile. 22 such tiles were found and all were tried.
- The rule: a tile opens only when no fight, quest, gather point, creature's spot or road past the wolf changes with it. Three pass: 35,3, 19,9 and 26,12.
- ❌ The other 19 stay shut, each for what it moved: 12,16 let a player round the camp wolf by night; 11,9 brought the old berry bush two steps nearer; 14,15 is the spot south of the campfire; 14,6 shortened two legs of the opening; 16,20, 17,18, 30,15 and 30,17 are crows' spots; tests of the whole land held the rest (the pull request names each).
- Evidence: the ground reached grows by these three tiles and no other, before and after the bridge is mended; all 77 gather points stand where they stood; the opening's legs keep their lengths.
- New test: with the arch shut, the threshold of the night ruins is not stood on, landed on or flown over from any place round it (`painted-landing.test.ts`).
- Retry when: the ground is drawn anew, or the owner wants one of the 19 for its own sake.
- Model: Claude Opus 5.6. Pull request #2089.
