#!/usr/bin/env python3
"""Bake the periodic smoke sheet in fire-smoke-textures.txt."""

from base64 import b64decode, b64encode
from math import floor
from pathlib import Path
from random import Random


WIDTH, HEIGHT, WARP_SIZE = 128, 256, 64
TARGET = Path(__file__).resolve().parents[1] / 'src/fire-smoke-textures.txt'


def value_field(rng, width, height):
    values = [rng.random() for _ in range(width * height)]

    def sample(u, v):
        x, y = u * width, v * height
        ix, iy = floor(x), floor(y)
        x, y = x - ix, y - iy
        x, y = x * x * (3 - 2 * x), y * y * (3 - 2 * y)
        left, right = ix % width, (ix + 1) % width
        top, bottom = iy % height * width, (iy + 1) % height * width
        a = values[top + left] * (1 - x) + values[top + right] * x
        b = values[bottom + left] * (1 - x) + values[bottom + right] * x
        return a * (1 - y) + b * y

    return sample


def main():
    rng = Random(27)
    billows = value_field(rng, 6, 10)
    folds = value_field(rng, 13, 21)
    edges = value_field(rng, 27, 43)
    bend_x = value_field(rng, 5, 7)
    bend_y = value_field(rng, 5, 7)
    sheet = bytearray()
    for row in range(HEIGHT):
        for col in range(WIDTH):
            u, v = (col + 0.5) / WIDTH, (row + 0.5) / HEIGHT
            x = u + 0.19 * (bend_x(u, v) - 0.5)
            y = v + 0.12 * (bend_y(u, v) - 0.5)
            density = 0.74 * billows(x, y) + 0.19 * folds(x, y) + 0.07 * edges(x, y)
            sheet.append(round(255 * max(0, min(1, 0.5 + 1.3 * (density - 0.5)))))

    warp = b64decode(TARGET.read_bytes())[WIDTH * HEIGHT:]
    if len(warp) != 2 * WARP_SIZE * WARP_SIZE:
        raise ValueError('Expected the existing two-channel warp after the sheet')
    TARGET.write_bytes(b64encode(sheet + warp) + b'\n')


if __name__ == '__main__':
    main()
