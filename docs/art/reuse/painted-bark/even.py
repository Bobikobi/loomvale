"""A kind's own ramps, averaged ahead of the game (the glade's figs, kind `fig`). Run it after ramps.py, or when a number below changes:

    python3 docs/art/reuse/painted-bark/even.py

A place's ramp is the plate's pixels sorted by lightness, so two steps side by side may be a blue green and a brown green: on a crown of broad even leaves that reads as grain. Each step here is
the mean of the REACH steps to either side; of the leaf ramp only their greener half (the lowest a* of CIELAB), for its brown greens would grey the mean. 512 steps are enough for a mean this wide,
and the game reads them by the same path as any ramp, so the averaging costs it nothing.
"""
import json
import pathlib

import numpy as np

FILE = pathlib.Path(__file__).resolve().parents[4] / 'game' / 'src' / 'painted-bark.json'
PLACE, KIND, REACH, STEPS = 'valley-v1', 'fig', 40, 512


def a_star(rgb):
    c = rgb / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    xy = c @ np.array([[0.4124, 0.2126], [0.3576, 0.7152], [0.1805, 0.0722]]) / np.array([0.95047, 1])
    f = np.where(xy > 0.008856, np.cbrt(xy), 7.787 * xy + 16 / 116)
    return 500 * (f[:, 0] - f[:, 1])


def even(hex_ramp, leaf):
    ramp = np.frombuffer(bytes.fromhex(hex_ramp), np.uint8).reshape(-1, 3).astype(float)
    out = []
    for s in range(STEPS):
        at = int((s + 0.5) * len(ramp) / STEPS)
        near = ramp[max(0, at - REACH):at + REACH + 1]
        if leaf:
            near = near[np.argsort(a_star(near), kind='stable')[:(len(near) + 1) // 2]]
        out.append(np.round(near.mean(0)).astype(np.uint8))
    return np.array(out).tobytes().hex()


if __name__ == '__main__':
    raw = FILE.read_text()
    data = json.loads(raw)
    place = data[PLACE]
    place['kinds'][KIND]['ramps'] = {k: even(place['ramps'][k], k == 'leaf') for k in ('leaf', 'wood')}
    FILE.write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False) + ('\n' if raw.endswith('\n') else ''))
    print(f'{PLACE} {KIND}: {STEPS} steps of leaf and wood, {FILE.stat().st_size} bytes')
