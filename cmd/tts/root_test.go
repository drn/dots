package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
)

func stubMic(active bool) func() {
	orig := micActive
	micActive = func() bool { return active }
	return func() { micActive = orig }
}

// stubPython overrides kokoroPython to point at the system `true` binary
// so that kokoroAvailable() passes. Returns a cleanup function.
func stubPython(t *testing.T) func() {
	t.Helper()
	truePath, err := exec.LookPath("true")
	if err != nil {
		t.Skip("true not found in PATH")
	}
	orig := kokoroPython
	kokoroPython = truePath
	return func() { kokoroPython = orig }
}

func TestEnsureVoiceCached_SkipsWhenPresent(t *testing.T) {
	dir := t.TempDir()
	snap := filepath.Join(dir, "abc123", "voices")
	os.MkdirAll(snap, 0755)
	os.WriteFile(filepath.Join(snap, "af_heart.pt"), []byte("fake"), 0644)

	orig := hfCacheDir
	hfCacheDir = dir
	defer func() { hfCacheDir = orig }()

	// Should return immediately without calling Python
	origPython := kokoroPython
	kokoroPython = "false" // would fail if called
	defer func() { kokoroPython = origPython }()

	if !ensureVoiceCached("af_heart") {
		t.Error("expected true for cached voice")
	}
}

func TestEnsureVoiceCached_DownloadsWhenMissing(t *testing.T) {
	dir := t.TempDir()

	orig := hfCacheDir
	hfCacheDir = dir
	defer func() { hfCacheDir = orig }()

	// Use a script that creates a marker file to prove it was called
	marker := filepath.Join(dir, "download-called")
	origPython := kokoroPython
	kokoroPython = "bash"
	defer func() { kokoroPython = origPython }()

	// bash -c "touch <marker>" won't match, so use a wrapper script
	script := filepath.Join(dir, "fake-python")
	os.WriteFile(script, []byte("#!/bin/bash\ntouch "+marker+"\n"), 0755)
	kokoroPython = script

	ensureVoiceCached("af_alloy")

	if _, err := os.Stat(marker); os.IsNotExist(err) {
		t.Error("expected download command to be invoked, but marker file not created")
	}
}

func TestEnsureVoiceCached_RejectsInvalidVoice(t *testing.T) {
	origPython := kokoroPython
	kokoroPython = "false" // would fail if called
	defer func() { kokoroPython = origPython }()

	// Should return false without calling Python for invalid names
	for _, name := range []string{
		"'; import os; os.system('whoami') #",
		"../../../etc/passwd",
		"",
	} {
		if ensureVoiceCached(name) {
			t.Errorf("expected false for invalid voice %q", name)
		}
	}
}

func TestSpeakLocal_FallsBackOnUncachedVoice(t *testing.T) {
	defer stubMic(false)()

	// Set up cache dir with only the default voice
	dir := t.TempDir()
	snap := filepath.Join(dir, "abc123", "voices")
	os.MkdirAll(snap, 0755)
	os.WriteFile(filepath.Join(snap, defaultVoice+".pt"), []byte("fake"), 0644)

	orig := hfCacheDir
	hfCacheDir = dir
	defer func() { hfCacheDir = orig }()

	defer stubPython(t)()

	origPlay := playCmd
	playCmd = "true"
	defer func() { playCmd = origPlay }()

	// Should not error — falls back to default voice
	err := speakLocal("test", "af_nonexistent", 1.0)
	if err != nil {
		t.Errorf("expected fallback to default voice, got error: %v", err)
	}
}

func TestResolveVoice(t *testing.T) {
	tests := []struct {
		input string
		want  string
	}{
		{"heart", "af_heart"},
		{"alloy", "af_alloy"},
		{"echo", "am_echo"},
		{"fable", "bm_fable"},
		{"nova", "af_nova"},
		{"onyx", "am_onyx"},
		{"shimmer", "af_sky"},
		{"ash", "am_adam"},
		{"coral", "af_bella"},
		{"sage", "am_michael"},
		{"bella", "af_bella"},
		{"sky", "af_sky"},
		{"af_heart", "af_heart"},
		{"am_michael", "am_michael"},
	}
	for _, tt := range tests {
		if got := resolveVoice(tt.input); got != tt.want {
			t.Errorf("resolveVoice(%q) = %q, want %q", tt.input, got, tt.want)
		}
	}
}

