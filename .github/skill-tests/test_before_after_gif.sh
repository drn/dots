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
  assert_contains "$(_probe format=duration "$WORK/out.mp4")" "3.0" "longer input is not cut"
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
  assert_contains "$(_probe format=duration "$WORK/out.mp4")" "1.0" "start trimmed"
}

test_missing_input_fails() {
  _setup
  _video before.mp4 320x240 1

  capture python3 "$COMPOSE" "$WORK/before.mp4" "$WORK/nope.mp4" --out "$WORK/out"

  assert_eq "$_CAPTURED_EXIT" "1" "exit 1 for missing input"
}

run_tests
