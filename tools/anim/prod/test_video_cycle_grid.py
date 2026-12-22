#!/usr/bin/env python3
"""Test of video_cycle_grid.py on a synthetic take (a swaying figure on a dark ground, a gold ring and a brown disc under its feet).
Needs ffmpeg. Run: python3 -I tools/anim/prod/test_video_cycle_grid.py"""
import json, shutil, subprocess, sys, tempfile, unittest
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
PLATE = (182, 181, 176)


def make_take(path, seconds=3, fps=24):
    frames = []
    for k in range(seconds * fps):
        f = np.zeros((360, 640, 3), np.uint8); f[:] = (32, 38, 39)
        yy, xx = np.mgrid[0:360, 0:640]
        ring = ((xx - 320) / 110.0) ** 2 + ((yy - 300) / 38.0) ** 2
        f[ring < 1.0] = (90, 75, 55)                       # the grey-brown disc
        f[(ring >= 0.8) & (ring < 1.0)] = (230, 190, 60)   # the gold ring
        sway = int(40 * np.sin(2 * np.pi * k / fps))        # one-second cycle
        f[60:100, 300:340] = (200, 100, 30)                 # hair, orange
        f[100:210, 295:345] = (80, 80, 75)                  # clothes
        f[210:300, 296 + sway:308 + sway] = (223, 176, 149) # leg and foot, skin
        f[210:300, 332 - sway:340 - sway] = (205, 160, 136)   # the other leg: narrower and darker, so the two steps differ
        frames.append(f)
    p = subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "640x360", "-r", str(fps), "-i", "-",
                        "-c:v", "libx264", "-crf", "8", "-pix_fmt", "yuv444p", str(path)], input=b"".join(f.tobytes() for f in frames), capture_output=True)
    assert p.returncode == 0, p.stderr.decode()


@unittest.skipUnless(shutil.which("ffmpeg"), "ffmpeg is required for the video cycle grid tests")
class VideoCycleGrid(unittest.TestCase):
    def test_grid_plate_and_ring(self):
        with tempfile.TemporaryDirectory() as d:
            take, out = Path(d) / "t.mp4", Path(d) / "g.png"
            make_take(take)
            r = subprocess.run([sys.executable, "-I", str(HERE / "video_cycle_grid.py"), str(take), str(out), "--frames", "4", "--rows", "1", "--cols", "4",
                                "--start", "0.5", "--end", "2.5", "--cell", "260", "340"], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)
            info = json.loads(r.stdout.strip().splitlines()[-1])
            self.assertEqual(info["idx"], [12, 24, 36, 48])            # four even steps over [0.5, 2.5): the end pose is not repeated
            a = np.array(Image.open(out).convert("RGB")).astype(int)
            self.assertEqual(a.shape, (340, 1040, 3))
            self.assertEqual(tuple(a[2, 2]), PLATE)                   # the ground is the plain plate
            gold = (a[..., 0] > 200) & (a[..., 1] > 150) & (a[..., 2] < 110)
            self.assertEqual(int(gold.sum()), 0)                       # the ring is gone
            brown = (np.abs(a - np.array([90, 75, 55])).max(2) < 12)
            self.assertEqual(int(brown.sum()), 0)                      # and so is the disc
            skin = (np.abs(a - np.array([223, 176, 149])).max(2) < 20)
            self.assertGreater(int(skin.sum()), 4 * 20 * 60)           # both legs and feet stay

    def test_find_picks_a_moving_cycle(self):
        with tempfile.TemporaryDirectory() as d:
            take, out = Path(d) / "t.mp4", Path(d) / "g.png"
            make_take(take)
            r = subprocess.run([sys.executable, "-I", str(HERE / "video_cycle_grid.py"), str(take), str(out), "--frames", "4", "--rows", "1", "--cols", "4", "--find"],
                               capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)
            info = json.loads(r.stdout.strip().splitlines()[-1])
            span = info["end"] - info["start"]
            self.assertGreaterEqual(span, 0.6)
            self.assertAlmostEqual(span, round(span), delta=0.09)        # a whole number of the one-second sway


if __name__ == "__main__":
    unittest.main()
