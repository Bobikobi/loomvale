## 2026-12-25 ✅ A step ends any work: a craft, a build, a fire's laying, a mend and a dressing stop at a direction pressed, as gathering does, and all that was put in comes back

- **Rule:** a direction pressed while she works frees her in the same frame; the action never happened, and a unit or a part already finished stays. A window that reads her state (the bag, the skills) ends it too. A direction held since before the work, or pressed behind a window, is not a step. The world goes on under the work: a bite or a chase that comes meanwhile stays when the work is taken back. A lift, a throw and a boat's passage are not work.
- **Nothing is won by it:** a craft's luck is drawn by its count of tries, which comes back too, so the next start has the same luck; and no window shows it before the work lands (`Session.shown`, `dropWork`), so the luck is not read early.
- **Numbers, `game/test/step-ends-work.test.ts`:** a direction pressed half way moved her after 1.5 to 4.5 s before; now after 4 frames (67 ms), the same as from standing.
- **With an account** nothing changes yet: the server has made the step when the work begins, and needs a way to take back the one under way (`remote.ts` `cancelWork`).
- **Retry when:** the server can take a unit back, or a new verb keeps her busy (`STEP_ENDS` in `game/src/work.ts`). Model: Claude Opus 5.6.
