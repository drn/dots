---
name: before-after-gif
description: Record a UI before and after a change and compose a labelled side-by-side or stacked GIF and MP4. Use when asked for a before/after GIF, side-by-side comparison recording or visual proof of a UI fix, or to combine two screen recordings.
---

# Before/After GIF

Done means a GIF and MP4 that show the difference, checked for the difference and for sensitive content, with the work tree untouched.

Already have both videos? Go to Step 3.

## Step 1: Write one recording script

Run the same script for both sides so timing and taps match. Use fake data only. See [references/recording.md](references/recording.md) for a Playwright template.

Keep videos and sheets in a scratch directory outside the repository (`OUT` below).

## Step 2: Record before and after

Build "before" in a separate worktree so the current tree, including uncommitted work, is never touched. Set `BASE_BRANCH` to the branch the change will merge into:

```bash
OUT=$(mktemp -d)
git worktree add --detach "$OUT/base" "$(git merge-base HEAD BASE_BRANCH)"
```

1. In `$OUT/base`, install dependencies, copy any ignored config the app needs (such as `.env`) and start the app. Use a different port if both run at once.
2. Record it and save the video as `$OUT/before.webm`.
3. Start the app from the current tree, record it with the same script and save `$OUT/after.webm`.
4. Stop both apps, then run `git worktree remove --force "$OUT/base"`. Only ever force-remove the worktree created here.

## Step 3: Compose

```bash
python3 ~/.claude/skills/before-after-gif/scripts/compose.py "$OUT/before.webm" "$OUT/after.webm" --out "$OUT/before-after" --trim 0.8
```

Writes `before-after.mp4` and `before-after.gif` to `$OUT`. Needs ffmpeg and Pillow 10.1 or later.

| Option | Use |
|---|---|
| `--trim SECONDS` | Cut the blank page load from both starts (default 0) |
| `--layout side\|stack` | Override the default: portrait goes side by side, landscape is stacked |
| `--panel-width PX` | Width of each video (default up to 412 portrait, 960 landscape) |
| `--gif-width PX`, `--gif-fps N` | Shrink a GIF over 10 MB (defaults 700 and 10) |

The first video sets the panel size. The shorter video holds its last frame.

## Step 4: Verify

```bash
ffmpeg -y -i "$OUT/before-after.mp4" -vf "fps=2,scale=420:-1,tile=4x3" "$OUT/sheet-%02d.png"
```

Open every sheet (each covers 6 seconds). Confirm the difference is visible, both sides are in step and nothing sensitive appears.

## Step 5: Publish

Only if asked, use the `pr-evidence` skill from its Step 2. It covers approval, upload and embedding.
