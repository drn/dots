#!/usr/bin/env bash
source "$(dirname "$0")/harness.sh"

COMPOSE="$SCRIPTS_DIR/before-after-gif/scripts/compose.py"

if ! command -v ffmpeg >/dev/null || ! command -v ffprobe >/dev/null || ! python3 -c 'import PIL' 2>/dev/null; then
  echo "skipped: needs ffmpeg, ffprobe and Pillow"
  exit 0
fi

_setup() {
  WORK=$(mktemp -d)
  _TMPDIRS+=("$WORK")
}

_video() {
  ffmpeg -v error -f lavfi -i "testsrc=size=$2:rate=25:duration=$3" -pix_fmt yuv420p "$WORK/$1"
}

_solid() {
  ffmpeg -v error -f lavfi -i "color=$2:size=412x838:rate=25:duration=1" -pix_fmt yuv420p "$WORK/$1"
}

# Prints each panel's dominant channel, which label is wider and whether the GIF loops.
_inspect() {
  ffmpeg -v error -i "$WORK/out.mp4" -frames:v 1 "$WORK/frame.png"
  python3 - "$WORK" <<'PY'
import sys
from PIL import Image

work = sys.argv[1]
image = Image.open(f"{work}/frame.png").convert("RGB")
for x in (206, 634):
    pixel = image.getpixel((x, 400))
    print("rgb"[pixel.index(max(pixel))], end=" ")
widths = []
for left in (0, 428):
    box = image.crop((left, 0, left + 412, 48)).convert("L").point(lambda v: 255 if v < 128 else 0).getbbox()
    widths.append(box[2] - box[0] if box else 0)
print("before-wider" if widths[0] > widths[1] > 0 else f"bad-labels:{widths}", end=" ")
with open(f"{work}/out.gif", "rb") as gif:
    print("loops" if b"NETSCAPE2.0\x03\x01\x00\x00" in gif.read() else "no-loop")
PY
}

_probe() {
  ffprobe -v error -select_streams v -show_entries "$1" -of csv=p=0 "$2"
}

test_portrait_inputs_go_side_by_side() {
  _setup
  _video before.mp4 412x838 2
  _video after.mp4 412x838 3

  python3 "$COMPOSE" "$WORK/before.mp4" "$WORK/after.mp4" --out "$WORK/out" >/dev/null

  assert_eq "$(_probe stream=width,height "$WORK/out.mp4")" "840,886" "side by side size"
  assert_eq "$(_probe stream=width "$WORK/out.gif")" "700" "gif width"
  assert_eq "$(_probe format=duration "$WORK/out.mp4")" "3.000000" "longer input is not cut"
}

test_order_labels_and_loop() {
  _setup
  _solid before.mp4 red
  _solid after.mp4 blue

  python3 "$COMPOSE" "$WORK/before.mp4" "$WORK/after.mp4" --out "$WORK/out" >/dev/null

  assert_eq "$(_inspect)" "r b before-wider loops" "before left, after right, labelled, looping"
}

test_output_never_overwrites_an_input() {
  _setup
  _video before.mp4 320x240 1
  _video after.mp4 320x240 1
  local sum
  sum=$(cksum "$WORK/before.mp4")

  capture python3 "$COMPOSE" "$WORK/before.mp4" "$WORK/after.mp4" --out "$WORK/./before"

  assert_eq "$_CAPTURED_EXIT" "1" "exit 1 when out collides with input"
  assert_eq "$(cksum "$WORK/before.mp4")" "$sum" "input unchanged"
}

test_landscape_inputs_are_stacked() {
  _setup
  _video before.mp4 640x360 1
  _video after.mp4 640x360 1

  python3 "$COMPOSE" "$WORK/before.mp4" "$WORK/after.mp4" --out "$WORK/out" >/dev/null

  assert_eq "$(_probe stream=width,height "$WORK/out.mp4")" "640,832" "stacked size"
}

test_layout_override_and_trim() {
  _setup
  _video before.mp4 640x360 2
  _video after.mp4 320x240 2

  python3 "$COMPOSE" "$WORK/before.mp4" "$WORK/after.mp4" --out "$WORK/out" --layout side --trim 1 >/dev/null

  assert_eq "$(_probe stream=width,height "$WORK/out.mp4")" "1296,408" "forced side by side size"
  assert_eq "$(_probe format=duration "$WORK/out.mp4")" "1.000000" "start trimmed"
}

test_missing_input_fails() {
  _setup
  _video before.mp4 320x240 1

  capture python3 "$COMPOSE" "$WORK/before.mp4" "$WORK/nope.mp4" --out "$WORK/out"

  assert_eq "$_CAPTURED_EXIT" "1" "exit 1 for missing input"
}

run_tests
