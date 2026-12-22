## 2026-12-23 ✅ The water's copy of the shadows goes to the card only for the units whose water is seen
- **Found:** once a game minute every resident unit's shadow canvas was uploaded (4.35 MB each), seen or not. Only the still water reads the picture on the card; the blades and the covers read the canvas.
- **Chosen:** every canvas is still drawn. The still water uploads what it is about to read, after the camera has moved (`shadeUploads`, waterstill-layers.ts). A new unit or a context that came back counts as not uploaded. Units just outside the view go one a frame, so two that enter together do not share one.
- **Not measured yet:** bytes and pixels (`pixel:compare`, new walk scene `we`).
- **Retry when:** another shader reads these pictures: it must ask for its upload too.
- Model: claude-opus-5-6. PR #1832.
