---
name: pr-evidence
description: Add screenshots and screen recordings to a GitHub pull request, including when direct attachment upload is unavailable. Use when asked to attach, upload or embed a screenshot, GIF, video, before-and-after capture or other visual proof on a PR.
---

# PR Evidence

Put visual proof on a PR without adding media files to its diff. Done means the media shows in the PR body, every link is verified and the previous body is intact.

## Step 1: Capture with safe data

- Use fake data. Never capture real customer data, tokens or internal hosts.
- For a before/after comparison, make the media with the `before-after-gif` skill, then continue at Step 2.
- Stills are PNG. Recordings are H.264 MP4, plus an optional GIF for inline playback.
- With Playwright, set recordVideo on browser.newContext and close the context to flush the file. Log in from a separate unrecorded context and pass its storageState to the recorded one.

Convert a recording (the scale filter keeps dimensions even, which H.264 requires):

```bash
ffmpeg -i in.webm -c:v libx264 -pix_fmt yuv420p -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" -movflags +faststart demo.mp4
ffmpeg -i demo.mp4 -vf "fps=8,scale='min(960,iw)':-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse" -loop 0 demo.gif
```

Keep the GIF under 10 MB; lower fps or width if it is larger.

## Step 2: Verify the media

```bash
ffprobe -v error -show_entries stream=codec_name,width,height -show_entries format=duration,size -of default=noprint_wrappers=1 demo.mp4
ffmpeg -ss 1 -i demo.mp4 -frames:v 1 frame.png
```

Pick a seek time inside the duration. Open the frame and every still, and confirm they show the intended behavior and nothing sensitive.

## Step 3: Prefer a GitHub attachment

If an authorized browser session can upload to the PR description or a comment, attach there, then skip to Step 6. Editing the PR still needs the user to have asked for it.

## Step 4: Choose the evidence destination

Use a repository the user can push to, normally their fork. Check who can see it:

```bash
gh repo view OWNER/REPO --json visibility,isFork,viewerPermission
gh repo view BASE_OWNER/BASE_REPO --json visibility
```

Tell the user the destination, its visibility and the file list.

- Public destination: get an explicit yes before pushing. Anyone can fetch the files, and deleting the branch later does not guarantee removal.
- Sensitive or private-project content: never push it to a public repository. Use an attachment or a private repository, or stop.

## Step 5: Publish

```bash
bash ~/.claude/skills/pr-evidence/scripts/publish.sh --remote FORK_REMOTE --branch evidence/SHORT-TOPIC demo.gif demo.mp4
```

The script makes a parentless commit holding only those files and pushes it to a new branch. HEAD, the index and the PR diff are untouched. It prints the commit SHA, then each file name with a raw URL and a blob URL, both pinned to that commit.

- Public destination: use the raw URL.
- Private destination: use the blob URL (ending ?raw=true). Raw URLs need a token there, and viewers need read access to that repository.

Keep the evidence branch. Deleting it can break the links.

## Step 6: Embed and keep the existing body

```bash
gh pr view NUMBER --repo OWNER/REPO --json body --jq .body > body.md
```

Append to body.md (write it outside the repository):

```markdown
## Evidence

![Before and after](GIF_OR_PNG_URL)

[Download the MP4](MP4_URL)
```

Then save it:

```bash
gh pr edit NUMBER --repo OWNER/REPO --body-file body.md
```

Link the MP4 instead of embedding it: GitHub serves it from a repository as application/octet-stream, so it does not play inline.

## Step 7: Verify

- Public: for each URL run curl -sSL -o /dev/null -w "%{http_code} %{content_type} %{size_download}\n" URL. Expect 200 and a byte count equal to the local file.
- Private: unauthenticated curl returns 404 by design. Compare sizes with gh api "repos/OWNER/REPO/contents/FILE?ref=SHA" --jq .size, and ask the user to confirm the image renders.
- Re-read the body with gh pr view and confirm the old text and the new links are both there.

Report the PR URL, the evidence branch and commit, and anything not verified.

## Failure recovery

| Symptom | Action |
|---|---|
| Script exits 3 (branch exists) | Choose a new branch name, for example with a -2 suffix. Never force-push or delete the old one. |
| No push access | Push to the user fork. If there is none, ask before creating one. Forks of a private repository are private and may be disabled by the organization. |
| Cannot read repo from remote (SSH host alias) | Pass --repo OWNER/REPO, matching the push destination. |
| Link returns 404 on a public repo | Check the full 40-character SHA, the exact file name and that the branch still exists. |
| Image broken in a private repo | Switch to the blob URL with ?raw=true. If it is still broken, link the file instead of embedding it, or ask the user to drag the file into the PR in a browser. |
| gh pr edit fails | Use gh api -X PATCH repos/OWNER/REPO/pulls/NUMBER -f body="$(cat body.md)" |
| Browser upload unavailable and no safe destination | Give the user the local file paths to attach by hand. Do not use outside file hosts. |

If the same step fails twice, stop and report it.
