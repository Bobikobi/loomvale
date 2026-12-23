## 2026-12-23 ❌ A coarser gain key for the body light, and the body light drawn on the GPU one body at a time: neither is built (measured 2026-12-19)

- **Tried:** counters of what refills a lit body (120 frames, real GPU, held lantern) and a timer on each GPU fill.
- **Result:** a gain step alone caused 0 of 1,244 ms (town 22:30) and 0 of 416 ms (camp at night); the bar was a quarter. The causes are a body's place (484 and 258 ms) and a light that moves (669 ms in town).
- **GPU:** 0.22-0.36 ms a fill, and 0.8-0.9 ms for the same four draws at 1x1: the cost is the draw sequence, not the pixels. About 1.8 ms a frame against a bar of 0.3.
- **Keeping fills by key:** no key of the flame or of the walk came back in 120 frames.
- **Retry when:** the refills caused by place are mended, and then only as one batched sequence a frame. Model: Opus 5.5.
- Link: #1204; `attempt/2026-12-body-light-fill-causes`, `attempt/2026-12-gpu-body-light-probe`.
