package install

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/drn/dots/pkg/path"
)

func TestInstallPiExtensions(t *testing.T) {
	for _, name := range []string{"default", "absolute override", "tilde override"} {
		t.Run(name, func(t *testing.T) {
			home := t.TempDir()
			path.SetHome(home)
			t.Cleanup(func() { path.SetHome("") })
			dots := t.TempDir()
			t.Setenv("DOTS", dots)
			t.Setenv("PI_CODING_AGENT_DIR", "")
			agentDir := filepath.Join(home, ".pi", "agent")
			switch name {
			case "absolute override":
				agentDir = t.TempDir()
				t.Setenv("PI_CODING_AGENT_DIR", agentDir)
			case "tilde override":
				agentDir = filepath.Join(home, "pi-override")
				t.Setenv("PI_CODING_AGENT_DIR", "~/pi-override")
			}
			source := filepath.Join(dots, "pi", "agent", "extensions", "dynamic-workflows")
			if err := os.MkdirAll(source, 0755); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(source, "index.ts"), nil, 0600); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(source, "..", "unreviewed.ts"), nil, 0600); err != nil {
				t.Fatal(err)
			}

			installPiExtensions()
			dest := filepath.Join(agentDir, "extensions", "dynamic-workflows")
			first, err := os.Lstat(dest)
			if err != nil {
				t.Fatal(err)
			}
			if got, err := os.Readlink(dest); err != nil || got != source {
				t.Fatalf("Readlink(%q) = %q, %v; want %q", dest, got, err, source)
			}

			other := filepath.Join(agentDir, "extensions", "local.ts")
			if err := os.WriteFile(other, []byte("local"), 0600); err != nil {
				t.Fatal(err)
			}
			installPiExtensions()
			if second, err := os.Lstat(dest); err != nil || !os.SameFile(first, second) {
				t.Fatalf("extension link changed on rerun: %v", err)
			}
			if data, err := os.ReadFile(other); err != nil || string(data) != "local" {
				t.Fatalf("unrelated extension changed: %q, %v", data, err)
			}
			if _, err := os.Lstat(filepath.Join(agentDir, "extensions", "unreviewed.ts")); !os.IsNotExist(err) {
				t.Fatalf("unreviewed source must not be installed: %v", err)
			}
		})
	}
}

func TestLinkPiExtensionRefusesConflict(t *testing.T) {
	source := t.TempDir()
	if err := os.WriteFile(filepath.Join(source, "index.ts"), nil, 0600); err != nil {
		t.Fatal(err)
	}
	dest := filepath.Join(t.TempDir(), "dynamic-workflows")
	if err := os.Symlink("missing-local-extension", dest); err != nil {
		t.Fatal(err)
	}
	if err := linkPiExtension(source, dest); !os.IsExist(err) {
		t.Fatalf("want conflict error, got %v", err)
	}
	if got, err := os.Readlink(dest); err != nil || got != "missing-local-extension" {
		t.Fatalf("destination changed: %q, %v", got, err)
	}
}
