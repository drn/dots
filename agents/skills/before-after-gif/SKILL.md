---
name: before-after-gif
description: Record a UI before and after a change and compose a labelled side-by-side or stacked GIF and MP4. Use when asked for a before/after GIF, side-by-side comparison recording or visual proof of a UI fix, or to combine two screen recordings.
---

# Before/After GIF

Done means a GIF and MP4 that show the difference, checked frame by frame, with the work tree as it was.

Already have both videos? Go to Step 3.

## Step 1: Write one recording script

Run the same script for both sides so timing and taps match. Use fake data only. See [references/recording.md](references/recording.md) for a Playwright template.

Keep the script, videos and patch outside the repository or in an ignored directory.

## Step 2: Record before and after

Record the current (fixed) build first. Then revert only the source directory, rebuild and record again:

```bash
git diff --binary BASE -- SRC_DIR > /path/outside/repo/fix.patch
git apply -R --check /path/outside/repo/fix.patch
git apply -R /path/outside/repo/fix.patch
# rebuild, record the before video
git apply /path/outside/repo/fix.patch
```

- Restore as soon as the recording ends, including when the build or recording fails.
- Confirm that `git status` and `git diff` match what they were before, then rebuild.
- Files that are untracked are not in the patch and stay in the before build. Check that this does not spoil the comparison.
- Do not use `git stash`, `git checkout --` or `git reset` to revert.

## Step 3: Compose

```bash
python3 ~/.claude/skills/before-after-gif/scripts/compose.py before.webm after.webm --out before-after --trim 0.8
```

Writes `before-after.mp4` and `before-after.gif`. Needs ffmpeg and Pillow.

| Option | Use |
|---|---|
| `--trim SECONDS` | Cut the blank page load from both starts (default 0) |
| `--layout side\|stack` | Override the default: portrait goes side by side, landscape is stacked |
| `--panel-width PX` | Width of each video (default up to 412 portrait, 960 landscape) |
| `--gif-width PX`, `--gif-fps N` | Shrink a GIF over 10 MB (defaults 700 and 10) |

The first video sets the panel size. The shorter video holds its last frame.

## Step 4: Verify

```bash
ffmpeg -y -i before-after.mp4 -vf "fps=8/10,scale=420:-1,tile=4x3" -frames:v 1 sheet.png
```

Open `sheet.png` (about the first 15 seconds). Confirm the difference is visible, both sides are in step and nothing sensitive appears.

## Step 5: Publish

Only if asked, use the `pr-evidence` skill from its Step 2. It covers approval, upload and embedding.
