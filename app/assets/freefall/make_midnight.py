#!/usr/bin/env python3
"""Draws the light of the Midnight theme as dots, one pixel per dot; the page shows it three times as big and side by side.
Usage: make_midnight.py [file, default ../web/apps/web/src/freefall/midnight.png]"""
import math
import sys
from pathlib import Path
from PIL import Image

HERE = Path(__file__).parent
out = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "../../../web/apps/web/src/freefall/midnight.png"
WIDTH, HEIGHT = 128, 120
BAYER = [[0]]
for _ in range(3):
    BAYER = [[4 * v + add for add in pair for v in row] for pair in ((0, 2), (3, 1)) for row in BAYER]
picture = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
turn = 2 * math.pi / WIDTH
for y in range(HEIGHT):
    for x in range(WIDTH):
        # Waves that meet at the edges, so the tiles do not show.
        wave = 0.62 + 0.24 * math.sin(turn * x + 0.6) + 0.14 * math.sin(2 * turn * x + 2.1)
        light = ((y + 1) / HEIGHT) ** 1.9 * wave * 1.25
        limit = (BAYER[y % 8][x % 8] + 0.5) / 64
        if light - 0.52 > limit:
            picture.putpixel((x, y), (56, 32, 136, 255))
        elif light > limit:
            picture.putpixel((x, y), (30, 18, 76, 255))
picture.quantize(4).save(out, optimize=True)
