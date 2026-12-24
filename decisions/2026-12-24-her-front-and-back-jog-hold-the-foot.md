## 2026-12-24 ✅ Her front jog, front run and back jog are drawn with the planted foot on the ground (tracks #1196 and #1817)

- **What:** three new sheets of 16 poses for the woman. Once a foot has landed it moves up or down the picture with the ground. On film no sole stays on one row while the ground goes under it (foot-hold 0 art px, the bar is 2); the three drawings they replace slid 23.4, 23.4 and 46.9. Their names leave `HELD_SLIDES`.
- **Two of them also feed her walk sheet:** `human_down` and `human_up` are the jog's poses moved 19 rows up, and then her stand. They are made again from the new drawings the same way, pixel for pixel, and a pose covers the same ground in all three views (7.854).
- **Bob:** both jogs are drawn with their own rise and fall, so a clip can now say `bob: false`, and the code adds none.
- **The standing bar:** "the lowest foot within 2 art px of the standing feet" has no answer for a foot that travels on the picture, so these three sheets have two lines of their own: the standing row lies inside the foot's path, and a jog's head stays within 3 art px of the standing head. The old fault, a sheet anchored on its sole, breaks both (test). Every other sheet keeps the 2.
- **Not cured:** before it lands, the leg that comes down still looks as if it slides, and from behind for much of the step. The landed foot is what these sheets mend.
- **A step on the way:** the smooth walk's sheets replace these when they come. Nothing in the code counts on 16 poses: the count is the sheet's own.
- **Retry when:** a new drawing of the swinging leg, bent and clear of the ground until it lands. Model: Claude Opus 5.6. Tree: none: how she is drawn when she moves, nothing a player grows in.
