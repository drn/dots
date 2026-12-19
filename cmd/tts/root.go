// Usage: tts [flags] TEXT
// Speaks text aloud using Kokoro TTS (local) or OpenAI's TTS API (remote).
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"
	"time"

	"github.com/drn/dots/pkg/path"
	"github.com/joho/godotenv"
	"github.com/spf13/cobra"
)

// apiURL is the OpenAI TTS endpoint, overridable for testing.
var apiURL = "https://api.openai.com/v1/audio/speech"

// playCmd is the command used to play audio, overridable for testing.
var playCmd = "afplay"

// displayAsleep reports whether every display is asleep (all-asleep, or the main display when none are active); overridable for testing.
var displayAsleep = displayAsleepNative

// screenLocked reports whether the screen is locked or the session is switched away from the console; overridable for testing.
var screenLocked = screenLockedNative

// skipSpeech reports whether playback should be suppressed because the user is away or on a call.
func skipSpeech() bool {
	return displayAsleep() || screenLocked() || micActive()
}

// lockPath is the file used for cross-process mutual exclusion of playback.
var lockPath = "/tmp/tts.lock"

// kokoroVenvDir is the Kokoro TTS Python venv directory, overridable for testing.
var kokoroVenvDir = filepath.Join(os.Getenv("HOME"), ".kokoro-tts")

// kokoroPython is the path to the Kokoro venv Python, overridable for testing.
var kokoroPython = filepath.Join(kokoroVenvDir, "bin", "python3")

// voiceMap maps OpenAI voice names to Kokoro voice IDs.
var voiceMap = map[string]string{
	"alloy":   "af_alloy",
	"echo":    "am_echo",
	"fable":   "bm_fable",
	"nova":    "af_nova",
	"onyx":    "am_onyx",
	"shimmer": "af_sky",
	"ash":     "am_adam",
	"coral":   "af_bella",
	"sage":    "am_michael",
}

// hfCacheDir is the HuggingFace cache directory for voice files, overridable for testing.
var hfCacheDir = filepath.Join(os.Getenv("HOME"), ".cache", "huggingface", "hub",
	"models--hexgrad--Kokoro-82M", "snapshots")

var validVoice = regexp.MustCompile(`^[a-z][a-z0-9_]*$`)

const defaultVoice = "af_heart"

// kokoroRepoID is the HuggingFace repository for the Kokoro TTS model.
const kokoroRepoID = "hexgrad/Kokoro-82M"

// setupPkgs lists the Python packages installed by `tts setup`.
var setupPkgs = []string{"kokoro", "soundfile", "huggingface_hub"}

// kokoroAvailable returns true if the Kokoro venv Python binary exists and is executable.
func kokoroAvailable() bool {
	info, err := os.Stat(kokoroPython)
	if err != nil {
		return false
	}
	return !info.IsDir() && info.Mode().Perm()&0111 != 0
}

// errNoVenv is the error message shown when the venv is missing.
const errNoVenv = "kokoro venv not found — run `tts setup` first"

// findPython returns the best Python 3.10+ binary for creating the venv.
// It prefers stable, well-supported versions (3.12, 3.13) over bleeding-edge
// ones where ML packages may lack wheels.
func findPython() string {
	// Preferred order: 3.12 and 3.13 have broad ML package support;
	// 3.14+ may lack wheels for torch/spacy; 3.10-3.11 are acceptable fallbacks.
	candidates := []string{
		"python3.12", "python3.13", "python3.11", "python3.10", "python3.14",
	}
	for _, c := range candidates {
		if p, err := exec.LookPath(c); err == nil {
			return p
		}
	}
	// Fall back to whatever python3 resolves to.
	if p, err := exec.LookPath("python3"); err == nil {
		return p
	}
	return "python3"
}

// envWithoutHFOffline returns os.Environ() with HF_HUB_OFFLINE removed so downloads can proceed.
func envWithoutHFOffline() []string {
	var filtered []string
	for _, e := range os.Environ() {
		if !strings.HasPrefix(e, "HF_HUB_OFFLINE=") {
			filtered = append(filtered, e)
		}
	}
	return filtered
}

