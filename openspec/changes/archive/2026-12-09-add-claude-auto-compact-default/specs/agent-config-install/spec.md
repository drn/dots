## ADDED Requirements

### Requirement: Claude Code Auto-Compaction Default

The `agents` installer SHALL set `autoCompactEnabled` to the JSON boolean `false` in `~/.claude/settings.json` only when the key is absent. It SHALL preserve unrelated settings and SHALL NOT overwrite any existing value for the key.

#### Scenario: Auto-compaction preference is absent
- **WHEN** `dots install agents` runs without a settings file or with a settings file that lacks `autoCompactEnabled`
- **THEN** the settings file contains `"autoCompactEnabled": false` and any unrelated settings are preserved by this defaulting operation

#### Scenario: Auto-compaction preference already exists
- **WHEN** `dots install agents` runs with `autoCompactEnabled` already present, including an explicit `true` or `false`
- **THEN** the defaulting operation leaves the setting unchanged and does not rewrite the file
