## 2026-12-28 ✅ A picture no bigger than its frame is imported pixel for pixel

`pnpm kit:import` fits no grid to a picture that fits its frame unless `--blocks=N` asks, because a blocky drawing and an enlarged one look the same and keeping every pixel loses neither; a larger picture takes the old path. Retry when a picture at frame size is wanted shrunk without the option. Model: Claude Sonnet 5.6.
