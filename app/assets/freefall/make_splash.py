#!/usr/bin/env python3
"""Cuts the three slabs of the F out of the logo and draws the field of dots behind them, for the start screen. Usage: make_splash.py [folder, default ../web/apps/web/src/freefall/splash]"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).parent
picture = Image.open(HERE / "logo/r2/E.png").convert("RGB")
out = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "../../../web/apps/web/src/freefall/splash"
out.mkdir(parents=True, exist_ok=True)
# The corners of each slab in the picture. The lowest one stands in front of the middle one.
SLABS = {
    "top": [(458, 294), (1029, 130), (1063, 223), (1019, 359), (405, 480), (388, 446)],
    "middle": [(375, 491), (859, 424), (888, 491), (847, 613), (554, 663), (530, 627), (328, 669), (314, 645)],
    "low": [(311, 674), (530, 627), (571, 700), (447, 1015), (246, 1085), (188, 1020)],
}
# A square around all three, with the F in the middle of it.
SIDE, LEFT, TOP, SCALE = 980, 136, 118, 4
for name, corners in SLABS.items():
    mask = Image.new("L", (picture.width * SCALE, picture.height * SCALE), 0)
    ImageDraw.Draw(mask).polygon([(x * SCALE, y * SCALE) for x, y in corners], fill=255)
    # A little inside the edge, where the black behind it does not shine through.
    mask = mask.filter(ImageFilter.MinFilter(2 * SCALE + 1)).resize(picture.size, Image.LANCZOS)
    slab = picture.convert("RGBA")
    slab.putalpha(mask)
    slab = slab.crop((LEFT, TOP, LEFT + SIDE, TOP + SIDE)).resize((432, 432), Image.LANCZOS)
    slab.save(out / f"{name}.webp", quality=90, method=6)

# The dots: brightest in the middle, thinner outwards, on the pattern of the glow in the app. The page
# colors them, so only how solid they are is in the picture. One dot is 3 points, 6 pixels here.
WIDTH, HEIGHT, DOT = 176, 124, 6
BAYER = [[0]]
for _ in range(3):
    BAYER = [[4 * v + add for add in pair for v in row] for pair in ((0, 2), (3, 1)) for row in BAYER]
field = Image.new("LA", (WIDTH, HEIGHT), (0, 0))
for y in range(HEIGHT):
    for x in range(WIDTH):
        away = (((x + 0.5) / WIDTH * 2 - 1) ** 2 + ((y + 0.5) / HEIGHT * 2 - 1) ** 2) ** 0.5
        level = max(0, 1 - away) ** 1.5 * 3
        step = int(level) + (level % 1 > (BAYER[y % 8][x % 8] + 0.5) / 64)
        field.putpixel((x, y), (0, (0, 70, 130, 200)[min(step, 3)]))
field.resize((WIDTH * DOT, HEIGHT * DOT), Image.NEAREST).save(out / "dots.webp", lossless=True, method=6)
