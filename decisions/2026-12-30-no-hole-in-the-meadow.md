## 2026-12-30 ✅ No square of the valley's meadow four art px wide is left without a blade

- **Rule:** after the draw has sown a piece of the meadow, every square of it 4 art px wide with no blade over it is given a tuft of its own. The tufts of the draw stay as they were. Ground that is not meadow (path, sand, stone, painted flowers) stays bare.
- **Why:** each blade is drawn by chance, and tall blades are sown thin, so chance left 1,005 such gaps in the valley (380 of them 5 px or wider, 126 of them 6 or wider, the widest 11), most under the trees. A gap showed as a flat upright patch, as beside a log near 21,20.
- **Tried first:** one blade to each gap of 5 px. The count was nought and the patch by the log still showed: the lone blades were dark and one px wide. A tuft holds dark blades and light ones.
- **Numbers:** 1,005 to 0, a piece's edges included; 1,353 tufts more in the valley (1%), the fullest piece 1,010 of its 1,024 places. A piece takes about 0.9 ms to grow in the worker, 0.4 before. Draws and the time to place it: no more than before.
- **How:** `fillHoles` in `game/src/painted-grass-edge.ts`, `REAL_HOLE` in `game/src/real-grass.ts`; `real-grass.test.ts` counts the whole valley.
- **Retry when:** the meadow's heights or how thickly it is sown change.
- Model: Claude Opus 5.6.
