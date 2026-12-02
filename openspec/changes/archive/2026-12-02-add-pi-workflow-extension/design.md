## Goals / Non-Goals

Keep extension code in dots where it can be reviewed with the installer. Preserve Pi's existing global configuration and unrelated extensions. Match upstream's parallel fan-out and sequential synthesis without porting its JavaScript runtime, unrestricted coding tools, or full compatibility surface.

## Decisions

- Use an explicit repo-owned list of extension entry points and per-entry symlinks. Pi auto-discovers them without running a package manager. Respect `PI_CODING_AGENT_DIR` when set, otherwise use `~/.pi/agent`. Do not overwrite conflicts. A link loads the current checkout, so review dots updates before relying on them.
- Use declarative JSON with ordered phases. Each phase contains independent prompts; later phases receive bounded outputs from completed phases as reference material. Reject invalid or oversized workflows before dispatch. Bound total jobs, concurrency, and result size.
- Use Pi's SDK and the parent model for fresh in-memory child sessions. Expose only Pi's read-only repository inspection tools; disable extension, skill, and prompt-template discovery for child sessions. Do not expose shell, file mutation, network tools, or recursive workflow dispatch. Use interactive confirmation before dispatch and decline in noninteractive sessions. Propagate cancellation and dispose of child sessions.
- These are reductions in capability, not OS isolation. Read-only tools may read sensitive local files, and prompts and results may be sent to the selected model provider.
