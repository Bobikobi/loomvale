## 2026-12-28 ✅ Her mask reads a sheet's alpha ahead, in a worker

The mask that keeps the light on her body right behind a trunk or a fence read the pixels of what covers her back from the graphics card, in the same picture. In a 40 s walk through the ruins gate that was 152 ms, single reads to 31.5 ms, each one or two late pictures.

- **Rule:** when a thing first comes near her, its sheet goes to a worker once and only the alpha comes back; a frame is cut from it. A bitmap's alpha goes into the shared store, a canvas's stays with the mask alone. A plain image, or a thing that covers her before the answer is in, is read as before, and is counted (`coverCounts.readNow`). CanvasTextures are read one frame at a time on demand because the scene can draw new cells after the first one is shown.
- **Why a worker:** measured on the laptop's card, handing a canvas or a bitmap over holds the main thread 0.0 to 0.2 ms, against 8 to 40 ms for the read. A plain image is unpacked on the main thread (2 to 10 ms), so it stays as it was.
- **Not proven yet:** that the mask's bytes are the same on a walk, and that the late pictures are gone. A canvas that is drawn again after its sheet was read is the risk.
- **Retry when:** a mask is wrong on a sheet that changes while it is shown, or the reads come back. The light maps' reads (183 ms in the same walk) are the next to go this way. Track #1397.
