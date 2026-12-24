## 2026-12-24 ✅ The light ground does not burn by day: the light comes down between 08:30 and 16:00, and the mist and the river keep their colours by numbers of their own

- **Tried:** less light on the rows from 08:30 to 16:00, with their grade refitted; 13:00 and 17:00 on stay. Sand and paving no longer reach white.
- **What came along:** the mist went 13 of 255 darker and the river lost its blue (115 to 88), because both read the row's light. A row may now name what they show, `mist` and `waterTwilight`; one without them works them out. `waterHold` stays worked out.
- **Not enough:** the mist's own colour alone left thin mist up to 16 too red. The grade was too steep, so thin mist is now in the grade's fit.
- **Retry when:** `waterHold`'s pull or one of these rows changes: run `pnpm exec tsx tools/src/water-twilight-fit.ts --write` (`game/test/water-twilight.test.ts` holds the river).
- Model: Claude Opus 5.6.
