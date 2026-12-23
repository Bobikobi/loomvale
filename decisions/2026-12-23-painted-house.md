## 2026-12-23 ✅ Maru's house is one painting of its own: its things are rows of data, its window is live (public #1848)

- **Chosen, the look:** a character's own house is drawn from one approved picture (record: maru-house-full) in that picture's own colours, in `game/painted/rooms`, as the valley's painting is. Every object is a row there: id, name, foot, fixed or free, its frame in the room's sheet, its source. No second set of the same pictures in kit colours.
- **When a second house takes a piece,** the piece gets a kit row that day. How it is coloured then is open; the first way to try is one picture with its own named ramps, as the small animals have (2026-11-27).
- **Fixed pieces:** a piece the picture has nothing drawn behind is fixed, and to take, move or push it is refused by a check (`houseHoles`).
- **The window is live:** the hour, day and night, and the valley's weather pass in every window of a house, and the light on the floor goes with them: no sun patch in rain, fog, thick mist or at night. All its numbers are read where the valley reads its own (`painted-light.json`, `rain.ts`, the clear places of the mist), none is written again.
- **The fire in this room never goes out** in this version: an unlit hearth waits to be drawn. The lantern is dark glass by day and lit when the lamps of a room light.
- **The open door shows this room:** the picture behind the door is cut from the room's own painting at the door's column (`docs/art/reuse/rooms/door-view.py`), its boards across as they lie inside, in place of the boards drawn for every door. A test compares the two. A house whose room is not painted keeps the drawn boards.
- **Not here:** Pell's window and doorway (the same code, the pull request after), the cellar's own picture.
- **Retry when:** a second house is drawn. Model: Opus 5.6. Link: this pull request.
