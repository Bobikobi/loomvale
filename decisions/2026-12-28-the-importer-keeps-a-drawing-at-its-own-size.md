## 2026-12-28 ✅ A picture no bigger than its frame is kept pixel for pixel unless its blocks are proved

`pnpm kit:import` fitted a grid of 4 or more to every picture: a 64x64 drawing came in as 8x9 pixels in 2 colours and `pnpm check` passed. Now a picture that fits its frame is read as drawn, unless every block of it is one colour (within 24 per channel, 97% of colour steps on one grid). A larger picture takes the old path unchanged, noisy generated blocks included; the importer says so when unsure, and `--blocks=N` settles it. The check warns at an item of 20 px or less (smallest real one: 28).

- **Retry when:** a generated picture at frame size is wanted shrunk, or a real item is 20 px or less. Model: Claude Sonnet 5.6.
