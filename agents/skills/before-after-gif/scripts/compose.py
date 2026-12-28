#!/usr/bin/env python3
"""Compose two recordings into a labelled before/after MP4 and GIF."""

import argparse
import os
import subprocess  # nosec B404
import sys
import tempfile

from PIL import Image, ImageDraw, ImageFont

FONT = "/System/Library/Fonts/Helvetica.ttc"
LABEL_HEIGHT = 48
GAP = 16
FPS = 25


def ffmpeg(*args):
    command = ["ffmpeg", "-v", "error", "-nostdin", "-y", *args]
    subprocess.run(command, check=True)  # nosec B603


def frame_size(video, trim, tmp):
    # A decoded frame, unlike ffprobe's stream size, reflects rotation metadata.
    frame = os.path.join(tmp, "frame.png")
    if os.path.exists(frame):
        os.remove(frame)
    ffmpeg("-ss", str(trim), "-i", video, "-frames:v", "1", frame)
    if not os.path.exists(frame):
        sys.exit(f"error: no frame in {video} after trimming {trim}s")
    with Image.open(frame) as image:
        return image.size


def even(value):
    return max(2, round(value / 2) * 2)


def label(text, width, path):
    try:
        font = ImageFont.truetype(FONT, 26)
    except OSError:
        font = ImageFont.load_default(26)
    image = Image.new("RGB", (width, LABEL_HEIGHT), "white")
    ImageDraw.Draw(image).text(
        (width / 2, LABEL_HEIGHT / 2), text, fill="black", font=font, anchor="mm"
    )
    image.save(path)


def filter_graph(layout, width, height):
    panel = (
        f"fps={FPS},scale={width}:{height}:force_original_aspect_ratio=decrease,"
        f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:white,setsar=1"
    )
    stack = "hstack" if layout == "side" else "vstack"
    gap = f"pad={width + GAP}:ih:0:0:white" if layout == "side" else f"pad=iw:ih+{GAP}:0:0:white"
    return (
        f"[0:v]{panel}[v0];[1:v]{panel}[v1];"
        f"[2:v][v0]vstack,{gap}[before];[3:v][v1]vstack[after];"
        f"[before][after]{stack},format=yuv420p"
    )


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before")
    parser.add_argument("after")
    parser.add_argument("--out", default="before-after", help="output path without extension")
    parser.add_argument("--layout", choices=["auto", "side", "stack"], default="auto")
    parser.add_argument("--trim", type=float, default=0, help="seconds cut from both starts")
    parser.add_argument("--panel-width", type=int, help="width of each video in the MP4")
    parser.add_argument("--gif-width", type=int, default=700)
    parser.add_argument("--gif-fps", type=int, default=10)
    return parser.parse_args()


def main():
    args = parse_args()
    videos = [args.before, args.after]
    for video in videos:
        if not os.path.isfile(video):
            sys.exit(f"error: missing file: {video}")

    with tempfile.TemporaryDirectory() as tmp:
        source_width, source_height = frame_size(args.before, args.trim, tmp)
        frame_size(args.after, args.trim, tmp)

        layout = args.layout
        if layout == "auto":
            layout = "side" if source_height >= source_width else "stack"
        limit = args.panel_width or (412 if source_height >= source_width else 960)
        width = even(min(limit, source_width))
        height = even(width * source_height / source_width)

        inputs = []
        for video in videos:
            inputs += ["-ss", str(args.trim), "-i", video]
        for text in ("Before", "After"):
            path = os.path.join(tmp, f"{text}.png")
            label(text, width, path)
            inputs += ["-i", path]

        mp4, gif = f"{args.out}.mp4", f"{args.out}.gif"
        ffmpeg(
            *inputs,
            "-filter_complex", filter_graph(layout, width, height),
            "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
            mp4,
        )
        ffmpeg(
            "-i", mp4,
            "-vf",
            f"fps={args.gif_fps},scale='min({args.gif_width},iw)':-2:flags=lanczos,"
            "split[a][b];[a]palettegen[p];[b][p]paletteuse",
            "-loop", "0",
            gif,
        )

    for path in (mp4, gif):
        print(f"{path}\t{os.path.getsize(path)} bytes")
    if os.path.getsize(gif) > 10_000_000:
        print("warning: GIF is over 10 MB; lower --gif-fps or --gif-width", file=sys.stderr)


if __name__ == "__main__":
    main()
