#!/bin/sh
# Rebuilds out/review/ from out/demo.gif: contact sheet, frame strips of the delicate moments, fade and flash checks.
set -e
cd "$(dirname "$0")/.."
GIF=out/demo.gif
mkdir -p out/review
at() { python3 tools/frame_at.py "$GIF" "$1"; }
python3 tools/sheet.py "$GIF" out/review/sheet.png 6
# Countdown, #1 and the fade-out, every frame, cropped to the badge.
python3 tools/strip.py "$GIF" out/review/badge.png "$(at 8.50)" "$(at 11.90)" 60,262,470,338 4 600
# The country reel in the card header, every frame.
python3 tools/strip.py "$GIF" out/review/countries.png "$(at 3.3)" "$(at 5.1)" 438,38,916,152 6 478
# Left column and card together while the reel runs and Atlantis lands: the two are synchronised.
python3 tools/strip.py "$GIF" out/review/rank-sync.png "$(at 2.9)" "$(at 5.5)" 40,38,916,330 6 584
if [ -d work/frames-1440 ]; then python3 tools/analyze.py fades "$GIF" out/probes.json work/frames-1440 > out/review/fades.txt
else python3 tools/analyze.py fades "$GIF" out/probes.json > out/review/fades.txt; fi
{ for g in out/demo-*.gif; do python3 tools/analyze.py info "$g"; done
  python3 tools/analyze.py flashes "$GIF"; } > out/review/flashes.txt
grep -E '^[a-z]|=>|Largest' out/review/fades.txt
cat out/review/flashes.txt
