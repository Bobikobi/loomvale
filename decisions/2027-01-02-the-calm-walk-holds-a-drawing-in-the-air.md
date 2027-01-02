## 2027-01-02 ✅ The small figures' calm walk holds a drawing in the air, never one that stands
- **Was:** at 60 frames a second a calm cycle is 28 frames for 24 drawings, so four drawings are held one frame longer, the same four all along a walk. Which four fell out of where the walk began. Held on a standing foot (drawings 0 and 12), the foot rode the body's 2.05 art px and the slide read 1.77; held with the foot in the air it read 0.56. The traveller, the man and the elf woman gave the same range: it was the starting point, not one figure's drawing.
- **Now:** a sheet may name its standing drawings (`stance` in `clips.ts`, `stepPose`); the walk goes through those at every frame and makes up the time on a drawing in the air. No drawing was changed and no pace.
- **Numbers** (the lane's log of a long walk, laid again over 16 starting points, art px, median): traveller 1.18, man 0.56, elf woman 0.56 from every start; before 1.18 to 1.77, 0.56 to 1.77, 0.56 to 1.77. Guarded by `tools/test/step-pose.test.ts` on the real sheets.
- **Left:** the traveller's 1.18 is over the gate's bar of 1. Her standing foot is drawn over 22 sheet px and passes in three frames of 2.05 art px; no choice of drawing takes that away at 60 a second.
- **Retry when:** her calm walk gets more drawings, or a figure may stand up to one art px off its own place for a frame.
- Model: Claude Opus 5.6
