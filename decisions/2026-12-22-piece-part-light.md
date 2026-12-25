## 2026-12-22 ✅ At night each part of a named painted piece is lit from the ground row that part stands on, as a body of its own

- **Found:** a picture holding a back wall, a flower bed and a side wall was lit from its lowest row: by a lantern at 28,9 the bed kept 0.92 to 0.98 of the light, the ground beside it none.
- **What:** the pool reads each row from `valley-v1.stand.json` (`lightRows`); baked ground takes the ground's level. A piece the file does not name is lit as before.
- **Tried first:** one mean for the whole picture: a small part came out at 1.5 to 2.4 of the ground. Each part has its own mean.
- **Left out:** house 403 is lit from its one foot row, as before (`LIT_FROM_FOOT`): the wall behind its post lantern went dark. See 2026-12-23, a wall behind a light.
- **Retry when:** light steps along a side wall: give it a sloping `base`, not more boxes. Model: Claude Opus 5.6. Link: #1825.
