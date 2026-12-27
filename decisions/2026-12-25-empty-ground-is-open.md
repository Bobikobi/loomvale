## 2026-12-25 ✅ Three shut tiles that look empty are open; a shut tile opens only when nothing but the walk changes

- What was wrong: the map shut whole tiles where the picture shows bare ground or a thing smaller than a tile. 22 were opened together, and what broke was traced back to its tile.
- The rule: a tile opens only when no fight, quest, gather point, creature's spot or road past the wolf changes with it. Three pass: 35,3, 19,9 and 26,12.
- ❌ Shut for what they moved: 12,16, 11,9, 14,15, 14,6, 17,1, 16,20, 17,18, 30,15, 30,17, 18,6 and 28,10; the reason for each is in the pull request. 24,14 and 13,9 opened in changes of their own.
- ⏸ Waiting for a ruling: 20,2, 28,9, 25,9, 31,18, 33,18 and 34,19 seem to change the walk alone.
- Retry when: the ground is drawn anew, or one of the six is ruled open.
- Model: Claude Opus 5.6. Pull request #2089.
