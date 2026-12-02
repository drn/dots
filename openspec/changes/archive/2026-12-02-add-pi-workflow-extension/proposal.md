# Change: Install repo-managed Pi extensions

## Why
`dots install agents` should set up Pi extensions from checked-in source, without fetching executable packages during setup. [pi-dynamic-workflows](https://github.com/Michaelliv/pi-dynamic-workflows) at `31b2aca0f1cb195aafbfc5e3ee2b8c83ad3f21a2` demonstrates useful fan-out and staged synthesis, but its prototype evaluates generated JavaScript and supplies standard coding tools to child sessions.

## What Changes
- Add a Pi extensions section to `dots install agents` to link explicitly listed local extensions into Pi's global discovery directory.
- Add a first-party, dependency-free `workflow` extension for bounded, read-only repository research and synthesis. It is inspired by upstream and is not script-compatible.
- Document installation, usage, and the security trade-offs in the README.

## Impact
- Affected spec: `agent-config-install`
- Affected code: `cli/commands/install/`, `pi/agent/extensions/`, and `README.md`
