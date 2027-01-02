## 2027-01-02 ✅ A small stone leaves the ground when the hand is down on it
- **What:** a small stone stays drawn on its tile, shade and all, until the lowest point of the pick-up (4/9 of the clip: 440 ms with today's sheets); before, it was gone the moment the lift was accepted, while the body still stood. Every `pickup` sheet is drawn down, touch, up, so one share serves them all.
- **Unchanged:** the kernel gives the stone at once, the sounds play at once, the lift lasts 600 ms, and a large stone leaves its tile on the first frame (its clip has the stone drawn in). With no pick-up clip the stone goes at once.
- **Known:** today's sheet lasts 990 ms and is cut at 600, on the way up. Not touched here.
- **Retry when:** a pick-up sheet touches at another share than 4/9.
- Model: Claude Opus 5.6
