#!/usr/bin/env python3
"""Checks of a demo GIF.
  analyze.py fades GIF PROBES.json [FRAMES_DIR]   hue and lightness of flat saturated spots across each fade
  analyze.py flashes GIF             areas that change and are back to what they were within 100 ms; the loop seam
  analyze.py info GIF                size, frames, duration, palettes
PROBES.json: [{name, x, y (960x540 units), from, to (seconds)}], written by build.mjs (out/probes.json)."""
import colorsys, json, os, sys
from PIL import Image, ImageChops

def load(path):
    im = Image.open(path); frames = []; t = 0
    for i in range(im.n_frames):
        im.seek(i); d = im.info.get('duration', 0)
        frames.append((i, t, d)); t += d
    return im, frames, t

def at(im, frames, ms):
    i = max(k for k, s, _ in frames if s <= ms + 1)
    im.seek(i); return i, im.convert('RGB')

def fades(path, probes, source=None):
    im, frames, total = load(path); s = im.width / 960; worst_err = 0
    for p in json.load(open(probes)):
        print(f"\n{p['name']}  at ({p['x']:.0f},{p['y']:.0f}), fade {p['from']:.2f}-{p['to']:.2f} s")
        rising = p.get('rising', p['name'].endswith('fading in'))
        t0 = round(p['from'] * 1000) - 50; t1 = round(p['to'] * 1000)
        rows = []; seen = set()
        for ms in range(t0, t1 + 1, 50):
            i, f = at(im, frames, ms % total)
            if i in seen: continue
            seen.add(i)
            x, y = round(p['x'] * s), round(p['y'] * s)
            px = [f.getpixel((x + dx, y + dy)) for dx in (-1, 0, 1) for dy in (-1, 0, 1)]
            r, g, b = (sum(c[k] for c in px) / 9 for k in range(3))
            h, l, _ = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
            if source:  # the rendered frame this GIF frame was made from: how far did the encoder move the colour?
                raw = Image.open(os.path.join(source, f'f{round((ms % total) / 50):04d}.png')).convert('RGB')
                rp = [raw.getpixel((x + dx, y + dy)) for dx in (-1, 0, 1) for dy in (-1, 0, 1)]
                worst_err = max(worst_err, *(abs(sum(c[k] for c in rp) / 9 - v) for k, v in enumerate((r, g, b))))
            rows.append((i, ms / 1000, (round(r), round(g), round(b)), h * 360, l * 100, max(r, g, b) - min(r, g, b)))
        src = max(rows, key=lambda r: r[5])  # the unfaded colour
        worst = 0; mono = True
        for n, (i, t, rgb, h, l, chroma) in enumerate(rows):
            dh = (h - src[3] + 180) % 360 - 180
            vivid = chroma >= 16  # below this the colour is nearly neutral and a hue has no meaning
            if vivid: worst = max(worst, abs(dh))
            if n and ((l < rows[n - 1][4] - 0.25) if rising else (l > rows[n - 1][4] + 0.25)): mono = False
            print(f"  #{i:<3d} t={t:6.2f}  rgb={str(rgb):16s} hue={h:6.1f}  dHue={dh:+6.1f}{'' if vivid else ' (near neutral)'}  L={l:5.1f}")
        print(f"  => max hue drift while visible: {worst:.1f} deg; lightness monotonic: {'yes' if mono else 'NO'}")
    if source: print(f'\nLargest difference between the GIF and the rendered frames at these spots: {worst_err:.0f}/255 per channel')

def flashes(path):
    im, frames, total = load(path)
    W, H = 96, 54  # 10x10 px blocks of the stage: a moving glyph hardly changes a block, a flashing area does
    grid = []  # 20 fps timeline
    for ms in range(0, total, 50):
        i, f = at(im, frames, ms); grid.append((i, ms, f.resize((W, H), Image.BOX)))
    n = len(grid); found = []
    for k in range(n):
        prev = grid[k - 1][2]; cur = grid[k][2]   # k = 0 compares with the last frame: the loop seam
        changed = ImageChops.difference(cur, prev).convert('L').point(lambda v: 255 if v > 20 else 0)
        if not changed.getbbox(): continue
        for ahead in (1, 2):
            later = grid[(k + ahead) % n][2]
            back = ImageChops.difference(later, prev).convert('L').point(lambda v: 255 if v < 6 else 0)
            both = ImageChops.multiply(changed, back)
            area = both.histogram()[255] / (W * H) * 100
            if both.histogram()[255] >= 2:
                found.append((area, grid[k][0], grid[k][1] / 1000, ahead * 50, both.getbbox())); break
    print(f'{os.path.basename(path)}: 10 px blocks whose mean changes by more than 20/255 and is back within 100 ms (share of the picture)')
    for area, i, t, ms, box in sorted(found, key=lambda f: -f[0])[:14]:
        print(f'  frame #{i:<3d} t={t:5.2f}s  {area:5.2f}%  back after {ms} ms  box(960)={tuple(v * 10 for v in box)}')
    if not found: print('  none')
    seam = ImageChops.difference(grid[0][2], grid[-1][2]).convert('L')
    print(f'  loop seam (last -> first frame): max difference {seam.getextrema()[1]}/255, mean {sum(i * c for i, c in enumerate(seam.histogram())) / (W * H):.2f}')

def info(path):
    im, frames, total = load(path)
    local = 0
    with open(path, 'rb') as fh: data = fh.read()
    print(f'{path}: {im.size[0]}x{im.size[1]}, {len(frames)} frames, {total / 1000:.2f} s, {len(data) / 1048576:.2f} MiB ({len(data)} bytes), '
          f'delays {min(d for *_, d in frames)}-{max(d for *_, d in frames)} ms, loop={im.info.get("loop")}')

{'fades': fades, 'flashes': flashes, 'info': info}[sys.argv[1]](*sys.argv[2:])
