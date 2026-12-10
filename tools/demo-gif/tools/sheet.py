#!/usr/bin/env python3
"""Contact sheet of a GIF: every Nth frame with index and timestamp."""
import sys
from PIL import Image, ImageDraw, ImageFont
src, dst = sys.argv[1], sys.argv[2]
step = int(sys.argv[3]) if len(sys.argv) > 3 else 6
tw = int(sys.argv[4]) if len(sys.argv) > 4 else 384
cols = 6
im = Image.open(src)
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', 13)
frames = []; t = 0
for i in range(im.n_frames):
    im.seek(i); d = im.info.get('duration', 0)
    if i % step == 0:
        f = im.convert('RGB'); th = round(tw * f.height / f.width)
        frames.append((i, t, d, f.resize((tw, th), Image.LANCZOS)))
    t += d
th = frames[0][3].height; rows = -(-len(frames) // cols)
sheet = Image.new('RGB', (cols * (tw + 6) + 6, rows * (th + 24) + 6), (30, 30, 30))
dr = ImageDraw.Draw(sheet)
for n, (i, t, d, f) in enumerate(frames):
    x = 6 + (n % cols) * (tw + 6); y = 6 + (n // cols) * (th + 24)
    sheet.paste(f, (x, y + 18)); dr.text((x, y + 2), f'#{i}  t={t/1000:.2f}s  d={d}ms', fill=(230, 230, 230), font=font)
sheet.save(dst); print(dst, sheet.size, len(frames))