func TestBuildRequest_PayloadFields(t *testing.T) {
	t.Setenv("OPENAI_API_KEY", "test-key")

	req, err := buildRequest("hello world", "nova", "tts-1-hd", 1.5)
	if err != nil {
		t.Fatalf("buildRequest returned error: %v", err)
	}

	if req.Method != "POST" {
		t.Errorf("method = %q, want POST", req.Method)
	}
	if req.URL.String() != apiURL {
		t.Errorf("url = %q, want %q", req.URL.String(), apiURL)
	}
	if got := req.Header.Get("Authorization"); got != "Bearer test-key" {
		t.Errorf("Authorization = %q, want %q", got, "Bearer test-key")
	}
	if got := req.Header.Get("Content-Type"); got != "application/json" {
		t.Errorf("Content-Type = %q, want %q", got, "application/json")
	}

	body, _ := io.ReadAll(req.Body)
	var payload map[string]interface{}
	if err := json.Unmarshal(body, &payload); err != nil {
		t.Fatalf("failed to parse request body: %v", err)
	}

	if payload["input"] != "hello world" {
		t.Errorf("input = %v, want %q", payload["input"], "hello world")
	}
	if payload["voice"] != "nova" {
		t.Errorf("voice = %v, want %q", payload["voice"], "nova")
	}
	if payload["model"] != "tts-1-hd" {
		t.Errorf("model = %v, want %q", payload["model"], "tts-1-hd")
	}
	if payload["speed"] != 1.5 {
		t.Errorf("speed = %v, want 1.5", payload["speed"])
	}
	if payload["response_format"] != "mp3" {
		t.Errorf("response_format = %v, want %q", payload["response_format"], "mp3")
	}
}

func TestSpeakLocal_SkipsWhenMicActive(t *testing.T) {
	defer stubMic(true)()
	origPython := kokoroPython
	kokoroPython = filepath.Join(t.TempDir(), "python-must-not-be-needed")
	t.Cleanup(func() { kokoroPython = origPython })

	err := speakLocal("test", "af_heart", 1.0)
	if err != nil {
		t.Errorf("expected nil error when mic active, got: %v", err)
	}
}

func TestSpeakLocal_SkipsWhenAway(t *testing.T) {
	for name, stub := range awayStubs() {
		t.Run(name, func(t *testing.T) {
			defer stub()()
			origPython := kokoroPython
			kokoroPython = filepath.Join(t.TempDir(), "python-must-not-be-needed")
			t.Cleanup(func() { kokoroPython = origPython })

			if err := speakLocal("test", "af_heart", 1.0); err != nil {
				t.Errorf("expected nil error when away, got: %v", err)
			}
		})
	}
}

func TestSpeakRemote_SkipsWhenAway(t *testing.T) {
	for name, stub := range awayStubs() {
		t.Run(name, func(t *testing.T) {
			defer stub()()
			t.Setenv("OPENAI_API_KEY", "test-key")
			origURL := apiURL
			apiURL = "://invalid"
			t.Cleanup(func() { apiURL = origURL })

			if err := speakRemote("test", "alloy", 1.0, "tts-1"); err != nil {
				t.Errorf("expected nil error when away, got: %v", err)
			}
		})
	}
}

func TestPlayWithLock_SkipsWhenAway(t *testing.T) {
	origPlay, origLock := playCmd, lockPath
	t.Cleanup(func() { playCmd, lockPath = origPlay, origLock })
	for name, stub := range awayStubs() {
		t.Run(name, func(t *testing.T) {
			defer stub()()
			dir := t.TempDir()
			playCmd = filepath.Join(dir, "player-must-not-run")
			lockPath = filepath.Join(dir, "playback.lock")
			if err := playWithLock("unused.wav"); err != nil {
				t.Errorf("expected playback to be skipped, got: %v", err)
			}
		})
	}
}

func TestNativeProbesDoNotCrash(_ *testing.T) {
	_ = displayAsleepNative()
	_ = screenLockedNative()
}

func TestSpeakLocal_Success(t *testing.T) {
	defer stubMic(false)()

	defer stubPython(t)()

	origPlay := playCmd
	playCmd = "true"
	defer func() { playCmd = origPlay }()

	err := speakLocal("test speech", "af_heart", 1.0)
	if err != nil {
		t.Errorf("speakLocal returned error: %v", err)
	}
}

