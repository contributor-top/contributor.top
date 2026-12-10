#!/usr/bin/env python3
"""Makes every pixel arrive at its resting value in a step large enough for the encoder to write.

gifski leaves a pixel as it is while the new frame differs from it only slightly. The last step of a fade is that
small, so the pixel never reaches the value it should rest at: a faint ghost of a scene that faded out stays on
screen until something else is drawn there. This pass walks the frames backwards. Where a pixel is still changing,
is about to rest (the two following frames agree) and is already within the threshold of that value in every
channel, it takes the value now. The step before it is then larger than the threshold, and the encoder writes it. A fade of a dim element
ends a frame or two sooner.

Some things never differ from the page background by more than the encoder's tolerance, the outer part of a soft
shadow for one: no step of theirs is ever large enough. So first, every pixel within FLAT levels of the background
colour is set to the background colour itself.

usage: settle.py FRAMES_DIR BACKGROUND_HEX [threshold]    (rewrites the PNG frames in place)"""
import os
import sys
from PIL import Image, ImageChops

frames_dir = sys.argv[1]
background = tuple(int(sys.argv[2][i : i + 2], 16) for i in (0, 2, 4))
threshold = int(sys.argv[3]) if len(sys.argv) > 3 else 10
FLAT = 5
files = sorted(f for f in os.listdir(frames_dir) if f.endswith('.png'))


def largest_difference(a, b):
    r, g, b = ImageChops.difference(a, b).split()
    return ImageChops.lighter(ImageChops.lighter(r, g), b)


for name in files:
    path = os.path.join(frames_dir, name)
    frame = Image.open(path).convert('RGB')
    plain = Image.new('RGB', frame.size, background)
    near = largest_difference(frame, plain).point(lambda v: 255 if v <= FLAT else 0)
    Image.composite(plain, frame, near).save(path)

after = None  # the frame two steps ahead, as rewritten
following = None  # the next frame, as rewritten
for name in reversed(files):
    path = os.path.join(frames_dir, name)
    frame = Image.open(path).convert('RGB')
    if following is not None and name != files[0]:
        close = largest_difference(frame, following).point(lambda v: 255 if v <= threshold else 0)
        # A pixel that has not changed since the frame before is at rest already: it is left alone, so that the
        # faint first step of something fading in is not carried back over the frames before it.
        before = Image.open(os.path.join(frames_dir, files[files.index(name) - 1])).convert('RGB')
        changing = largest_difference(frame, before).point(lambda v: 255 if v > 0 else 0)
        close = ImageChops.multiply(close, changing)
        if after is not None:
            resting = largest_difference(following, after).point(lambda v: 255 if v == 0 else 0)
            close = ImageChops.multiply(close, resting)
        frame = Image.composite(following, frame, close)
        frame.save(path)
    after, following = following, frame
