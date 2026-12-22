## 2026-12-23 ✅ The water's copy of the shadows goes to the card only for the units whose water is seen
- **Found:** once a game minute every resident unit's shadow canvas was uploaded, four of 4.35 MB, dry units and units out of view included. Only the still water reads the picture on the card; the blades and the covers read the canvas.
- **Chosen:** every canvas is still drawn. The still water uploads what it is about to read, after the camera has moved (`shadeUploads`, waterstill-layers.ts). A new unit or a context that came back counts as not uploaded. A unit just outside the view goes one a frame, so two that enter together do not share a frame.
- **Not measured yet:** the bytes and the pixels wait for the day's slot (`pixel:compare` scene `we` is the new walk).
- **Retry when:** another shader reads these pictures: it must ask for its upload too.
- Model: claude-opus-5-6.
