#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
memories="$root/public/memories"

make_clip() {
  local src="$1"
  local dest="$2"
  ffmpeg -y -hide_banner -loglevel error -loop 1 -i "$src" \
    -vf "scale=1600:900:force_original_aspect_ratio=increase,crop=1600:900,crop=1280:720:'(in_w-out_w)*t/5':'(in_h-out_h)/2',format=yuv420p" \
    -t 5 -r 30 -c:v libx264 -preset veryfast -crf 26 -pix_fmt yuv420p -movflags +faststart -an "$dest"
}

make_clip "$memories/beijing-palace.jpg" "$memories/beijing.mp4"
make_clip "$memories/shanghai-bund.jpg" "$memories/shanghai.mp4"
make_clip "$memories/lijiang-town.jpg" "$memories/lijiang.mp4"
make_clip "$memories/tokyo-night.jpg" "$memories/tokyo.mp4"
make_clip "$memories/paris-seine.jpg" "$memories/paris.mp4"
make_clip "$memories/iceland-aurora.jpg" "$memories/iceland.mp4"
make_clip "$memories/switzerland-alps.jpg" "$memories/switzerland.mp4"
make_clip "$memories/sydney-opera.jpg" "$memories/sydney.mp4"
make_clip "$memories/santorini-sunset.jpg" "$memories/santorini.mp4"

ls -lh "$memories"/*.mp4
