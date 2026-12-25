## 2026-12-23 ✅ Maru's house is one painting of its own: its things are rows of data, its window is live (public #1848)

- **Look:** a character's own house is one approved picture (record: maru-house-full) in its own colours, in `game/painted/rooms`; every object is a row there. A piece gets a kit row the day a second house takes it; the first way to try is one picture with its own named ramps (2026-11-27).
- **Fixed:** a piece with nothing drawn behind it cannot be taken, moved or pushed (`houseHoles`).
- **Window and door:** hour, night and weather pass in the window and in the light on the floor, read where the valley reads its own. The open door shows this room, cut from its painting (`door-view.py`): the old boards were 37 levels off, the cut 2.
- **Fire:** never out in this version, no unlit hearth is drawn; the lantern follows the lamps.
- **Size:** the human stands a body (96 art px) tall in a house, and every race keeps its height against the human's (2026-12-14), so the elf is taller and the skeleton shorter there too.
- **Retry when:** a second house is drawn; Pell's window and door come next. Model: Opus 5.6. Link: this pull request.
- The player's walk sheets, used in a house where a body has no clip, stand 55 to 85 rows tall by race and set. One number for all (74) made an elf grow and a skeleton shrink as they stopped; each sheet is now read once and drawn as tall as its race stands, its soles on the ground point (`standTall`, contact.ts).
