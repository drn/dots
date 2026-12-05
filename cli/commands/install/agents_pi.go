package install

import (
	"errors"
	"os"
	"path/filepath"
	"strings"

	"github.com/drn/dots/pkg/log"
	"github.com/drn/dots/pkg/path"
)

func installPiExtensions() {
	log.Action("Install Pi extensions")
	dest := filepath.Join(piAgentDir(), "extensions")
	if !ensureDir(dest) {
		return
	}

	// Do not auto-discover executable files in the checkout. Add each reviewed
	// extension to this list explicitly.
	for _, name := range []string{"argus-focus", "dynamic-workflows", "native-subagents"} {
		source := path.FromDots("pi/agent/extensions/%s", name)
		if err := linkPiExtension(source, filepath.Join(dest, name)); err != nil {
			log.Warning("Failed to install Pi extension %s: %s", name, err)
		}
	}
}

func piAgentDir() string {
	switch dir := os.Getenv("PI_CODING_AGENT_DIR"); {
	case dir == "":
		return path.FromHome(".pi/agent")
	case dir == "~":
		return path.Home()
	case strings.HasPrefix(dir, "~/"):
		return filepath.Join(path.Home(), strings.TrimPrefix(dir, "~/"))
	default:
		return dir
	}
}

func linkPiExtension(source, dest string) error {
	source, err := filepath.Abs(source)
	if err != nil {
		return err
	}
	// Check the known entry point before installing, so a missing checkout
	// cannot leave behind a broken link in Pi's discovery directory.
	entry, err := os.Lstat(filepath.Join(source, "index.ts"))
	if err != nil {
		return err
	}
	if !entry.Mode().IsRegular() {
		return errors.New("extension entry point must be a regular file")
	}

	// Symlink never overwrites an existing entry. Only an exact match is a no-op.
	err = os.Symlink(source, dest)
	if !os.IsExist(err) {
		if err == nil {
			log.Success("Linked Pi extension: %s", dest)
		}
		return err
	}
	if current, readErr := os.Readlink(dest); readErr == nil && current == source {
		return nil
	}
	return err
}
