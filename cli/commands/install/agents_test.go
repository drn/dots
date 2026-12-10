package install

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/drn/dots/pkg/path"
)

// path.SetHome is package-global state. Tests in this file MUST NOT call
// t.Parallel() — see the note in root_test.go.

// setupClaudeHome points DOTS and HOME at temp dirs and creates ~/.claude so
// settings mutation has somewhere to write. Returns the settings.json path.
func setupClaudeHome(t *testing.T) string {
	t.Helper()
	dots := t.TempDir()
	home := t.TempDir()
	t.Setenv("DOTS", dots)
	path.SetHome(home)
	t.Cleanup(func() { path.SetHome("") })

	if err := os.MkdirAll(filepath.Join(home, ".claude"), 0755); err != nil {
		t.Fatalf("mkdir .claude: %s", err)
	}
	return filepath.Join(home, ".claude", "settings.json")
}

// sessionStartCommands returns every inner command string registered under the
// SessionStart hook event in the given settings file.
func sessionStartCommands(t *testing.T, settingsPath string) []string {
	t.Helper()
	settings := readSettings(t, settingsPath)

	hooks, _ := settings["hooks"].(map[string]any)
	entries, _ := hooks["SessionStart"].([]any)

	var cmds []string
	for _, e := range entries {
		entry, _ := e.(map[string]any)
		inner, _ := entry["hooks"].([]any)
		for _, h := range inner {
			cmd, _ := h.(map[string]any)
			if s, ok := cmd["command"].(string); ok {
				cmds = append(cmds, s)
			}
		}
	}
	return cmds
}

// countContaining counts command strings that mention needle.
func countContaining(cmds []string, needle string) int {
	n := 0
	for _, c := range cmds {
		if strings.Contains(c, needle) {
			n++
		}
	}
	return n
}

func TestRegisterSessionStartPathHook_AddsHook(t *testing.T) {
	settingsPath := setupClaudeHome(t)

	registerSessionStartPathHook()

	cmds := sessionStartCommands(t, settingsPath)
	if got := countContaining(cmds, "agents/hooks/session-start-path.sh"); got != 1 {
		t.Fatalf("session-start-path.sh registered %d times, want 1 (cmds=%v)", got, cmds)
	}
}

func TestRegisterSessionStartPathHook_Idempotent(t *testing.T) {
	settingsPath := setupClaudeHome(t)

	registerSessionStartPathHook()
	registerSessionStartPathHook()

	cmds := sessionStartCommands(t, settingsPath)
	if got := countContaining(cmds, "agents/hooks/session-start-path.sh"); got != 1 {
		t.Fatalf("session-start-path.sh registered %d times after re-run, want 1 (cmds=%v)", got, cmds)
	}
}

func TestRegisterSessionStartPathHook_CoexistsWithMemoryHook(t *testing.T) {
	settingsPath := setupClaudeHome(t)

	// Both hooks live under SessionStart and must not collide: dedup is by
	// inner command string, and the two scripts differ.
	registerSessionStartMemoryHook()
	registerSessionStartPathHook()

	cmds := sessionStartCommands(t, settingsPath)
	if got := countContaining(cmds, "agents/hooks/session-start-memory.sh"); got != 1 {
		t.Errorf("memory hook present %d times, want 1 (cmds=%v)", got, cmds)
	}
	if got := countContaining(cmds, "agents/hooks/session-start-path.sh"); got != 1 {
		t.Errorf("path hook present %d times, want 1 (cmds=%v)", got, cmds)
	}
}

func TestRegisterSessionStartPathHook_CommandShape(t *testing.T) {
	settingsPath := setupClaudeHome(t)

	registerSessionStartPathHook()

	want := "bash \"" + path.FromDots("agents/hooks/session-start-path.sh") + "\""
	cmds := sessionStartCommands(t, settingsPath)
	found := false
	for _, c := range cmds {
		if c == want {
			found = true
		}
	}
	if !found {
		t.Errorf("no SessionStart command equal to %q (cmds=%v)", want, cmds)
	}
}

func TestRemoveSessionEndCaptureHook(t *testing.T) {
	settingsPath := setupClaudeHome(t)
	registerSessionHook("SessionEnd", "agents/hooks/session-end-capture.sh", "legacy")
	registerSessionHook("SessionEnd", "agents/hooks/other.sh", "other")

	removeSessionEndCaptureHook()
	removeSessionEndCaptureHook()

	settings := readSettings(t, settingsPath)
	hooks := settings["hooks"].(map[string]any)
	entries := hooks["SessionEnd"].([]any)
	if len(entries) != 1 {
		t.Fatalf("SessionEnd entries = %d, want 1", len(entries))
	}
	inner := entries[0].(map[string]any)["hooks"].([]any)
	command := inner[0].(map[string]any)["command"].(string)
	if !strings.Contains(command, "agents/hooks/other.sh") {
		t.Fatalf("unexpected remaining SessionEnd hook: %s", command)
	}
}

func TestAgents_AutoCompactDefault(t *testing.T) {
	for _, tc := range []struct {
		name     string
		settings map[string]any
		want     any
	}{
		{"no settings file", nil, false},
		{"missing key", map[string]any{"model": "opus"}, false},
		{"explicit true", map[string]any{"autoCompactEnabled": true}, true},
		{"explicit false", map[string]any{"autoCompactEnabled": false}, false},
		{"explicit null", map[string]any{"autoCompactEnabled": nil}, nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			settingsPath := setupClaudeHome(t)
			t.Setenv("CODEX_HOME", t.TempDir())
			t.Setenv("PI_CODING_AGENT_DIR", t.TempDir())
			if tc.settings != nil {
				writeJSON(t, settingsPath, tc.settings)
			}

			Agents()

			settings := readSettings(t, settingsPath)
			if got, ok := settings["autoCompactEnabled"]; !ok || got != tc.want {
				t.Errorf("autoCompactEnabled = %v (present: %t), want %v", got, ok, tc.want)
			}
			if want, ok := tc.settings["model"]; ok && settings["model"] != want {
				t.Errorf("model = %v, want %v", settings["model"], want)
			}
		})
	}
}

