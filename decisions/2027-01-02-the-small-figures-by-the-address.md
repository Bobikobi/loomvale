## 2027-01-02 ✅ Three small figures play by the address, with their accepted walk and axe blow
- **What:** `?small=1`, `?small=man` and `?small=elfwoman` play the human as the traveller, the man or the elf woman (`game/src/small-figure.ts`). Off by default until throw, carry and the rest have drawings.
- **Picked:** the owner accepted the walk (record chat:2027-01-02:0bd02ce3bb: the calm walk in five drawn views, the brisk walk from the side and the back), the axe blow (chat:2027-01-02:41950c0f61: side, back, down-left, up-left) and the standing pictures (chat:2027-01-02:6cf36fc176). Only those drawings are in `game/public/small/`.
- **Stands in:** the calm walk for the brisk one on the other three sides; the brisk walk for the run and the sneak; the axe blow for the pickaxe; the down-left blow from the front; the calm walk's first drawing at rest from the side, the back and up-left.
- **Eight ways:** a clip may be drawn on the diagonals (`clipFor` takes the drawn facing); a figure with no such sheet shows its four-way one, as before.
- **Foot slide from the side:** 1.33 art px median, 2.00 worst, the same for all three (read off the sheets, with the film's drawing by distance); the gate's bar is 1.
- **Retry when:** a held-back sheet is accepted: add its side to `SHEETS`, and its stand-in goes.
- Model: Claude Opus 5.6