func TestSpeakRemote_SkipsWhenMicActive(t *testing.T) {
	defer stubMic(true)()
	t.Setenv("OPENAI_API_KEY", "test-key")
	origURL := apiURL
	apiURL = "://invalid"
	t.Cleanup(func() { apiURL = origURL })

	err := speakRemote("test", "alloy", 1.0, "tts-1")
	if err != nil {
		t.Errorf("expected nil error when mic active, got: %v", err)
	}
}

func TestSpeakRemote_Success(t *testing.T) {
	t.Setenv("OPENAI_API_KEY", "test-key")
	defer stubMic(false)()

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		var payload map[string]interface{}
		json.Unmarshal(body, &payload)

		if payload["input"] != "test speech" {
			t.Errorf("server received input = %v, want %q", payload["input"], "test speech")
		}

		w.WriteHeader(http.StatusOK)
		w.Write([]byte("fake-audio-data"))
	}))
	defer server.Close()

	origURL := apiURL
	apiURL = server.URL
	defer func() { apiURL = origURL }()

	origPlay := playCmd
	playCmd = filepath.Join(t.TempDir(), "player")
	defer func() { playCmd = origPlay }()
	if err := os.WriteFile(playCmd, []byte("#!/bin/sh\nprintf played > \"$0.ran\"\n"), 0700); err != nil {
		t.Fatal(err)
	}

	if err := speakRemote("test speech", "alloy", 1.4, "tts-1"); err != nil {
		t.Fatalf("speakRemote returned error: %v", err)
	}
	if got, err := os.ReadFile(playCmd + ".ran"); err != nil || string(got) != "played" {
		t.Fatalf("expected playback when no input was active; marker = %q, err = %v", got, err)
	}
}

func TestSpeakRemote_CaptureStartsDuringSynthesis(t *testing.T) {
	t.Setenv("OPENAI_API_KEY", "test-key")
	captureStarted := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		close(captureStarted)
		_, _ = io.WriteString(w, "fake-audio-data")
	}))
	defer server.Close()

	origURL, origPlay, origLock, origMic := apiURL, playCmd, lockPath, micActive
	t.Cleanup(func() {
		apiURL, playCmd, lockPath, micActive = origURL, origPlay, origLock, origMic
	})
	dir := t.TempDir()
	apiURL = server.URL
	playCmd = filepath.Join(dir, "player-must-not-run")
	lockPath = filepath.Join(dir, "playback.lock")
	micActive = func() bool {
		select {
		case <-captureStarted:
			// A second file description must not be able to acquire the lock.
			probe, err := os.OpenFile(lockPath, os.O_RDWR, 0)
			if err != nil {
				t.Fatalf("opening lock during final mic check: %v", err)
			}
			defer probe.Close()
			if err := syscall.Flock(int(probe.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != syscall.EWOULDBLOCK {
				t.Errorf("final mic check must hold the playback lock; flock returned %v", err)
			}
			return true
		default:
			return false
		}
	}

	if err := speakRemote("test", "alloy", 1.0, "tts-1"); err != nil {
		t.Fatalf("expected speech to be skipped, got: %v", err)
	}
	select {
	case <-captureStarted:
	default:
		t.Fatal("expected synthesis request before playback was skipped")
	}
}

func TestSpeakRemote_APIError(t *testing.T) {
	t.Setenv("OPENAI_API_KEY", "test-key")
	defer stubMic(false)()

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		w.Write([]byte(`{"error": "invalid api key"}`))
	}))
	defer server.Close()

	origURL := apiURL
	apiURL = server.URL
	defer func() { apiURL = origURL }()

	err := speakRemote("test", "alloy", 1.0, "tts-1")
	if err == nil {
		t.Fatal("expected error for 401 response, got nil")
	}
	if got := err.Error(); got != `OpenAI API error (401): {"error": "invalid api key"}` {
		t.Errorf("unexpected error message: %q", got)
	}
}

func TestKokoroAvailable_True(t *testing.T) {
	dir := t.TempDir()
	binDir := filepath.Join(dir, "bin")
	os.MkdirAll(binDir, 0755)
	py := filepath.Join(binDir, "python3")
	os.WriteFile(py, []byte("#!/bin/sh\n"), 0755)

	orig := kokoroPython
	kokoroPython = py
	defer func() { kokoroPython = orig }()

	if !kokoroAvailable() {
		t.Error("expected true when python3 exists")
	}
}

