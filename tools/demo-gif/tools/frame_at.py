#!/usr/bin/env python3
"""Index of the GIF frame shown at a time. usage: frame_at.py GIF seconds"""
import sys
from PIL import Image
im = Image.open(sys.argv[1]); t = 0; pick = 0
for i in range(im.n_frames):
    im.seek(i)
    if t <= float(sys.argv[2]) * 1000 + 1: pick = i
    t += im.info['duration']
print(pick)
