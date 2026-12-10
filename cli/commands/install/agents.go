package install

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"os"

	"github.com/drn/dots/cli/link"
	"github.com/drn/dots/pkg/log"
	"github.com/drn/dots/pkg/path"
)

// Agents installs shared agent configuration and Pi extensions.
func Agents() {
	log.Action("Install Agents")

	skillsSource := path.FromDots("agents/skills")
	customSource := path.FromDots("agents/custom")

	// Claude Code: ensure ~/.claude exists and symlink skills + custom agents
	if !ensureDir(path.FromHome(".claude")) {
		return
	}
	link.Soft(skillsSource, path.FromHome(".claude/skills"))
	link.Soft(customSource, path.FromHome(".claude/agents"))

	// Codex: ensure ~/.agents exists and symlink skills
	if !ensureDir(path.FromHome(".agents")) {
		return
	}
	link.Soft(skillsSource, path.FromHome(".agents/skills"))

	// Symlink global CLAUDE.md
	link.Soft(path.FromDots("agents/AGENTS.md"), path.FromHome(".claude/CLAUDE.md"))

	registerAutoCompactDefault()

	// Register skill usage tracking hook
	registerSkillTrackingHook()

	// Register Argus KB memory injection on SessionStart
	registerSessionStartMemoryHook()

	// Register dev-tool PATH injection on SessionStart
	registerSessionStartPathHook()

	// Dream reads Claude Code and Codex transcripts directly.
	removeSessionEndCaptureHook()

	// Register Argus KB write logging on PostToolUse
	registerKBChangeTrackingHook()

	// Register status line
	registerStatusLine()

	// Configure Codex's native status line to show model, context, and limits
	registerCodexStatusLine()

	// Manage local session transcript retention
	registerCleanupPeriod()

	installPiExtensions()
}

// mutateSettings reads ~/.claude/settings.json, applies a mutation function,
// and writes the result back. The mutation function returns true if changes
// were made and should be persisted.
func mutateSettings(mutate func(settings map[string]any) bool) bool {
	settingsPath := path.FromHome(".claude/settings.json")

	fileMode := os.FileMode(0600)
	if info, err := os.Stat(settingsPath); err == nil {
		fileMode = info.Mode()
	}

	data, err := os.ReadFile(settingsPath)
	if err != nil {
		if os.IsNotExist(err) {
			data = []byte("{}")
		} else {
			log.Warning("Failed to read settings: %s", err.Error())
			return false
		}
	}

	var settings map[string]any
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber() // Preserve the precision of unrelated settings on write.
	if err := decoder.Decode(&settings); err != nil {
		log.Warning("Failed to parse settings: %s", err.Error())
		return false
	}
	if settings == nil || decoder.Decode(new(any)) != io.EOF {
		log.Warning("Failed to parse settings: expected a single JSON object")
		return false
	}

	if !mutate(settings) {
		return false
	}

	out, err := json.MarshalIndent(settings, "", "  ")
	if err != nil {
		log.Warning("Failed to marshal settings: %s", err.Error())
		return false
	}
	out = append(out, '\n')

	if err := os.WriteFile(settingsPath, out, fileMode); err != nil {
		log.Warning("Failed to write settings: %s", err.Error())
		return false
	}

	return true
}

// registerMatcherHook adds an entry to settings.hooks[eventName] that uses a
// `matcher` field for deduplication (PreToolUse / PostToolUse style).
//
// scriptPath is passed via path.FromDots's "%s" arg slot so a `%` anywhere in
// the path can't accidentally be interpreted as a format verb. All current
// callers use static literals, but the arg-style keeps the contract safe for
// future additions.
func registerMatcherHook(eventName, matcher, scriptPath, successMsg string) {
	changed := mutateSettings(func(settings map[string]any) bool {
		hookCmd := "bash \"" + path.FromDots("%s", scriptPath) + "\""
		hookEntry := map[string]any{
			"matcher": matcher,
			"hooks": []any{
				map[string]any{
					"type":    "command",
					"command": hookCmd,
				},
			},
		}

		hooks, _ := settings["hooks"].(map[string]any)
		if hooks == nil {
			hooks = make(map[string]any)
		}

		entries, _ := hooks[eventName].([]any)
		for _, existing := range entries {
			if entry, ok := existing.(map[string]any); ok {
				if entry["matcher"] == matcher {
					return false // already registered
				}
			}
		}

		hooks[eventName] = append(entries, hookEntry)
		settings["hooks"] = hooks
		return true
	})

	if changed {
		log.Success("%s", successMsg)
	}
}