func TestKokoroAvailable_False(t *testing.T) {
	orig := kokoroPython
	kokoroPython = "/nonexistent/path/python3"
	defer func() { kokoroPython = orig }()

	if kokoroAvailable() {
		t.Error("expected false when python3 does not exist")
	}
}

func TestFindPython_ReturnsExecutable(t *testing.T) {
	p := findPython()
	if p == "" {
		t.Fatal("findPython returned empty string")
	}
	// The returned path should be executable.
	info, err := os.Stat(p)
	if err != nil {
		t.Skipf("findPython returned %q which does not exist on this system", p)
	}
	if info.Mode().Perm()&0111 == 0 {
		t.Errorf("findPython returned %q which is not executable", p)
	}
}

func TestFindPython_FallsBackToPython3(t *testing.T) {
	// When PATH is empty, findPython should still return "python3" as fallback.
	t.Setenv("PATH", "")

	p := findPython()
	if p != "python3" {
		t.Errorf("expected fallback to 'python3', got %q", p)
	}
}

func TestSpeakLocal_ErrorsWhenNoVenv(t *testing.T) {
	defer stubMic(false)()

	orig := kokoroPython
	kokoroPython = "/nonexistent/path/python3"
	defer func() { kokoroPython = orig }()

	err := speakLocal("test", "af_heart", 1.0)
	if err == nil {
		t.Fatal("expected error when venv missing, got nil")
	}
	if !strings.Contains(err.Error(), "tts setup") {
		t.Errorf("error should mention 'tts setup', got: %v", err)
	}
}

func TestEnsureVoiceCached_ErrorsWhenNoVenv(t *testing.T) {
	dir := t.TempDir()
	orig := hfCacheDir
	hfCacheDir = dir
	defer func() { hfCacheDir = orig }()

	origPython := kokoroPython
	kokoroPython = "/nonexistent/path/python3"
	defer func() { kokoroPython = origPython }()

	if ensureVoiceCached("af_alloy") {
		t.Error("expected false when venv missing")
	}
}

func TestSpeakRemote_WritesAndCleansUpTempFile(t *testing.T) {
	t.Setenv("OPENAI_API_KEY", "test-key")
	defer stubMic(false)()

	tmpDir := t.TempDir()
	t.Setenv("TMPDIR", tmpDir)

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
		w.Write([]byte("fake-mp3-content"))
	}))
	defer server.Close()

	origURL := apiURL
	apiURL = server.URL
	defer func() { apiURL = origURL }()

	origPlay := playCmd
	playCmd = "true"
	defer func() { playCmd = origPlay }()

	err := speakRemote("test", "alloy", 1.0, "tts-1")
	if err != nil {
		t.Fatalf("speakRemote returned error: %v", err)
	}

	matches, _ := os.ReadDir(tmpDir)
	for _, m := range matches {
		if len(m.Name()) > 4 && m.Name()[:4] == "tts-" {
			t.Errorf("temp file not cleaned up: %s", m.Name())
		}
	}
}

func TestMain(m *testing.M) {
	displayAsleep = func() bool { return false }
	screenLocked = func() bool { return false }
	os.Exit(m.Run())
}

// awayStubs returns one stub per away signal; each returns a restore func.
func awayStubs() map[string]func() func() {
	override := func(target *func() bool) func() func() {
		return func() func() {
			orig := *target
			*target = func() bool { return true }
			return func() { *target = orig }
		}
	}
	return map[string]func() func(){
		"display asleep": override(&displayAsleep),
		"screen locked":  override(&screenLocked),
	}
}

func TestSkipSpeech(t *testing.T) {
	origDisplay, origLock, origMic := displayAsleep, screenLocked, micActive
	defer func() { displayAsleep, screenLocked, micActive = origDisplay, origLock, origMic }()
	tests := []struct {
		name                string
		asleep, locked, mic bool
		want                bool
	}{
		{"awake and idle", false, false, false, false},
		{"display asleep", true, false, false, true},
		{"screen locked", false, true, false, true},
		{"mic active", false, false, true, true},
		{"all", true, true, true, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			displayAsleep = func() bool { return tt.asleep }
			screenLocked = func() bool { return tt.locked }
			micActive = func() bool { return tt.mic }
			if got := skipSpeech(); got != tt.want {
				t.Errorf("skipSpeech() = %v, want %v", got, tt.want)
			}
		})
	}
}