// isModelCached checks if the Kokoro model files (config + weights) exist in the local HF cache.
func isModelCached() bool {
	cfgMatches, err := filepath.Glob(filepath.Join(hfCacheDir, "*", "config.json"))
	if err != nil || len(cfgMatches) == 0 {
		return false
	}
	wgtMatches, err := filepath.Glob(filepath.Join(hfCacheDir, "*", "kokoro*.pth"))
	return err == nil && len(wgtMatches) > 0
}

// ensureModelCached downloads the Kokoro model files if not already cached.
func ensureModelCached() bool {
	if isModelCached() {
		return true
	}
	if !kokoroAvailable() {
		return false
	}
	script := "from kokoro import KModel; KModel(repo_id='" + kokoroRepoID + "')"
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, kokoroPython, "-c", script)
	cmd.Env = envWithoutHFOffline()
	cmd.Stderr = os.Stderr
	if err := cmd.Run(); err != nil {
		fmt.Fprintf(os.Stderr, "warning: failed to cache model: %v\n", err)
	}
	return isModelCached()
}

// isVoiceCached checks if a Kokoro voice .pt file exists in the local HF cache.
func isVoiceCached(voice string) bool {
	if !validVoice.MatchString(voice) {
		return false
	}
	matches, err := filepath.Glob(filepath.Join(hfCacheDir, "*", "voices", voice+".pt"))
	return err == nil && len(matches) > 0
}

// ensureVoiceCached downloads a missing voice file and returns whether it is cached.
func ensureVoiceCached(voice string) bool {
	if isVoiceCached(voice) {
		return true
	}
	if !validVoice.MatchString(voice) {
		return false
	}
	if !kokoroAvailable() {
		fmt.Fprintln(os.Stderr, errNoVenv)
		return false
	}
	// Download the missing voice file — pass voice as argv to avoid code injection
	script := "import sys; from huggingface_hub import hf_hub_download; hf_hub_download('" + kokoroRepoID + "', 'voices/' + sys.argv[1] + '.pt')"
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, kokoroPython, "-c", script, voice)
	cmd.Env = envWithoutHFOffline()
	if err := cmd.Run(); err != nil {
		fmt.Fprintf(os.Stderr, "warning: failed to cache voice %s: %v\n", voice, err)
	}
	// Re-check even on error — another process may have downloaded it concurrently
	return isVoiceCached(voice)
}

// resolveVoice maps a short name to a Kokoro voice ID.
func resolveVoice(name string) string {
	if strings.Contains(name, "_") {
		return name
	}
	if v, ok := voiceMap[name]; ok {
		return v
	}
	// Default to female American English voice prefix
	return "af_" + name
}

const kokoroScript = `import sys, warnings
warnings.filterwarnings('ignore')
import numpy as np, soundfile as sf
from kokoro import KPipeline
pipeline = KPipeline(lang_code='a')
chunks = [audio for _, _, audio in pipeline(sys.argv[1], voice=sys.argv[2], speed=float(sys.argv[3]))]
sf.write(sys.argv[4], np.concatenate(chunks), 24000)
`

func init() {
	godotenv.Load(path.FromDots("sys/env"))
}

func apiKey() string {
	if k := os.Getenv("OPENAI_API_KEY"); k != "" {
		return k
	}
	fmt.Fprintln(os.Stderr, "OPENAI_API_KEY not set")
	os.Exit(1)
	return ""
}

