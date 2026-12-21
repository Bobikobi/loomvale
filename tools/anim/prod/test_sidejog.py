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

def elf_cell():
    a = np.zeros((128, 128, 4), np.uint8)
    a[40:50, 50:70] = (235, 204, 132, 255)                    # hair in the head rows
    a[50:62, 50:70] = (105, 99, 64, 255)                      # the olive top
    a[62:64, 50:70] = (237, 200, 175, 255)                    # skin
    a[64:76, 50:70] = (75, 60, 48, 255)                       # the brown shorts
    a[76:100, 52:62] = (237, 200, 175, 255)                   # a leg
    a[52:54, 50:52] = (235, 204, 132, 255)                    # a hair strand over the top
    return a


class PartMaskByColour(unittest.TestCase):
    refs = dict(hair_refs='235,204,132', skin_refs='237,200,175', top_refs='105,99,64', shorts_refs='75,60,48')

    def test_every_part_has_its_index(self):
        m = sidejog.part_mask(elf_cell(), **self.refs)
        P = sidejog.PARTS
        self.assertTrue((m[41:48, 55:65] == P['hair']).all())
        self.assertTrue((m[55:60, 55:65] == P['top']).all())
        self.assertTrue((m[66:74, 55:65] == P['shorts']).all())
        self.assertTrue((m[80:98, 54:60] == P['skin']).all())
        self.assertTrue((m[0:30] == P['clear']).all())

    def test_a_stray_strand_over_the_top_is_not_top(self):
        m = sidejog.part_mask(elf_cell(), **self.refs)
        self.assertEqual(m[52, 50], sidejog.PARTS['hair'])

    def test_olive_top_that_reads_as_shorts_and_very_dark_shorts_keep_both_garments(self):
        """The elf's idle/walk cells: the olive top is nearer a shorts reference than the top's own, and the shorts are almost black (under the ink lightness). Both garments must survive."""
        a = elf_cell(); a[50:62, 50:70] = (90, 82, 62, 255); a[64:76, 50:70] = (41, 34, 31, 255)
        a[66, 60] = (60, 44, 42, 255)
        refs = dict(self.refs, shorts_refs='75,60,48;88,80,63;55,47,40')
        m = sidejog.part_mask(a, **refs); P = sidejog.PARTS
        self.assertTrue((m[53:60, 52:68] == P['top']).all())
        self.assertTrue((m[67:75, 52:68] == P['shorts']).all())


    def test_no_cloth_in_view_does_not_crash_and_one_garment_is_not_cut(self):
        a = np.zeros((128, 128, 4), np.uint8); a[30:100, 52:68] = (223, 176, 149, 255)           # a body with no cloth at all
        m = sidejog.part_mask(a, '184,102,31', '223,176,149')
        self.assertFalse(((m == sidejog.PARTS['top']) | (m == sidejog.PARTS['shorts'])).any())
        a[84:98, 52:68] = (84, 74, 65, 255)                                                      # only the shorts show (the top is hidden): one blob, low on the body
        m = sidejog.part_mask(a, '184,102,31', '223,176,149')
        self.assertTrue((m[84:98, 53:67] == sidejog.PARTS['shorts']).all())
        self.assertFalse((m == sidejog.PARTS['top']).any())

    def test_woman_route_still_tells_two_cloth_blobs(self):
        m = sidejog.part_mask(cell(), '184,102,31', '223,176,149')
        self.assertEqual(m[65, 60], sidejog.PARTS['top']); self.assertEqual(m[85, 60], sidejog.PARTS['shorts'])

    def test_one_cloth_blob_is_cut_in_two_for_the_mask(self):
        m = sidejog.part_mask(cell(False), '184,102,31', '223,176,149')
        self.assertEqual(m[62, 60], sidejog.PARTS['top']); self.assertEqual(m[92, 60], sidejog.PARTS['shorts'])


class Recolor(unittest.TestCase):
    def test_part_takes_one_colour_by_mask(self):
        with tempfile.TemporaryDirectory() as d:
            Path(d, 'c').mkdir(); Path(d, 'm').mkdir()
            a = elf_cell(); Image.fromarray(a).save(f'{d}/c/f00.png')
            Image.fromarray(sidejog.part_mask(a, **PartMaskByColour.refs), 'L').save(f'{d}/m/f00.png')
            class A: cells = f'{d}/c'; out = f'{d}/o'; masks = f'{d}/m'; map = 'top=93,97,119'; palette = ''; by = 'lum'
            sidejog.recolor(A)
            o = np.array(Image.open(f'{d}/o/f00.png'))
            self.assertTrue((o[55:60, 55:65, :3] == (93, 97, 119)).all())
            self.assertTrue((o[66:74, 55:65, :3] == (75, 60, 48)).all())       # the shorts are untouched

    def test_by_lightness_keeps_the_part_lightness_and_drops_lone_pixels(self):
        pal = Path(__file__).resolve().parents[2] / 'src/kit/palette.ts'
        ramp = sidejog.ramp_steps(str(pal), 'moss'); L = sidejog.lab_l(ramp)
        with tempfile.TemporaryDirectory() as d:
            Path(d, 'c').mkdir(); Path(d, 'm').mkdir()
            a = np.zeros((16, 16, 4), np.uint8); a[2:14, 2:14] = (105, 99, 64, 255); a[7, 7] = (200, 200, 120, 255)   # a dark olive top with one bright speck
            Image.fromarray(a).save(f'{d}/c/f00.png'); m = np.zeros((16, 16), np.uint8); m[2:14, 2:14] = sidejog.PARTS['top']; Image.fromarray(m, 'L').save(f'{d}/m/f00.png')
            class A: cells = f'{d}/c'; out = f'{d}/o'; masks = f'{d}/m'; map = 'top=moss'; palette = str(pal); by = 'lum'
            sidejog.recolor(A); o = np.array(Image.open(f'{d}/o/f00.png'))
            want = ramp[np.abs(sidejog.lab_l(np.array([[105, 99, 64]], np.uint8)) - L[:, None]).argmin(0)[0]]
            self.assertTrue((o[2:14, 2:14, :3] == want).all())                  # the whole top is the one nearest step, the lone bright pixel included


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