// registerSessionHook adds an entry to settings.hooks[eventName] for events
// without a `matcher` field (SessionStart / SessionEnd). Dedup is by inner
// command string. See registerMatcherHook re: the scriptPath %s pattern.
func registerSessionHook(eventName, scriptPath, successMsg string) {
	changed := mutateSettings(func(settings map[string]any) bool {
		hookCmd := "bash \"" + path.FromDots("%s", scriptPath) + "\""
		hookEntry := map[string]any{
			"hooks": []any{
				map[string]any{
					"type":    "command",
					"command": hookCmd,
				},
			},
		}

		hooks, _ := settings["hooks"].(map[string]any)
		if hooks == nil {
			hooks = make(map[string]any)
		}

		entries, _ := hooks[eventName].([]any)
		for _, existing := range entries {
			entry, ok := existing.(map[string]any)
			if !ok {
				continue
			}
			inner, ok := entry["hooks"].([]any)
			if !ok {
				continue
			}
			for _, h := range inner {
				cmd, _ := h.(map[string]any)
				if cmd != nil && cmd["command"] == hookCmd {
					return false // already registered
				}
			}
		}

		hooks[eventName] = append(entries, hookEntry)
		settings["hooks"] = hooks
		return true
	})

	if changed {
		log.Success("%s", successMsg)
	}
}

// registerSkillTrackingHook logs every Skill tool invocation via a PreToolUse
// hook so /skill-usage can rank skills by use.
func registerSkillTrackingHook() {
	registerMatcherHook(
		"PreToolUse",
		"Skill",
		"agents/hooks/track-skill-use.sh",
		"Registered skill usage tracking hook",
	)
}

// registerSessionStartMemoryHook injects Argus KB user prefs + feedback into
// every Claude Code session via hookSpecificOutput.additionalContext.
func registerSessionStartMemoryHook() {
	registerSessionHook(
		"SessionStart",
		"agents/hooks/session-start-memory.sh",
		"Registered Argus KB memory injection hook (SessionStart)",
	)
}

// registerSessionStartPathHook prepends dev-tool bin dirs (go/bin, ~/.local/bin,
// cargo, asdf shims) onto the Bash tool's PATH via $CLAUDE_ENV_FILE so go-installed
// binaries like `tts` resolve by bare name. Claude Code builds the Bash tool
// PATH from its launch environment (often a daemon) and ignores ~/.zshenv, so
// this hook is the supported way to restore those dirs.
func registerSessionStartPathHook() {
	registerSessionHook(
		"SessionStart",
		"agents/hooks/session-start-path.sh",
		"Registered dev-tool PATH hook (SessionStart)",
	)
}

// removeSessionEndCaptureHook removes the legacy inbox capture hook while
// leaving unrelated SessionEnd hooks intact.
func removeSessionEndCaptureHook() {
	mutateSettings(func(settings map[string]any) bool {
		hooks, ok := settings["hooks"].(map[string]any)
		if !ok {
			return false
		}
		entries, ok := hooks["SessionEnd"].([]any)
		if !ok {
			return false
		}
		command := "bash \"" + path.FromDots("agents/hooks/session-end-capture.sh") + "\""
		kept, changed := withoutCommand(entries, command)
		if changed {
			if len(kept) == 0 {
				delete(hooks, "SessionEnd")
			} else {
				hooks["SessionEnd"] = kept
			}
		}
		return changed
	})
}

