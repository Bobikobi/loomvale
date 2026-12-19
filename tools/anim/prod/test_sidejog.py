#!/usr/bin/env python3
"""Tests of sidejog.py on synthetic cells. No network, no files outside a temp folder. Run: python3 -I tools/anim/prod/test_sidejog.py"""
import sys
import json
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import sidejog  # noqa: E402


def cell(with_gap=True):
    a = np.zeros((128, 128, 4), np.uint8)
    a[60:75, 50:70] = (84, 74, 65, 255)                       # the top, grey-olive
    a[(78 if with_gap else 75):95, 50:70] = (84, 74, 65, 255)  # the shorts, the same grey-olive, a skin gap between when with_gap
    if with_gap:
        a[75:78, 50:70] = (223, 176, 149, 255)
    return a


class PartMasks(unittest.TestCase):
    def test_top_is_the_upper_blob(self):
        m = sidejog.top_mask(cell())
        ys = np.nonzero(m.any(1))[0]
        self.assertEqual((ys.min(), ys.max()), (60, 74))

    def test_one_blob_stops(self):
        with self.assertRaises(SystemExit):
            sidejog.top_mask(cell(False))


class GateG(unittest.TestCase):
    def test_wrap_step_is_left_out(self):
        with tempfile.TemporaryDirectory() as d:
            self._gate(d)

    def _gate(self, d):
        for i in range(12):
            a = np.zeros((128, 128, 4), np.uint8)
            a[40:113, 60:70] = (200, 120, 60, 255)
            k = i % 6
            x = 20 + (k % 4) * 12 if k < 4 else 20
            a[113:118, x:x + 6] = (90, 60, 40, 255)
            Image.fromarray(a).save(f'{d}/f{i:02d}.png')
        class A: frames = d; out = str(Path(d) / 'g.json')
        sidejog.gate_g(A)
        j = json.loads(Path(A.out).read_text())
        self.assertEqual(len(j['runs']['near 0-3']['steps_art']), 3)
        self.assertIn('wrap_step_left_out_raw', j['runs']['near 0-3'])
        self.assertNotIn(j['runs']['near 0-3']['wrap_step_left_out_raw'], [x / sidejog.F.GAME_SCALE for x in j['runs']['near 0-3']['steps_art']])
        self.assertEqual(j['verdict'], 'PASS')

    def test_stalled_step_fails_without_crashing(self):
        with tempfile.TemporaryDirectory() as d:
            for i in range(12):
                a = np.zeros((128, 128, 4), np.uint8); a[40:113, 60:70] = (200, 120, 60, 255); a[113:118, 20:26] = (90, 60, 40, 255)
                Image.fromarray(a).save(f'{d}/f{i:02d}.png')
            class A: frames = d; out = None
            self.assertEqual(sidejog.gate_g(A), 1)


if __name__ == '__main__':
    unittest.main()
