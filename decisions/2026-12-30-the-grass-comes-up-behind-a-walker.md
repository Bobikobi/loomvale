## 2026-12-30 ✅ The grass comes up softly behind a walker, as it was written to

- **Rule:** the grass stays bent where a walker was and comes up over about 0.4 s, down to nothing, in the seconds `Trail` always had (0.2 s for the blades' own time, a place every 0.08 s).
- **Why:** since 2026-12-14 the trail was asked in milliseconds, so every place was dropped a picture after she left it: 0 places behind her where five were meant. The old test asked it in seconds and passed.
- **How:** the caller gives seconds, and the strength ends at 0 instead of being cut at 0.15. The test now goes through the caller, on the engine's clock. Only the numbers of one uniform change, six places at most of the twelve it holds.
- Model: Claude Opus 5.6.
