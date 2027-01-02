## 2027-01-02 ✅ The small figures' calm walk holds a drawing in the air, never one that stands
- **Was:** at 60 frames a second a calm cycle is 28 frames for 24 drawings, so four are held a frame longer. Held on a standing foot, the body rode 2.05 art px over it, in all three figures alike.
- **Now:** a sheet names its standing drawings (`stance` in `clips.ts`, `stepPose`), five of them; the held frame falls on a drawing in the air. No drawing or pace changed. Four named was not enough: the man's fifth stood too.
- **Numbers** (built game, 184 stances a figure, art px, median / worst): traveller 1.33 / 1.67, man 0.67 / 1.00, elf woman 0.67 / 0.67. Guard: `tools/test/step-pose.test.ts`.
- **Left:** the traveller is over the bar of 1: her foot passes in three frames.
- **Retry when:** her calm walk gets more drawings.
- Model: Claude Opus 5.6. Pull request #2370.
