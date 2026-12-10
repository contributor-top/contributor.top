# Demo GIF

Generator of the demo at the top of the repository README (`.github/demo.gif`): five scenes on a loop of 17.2 seconds,
1440×810. Everything on screen is fictional (the country Atlantis, the six logins, the numbers) except the facts taken
from the repository: the number of countries, the 48-hour freshness target, the licence and the badge colours.

## Rebuild

    npm ci                 # playwright-core only; no browser is downloaded
    node build.mjs         # out/demo-1280x720.gif, out/demo-1440x810.gif, out/demo.gif (= 1440x810), out/probes.json
    tools/review.sh        # out/review/: contact sheet, frame strips, fade and flash checks
    cp out/demo.gif ../../.github/demo.gif

`node build.mjs 1440` builds one size. `--keep-frames` keeps the PNG frames in `work/` (about 60 MB per size), which
lets `tools/review.sh` also compare the GIF with the rendered frames.

Needs:

- Node 22 and the Chromium of Playwright 1.65 in the Playwright cache (`npx playwright-core install chromium`).
- [gifski](https://gif.ski) 1.34 or later: on `PATH`, at `vendor/gifski`, or named by `GIFSKI`. It is not committed.
- The fonts Noto Sans, Noto Color Emoji, DejaVu Sans and DejaVu Sans Mono.
- Python 3 with Pillow, for `tools/settle.py` (part of the build) and the review scripts.

Nothing is fetched while recording: the browser context is offline.

## How it works

- `src/scene.html`, `src/scene.css`, `src/scene.js`: the scenes on a 960×540 stage. There are no CSS animations:
  `demo.render(t)` sets every style from the time `t`, so the recorder steps a virtual clock and no frame is dropped
  or repeated.
- `build.mjs`: for each width, opens the stage at device scale width/960, so text is rendered at the final size
  rather than resized, takes a PNG of each of the 344 frames (20 per second) and encodes them with gifski at
  quality 100. gifski writes a palette per frame, which keeps colours true while a scene fades, and merges identical
  frames into one with a long delay.
- `tools/settle.py` runs on the frames before they are encoded. gifski does not write a change it finds too small,
  so the faint last step of a fade would stay on screen as a ghost of the scene. The script sets pixels that are
  within a few levels of the page background to the background itself, and lets a pixel that is about to rest take
  its resting value a frame or two early, so that each change is a step the encoder writes.
- Text is antialiased in greyscale without hinting and backgrounds are flat, so the palette is not spent on colour
  fringes or noise.

## Where to change things

All in `src/scene.js`:

- `T`: the timeline.
- `HEADERS` and `REEL`: the country reel in the card header. `PEOPLE`: the fictional ranking.
- `RANKS` and `ROLL`: the badge countdown, its numbers and when each roll happens.
- `BADGE_COLORS` and `SNIPPET`: the badge facts, copied from `site/src/collector/badges.ts` and
  `site/src/web/pages/badge.astro`. The badge label is shortened to "#1 Atlantis" so that it can be read; the real
  one continues with the name of the ranking.
- `COUNTRIES`: the number of presets.

The size copied to `out/demo.gif` is `RECOMMENDED` in `build.mjs`.

After a change, run `tools/review.sh` and look at the strips: a colour that fades should keep its hue, and nothing
should flash for a single frame.