func main() {
	var voice string
	var speed float64
	var model string
	var remote bool

	root := &cobra.Command{
		Use:   "tts TEXT",
		Short: "Speak text aloud using Kokoro TTS (local) or OpenAI TTS (remote)",
		Args:  cobra.MinimumNArgs(1),
		Run: func(_ *cobra.Command, args []string) {
			text := strings.Join(args, " ")
			if !strings.HasSuffix(text, ".") && !strings.HasSuffix(text, "!") && !strings.HasSuffix(text, "?") {
				text += "."
			}
			var err error
			if remote {
				err = speakRemote(text, voice, speed, model)
			} else {
				err = speakLocal(text, resolveVoice(voice), speed)
			}
			if err != nil {
				fmt.Fprintf(os.Stderr, "Error: %v\n", err)
				os.Exit(1)
			}
		},
	}

	root.Flags().StringVarP(&voice, "voice", "v", "heart", "Voice name (heart, alloy, nova, bella, sky, echo, onyx, ...)")
	root.Flags().Float64VarP(&speed, "speed", "s", 1.0, "Speed (0.25-4.0)")
	root.Flags().StringVarP(&model, "model", "m", "tts-1", "OpenAI model (tts-1, tts-1-hd) — only with --remote")
	root.Flags().BoolVar(&remote, "remote", false, "Use OpenAI API instead of local Kokoro")

	serveCmd := &cobra.Command{
		Use:   "serve",
		Short: "Start the Kokoro TTS daemon (keeps model warm for fast synthesis)",
		Args:  cobra.NoArgs,
		Run: func(_ *cobra.Command, _ []string) {
			if err := startDaemon(); err != nil {
				fmt.Fprintf(os.Stderr, "Error: %v\n", err)
				os.Exit(1)
			}
		},
	}

	stopCmd := &cobra.Command{
		Use:   "stop",
		Short: "Stop the Kokoro TTS daemon",
		Args:  cobra.NoArgs,
		Run: func(_ *cobra.Command, _ []string) {
			if err := stopDaemon(); err != nil {
				fmt.Fprintf(os.Stderr, "Error: %v\n", err)
				os.Exit(1)
			}
			fmt.Println("Daemon stopped.")
		},
	}

	cacheCmd := &cobra.Command{
		Use:   "cache VOICE [VOICE...]",
		Short: "Pre-download Kokoro model and voice files for offline use (e.g. alloy, af_alloy)",
		Args:  cobra.MinimumNArgs(1),
		Run: func(_ *cobra.Command, args []string) {
			if !isModelCached() {
				fmt.Println("model: downloading...")
				if ensureModelCached() {
					fmt.Println("model: cached")
				} else {
					fmt.Fprintln(os.Stderr, "model: failed to cache")
					os.Exit(1)
				}
			}
			failed := false
			for _, name := range args {
				resolved := resolveVoice(name)
				if !validVoice.MatchString(resolved) {
					fmt.Fprintf(os.Stderr, "%s: invalid voice name\n", name)
					failed = true
					continue
				}
				if isVoiceCached(resolved) {
					fmt.Printf("%s: already cached\n", resolved)
					continue
				}
				fmt.Printf("%s: downloading...\n", resolved)
				if ensureVoiceCached(resolved) {
					fmt.Printf("%s: cached\n", resolved)
				} else {
					fmt.Fprintf(os.Stderr, "%s: failed to cache\n", resolved)
					failed = true
				}
			}
			if failed {
				os.Exit(1)
			}
		},
	}

	var setupForce bool
	setupCmd := &cobra.Command{
		Use:   "setup",
		Short: "Create the Kokoro TTS Python venv and install dependencies",
		Args:  cobra.NoArgs,
		Run: func(_ *cobra.Command, _ []string) {
			venvDir := kokoroVenvDir
			if kokoroAvailable() && !setupForce {
				fmt.Println("Kokoro venv already exists at", venvDir)
				fmt.Println("Run with --force to recreate.")
				return
			}
			if setupForce && venvDir != "" {
				fmt.Printf("Removing existing venv at %s...\n", venvDir)
				os.RemoveAll(venvDir)
			}
			pythonBin := findPython()
			fmt.Printf("Creating venv at %s (using %s)...\n", venvDir, pythonBin)
			if err := exec.Command(pythonBin, "-m", "venv", venvDir).Run(); err != nil {
				fmt.Fprintf(os.Stderr, "Error creating venv: %v\n", err)
				os.Exit(1)
			}
			pip := filepath.Join(venvDir, "bin", "pip")
			fmt.Println("Upgrading pip...")
			upCmd := exec.Command(pip, "install", "--upgrade", "pip")
			upCmd.Stdout = os.Stdout
			upCmd.Stderr = os.Stderr
			if err := upCmd.Run(); err != nil {
				fmt.Fprintf(os.Stderr, "Warning: failed to upgrade pip: %v\n", err)
			}
			fmt.Printf("Installing packages: %s\n", strings.Join(setupPkgs, ", "))
			cmd := exec.Command(pip, append([]string{"install"}, setupPkgs...)...)
			cmd.Stdout = os.Stdout
			cmd.Stderr = os.Stderr
			if err := cmd.Run(); err != nil {
				fmt.Fprintf(os.Stderr, "Error installing packages: %v\n", err)
				os.Exit(1)
			}
			fmt.Println("Setup complete.")
		},
	}
	setupCmd.Flags().BoolVar(&setupForce, "force", false, "Remove and recreate the venv from scratch")

	root.AddCommand(serveCmd, stopCmd, cacheCmd, setupCmd)

	if err := root.Execute(); err != nil {
		fmt.Fprintf(os.Stderr, "Error: %v\n", err)
		os.Exit(1)
	}
}

