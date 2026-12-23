## 2026-12-23 ✅ The sun shaft fades to both rims and is not drawn in rain or fog (fix desk #40)

- **Tried:** the shaft was one even band a tile wide. On water it read as a pale slab with two straight edges, on every cloudy afternoon, and in rain and fog too: those skies count as full of cloud, and nothing asked whether the sun was behind the weather.
- **Chosen:** the same one draw, now a one-column texture two tiles wide: a cosine hill from the middle to both rims. It adds the same light in sum. `shaftAt` answers 0 under an overcast sky, and the dust stops with it.
- **Proof:** `game/test/light.test.ts` holds that the added light changes by less than one step of 255 from one art px to the next, and that rain and fog have no shaft.
- **Retry when:** the clouds' own gaps cut the shaft, as LIGHTING section 3 C first drew it.
- Model: Claude Opus 5.6.