func withoutCommand(entries []any, command string) ([]any, bool) {
	kept := make([]any, 0, len(entries))
	changed := false
	for _, raw := range entries {
		entry, valid := raw.(map[string]any)
		if !valid {
			kept = append(kept, raw)
			continue
		}
		inner, valid := entry["hooks"].([]any)
		if !valid {
			kept = append(kept, raw)
			continue
		}
		remaining := make([]any, 0, len(inner))
		for _, hook := range inner {
			item, _ := hook.(map[string]any)
			if item != nil && item["command"] == command {
				changed = true
				continue
			}
			remaining = append(remaining, hook)
		}
		if len(remaining) > 0 {
			entry["hooks"] = remaining
			kept = append(kept, entry)
		}
	}
	return kept, changed
}

// registerKBChangeTrackingHook appends every kb_ingest call to a JSONL log
// so /dream can triage incrementally. The matcher pattern covers both legacy
// and current Argus MCP server names.
func registerKBChangeTrackingHook() {
	registerMatcherHook(
		"PostToolUse",
		"mcp__argus.*__kb_ingest",
		"agents/hooks/track-kb-change.sh",
		"Registered Argus KB change tracking hook (PostToolUse)",
	)
}

// registerStatusLine configures the Claude Code status line to show context
// window usage and compaction proximity via ~/.claude/settings.json.
func registerStatusLine() {
	changed := mutateSettings(func(settings map[string]any) bool {
		scriptPath := path.FromDots("agents/hooks/statusline.sh")
		statusLine := map[string]any{
			"type":    "command",
			"command": "bash \"" + scriptPath + "\"",
		}

		if existing, ok := settings["statusLine"].(map[string]any); ok {
			if existing["command"] == statusLine["command"] {
				return false // already registered
			}
		}

		settings["statusLine"] = statusLine
		return true
	})

	if changed {
		log.Success("Registered status line (context usage)")
	}
}

// ensureScalarSetting sets settings[key] = value in ~/.claude/settings.json
// unless the existing value already matches, including equivalent numeric
// encodings such as 1095 and 1095.0.
func ensureScalarSetting(key string, value any, successMsg string) {
	changed := mutateSettings(func(settings map[string]any) bool {
		if existing, ok := settings[key]; ok && scalarSettingsEqual(existing, value) {
			return false
		}

		settings[key] = value
		return true
	})

	if changed {
		log.Success("%s", successMsg)
	}
}

func scalarSettingsEqual(existing, value any) bool {
	existingJSON, existingErr := json.Marshal(existing)
	valueJSON, valueErr := json.Marshal(value)
	if existingErr != nil || valueErr != nil {
		return false
	}
	if bytes.Equal(existingJSON, valueJSON) {
		return true
	}
	if _, isNumber := existing.(json.Number); !isNumber {
		return false
	}

	current, currentOK := new(big.Rat).SetString(string(existingJSON))
	desired, desiredOK := new(big.Rat).SetString(string(valueJSON))
	return currentOK && desiredOK && current.Cmp(desired) == 0
}

// registerAutoCompactDefault disables automatic compaction only when unset.
func registerAutoCompactDefault() {
	const key = "autoCompactEnabled"
	if mutateSettings(func(settings map[string]any) bool {
		if _, exists := settings[key]; exists {
			return false
		}
		settings[key] = false
		return true
	}) {
		log.Success("Disabled Claude Code auto-compaction by default")
	}
}

// registerCleanupPeriod sets cleanupPeriodDays to 3 years so local Claude
// Code session transcripts aren't cleaned up on the default 30-day window.
// This trades a wider on-disk retention window (transcripts can contain
// pasted secrets/tokens) for longer local history; it's a deliberate choice
// for a personal machine, not an exfiltration risk since nothing leaves it.
func registerCleanupPeriod() {
	const cleanupPeriodDays = 1095
	ensureScalarSetting(
		"cleanupPeriodDays",
		cleanupPeriodDays,
		fmt.Sprintf("Set cleanupPeriodDays to %d (3 years)", cleanupPeriodDays),
	)
}

func ensureDir(dir string) bool {
	if err := os.MkdirAll(dir, 0755); err != nil {
		log.Error("Failed to create directory %s: %s", dir, err.Error())
		return false
	}
	return true
}
