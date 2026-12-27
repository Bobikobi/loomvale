## 2026-12-27 ✅ A phone's fast screen is tried once, by the frame's own work

Under Auto a phone starts at 60. Where the screen is faster and the p95 of a frame's own work (step start to render end) is under 6 ms, the cap is lifted once to the screen's own rate and kept if 2 seconds of frames come on time (p95 within 1.25 of the screen's interval); read again every 30 seconds, two late readings put 60 back for the session. A player's own choice and a computer are untouched.

- **Why:** the old rule read the time between frames, which under a cap of 60 is 16.7 ms, so no phone could ever pass its 6 ms; 120 was also an uneven step on a 144 Hz screen.
- **Not known:** whether real phones hold their screen's rate. Nobody has measured one.
- **Retry when:** phones report heat or uneven steps. Model: Claude Sonnet 5.6.
