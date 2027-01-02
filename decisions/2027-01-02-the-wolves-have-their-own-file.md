## 2027-01-02 ✅ The wolves have their own file

The scene hands wolf drawing and bite state to `scenes/wolves.ts`. It still calls each step at the same point.
The hazard list belongs to the scene, where pits, traps, sound and the night pools also read it.
**Retry when** another change needs to move when the scene builds or steps a wolf.
