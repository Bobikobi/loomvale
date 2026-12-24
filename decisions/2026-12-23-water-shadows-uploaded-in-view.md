## 2026-12-23 ✅ The water's copy of the shadows goes to the card only for the units whose water is seen
- **Found:** once a game minute each resident unit's shadow canvas went up (4.35 MB), seen or not. Only the still water reads it on the card.
- **Chosen:** every canvas is still drawn. The still water uploads what it is about to read, after the camera has moved (`shadeUploads`, waterstill-layers.ts). A new unit or a context that came back counts as not uploaded. Units just outside the view go ahead, one a frame.
- **Result:** town at noon 28.5 to 7.4 MB/s, the lake 25.8 to 9.0; 0 px on w, n, a and b. The minute frame's GPU time is owed.
- **A missed upload hardly shows:** each tile the view moves paints the shadows again and sends every unit in view, so a stale one lasts under a tile, at the edge. A planted fault passed two walks on the card; a test counts uploads instead.
- **Retry when:** another shader reads these: it must ask for its upload too.
- Model: claude-opus-5-6. PR #1832.
