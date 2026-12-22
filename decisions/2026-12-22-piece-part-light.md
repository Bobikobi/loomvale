## 2026-12-22 ✅ At night each part of a named painted piece is lit from the ground row that part stands on, as a body of its own

- **Found:** a picture that holds a back wall, a flower bed and a side wall was lit whole from its lowest row: beside a lantern at the garden (28,9) the bed kept 0.92 to 0.98 of the light where the ground next to it had none, with a straight edge between.
- **What:** the pool reads the row from `valley-v1.stand.json`, the file that says who covers whom (`lightRows`). Baked ground takes the ground's own level. A piece the file does not name is lit as before, by the same bytes.
- **Tried first:** rows with one mean for the whole picture: a small part by the lantern came out at 1.5 to 2.4 of the ground, for the wall behind it gave up the difference. So each part has a mean of its own.
- **Cost:** nothing on a standing frame; the rows are made by day in slices of 1 ms.
- **Retry when:** a part's light steps along a side wall: give the wall a sloping `base` in the file, not more boxes. Model: Claude Opus 5.6. Link: this pull request.
