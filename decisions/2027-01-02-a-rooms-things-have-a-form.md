## 2027-01-02 ✅ The things of a lit room are lit by their own form, under the people
- Chosen: a row's `form` says what body a thing is; `tools/src/room-light/form.ts` works out how its flames find each pixel, and `<sheet>.formed.png` holds the painted sheet with these things under it. `<sheet>.png` is never touched.
- The dark ring round a thing gives way to its own colour. `"outline": "soft"` is the switch: take the row out, run the tool, and the rings are as painted.
- Not in the dark and the glows: those lie over people. One factor for all three colours, or a dim side turns green.
- Things that stand close have `strength`: how much light each keeps, and how far its light and dark sides stand apart (brightest and darkest tenth within 5% of the picked still).
- Retry when: a thing with a form is to be moved: its picture is of the place it stands in.
- Model: Claude Opus 5.6. Link: the pull request of `feat/maru-house-depth`.