func TestRegisterAutoCompactDefault_DoesNotRewriteExistingSetting(t *testing.T) {
	for _, value := range []string{"true", "false", "null"} {
		t.Run(value, func(t *testing.T) {
			settingsPath := setupClaudeHome(t)
			original := `{"autoCompactEnabled": ` + value + `}`
			if err := os.WriteFile(settingsPath, []byte(original), 0600); err != nil {
				t.Fatal(err)
			}
			old := time.Unix(1000000000, 0)
			if err := os.Chtimes(settingsPath, old, old); err != nil {
				t.Fatal(err)
			}

			registerAutoCompactDefault()

			info, err := os.Stat(settingsPath)
			if err != nil {
				t.Fatal(err)
			}
			if !info.ModTime().Equal(old) {
				t.Error("existing settings file was rewritten")
			}
		})
	}
}

func TestRegisterAutoCompactDefault_PreservesUnrelatedNumber(t *testing.T) {
	settingsPath := setupClaudeHome(t)
	const original = `{"other": 9007199254740993}`
	if err := os.WriteFile(settingsPath, []byte(original), 0600); err != nil {
		t.Fatal(err)
	}

	registerAutoCompactDefault()

	got, err := os.ReadFile(settingsPath)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(got), `"other": 9007199254740993`) {
		t.Errorf("unrelated number was not preserved: %s", got)
	}
}

func TestRegisterAutoCompactDefault_LeavesMalformedSettingsUntouched(t *testing.T) {
	for _, original := range []string{`{} {}`, `null`} {
		t.Run(original, func(t *testing.T) {
			settingsPath := setupClaudeHome(t)
			if err := os.WriteFile(settingsPath, []byte(original), 0600); err != nil {
				t.Fatal(err)
			}

			registerAutoCompactDefault()

			got, err := os.ReadFile(settingsPath)
			if err != nil {
				t.Fatal(err)
			}
			if string(got) != original {
				t.Errorf("malformed settings were rewritten: %q", got)
			}
		})
	}
}

func TestEnsureScalarSetting_SetsWhenAbsent(t *testing.T) {
	settingsPath := setupClaudeHome(t)

	ensureScalarSetting("cleanupPeriodDays", 1095, "set")

	settings := readSettings(t, settingsPath)
	if got := settings["cleanupPeriodDays"]; got != float64(1095) {
		t.Fatalf("cleanupPeriodDays = %v, want 1095", got)
	}
}

func TestEnsureScalarSetting_OverwritesWhenDifferent(t *testing.T) {
	settingsPath := setupClaudeHome(t)
	writeJSON(t, settingsPath, map[string]any{"cleanupPeriodDays": 30})

	ensureScalarSetting("cleanupPeriodDays", 1095, "set")

	settings := readSettings(t, settingsPath)
	if got := settings["cleanupPeriodDays"]; got != float64(1095) {
		t.Fatalf("cleanupPeriodDays = %v, want 1095", got)
	}
}

func TestEnsureScalarSetting_OverwritesPreciselyDifferentNumber(t *testing.T) {
	settingsPath := setupClaudeHome(t)
	const original = `{"cleanupPeriodDays": 1095.0000000000000001}`
	if err := os.WriteFile(settingsPath, []byte(original), 0600); err != nil {
		t.Fatal(err)
	}

	ensureScalarSetting("cleanupPeriodDays", 1095, "set")

	got, err := os.ReadFile(settingsPath)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(got), "\"cleanupPeriodDays\": 1095\n") {
		t.Errorf("expected cleanupPeriodDays to be overwritten: %s", got)
	}
}

func TestEnsureScalarSetting_NoopWhenMatching(t *testing.T) {
	settingsPath := setupClaudeHome(t)
	if err := os.WriteFile(settingsPath, []byte(`{"cleanupPeriodDays": 1095.0}`), 0600); err != nil {
		t.Fatal(err)
	}
	old := time.Unix(1000000000, 0)
	if err := os.Chtimes(settingsPath, old, old); err != nil {
		t.Fatal(err)
	}

	before, err := os.Stat(settingsPath)
	if err != nil {
		t.Fatalf("stat before: %s", err)
	}

	ensureScalarSetting("cleanupPeriodDays", 1095, "set")

	after, err := os.Stat(settingsPath)
	if err != nil {
		t.Fatalf("stat after: %s", err)
	}
	if !before.ModTime().Equal(after.ModTime()) {
		t.Fatalf("settings.json was rewritten when value already matched")
	}
}

func TestEnsureScalarSetting_PreservesOtherKeys(t *testing.T) {
	settingsPath := setupClaudeHome(t)
	writeJSON(t, settingsPath, map[string]any{"model": "opus"})

	ensureScalarSetting("cleanupPeriodDays", 1095, "set")

	settings := readSettings(t, settingsPath)
	if got := settings["model"]; got != "opus" {
		t.Fatalf("model = %v, want opus", got)
	}
	if got := settings["cleanupPeriodDays"]; got != float64(1095) {
		t.Fatalf("cleanupPeriodDays = %v, want 1095", got)
	}
}
