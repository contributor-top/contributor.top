#!/usr/bin/env python3
"""Tile every frame of a range, cropped, with index and delay.
usage: strip.py GIF OUT first last x0,y0,x1,y1(in 960x540 layout units) [cols] [tilewidth]"""
import sys
from PIL import Image, ImageDraw, ImageFont
src, dst, a, b = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
box = [float(v) for v in sys.argv[5].split(',')]
cols = int(sys.argv[6]) if len(sys.argv) > 6 else 6
tw = int(sys.argv[7]) if len(sys.argv) > 7 else 0
im = Image.open(src); s = im.width / 960
box = tuple(round(v * s) for v in box)
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', 12)
tiles = []; t = 0
for i in range(im.n_frames):
    im.seek(i); d = im.info.get('duration', 0)
    if a <= i <= b:
        f = im.convert('RGB').crop(box)
        if tw: f = f.resize((tw, round(tw * f.height / f.width)), Image.LANCZOS)
        tiles.append((i, t, d, f))
    t += d
w, h = tiles[0][3].size; rows = -(-len(tiles) // cols)
sheet = Image.new('RGB', (cols * (w + 6) + 6, rows * (h + 22) + 6), (40, 40, 40))
dr = ImageDraw.Draw(sheet)
for n, (i, t, d, f) in enumerate(tiles):
    x = 6 + (n % cols) * (w + 6); y = 6 + (n // cols) * (h + 22)
    sheet.paste(f, (x, y + 17)); dr.text((x, y + 2), f'#{i} t={t/1000:.2f}s d={d}ms', fill=(235, 235, 235), font=font)
sheet.save(dst); print(dst, sheet.size)