// buildRequest constructs the OpenAI TTS API request.
func buildRequest(text, voice, model string, speed float64) (*http.Request, error) {
	body, err := json.Marshal(map[string]interface{}{
		"model":           model,
		"input":           text,
		"voice":           voice,
		"speed":           speed,
		"response_format": "mp3",
	})
	if err != nil {
		return nil, err
	}

	req, err := http.NewRequest("POST", apiURL, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+apiKey())
	req.Header.Set("Content-Type", "application/json")
	return req, nil
}

func playWithLock(audioPath string) error {
	lf, err := os.OpenFile(lockPath, os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return err
	}
	defer lf.Close()
	if err := syscall.Flock(int(lf.Fd()), syscall.LOCK_EX); err != nil {
		return err
	}
	defer syscall.Flock(int(lf.Fd()), syscall.LOCK_UN)

	// Capture, sleep, or lock may have started during synthesis or while waiting for playback.
	if skipSpeech() {
		return nil
	}

	cmd := exec.Command(playCmd, audioPath)
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	return cmd.Run()
}

func speakLocal(text, voice string, speed float64) error {
	if skipSpeech() {
		return nil
	}

	if !kokoroAvailable() {
		return errors.New(errNoVenv)
	}

	cached := ensureVoiceCached(voice)
	if !cached {
		fmt.Fprintf(os.Stderr, "warning: voice %q not available, falling back to %s\n", voice, defaultVoice)
		voice = defaultVoice
		cached = ensureVoiceCached(voice)
	}

	tmp, err := os.CreateTemp("", "tts-*.wav")
	if err != nil {
		return err
	}
	tmp.Close()
	defer os.Remove(tmp.Name())

	// Try daemon first (warm model), fall back to cold start
	if err := speakViaDaemon(text, voice, speed, tmp.Name()); err != nil {
		// Start daemon in background so next invocation is fast
		startDaemonBackground()

		cmd := exec.Command(kokoroPython, "-c", kokoroScript, text, voice, fmt.Sprintf("%.2f", speed), tmp.Name())
		env := append(os.Environ(), "PYTORCH_ENABLE_MPS_FALLBACK=1")
		if cached && isModelCached() {
			env = append(env, "HF_HUB_OFFLINE=1")
		}
		cmd.Env = env
		var stderr bytes.Buffer
		cmd.Stderr = &stderr
		if err := cmd.Run(); err != nil {
			return fmt.Errorf("kokoro: %s: %w", strings.TrimSpace(stderr.String()), err)
		}
	}

	return playWithLock(tmp.Name())
}

func speakRemote(text, voice string, speed float64, model string) error {
	if skipSpeech() {
		return nil
	}

	req, err := buildRequest(text, voice, model, speed)
	if err != nil {
		return err
	}

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		errBody, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("OpenAI API error (%d): %s", resp.StatusCode, string(errBody))
	}

	tmp, err := os.CreateTemp("", "tts-*.mp3")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())

	if _, err := io.Copy(tmp, resp.Body); err != nil {
		tmp.Close()
		return err
	}
	tmp.Close()

	return playWithLock(tmp.Name())
}
