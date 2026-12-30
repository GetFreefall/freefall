#!/usr/bin/env python3
"""Cuts every icon of Freefall from one square picture. Usage: make_icon.py logo/A.png [../web/apps/web/src/freefall/icons]"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

HERE = Path(__file__).parent
picture = Image.open(sys.argv[1]).convert("RGB")
side = picture.width
# Small icons come closer, or the symbol gets lost.
close = picture.crop([round(side * edge) for edge in (0.09, 0.06, 0.91, 0.88)])


def size(source, pixels):
    return source.resize((pixels, pixels), Image.LANCZOS)


# macOS wants the rounded square with air around it drawn in the picture.
inner, scale = 824, 4
mask = Image.new("L", (inner * scale,) * 2, 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, inner * scale - 1, inner * scale - 1], inner * scale * 0.225, fill=255)
mac = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
mac.paste(size(picture, inner), (100, 100), size(mask, inner))
mac.save(HERE / "icon-1024.png")
size(picture, 1024).save(HERE / "icon-linux.png")
sizes = [16, 24, 32, 48, 64, 128, 256]
size(picture, 256).save(HERE / "icon-windows.ico", sizes=[(side, side) for side in sizes],
                        append_images=[size(close if side <= 48 else picture, side) for side in sizes[:-1]])

if len(sys.argv) > 2:
    web = Path(sys.argv[2])
    size(picture, 512).save(web / "icon-512x512.png")
    size(picture, 192).save(web / "icon-192x192.png")
    size(picture, 180).save(web / "apple-touch-icon.png")
    size(close, 32).save(web / "favicon-32x32.png")
    size(close, 16).save(web / "favicon-16x16.png")
    size(close, 48).save(web / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
