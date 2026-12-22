## 2026-12-22 ✅ At night each part of a named painted piece is lit from the ground row that part stands on, as a body of its own

- **Found:** a picture holding a back wall, a flower bed and a side wall was lit from its lowest row: by a lantern at the garden (28,9) the bed kept 0.92 to 0.98 of the light, the ground beside it none.
- **What:** the pool reads each row from `valley-v1.stand.json` (`lightRows`). Baked ground takes the ground's level. A piece the file does not name is lit as before.
- **Tried first:** one mean for the whole picture: a small part by the lantern came out at 1.5 to 2.4 of the ground. So each part has its own mean.
- **Height:** counted at a right angle to the ground distance here. Added onto it, a wall behind a lamp went dark 30 px up (house 403: 0.04 where its foot has 0.29).
- **Retry when:** light steps along a side wall: give it a sloping `base` in the file, not more boxes. Model: Claude Opus 5.6. Link: #1825.
